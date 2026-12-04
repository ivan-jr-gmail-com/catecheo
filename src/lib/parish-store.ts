import type { TransactionSql } from "postgres";

import type { ParishRole } from "./tenant.ts";

const ROLES = new Set<ParishRole>(["parish_admin", "coordinator", "catechist"]);

export type ParishSettingsRow = {
  nameEn: string;
  nameEs: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  website: string;
};

export type GroupRow = {
  id: string;
  name: unknown;
  language: "en" | "es";
  archivedAt: Date | null;
};

export type CycleRow = {
  id: string;
  name: string;
  year: number;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  threshold: number;
  archivedAt: Date | null;
};

export type StaffRow = {
  membershipId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: ParishRole;
  status: string;
  groupIds: string[];
};

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function dateOf(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function audit(
  tx: TransactionSql,
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values (${action}, ${entity}, ${entityId}, ${tx.json(metadata)})
  `;
}

export async function readParishSettings(tx: TransactionSql): Promise<ParishSettingsRow> {
  const rows = await tx<
    {
      display_name: unknown;
      contact_email: string | null;
      contact_phone: string | null;
      address: string | null;
      website: string | null;
    }[]
  >`
    select display_name, contact_email, contact_phone, address, website
    from tenant.parish_settings
  `;
  const row = rows[0];
  const name = row?.display_name;
  const record =
    name && typeof name === "object" && !Array.isArray(name)
      ? (name as Record<string, unknown>)
      : {};
  return {
    nameEn: textOf(record.en),
    nameEs: textOf(record.es),
    contactEmail: row?.contact_email ?? "",
    contactPhone: row?.contact_phone ?? "",
    address: row?.address ?? "",
    website: row?.website ?? "",
  };
}

export async function saveParishSettings(
  tx: TransactionSql,
  input: ParishSettingsRow,
): Promise<void> {
  const name = { en: input.nameEn, es: input.nameEs };
  const updated = await tx<{ tenant_id: string }[]>`
    update tenant.parish_settings
    set
      display_name = ${tx.json(name)},
      contact_email = ${input.contactEmail || null},
      contact_phone = ${input.contactPhone || null},
      address = ${input.address || null},
      website = ${input.website || null}
    returning tenant_id
  `;
  if (!updated[0]) return;
  await audit(tx, "settings.updated", "parish_settings", updated[0].tenant_id, {
    name: input.nameEn,
  });
}

export async function listGroups(tx: TransactionSql): Promise<GroupRow[]> {
  const rows = await tx<{ id: string; name: unknown; language: string; archived_at: Date | null }[]>`
    select id, name, language, archived_at
    from tenant.groups
    order by archived_at nulls first, sort_order, name->>'en'
  `;
  return rows.flatMap((row) => {
    if (row.language !== "en" && row.language !== "es") return [];
    return [{ id: row.id, name: row.name, language: row.language, archivedAt: row.archived_at }];
  });
}

export async function createGroup(
  tx: TransactionSql,
  input: { nameEn: string; nameEs: string; language: "en" | "es"; membershipIds: string[] },
): Promise<string> {
  const order = await tx<{ next: number }[]>`
    select coalesce(max(sort_order), 0) + 1 as next
    from tenant.groups
    where archived_at is null
  `;
  const inserted = await tx<{ id: string }[]>`
    insert into tenant.groups (name, language, sort_order)
    values (${tx.json({ en: input.nameEn, es: input.nameEs })}, ${input.language}, ${order[0]?.next ?? 1})
    returning id
  `;
  const id = inserted[0].id;
  if (input.membershipIds.length > 0) {
    await tx`
      insert into tenant.group_assignments (membership_id, group_id)
      select m.id, ${id}
      from tenant.memberships as m
      where m.id in ${tx(input.membershipIds)}
        and m.role in ('coordinator', 'catechist')
        and m.status = 'active'
    `;
  }
  await audit(tx, "group.created", "group", id, {
    name: input.nameEn,
    language: input.language,
  });
  return id;
}

export async function archiveGroup(tx: TransactionSql, id: string): Promise<boolean> {
  const updated = await tx<{ id: string }[]>`
    update tenant.groups
    set archived_at = now()
    where id = ${id}
      and archived_at is null
    returning id
  `;
  if (!updated[0]) return false;
  await audit(tx, "group.archived", "group", id, {});
  return true;
}

export async function listCycles(tx: TransactionSql): Promise<CycleRow[]> {
  const rows = await tx<
    {
      id: string;
      name: string;
      year: number;
      start_date: Date | string;
      end_date: Date | string;
      is_current: boolean;
      at_risk_threshold_percent: number;
      archived_at: Date | null;
    }[]
  >`
    select
      id, name, year, start_date, end_date, is_current,
      at_risk_threshold_percent, archived_at
    from tenant.cycles
    order by archived_at nulls first, start_date desc
  `;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    year: row.year,
    startDate: dateOf(row.start_date),
    endDate: dateOf(row.end_date),
    isCurrent: row.is_current,
    threshold: row.at_risk_threshold_percent,
    archivedAt: row.archived_at,
  }));
}

export async function createCycle(
  tx: TransactionSql,
  input: { name: string; startDate: string; endDate: string; threshold: number },
): Promise<string> {
  const year = Number(input.startDate.slice(0, 4));
  const current = await tx<{ present: boolean }[]>`
    select true as present
    from tenant.cycles
    where is_current and archived_at is null
    limit 1
  `;
  const inserted = await tx<{ id: string }[]>`
    insert into tenant.cycles (
      name, year, start_date, end_date, is_current, at_risk_threshold_percent
    )
    values (
      ${input.name},
      ${year},
      ${input.startDate},
      ${input.endDate},
      ${!current[0]},
      ${input.threshold}
    )
    returning id
  `;
  const id = inserted[0].id;
  await audit(tx, "cycle.created", "cycle", id, { name: input.name, current: !current[0] });
  return id;
}

export async function setCurrentCycle(tx: TransactionSql, id: string): Promise<boolean> {
  const target = await tx<{ id: string }[]>`
    select id from tenant.cycles
    where id = ${id} and archived_at is null
  `;
  if (!target[0]) return false;
  await tx`
    update tenant.cycles
    set is_current = false
    where is_current and id <> ${id}
  `;
  await tx`
    update tenant.cycles
    set is_current = true
    where id = ${id}
  `;
  await audit(tx, "cycle.current", "cycle", id, {});
  return true;
}

export async function archiveCycle(tx: TransactionSql, id: string): Promise<boolean> {
  const updated = await tx<{ id: string }[]>`
    update tenant.cycles
    set archived_at = now(), is_current = false
    where id = ${id} and archived_at is null
    returning id
  `;
  if (!updated[0]) return false;
  await audit(tx, "cycle.archived", "cycle", id, {});
  return true;
}

export async function listParishStaff(tx: TransactionSql): Promise<StaffRow[]> {
  const rows = await tx<
    {
      membership_id: string;
      email: string;
      first_name: string;
      last_name: string;
      role: string;
      status: string;
      group_ids: string[] | null;
    }[]
  >`select membership_id, email, first_name, last_name, role, status, group_ids from app.parish_staff()`;
  return rows.flatMap((row) => {
    if (!ROLES.has(row.role as ParishRole)) return [];
    return [
      {
        membershipId: row.membership_id,
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        role: row.role as ParishRole,
        status: row.status,
        groupIds: row.group_ids ?? [],
      },
    ];
  });
}

export async function saveStaffAssignment(
  tx: TransactionSql,
  input: { membershipId: string; role: "coordinator" | "catechist"; groupIds: string[] },
): Promise<boolean> {
  const updated = await tx<{ id: string }[]>`
    update tenant.memberships
    set role = ${input.role}
    where id = ${input.membershipId}
      and role in ('coordinator', 'catechist')
      and status = 'active'
    returning id
  `;
  if (!updated[0]) return false;
  await tx`
    delete from tenant.group_assignments
    where membership_id = ${input.membershipId}
  `;
  if (input.groupIds.length > 0) {
    await tx`
      insert into tenant.group_assignments (membership_id, group_id)
      select ${input.membershipId}, g.id
      from tenant.groups as g
      where g.id in ${tx(input.groupIds)}
        and g.archived_at is null
    `;
  }
  await audit(tx, "membership.groups_updated", "membership", input.membershipId, {
    role: input.role,
  });
  return true;
}
