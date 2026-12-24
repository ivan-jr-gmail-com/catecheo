import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import postgres, { type Sql } from "postgres";

import { hashInvitationToken, newInvitationToken } from "./invitation.ts";
import { createPlatformParish, listPlatformParishes, setPlatformParishStatus } from "./platform-store.ts";
import {
  acceptInvitation,
  createInvitation,
  findInvitation,
  membershipStatus,
} from "./invitation-store.ts";
import {
  createCycle,
  createGroup,
  listCycles,
  listGroups,
  listParishStaff,
  setCurrentCycle,
} from "./parish-store.ts";
import {
  addParticipant,
  enrollParticipant,
  findParticipant,
  saveParticipantPhotoPath,
  searchParticipants,
  updateEnrollment,
  updateParticipant,
} from "./participant-store.ts";
import {
  readPastoralRecord,
  readSacramentRecord,
  savePastoralRecord,
  saveSacramentRecord,
} from "./participant-record-store.ts";
import { listDocuments, saveDocument } from "./participant-document-store.ts";
import { emptyPastoral } from "./participant-record.ts";
import { withPublicTenant, withTenant, withUser } from "./tenant-session.ts";

loadEnvFile(".env.local");

const appUrl = process.env.DATABASE_URL;
const ownerUrl = process.env.DATABASE_MIGRATION_URL;

if (!appUrl || !ownerUrl) {
  throw new Error("DATABASE_URL and DATABASE_MIGRATION_URL are required");
}

const app = postgres(appUrl, { prepare: false, max: 1 });
const owner = postgres(ownerUrl, { prepare: false, max: 1 });

test.after(async () => {
  await app.end();
  await owner.end();
});

test("every tenant table has tenant_id, forced RLS, and the isolation policy", async () => {
  const problems = await owner<{ table_name: string; problem: string }[]>`
    select c.relname as table_name,
      case
        when not exists (
          select 1
          from pg_attribute as attribute
          where attribute.attrelid = c.oid
            and attribute.attname = 'tenant_id'
            and not attribute.attisdropped
        ) then 'missing tenant_id'
        when not c.relrowsecurity then 'row level security is off'
        when not c.relforcerowsecurity then 'row level security is not forced'
        when not exists (
          select 1
          from pg_policy as policy
          where policy.polrelid = c.oid
            and policy.polname = 'tenant_isolation'
        ) then 'missing tenant_isolation policy'
        else 'ok'
      end as problem
    from pg_class as c
    join pg_namespace as namespace on namespace.oid = c.relnamespace
    where namespace.nspname = 'tenant'
      and c.relkind = 'r'
      and (
        not exists (
          select 1
          from pg_attribute as attribute
          where attribute.attrelid = c.oid
            and attribute.attname = 'tenant_id'
            and not attribute.attisdropped
        )
        or not c.relrowsecurity
        or not c.relforcerowsecurity
        or not exists (
          select 1
          from pg_policy as policy
          where policy.polrelid = c.oid
            and policy.polname = 'tenant_isolation'
        )
      )
  `;
  assert.equal(problems.length, 0);
});

test("the runtime login cannot read tables outside the wrapper", async () => {
  await assert.rejects(app`select id from public.tenants`);
  await assert.rejects(app`select tenant_id from tenant.groups`);
  await assert.rejects(app`select id from tenant.participants`);
  await assert.rejects(app`select id from tenant.enrollments`);
  await assert.rejects(app`select participant_id from tenant.participant_sacraments`);
  await assert.rejects(app`select participant_id from tenant.participant_pastoral`);
  await assert.rejects(app`select id from tenant.documents`);
  await assert.rejects(app`select id from public.audit_events`);
  await assert.rejects(app`select user_id from public.platform_admins`);
  const notAdmin = await app<{ ok: boolean }[]>`select app.am_platform_admin() as ok`;
  assert.equal(notAdmin[0]?.ok, false);
  await assert.rejects(
    app`select app.membership_status_for_email('ada@parish.test')`,
  );
  const found = await app<{ slug: string }[]>`
    select slug from app.lookup_parish('demo-a')
  `;
  assert.equal(found[0]?.slug, "demo-a");
  const missing = await app`select slug from app.lookup_parish('not-a-parish')`;
  assert.equal(missing.length, 0);
});

