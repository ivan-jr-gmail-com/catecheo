import type { Sql, TransactionSql } from "postgres";

export type PlatformParish = {
  id: string;
  slug: string;
  name: string;
  status: "active" | "suspended";
  timezone: string;
  defaultLocale: "en" | "es";
  staffCount: number;
  adminCount: number;
  pendingAdminEmail: string | null;
};

export type AuditRow = {
  action: string;
  entity: string;
  createdAt: Date;
  slug: string | null;
  actorEmail: string | null;
};

type ParishInsert = {
  name: string;
  slug: string;
  timezone: string;
  locale: "en" | "es";
  actorId: string;
  adminEmail: string;
  tokenHash: string;
  expiresAt: Date;
};

export async function listPlatformParishes(sql: Sql): Promise<PlatformParish[]> {
  const rows = await sql<
    {
      id: string;
      slug: string;
      name: string;
      status: string;
      timezone: string;
      default_locale: string;
      staff_count: number;
      admin_count: number;
      pending_admin_email: string | null;
    }[]
  >`
    select
      t.id,
      t.slug,
      t.name,
      t.status,
      t.timezone,
      t.default_locale,
      (
        select count(*)::int
        from tenant.memberships as m
        where m.tenant_id = t.id
          and m.status = 'active'
      ) as staff_count,
      (
        select count(*)::int
        from tenant.memberships as m
        where m.tenant_id = t.id
          and m.status = 'active'
          and m.role = 'parish_admin'
      ) as admin_count,
      (
        select i.email
        from tenant.invitations as i
        where i.tenant_id = t.id
          and i.role = 'parish_admin'
          and i.accepted_at is null
          and i.revoked_at is null
          and i.expires_at > now()
        order by i.created_at desc
        limit 1
      ) as pending_admin_email
    from public.tenants as t
    where t.status in ('active', 'suspended')
    order by t.name
  `;
  return rows.flatMap((row) => {
    if (row.status !== "active" && row.status !== "suspended") return [];
    if (row.default_locale !== "en" && row.default_locale !== "es") return [];
    return [
      {
        id: row.id,
        slug: row.slug,
        name: row.name,
        status: row.status,
        timezone: row.timezone,
        defaultLocale: row.default_locale,
        staffCount: row.staff_count,
        adminCount: row.admin_count,
        pendingAdminEmail: row.pending_admin_email,
      },
    ];
  });
}

/** Creates the parish, its settings, and the first parish-admin invitation. */
export async function createPlatformParish(sql: Sql, input: ParishInsert): Promise<{ id: string }> {
  return sql.begin(async (tx) => {
    const inserted = await tx<{ id: string }[]>`
      insert into public.tenants (slug, name, status, default_locale, timezone, plan)
      values (
        ${input.slug},
        ${input.name},
        'active',
        ${input.locale},
        ${input.timezone},
        'placeholder'
      )
      returning id
    `;
    const id = inserted[0].id;
    await tx`
      insert into tenant.parish_settings (tenant_id, display_name)
      values (${id}, ${tx.json({ en: input.name, es: input.name })})
    `;
    const invitation = await tx<{ id: string }[]>`
      insert into tenant.invitations (
        tenant_id, email, role, group_ids, token_hash, expires_at, invited_by
      )
      values (
        ${id},
        ${input.adminEmail},
        'parish_admin',
        '{}'::uuid[],
        ${input.tokenHash},
        ${input.expiresAt},
        ${input.actorId}
      )
      returning id
    `;
    await writePlatformAudit(tx, {
      tenantId: id,
      actorId: input.actorId,
      action: "parish.created",
      entityId: id,
      metadata: { slug: input.slug },
    });
    await writePlatformAudit(tx, {
      tenantId: id,
      actorId: input.actorId,
      action: "invitation.created",
      entityId: invitation[0].id,
      metadata: { email: input.adminEmail, role: "parish_admin" },
    });
    return { id };
  });
}

export async function setPlatformParishStatus(
  sql: Sql,
  input: { id: string; status: "active" | "suspended"; actorId: string },
): Promise<boolean> {
  return sql.begin(async (tx) => {
    const rows = await tx<{ id: string }[]>`
      update public.tenants
      set status = ${input.status}
      where id = ${input.id}::uuid
        and status in ('active', 'suspended')
        and status <> ${input.status}
      returning id
    `;
    if (!rows[0]) return false;
    await writePlatformAudit(tx, {
      tenantId: input.id,
      actorId: input.actorId,
      action: input.status === "suspended" ? "parish.suspended" : "parish.reactivated",
      entityId: input.id,
      metadata: {},
    });
    return true;
  });
}

