import type { Sql, TransactionSql } from "postgres";

import { parseRole } from "./invitation.ts";
import type { ParishRole } from "./tenant.ts";

export type OpenInvitation = {
  id: string;
  email: string;
  role: ParishRole;
  expiresAt: Date;
  expired: boolean;
};

export type FoundInvitation =
  | {
      state: "open";
      email: string;
      role: ParishRole;
      parishName: string;
      parishSlug: string;
      expiresAt: Date;
    }
  | { state: "suspended"; parishName: string }
  | { state: "closed" };

export type AcceptInvitationResult =
  | { ok: true; slug: string }
  | { ok: false; reason: "closed" | "suspended" | "email" | "member" };

type InvitationRow = {
  tenant_id: string;
  id: string;
  email: string;
  role: string;
  group_ids: string[] | null;
  slug: string;
  name: string;
  status: string;
  expires_at: Date;
};

export async function membershipStatus(
  tx: TransactionSql,
  email: string,
): Promise<string | null> {
  const rows = await tx<{ status: string | null }[]>`
    select app.membership_status_for_email(${email}) as status
  `;
  return rows[0]?.status ?? null;
}

export async function listInviteGroups(
  tx: TransactionSql,
): Promise<{ id: string; name: unknown }[]> {
  return tx<{ id: string; name: unknown }[]>`
    select id, name
    from tenant.groups
    where archived_at is null
    order by sort_order, name->>'en'
  `;
}

export async function listOpenInvitations(tx: TransactionSql): Promise<OpenInvitation[]> {
  const rows = await tx<
    { id: string; email: string; role: string; expires_at: Date; expired: boolean }[]
  >`
    select id, email, role, expires_at, expires_at <= now() as expired
    from tenant.invitations
    where accepted_at is null
      and revoked_at is null
    order by created_at desc
  `;
  return rows.flatMap((row) => {
    const role = parseRole(row.role);
    if (!role) return [];
    return [
      {
        id: row.id,
        email: row.email,
        role,
        expiresAt: row.expires_at,
        expired: row.expired,
      },
    ];
  });
}

/** Revokes any still-open invite for this email, then stores a new hashed token. */
export async function createInvitation(
  tx: TransactionSql,
  input: {
    email: string;
    role: ParishRole;
    groupIds: string[];
    tokenHash: string;
    expiresAt: Date;
    invitedBy: string;
  },
): Promise<{ id: string }> {
  const replaced = await tx<{ id: string }[]>`
    update tenant.invitations
    set revoked_at = now()
    where lower(email) = ${input.email}
      and accepted_at is null
      and revoked_at is null
    returning id
  `;
  for (const row of replaced) {
    await writeAudit(tx, {
      action: "invitation.revoked",
      id: row.id,
      metadata: { replaced: true },
    });
  }

  const inserted = await tx<{ id: string }[]>`
    insert into tenant.invitations (
      email, role, group_ids, token_hash, expires_at, invited_by
    )
    values (
      ${input.email},
      ${input.role},
      ${input.groupIds}::uuid[],
      ${input.tokenHash},
      ${input.expiresAt},
      ${input.invitedBy}
    )
    returning id
  `;
  const id = inserted[0].id;
  await writeAudit(tx, {
    action: "invitation.created",
    id,
    metadata: { email: input.email, role: input.role },
  });
  return { id };
}

export async function revokeInvitation(tx: TransactionSql, id: string): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    update tenant.invitations
    set revoked_at = now()
    where id = ${id}::uuid
      and accepted_at is null
      and revoked_at is null
    returning id
  `;
  if (!rows[0]) return false;
  await writeAudit(tx, { action: "invitation.revoked", id, metadata: {} });
  return true;
}

export async function revokeInvitationByHash(
  tx: TransactionSql,
  tokenHash: string,
): Promise<void> {
  const rows = await tx<{ id: string }[]>`
    update tenant.invitations
    set revoked_at = now()
    where token_hash = ${tokenHash}
      and accepted_at is null
      and revoked_at is null
    returning id
  `;
  if (!rows[0]) return;
  await writeAudit(tx, {
    action: "invitation.revoked",
    id: rows[0].id,
    metadata: { reason: "email_failed" },
  });
}

/**
 * Looks up a token on the privileged connection. The hash is not reversible,
 * and this does not mark the invitation used.
 */
export async function findInvitation(sql: Sql, tokenHash: string): Promise<FoundInvitation> {
  const rows = await sql<InvitationRow[]>`
    select
      i.tenant_id,
      i.id,
      i.email,
      i.role,
      i.group_ids,
      i.expires_at,
      t.slug,
      t.name,
      t.status
    from tenant.invitations as i
    join public.tenants as t on t.id = i.tenant_id
    where i.token_hash = ${tokenHash}
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
  `;
  return describe(rows[0]);
}

export async function profileExists(sql: Sql, email: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    select id from public.profiles where lower(email) = ${email} limit 1
  `;
  return rows.length > 0;
}