test("parish A cannot read, change, or reference parish B", async () => {
  const parishes = await owner<{ id: string; slug: string }[]>`
    select id, slug from public.tenants where slug in ('demo-a', 'demo-b') order by slug
  `;
  const parishA = parishes.find((parish) => parish.slug === "demo-a");
  const parishB = parishes.find((parish) => parish.slug === "demo-b");
  assert.ok(parishA && parishB);
  const sessionA = {
    tenantId: parishA.id,
    userId: "",
    role: "parish_admin",
  };

  const profileId = crypto.randomUUID();
  const email = `isolation-${profileId}@catecheo.test`;
  await insertProfile(owner, profileId, email);

  try {
    const groupB = await withTenant(
      app,
      { tenantId: parishB.id, userId: profileId, role: "parish_admin" },
      async (tx) => {
        const rows = await tx<{ id: string }[]>`
          insert into tenant.groups (name, language)
          values (${tx.json({ en: "Isolation B" })}, 'en')
          returning id
        `;
        return rows[0].id;
      },
    );

    const membershipA = await withTenant(
      app,
      { tenantId: parishA.id, userId: profileId, role: "parish_admin" },
      async (tx) => {
        const rows = await tx<{ id: string }[]>`
          insert into tenant.memberships (user_id, role)
          values (${profileId}, 'parish_admin')
          returning id
        `;
        const membershipId = rows[0].id;
        const groupRows = await tx<{ id: string }[]>`
          insert into tenant.groups (name, language)
          values (${tx.json({ en: "Isolation A" })}, 'en')
          returning id
        `;
        await tx`
          insert into tenant.group_assignments (membership_id, group_id)
          values (${membershipId}, ${groupRows[0].id})
        `;
        await tx`
          insert into tenant.invitations (email, role, group_ids, token_hash, expires_at, invited_by)
          values (
            ${email},
            'catechist',
            ${[groupRows[0].id]}::uuid[],
            ${`hash-${profileId}`},
            now() + interval '1 day',
            ${profileId}
          )
        `;
        await tx`
          insert into public.audit_events (action, entity, entity_id, tenant_id)
          values ('isolation.test', 'groups', ${groupRows[0].id}, ${parishB.id})
        `;
        return membershipId;
      },
    );

    await withTenant(
      app,
      { tenantId: parishA.id, userId: profileId, role: "parish_admin" },
      async (tx) => {
        const groups = await tx`select id from tenant.groups where id = ${groupB}`;
        assert.equal(groups.length, 0);
        const renamed = await tx`
          update tenant.groups set color = 'nope' where id = ${groupB}
        `;
        assert.equal(renamed.count, 0);
        const removed = await tx`delete from tenant.groups where id = ${groupB}`;
        assert.equal(removed.count, 0);

        const settings = await tx`
          select tenant_id from tenant.parish_settings where tenant_id = ${parishB.id}
        `;
        assert.equal(settings.length, 0);
        const settingsChanged = await tx`
          update tenant.parish_settings
          set website = 'https://example.invalid'
          where tenant_id = ${parishB.id}
        `;
        assert.equal(settingsChanged.count, 0);

      },
    );

    await assert.rejects(
      withTenant(app, { ...sessionA, userId: profileId }, (tx) => tx`
        select id from public.audit_events
      `),
    );

    await assert.rejects(
      withTenant(app, { ...sessionA, userId: profileId }, (tx) => tx`
        insert into tenant.groups (tenant_id, name, language)
        values (${parishB.id}, ${tx.json({ en: "Nope" })}, 'en')
      `),
    );
    await assert.rejects(
      withTenant(app, { ...sessionA, userId: profileId }, (tx) => tx`
        insert into tenant.group_assignments (membership_id, group_id)
        values (${membershipA}, ${groupB})
      `),
    );
    await assert.rejects(
      withTenant(app, { ...sessionA, userId: profileId }, (tx) => tx`
        insert into tenant.invitations (
          email, role, group_ids, token_hash, expires_at, invited_by
        )
        values (
          ${email},
          'catechist',
          ${[groupB]}::uuid[],
          ${`hash-cross-${profileId}`},
          now() + interval '1 day',
          ${profileId}
        )
      `),
    );

    await assert.rejects(
      withPublicTenant(app, parishA.id, (tx) => tx`
        select tenant_id from tenant.groups
      `),
    );

    const stamped = await owner<{ tenant_id: string }[]>`
      select tenant_id from public.audit_events where action = 'isolation.test'
    `;
    assert.equal(stamped.length, 1);
    assert.equal(stamped[0].tenant_id, parishA.id);

    const stillThere = await owner<{ id: string }[]>`
      select id from tenant.groups where id = ${groupB}
    `;
    assert.equal(stillThere.length, 1);
  } finally {
    await owner`delete from public.audit_events where action = 'isolation.test'`;
    await owner`
      delete from tenant.group_assignments
      where membership_id in (
        select id from tenant.memberships where user_id = ${profileId}
      )
    `;
    await owner`delete from tenant.invitations where invited_by = ${profileId}`;
    await owner`delete from tenant.memberships where user_id = ${profileId}`;
    await owner`
      delete from tenant.group_assignments
      where group_id in (
        select id from tenant.groups
        where name->>'en' in ('Isolation A', 'Isolation B')
          or (
            jsonb_typeof(name) = 'string'
            and (name #>> '{}')::jsonb->>'en' in ('Isolation A', 'Isolation B')
          )
      )
    `;
    await owner`
      delete from tenant.groups
      where name->>'en' in ('Isolation A', 'Isolation B')
        or (
          jsonb_typeof(name) = 'string'
          and (name #>> '{}')::jsonb->>'en' in ('Isolation A', 'Isolation B')
        )
    `;
    await owner`delete from public.profiles where id = ${profileId}`;
    await owner`delete from auth.users where id = ${profileId}`.catch(() => undefined);
  }
});