/** Sends a parish-admin invitation for a parish that does not have one yet. */
export async function invitePlatformAdmin(
  sql: Sql,
  input: {
    tenantId: string;
    email: string;
    actorId: string;
    tokenHash: string;
    expiresAt: Date;
  },
): Promise<boolean> {
  return sql.begin(async (tx) => {
    const parish = await tx<{ id: string }[]>`
      select id from public.tenants
      where id = ${input.tenantId}::uuid
        and status in ('active', 'suspended')
    `;
    if (!parish[0]) return false;
    const admins = await tx<{ id: string }[]>`
      select id from tenant.memberships
      where tenant_id = ${input.tenantId}
        and role = 'parish_admin'
        and status = 'active'
    `;
    if (admins[0]) return false;
    const replaced = await tx<{ id: string }[]>`
      update tenant.invitations
      set revoked_at = now()
      where tenant_id = ${input.tenantId}
        and lower(email) = ${input.email}
        and accepted_at is null
        and revoked_at is null
      returning id
    `;
    for (const row of replaced) {
      await writePlatformAudit(tx, {
        tenantId: input.tenantId,
        actorId: input.actorId,
        action: "invitation.revoked",
        entityId: row.id,
        metadata: { replaced: true },
      });
    }
    const invitation = await tx<{ id: string }[]>`
      insert into tenant.invitations (
        tenant_id, email, role, group_ids, token_hash, expires_at, invited_by
      )
      values (
        ${input.tenantId},
        ${input.email},
        'parish_admin',
        '{}'::uuid[],
        ${input.tokenHash},
        ${input.expiresAt},
        ${input.actorId}
      )
      returning id
    `;
    await writePlatformAudit(tx, {
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: "invitation.created",
      entityId: invitation[0].id,
      metadata: { email: input.email, role: "parish_admin" },
    });
    return true;
  });
}

export async function revokePlatformInvitation(sql: Sql, tokenHash: string, actorId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const rows = await tx<{ id: string; tenant_id: string }[]>`
      update tenant.invitations
      set revoked_at = now()
      where token_hash = ${tokenHash}
        and accepted_at is null
        and revoked_at is null
      returning id, tenant_id
    `;
    if (!rows[0]) return;
    await writePlatformAudit(tx, {
      tenantId: rows[0].tenant_id,
      actorId,
      action: "invitation.revoked",
      entityId: rows[0].id,
      metadata: { reason: "email_failed" },
    });
  });
}

export async function listPlatformAudit(sql: Sql): Promise<AuditRow[]> {
  const rows = await sql<
    {
      action: string;
      entity: string;
      created_at: Date;
      slug: string | null;
      actor_email: string | null;
    }[]
  >`
    select
      a.action,
      a.entity,
      a.created_at,
      t.slug,
      p.email as actor_email
    from public.audit_events as a
    left join public.tenants as t on t.id = a.tenant_id
    left join public.profiles as p on p.id = a.actor_user_id
    order by a.created_at desc
    limit 40
  `;
  return rows.map((row) => ({
    action: row.action,
    entity: row.entity,
    createdAt: row.created_at,
    slug: row.slug,
    actorEmail: row.actor_email,
  }));
}

export async function parishNameForInvite(
  sql: Sql,
  tenantId: string,
): Promise<{ name: string; slug: string } | null> {
  const rows = await sql<{ name: string; slug: string }[]>`
    select name, slug from public.tenants
    where id = ${tenantId}::uuid
      and status in ('active', 'suspended')
  `;
  return rows[0] ?? null;
}

async function writePlatformAudit(
  tx: TransactionSql,
  input: {
    tenantId: string | null;
    actorId: string;
    action: string;
    entityId: string;
    metadata: Record<string, string | boolean>;
  },
): Promise<void> {
  await tx`
    insert into public.audit_events (
      tenant_id, actor_user_id, action, entity, entity_id, metadata
    )
    values (
      ${input.tenantId},
      ${input.actorId},
      ${input.action},
      ${input.action.startsWith("invitation.") ? "invitation" : "tenant"},
      ${input.entityId},
      ${tx.json(input.metadata)}
    )
  `;
}