/**
 * Claims the token and creates the membership. Rolls back unless every step
 * succeeds, so a failed accept leaves the link usable.
 */
export async function acceptInvitation(
  sql: Sql,
  input: {
    tokenHash: string;
    userId: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    locale: "en" | "es";
  },
): Promise<AcceptInvitationResult> {
  try {
    return await sql.begin(async (tx) => {
      const rows = await tx<InvitationRow[]>`
        select
          i.tenant_id,
          i.id,
          i.email,
          i.role,
          i.group_ids,
          i.expires_at,
          t.slug,
          t.name,
          t.status
        from tenant.invitations as i
        join public.tenants as t on t.id = i.tenant_id
        where i.token_hash = ${input.tokenHash}
          and i.accepted_at is null
          and i.revoked_at is null
          and i.expires_at > now()
        for update of i
      `;
      const invitation = rows[0];
      const described = describe(invitation);
      if (described.state !== "open" || !invitation) {
        return described.state === "suspended"
          ? { ok: false, reason: "suspended" }
          : { ok: false, reason: "closed" };
      }
      if (invitation.email.toLowerCase() !== input.email) {
        return { ok: false, reason: "email" };
      }

      const members = await tx<{ status: string }[]>`
        select status
        from tenant.memberships
        where tenant_id = ${invitation.tenant_id}
          and user_id = ${input.userId}
      `;
      if (members[0]) return { ok: false, reason: "member" };

      const profiles = await tx<{ id: string }[]>`
        select id from public.profiles where lower(email) = ${input.email} limit 1
      `;
      if (profiles[0] && profiles[0].id !== input.userId) {
        return { ok: false, reason: "email" };
      }

      await tx`
        insert into public.profiles (id, email, first_name, last_name, locale)
        values (
          ${input.userId},
          ${input.email},
          ${input.firstName ?? ""},
          ${input.lastName ?? ""},
          ${input.locale}
        )
        on conflict (id) do update set email = excluded.email
      `;

      const membership = await tx<{ id: string }[]>`
        insert into tenant.memberships (tenant_id, user_id, role, status)
        values (${invitation.tenant_id}, ${input.userId}, ${invitation.role}, 'active')
        returning id
      `;
      const groupIds = invitation.group_ids ?? [];
      if (groupIds.length > 0) {
        await tx`
          insert into tenant.group_assignments (tenant_id, membership_id, group_id)
          select ${invitation.tenant_id}, ${membership[0].id}, group_id
          from unnest(${groupIds}::uuid[]) as group_id
        `;
      }

      const claimed = await tx<{ id: string }[]>`
        update tenant.invitations
        set accepted_at = now()
        where tenant_id = ${invitation.tenant_id}
          and id = ${invitation.id}
          and accepted_at is null
        returning id
      `;
      if (!claimed[0]) return { ok: false, reason: "closed" };

      await tx`
        insert into public.audit_events (
          tenant_id, actor_user_id, action, entity, entity_id, metadata
        )
        values (
          ${invitation.tenant_id},
          ${input.userId},
          'invitation.accepted',
          'invitation',
          ${invitation.id},
          ${tx.json({ email: input.email, role: invitation.role })}
        )
      `;
      return { ok: true, slug: invitation.slug };
    });
  } catch (error) {
    if (postgresCode(error) === "23505") return { ok: false, reason: "member" };
    throw error;
  }
}

function describe(row: InvitationRow | undefined): FoundInvitation {
  if (!row) return { state: "closed" };
  const role = parseRole(row.role);
  if (!role || row.status === "archived") return { state: "closed" };
  if (row.status === "suspended") return { state: "suspended", parishName: row.name };
  if (row.status !== "active") return { state: "closed" };
  return {
    state: "open",
    email: row.email,
    role,
    parishName: row.name,
    parishSlug: row.slug,
    expiresAt: row.expires_at,
  };
}

async function writeAudit(
  tx: TransactionSql,
  input: { action: string; id: string; metadata: Record<string, string | boolean> },
): Promise<void> {
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values (
      ${input.action},
      'invitation',
      ${input.id},
      ${tx.json(input.metadata)}
    )
  `;
}

function postgresCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}