test("an invitation is one-time, hashed, and limited to its parish", async () => {
  const parishes = await owner<{ id: string; slug: string }[]>`
    select id, slug from public.tenants where slug in ('demo-a', 'demo-b') order by slug
  `;
  const parishA = parishes.find((parish) => parish.slug === "demo-a");
  const parishB = parishes.find((parish) => parish.slug === "demo-b");
  assert.ok(parishA && parishB);

  const adminId = crypto.randomUUID();
  const inviteeId = crypto.randomUUID();
  const adminEmail = `invite-admin-${adminId}@catecheo.test`;
  const inviteeEmail = `invitee-${inviteeId}@catecheo.test`;
  const token = newInvitationToken();
  const tokenHash = hashInvitationToken(token);
  const replacedToken = newInvitationToken();
  const replacedHash = hashInvitationToken(replacedToken);
  assert.ok(tokenHash && replacedHash);

  await insertProfile(owner, adminId, adminEmail);
  await insertProfile(owner, inviteeId, inviteeEmail);

  const session = { tenantId: parishA.id, userId: adminId, role: "parish_admin" };
  try {
    const privileges = await owner<{
      public_role: boolean;
      app_role: boolean;
      tenant_role: boolean;
      visitor_role: boolean;
    }[]>`
      select
        has_function_privilege('public', 'app.membership_status_for_email(text)', 'execute') as public_role,
        has_function_privilege('catecheo_app', 'app.membership_status_for_email(text)', 'execute') as app_role,
        has_function_privilege('app_tenant', 'app.membership_status_for_email(text)', 'execute') as tenant_role,
        has_function_privilege('app_public', 'app.membership_status_for_email(text)', 'execute') as visitor_role
    `;
    assert.equal(privileges[0].public_role, false);
    assert.equal(privileges[0].app_role, false);
    assert.equal(privileges[0].tenant_role, true);
    assert.equal(privileges[0].visitor_role, false);

    const groupId = await withTenant(app, session, async (tx) => {
      const rows = await tx<{ id: string }[]>`
        insert into tenant.groups (name, language)
        values (${tx.json({ en: "Invitation group", es: "Grupo de invitación" })}, 'en')
        returning id
      `;
      return rows[0].id;
    });

    await withTenant(app, session, (tx) =>
      createInvitation(tx, {
        email: inviteeEmail,
        role: "catechist",
        groupIds: [groupId],
        tokenHash: replacedHash,
        expiresAt: new Date(Date.now() + 86_400_000),
        invitedBy: adminId,
      }),
    );
    await withTenant(app, session, (tx) =>
      createInvitation(tx, {
        email: inviteeEmail,
        role: "catechist",
        groupIds: [groupId],
        tokenHash,
        expiresAt: new Date(Date.now() + 86_400_000),
        invitedBy: adminId,
      }),
    );

    assert.equal((await findInvitation(owner, replacedHash)).state, "closed");
    const open = await findInvitation(owner, tokenHash);
    assert.equal(open.state, "open");
    if (open.state === "open") assert.equal(open.email, inviteeEmail);

    const accepted = await acceptInvitation(owner, {
      tokenHash,
      userId: inviteeId,
      email: inviteeEmail,
      firstName: "Invited",
      lastName: "Person",
      locale: "es",
    });
    assert.equal(accepted.ok, true);
    assert.equal((await findInvitation(owner, tokenHash)).state, "closed");
    const again = await acceptInvitation(owner, {
      tokenHash,
      userId: inviteeId,
      email: inviteeEmail,
      firstName: null,
      lastName: null,
      locale: "en",
    });
    assert.deepEqual(again, { ok: false, reason: "closed" });

    const membership = await owner<{ role: string; group_id: string }[]>`
      select m.role, a.group_id
      from tenant.memberships as m
      join tenant.group_assignments as a
        on a.tenant_id = m.tenant_id and a.membership_id = m.id
      where m.user_id = ${inviteeId}
        and m.tenant_id = ${parishA.id}
    `;
    assert.equal(membership.length, 1);
    assert.equal(membership[0].role, "catechist");
    assert.equal(membership[0].group_id, groupId);

    const inParish = await withTenant(app, session, (tx) => membershipStatus(tx, inviteeEmail));
    const otherParish = await withTenant(
      app,
      { tenantId: parishB.id, userId: adminId, role: "parish_admin" },
      (tx) => membershipStatus(tx, inviteeEmail),
    );
    assert.equal(inParish, "active");
    assert.equal(otherParish, null);

    const audit = await owner<{ action: string; tenant_id: string }[]>`
      select action, tenant_id
      from public.audit_events
      where actor_user_id in (${adminId}, ${inviteeId})
      order by action
    `;
    assert.deepEqual(
      audit.map((row) => row.action).sort(),
      ["invitation.accepted", "invitation.created", "invitation.created", "invitation.revoked"],
    );
    assert.equal(audit.every((row) => row.tenant_id === parishA.id), true);
  } finally {
    await owner`
      delete from public.audit_events
      where actor_user_id in (${adminId}, ${inviteeId})
    `;
    await owner`
      delete from tenant.group_assignments
      where membership_id in (
        select id from tenant.memberships where user_id in (${adminId}, ${inviteeId})
      )
    `;
    await owner`delete from tenant.invitations where invited_by in (${adminId}, ${inviteeId})`;
    await owner`delete from tenant.memberships where user_id in (${adminId}, ${inviteeId})`;
    await owner`
      delete from tenant.group_assignments
      where group_id in (
        select id from tenant.groups
        where name->>'en' = 'Invitation group'
          or (
            jsonb_typeof(name) = 'string'
            and (name #>> '{}')::jsonb->>'en' = 'Invitation group'
          )
      )
    `;
    await owner`
      delete from tenant.groups
      where name->>'en' = 'Invitation group'
        or (
          jsonb_typeof(name) = 'string'
          and (name #>> '{}')::jsonb->>'en' = 'Invitation group'
        )
    `;
    await owner`delete from public.profiles where id in (${adminId}, ${inviteeId})`;
    await owner`delete from auth.users where id in (${adminId}, ${inviteeId})`.catch(() => undefined);
  }
});

test("a platform admin can create and suspend a parish without opening its records", async () => {
  const actorId = crypto.randomUUID();
  const slug = `plat-${actorId.slice(0, 8)}`;
  const email = `platform-${actorId}@catecheo.test`;
  await insertProfile(owner, actorId, email);
  await owner`insert into public.platform_admins (user_id) values (${actorId})`;
  let parishId = "";
  try {
    const allowed = await withUser(app, actorId, async (tx) => {
      const rows = await tx<{ ok: boolean }[]>`select app.am_platform_admin() as ok`;
      return rows[0]?.ok;
    });
    const denied = await withUser(app, crypto.randomUUID(), async (tx) => {
      const rows = await tx<{ ok: boolean }[]>`select app.am_platform_admin() as ok`;
      return rows[0]?.ok;
    });
    assert.equal(allowed, true);
    assert.equal(denied, false);

    const privileges = await owner<{ app_role: boolean; tenant_role: boolean; public_role: boolean }[]>`
      select
        has_function_privilege('catecheo_app', 'app.am_platform_admin()', 'execute') as app_role,
        has_function_privilege('app_tenant', 'app.am_platform_admin()', 'execute') as tenant_role,
        has_function_privilege('public', 'app.am_platform_admin()', 'execute') as public_role
    `;
    assert.equal(privileges[0].app_role, true);
    assert.equal(privileges[0].tenant_role, false);
    assert.equal(privileges[0].public_role, false);

    const tokenHash = hashInvitationToken(newInvitationToken());
    assert.ok(tokenHash);
    const created = await createPlatformParish(owner, {
      name: "Platform Check",
      slug,
      timezone: "America/Chicago",
      locale: "en",
      actorId,
      adminEmail: email,
      tokenHash,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    parishId = created.id;

    const listed = await listPlatformParishes(owner);
    const row = listed.find((parish) => parish.id === parishId);
    assert.equal(row?.staffCount, 0);
    assert.equal(row?.adminCount, 0);
    assert.equal(row?.pendingAdminEmail, email);

    const found = await app<{ status: string }[]>`select status from app.lookup_parish(${slug})`;
    assert.equal(found[0]?.status, "active");
    assert.equal(await setPlatformParishStatus(owner, { id: parishId, status: "suspended", actorId }), true);
    const suspended = await app<{ status: string }[]>`select status from app.lookup_parish(${slug})`;
    assert.equal(suspended[0]?.status, "suspended");
    await assert.rejects(app`update public.tenants set name = 'nope' where id = ${parishId}`);
  } finally {
    if (parishId) {
      await owner`delete from public.audit_events where tenant_id = ${parishId} or entity_id = ${parishId}`;
      await owner`delete from tenant.invitations where tenant_id = ${parishId}`;
      await owner`delete from tenant.parish_settings where tenant_id = ${parishId}`;
      await owner`delete from public.tenants where id = ${parishId}`;
    }
    await owner`delete from public.platform_admins where user_id = ${actorId}`;
    await owner`delete from public.profiles where id = ${actorId}`;
    await owner`delete from auth.users where id = ${actorId}`.catch(() => undefined);
  }
});

test("groups and cycles stay inside the parish that created them", async () => {
  const adminId = crypto.randomUUID();
  const catechistId = crypto.randomUUID();
  const slugA = `ga${adminId.slice(0, 8)}`;
  const slugB = `gb${catechistId.slice(0, 8)}`;
  await insertProfile(owner, adminId, `setup-a-${adminId}@catecheo.test`);
  await insertProfile(owner, catechistId, `setup-c-${catechistId}@catecheo.test`);
  const [parishA] = await owner<{ id: string }[]>`
    insert into public.tenants (slug, name, timezone)
    values (${slugA}, 'Setup A', 'America/Chicago')
    returning id
  `;
  const [parishB] = await owner<{ id: string }[]>`
    insert into public.tenants (slug, name, timezone)
    values (${slugB}, 'Setup B', 'America/Chicago')
    returning id
  `;
  await owner`
    insert into tenant.parish_settings (tenant_id, display_name)
    values (${parishA.id}, ${owner.json({ en: "Setup A", es: "Setup A" })}),
           (${parishB.id}, ${owner.json({ en: "Setup B", es: "Setup B" })})
  `;
  await owner`
    insert into tenant.memberships (tenant_id, user_id, role)
    values (${parishA.id}, ${adminId}, 'parish_admin'),
           (${parishA.id}, ${catechistId}, 'catechist')
  `;
  const admin = { tenantId: parishA.id, userId: adminId, role: "parish_admin" };
  try {
    const privileges = await owner<{ tenant_role: boolean; app_role: boolean; public_role: boolean }[]>`
      select
        has_function_privilege('app_tenant', 'app.parish_staff()', 'execute') as tenant_role,
        has_function_privilege('catecheo_app', 'app.parish_staff()', 'execute') as app_role,
        has_function_privilege('public', 'app.parish_staff()', 'execute') as public_role
    `;
    assert.equal(privileges[0].tenant_role, true);
    assert.equal(privileges[0].app_role, false);
    assert.equal(privileges[0].public_role, false);

    const asAdmin = await withTenant(app, admin, async (tx) => {
      const groupId = await createGroup(tx, {
        nameEn: "English adults",
        nameEs: "Adultos en inglés",
        language: "en",
        membershipIds: [],
      });
      const first = await createCycle(tx, {
        name: "OCIA 2027–2028",
        startDate: "2027-09-01",
        endDate: "2028-05-31",
        threshold: 75,
      });
      const second = await createCycle(tx, {
        name: "OCIA 2028–2029",
        startDate: "2028-09-01",
        endDate: "2029-05-31",
        threshold: 80,
      });
      await setCurrentCycle(tx, second);
      return { groupId, first, second, groups: await listGroups(tx), cycles: await listCycles(tx), people: await listParishStaff(tx) };
    });
    assert.equal(asAdmin.groups.filter((group) => !group.archivedAt).length, 1);
    assert.equal(asAdmin.cycles.filter((cycle) => cycle.isCurrent).length, 1);
    assert.equal(asAdmin.cycles.find((cycle) => cycle.isCurrent)?.id, asAdmin.second);
    assert.equal(asAdmin.people.length, 2);
    assert.equal(Array.isArray(asAdmin.people[0]?.groupIds), true);

    const hidden = await withTenant(
      app,
      { tenantId: parishB.id, userId: adminId, role: "parish_admin" },
      async (tx) => ({
        groups: await listGroups(tx),
        cycles: await listCycles(tx),
        people: await listParishStaff(tx),
      }),
    );
    assert.equal(hidden.groups.length, 0);
    assert.equal(hidden.cycles.length, 0);
    assert.equal(hidden.people.length, 0);

    const catechistView = await withTenant(
      app,
      { tenantId: parishA.id, userId: catechistId, role: "catechist" },
      (tx) => listParishStaff(tx),
    );
    assert.equal(catechistView.length, 0);
    await assert.rejects(app`select id from tenant.cycles where tenant_id = ${parishA.id}`);
  } finally {
    for (const parishId of [parishA.id, parishB.id]) {
      await owner`delete from public.audit_events where tenant_id = ${parishId}`;
      await owner`delete from tenant.group_assignments where tenant_id = ${parishId}`;
      await owner`delete from tenant.groups where tenant_id = ${parishId}`;
      await owner`delete from tenant.cycles where tenant_id = ${parishId}`;
      await owner`delete from tenant.memberships where tenant_id = ${parishId}`;
      await owner`delete from tenant.parish_settings where tenant_id = ${parishId}`;
      await owner`delete from public.tenants where id = ${parishId}`;
    }
    await owner`delete from public.profiles where id in (${adminId}, ${catechistId})`;
    await owner`delete from auth.users where id in (${adminId}, ${catechistId})`.catch(() => undefined);
  }
});

test("a person stays in one parish and each cycle is a separate enrollment", async () => {
  const adminId = crypto.randomUUID();
  const slugA = `pa${adminId.slice(0, 8)}`;
  const slugB = `pb${adminId.slice(0, 8)}`;
  await insertProfile(owner, adminId, `people-${adminId}@catecheo.test`);
  const [parishA] = await owner<{ id: string }[]>`
    insert into public.tenants (slug, name, timezone)
    values (${slugA}, 'People A', 'America/Chicago')
    returning id
  `;
  const [parishB] = await owner<{ id: string }[]>`
    insert into public.tenants (slug, name, timezone)
    values (${slugB}, 'People B', 'America/Chicago')
    returning id
  `;
  await owner`
    insert into tenant.parish_settings (tenant_id, display_name)
    values (${parishA.id}, ${owner.json({ en: "People A", es: "People A" })}),
           (${parishB.id}, ${owner.json({ en: "People B", es: "People B" })})
  `;
  await owner`
    insert into tenant.memberships (tenant_id, user_id, role)
    values (${parishA.id}, ${adminId}, 'parish_admin')
  `;
  const admin = { tenantId: parishA.id, userId: adminId, role: "parish_admin" };
  try {
    const setup = await withTenant(app, admin, async (tx) => {
      const english = await createGroup(tx, {
        nameEn: "English adults",
        nameEs: "Adultos en inglés",
        language: "en",
        membershipIds: [],
      });
      const spanish = await createGroup(tx, {
        nameEn: "Spanish adults",
        nameEs: "Adultos en español",
        language: "es",
        membershipIds: [],
      });
      const first = await createCycle(tx, {
        name: "OCIA 2027–2028",
        startDate: "2027-09-01",
        endDate: "2028-05-31",
        threshold: 75,
      });
      const second = await createCycle(tx, {
        name: "OCIA 2028–2029",
        startDate: "2028-09-01",
        endDate: "2029-05-31",
        threshold: 75,
      });
      return { english, spanish, first, second };
    });
    const person = {
      firstName: "Ana",
      lastName: "López",
      preferredName: "",
      email: "ana@catecheo.test",
      phone: "",
      language: "en" as const,
      birthDate: "1984-03-02",
      status: "active" as const,
      groupIds: "ALL" as const,
    };
    const id = await withTenant(app, admin, (tx) =>
      addParticipant(tx, { ...person, cycleId: setup.first, groupId: setup.english }),
    );
    assert.ok(id);
    const again = await withTenant(app, admin, (tx) =>
      enrollParticipant(tx, {
        participantId: id,
        cycleId: setup.first,
        groupId: setup.spanish,
        status: "active",
        groupIds: "ALL",
      }),
    );
    assert.equal(again, false);
    const returned = await withTenant(app, admin, (tx) =>
      enrollParticipant(tx, {
        participantId: id,
        cycleId: setup.second,
        groupId: setup.spanish,
        status: "active",
        groupIds: "ALL",
      }),
    );
    assert.equal(returned, true);
    const found = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "Ana", pattern: "%Ana%", groupIds: "ALL" }),
    );
    assert.equal(found.length, 1);
    const englishOnly = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "", pattern: null, groupIds: "ALL", language: "en" }),
    );
    const spanishOnly = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "", pattern: null, groupIds: "ALL", language: "es" }),
    );
    assert.equal(englishOnly.length, 1);
    assert.equal(spanishOnly.length, 0);
    assert.equal(found[0]?.enrollments.length, 2);
    assert.deepEqual(
      found[0]?.enrollments.map((enrollment) => enrollment.cycleName).sort(),
      ["OCIA 2027–2028", "OCIA 2028–2029"],
    );
    const ownGroup = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "", pattern: null, groupIds: [setup.english] }),
    );
    assert.equal(ownGroup.length, 1);
    assert.equal(ownGroup[0]?.enrollments.length, 1);
    assert.equal(ownGroup[0]?.enrollments[0]?.groupId, setup.english);
    const blocked = await withTenant(app, admin, (tx) =>
      addParticipant(tx, { ...person, cycleId: setup.first, groupId: setup.spanish, groupIds: [setup.english] }),
    );
    assert.equal(blocked, null);
    const renamed = await withTenant(app, admin, (tx) =>
      updateParticipant(tx, {
        id,
        firstName: "Ana",
        lastName: "López",
        preferredName: "Anita",
        email: "anita@catecheo.test",
        phone: "312-555-0142",
        language: "es",
        birthDate: "1984-03-02",
        groupIds: "ALL",
      }),
    );
    assert.equal(renamed, true);
    const firstEnrollment = found[0]?.enrollments.find((enrollment) => enrollment.groupId === setup.english);
    assert.ok(firstEnrollment);
    const deactivated = await withTenant(app, admin, (tx) =>
      updateEnrollment(tx, {
        enrollmentId: firstEnrollment.id,
        participantId: id,
        groupId: setup.english,
        status: "inactive",
        groupIds: "ALL",
      }),
    );
    assert.equal(deactivated, true);
    const movedOut = await withTenant(app, admin, (tx) =>
      updateEnrollment(tx, {
        enrollmentId: firstEnrollment.id,
        participantId: id,
        groupId: setup.spanish,
        status: "inactive",
        groupIds: [setup.english],
      }),
    );
    assert.equal(movedOut, false);
    const afterEdit = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "Anita", pattern: "%Anita%", groupIds: "ALL" }),
    );
    assert.equal(afterEdit[0]?.preferredName, "Anita");
    assert.equal(afterEdit[0]?.email, "anita@catecheo.test");
    assert.equal(afterEdit[0]?.language, "es");
    const spanishAfterEdit = await withTenant(app, admin, (tx) =>
      searchParticipants(tx, { query: "", pattern: null, groupIds: "ALL", language: "es" }),
    );
    assert.equal(spanishAfterEdit.length, 1);
    assert.equal(
      afterEdit[0]?.enrollments.find((enrollment) => enrollment.id === firstEnrollment.id)?.status,
      "inactive",
    );
    const sacramentsSaved = await withTenant(app, admin, (tx) =>
      saveSacramentRecord(
        tx,
        id,
        {
          isBaptized: true,
          baptismType: "catholic",
          baptismDenomination: "",
          baptismDate: "1984-04-22",
          baptismParish: "St. Example",
          baptismProofStatus: "certificate",
          hasFirstCommunion: true,
          hasConfirmation: false,
        },
        "ALL",
      ),
    );
    assert.equal(sacramentsSaved, true);
    const pastoralSaved = await withTenant(app, admin, (tx) =>
      savePastoralRecord(tx, id, { ...emptyPastoral, maritalStatus: "married", spouseName: "Luis" }, "ALL"),
    );
    assert.equal(pastoralSaved, true);
    const savedRecords = await withTenant(app, admin, async (tx) => ({
      sacraments: await readSacramentRecord(tx, id),
      pastoral: await readPastoralRecord(tx, id),
    }));
    assert.equal(savedRecords.sacraments.baptismParish, "St. Example");
    assert.equal(savedRecords.pastoral.spouseName, "Luis");
    const photoSaved = await withTenant(app, admin, (tx) =>
      saveParticipantPhotoPath(tx, {
        id,
        photoPath: `tenants/${parishA.id}/participants/${id}/photo.jpg`,
        groupIds: "ALL",
      }),
    );
    assert.equal(photoSaved, true);
    const withPhoto = await withTenant(app, admin, (tx) => findParticipant(tx, id, "ALL"));
    assert.equal(withPhoto?.photoPath, `tenants/${parishA.id}/participants/${id}/photo.jpg`);
    const documentId = "11111111-1111-4111-8111-111111111111";
    const documentSaved = await withTenant(app, admin, (tx) =>
      saveDocument(tx, {
        id: documentId,
        participantId: id,
        type: "baptism_cert",
        fileName: "baptism.pdf",
        storagePath: `tenants/${parishA.id}/participants/${id}/documents/${documentId}.pdf`,
        contentType: "application/pdf",
        sizeBytes: 12,
        groupIds: "ALL",
      }),
    );
    assert.equal(documentSaved, documentId);
    const listed = await withTenant(app, admin, (tx) => listDocuments(tx, id, "ALL"));
    assert.equal(listed[0]?.fileName, "baptism.pdf");
    const otherParish = await withTenant(
      app,
      { tenantId: parishB.id, userId: adminId, role: "parish_admin" },
      async (tx) => ({
        people: await searchParticipants(tx, { query: "Anita", pattern: "%Anita%", groupIds: "ALL" }),
        sacraments: await readSacramentRecord(tx, id),
        pastoral: await readPastoralRecord(tx, id),
        sacramentsSaved: await saveSacramentRecord(
          tx,
          id,
          {
            isBaptized: false,
            baptismType: "none",
            baptismDenomination: "",
            baptismDate: "",
            baptismParish: "",
            baptismProofStatus: "none",
            hasFirstCommunion: false,
            hasConfirmation: false,
          },
          "ALL",
        ),
        pastoralSaved: await savePastoralRecord(tx, id, emptyPastoral, "ALL"),
        photoSaved: await saveParticipantPhotoPath(tx, {
          id,
          photoPath: "tenants/other/participants/other/photo.jpg",
          groupIds: "ALL",
        }),
        person: await findParticipant(tx, id, "ALL"),
        documents: await listDocuments(tx, id, "ALL"),
        documentSaved: await saveDocument(tx, {
          id: "22222222-2222-4222-8222-222222222222",
          participantId: id,
          type: "other",
          fileName: "other.pdf",
          storagePath: "tenants/other/participants/other/documents/other.pdf",
          contentType: "application/pdf",
          sizeBytes: 12,
          groupIds: "ALL",
        }),
        renamed: await updateParticipant(tx, {
          id,
          firstName: "Other",
          lastName: "Parish",
          preferredName: "",
          email: "",
          phone: "",
          language: "en",
          birthDate: "",
          groupIds: "ALL",
        }),
      }),
    );
    assert.equal(otherParish.people.length, 0);
    assert.equal(otherParish.renamed, false);
    assert.equal(otherParish.sacraments.baptismParish, "");
    assert.equal(otherParish.sacramentsSaved, false);
    assert.equal(otherParish.pastoral.spouseName, "");
    assert.equal(otherParish.pastoralSaved, false);
    assert.equal(otherParish.photoSaved, false);
    assert.equal(otherParish.person, null);
    assert.equal(otherParish.documents.length, 0);
    assert.equal(otherParish.documentSaved, null);
    const audits = await owner<{ action: string }[]>`
      select action from public.audit_events
      where tenant_id = ${parishA.id}
        and action in (
          'participant.created',
          'participant.updated',
          'participant.sacraments_saved',
          'participant.pastoral_saved',
          'participant.document_saved',
          'enrollment.created',
          'enrollment.updated'
        )
      order by action
    `;
    assert.deepEqual(
      audits.map((row) => row.action),
      [
        "enrollment.created",
        "enrollment.created",
        "enrollment.updated",
        "participant.created",
        "participant.document_saved",
        "participant.pastoral_saved",
        "participant.sacraments_saved",
        "participant.updated",
      ],
    );
  } finally {
    for (const parishId of [parishA.id, parishB.id]) {
      await owner`delete from public.audit_events where tenant_id = ${parishId}`;
      await owner`delete from tenant.documents where tenant_id = ${parishId}`;
      await owner`delete from tenant.participant_sacraments where tenant_id = ${parishId}`;
      await owner`delete from tenant.participant_pastoral where tenant_id = ${parishId}`;
      await owner`delete from tenant.enrollments where tenant_id = ${parishId}`;
      await owner`delete from tenant.participants where tenant_id = ${parishId}`;
      await owner`delete from tenant.group_assignments where tenant_id = ${parishId}`;
      await owner`delete from tenant.groups where tenant_id = ${parishId}`;
      await owner`delete from tenant.cycles where tenant_id = ${parishId}`;
      await owner`delete from tenant.memberships where tenant_id = ${parishId}`;
      await owner`delete from tenant.parish_settings where tenant_id = ${parishId}`;
      await owner`delete from public.tenants where id = ${parishId}`;
    }
    await owner`delete from public.profiles where id = ${adminId}`;
    await owner`delete from auth.users where id = ${adminId}`.catch(() => undefined);
  }
});

async function insertProfile(db: Sql, id: string, email: string): Promise<void> {
  const [constraint] = await db<{ present: boolean }[]>`
    select true as present from pg_constraint where conname = 'profiles_id_fkey'
  `;
  if (constraint) {
    const columns = await db<{ column_name: string; data_type: string }[]>`
      select column_name, data_type
      from information_schema.columns
      where table_schema = 'auth'
        and table_name = 'users'
        and is_nullable = 'NO'
        and column_default is null
      order by ordinal_position
    `;
    const values = new Map<string, string>();
    for (const column of columns) {
      values.set(column.column_name, filler(column.column_name, column.data_type, id, email));
    }
    const names = [...values.keys()];
    await db.unsafe(
      `insert into auth.users (${names.map((name) => `"${name}"`).join(", ")}) values (${names
        .map((_, index) => `$${index + 1}`)
        .join(", ")})`,
      names.map((name) => values.get(name)),
    );
  }
  await db`
    insert into public.profiles (id, email, first_name, last_name, locale)
    values (${id}, ${email}, 'Isolation', 'Test', 'en')
  `;
}

function filler(column: string, dataType: string, id: string, email: string): string {
  if (column === "id") return id;
  if (column === "email") return email;
  if (column === "instance_id") return "00000000-0000-0000-0000-000000000000";
  if (column === "aud" || column === "role") return "authenticated";
  if (dataType === "uuid") return "00000000-0000-0000-0000-000000000000";
  if (dataType.includes("timestamp")) return new Date().toISOString();
  if (dataType === "boolean") return "false";
  if (dataType === "jsonb" || dataType === "json") return "{}";
  return "";
}

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq);
    if (!process.env[key]) process.env[key] = trimmed.slice(eq + 1);
  }
}
