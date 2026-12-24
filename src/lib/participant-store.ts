import type { TransactionSql } from "postgres";

import type { EnrollmentStatus } from "./participant.ts";

export type EnrollmentRow = {
  id: string;
  cycleId: string;
  cycleName: string;
  groupId: string;
  groupName: unknown;
  status: EnrollmentStatus;
};

export type ParticipantRow = {
  id: string;
  firstName: string;
  lastName: string;
  preferredName: string;
  email: string;
  phone: string;
  language: "en" | "es";
  birthDate: string;
  photoPath: string;
  updatedAt: string;
  enrollments: EnrollmentRow[];
};

type FlatRow = {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string;
  email: string;
  phone: string;
  preferred_language: "en" | "es";
  date_of_birth: Date | string | null;
  photo_path: string;
  updated_at: Date | string;
  enrollment_id: string;
  cycle_id: string;
  cycle_name: string;
  group_id: string;
  group_name: unknown;
  status: EnrollmentStatus;
};

export async function searchParticipants(
  tx: TransactionSql,
  input: {
    query: string;
    pattern: string | null;
    groupIds: string[] | "ALL";
    language?: "en" | "es" | null;
  },
): Promise<ParticipantRow[]> {
  if (input.groupIds !== "ALL" && input.groupIds.length === 0) return [];
  const groupFilter =
    input.groupIds === "ALL" ? tx`true` : tx`e.group_id = any(${input.groupIds}::uuid[])`;
  const nameFilter = input.pattern
    ? tx`(
        p.first_name ilike ${input.pattern} escape '\\'
        or p.last_name ilike ${input.pattern} escape '\\'
        or p.preferred_name ilike ${input.pattern} escape '\\'
      )`
    : tx`true`;
  const languageFilter = input.language
    ? tx`p.preferred_language = ${input.language}`
    : tx`true`;
  const rows = await tx<FlatRow[]>`
    select
      p.id,
      p.first_name,
      p.last_name,
      p.preferred_name,
      p.email,
      p.phone,
      p.preferred_language,
      p.date_of_birth,
      p.photo_path,
      p.updated_at,
      e.id as enrollment_id,
      e.cycle_id,
      c.name as cycle_name,
      e.group_id,
      g.name as group_name,
      e.status
    from tenant.participants as p
    join tenant.enrollments as e
      on e.tenant_id = p.tenant_id and e.participant_id = p.id
    join tenant.cycles as c
      on c.tenant_id = e.tenant_id and c.id = e.cycle_id
    join tenant.groups as g
      on g.tenant_id = e.tenant_id and g.id = e.group_id
    where ${groupFilter}
      and ${nameFilter}
      and ${languageFilter}
    order by p.last_name, p.first_name, c.start_date, e.id
    limit 200
  `;
  return groupRows(rows);
}

export async function addParticipant(
  tx: TransactionSql,
  input: {
    firstName: string;
    lastName: string;
    preferredName: string;
    email: string;
    phone: string;
    language: "en" | "es";
    birthDate: string;
    cycleId: string;
    groupId: string;
    status: EnrollmentStatus;
    groupIds: string[] | "ALL";
  },
): Promise<string | null> {
  if (!groupAllowed(input.groupIds, input.groupId)) return null;
  const birth = input.birthDate || null;
  const inserted = await tx<{ id: string }[]>`
    insert into tenant.participants (
      first_name, last_name, preferred_name, email, phone, preferred_language, date_of_birth, source
    )
    values (
      ${input.firstName},
      ${input.lastName},
      ${input.preferredName},
      ${input.email},
      ${input.phone},
      ${input.language},
      ${birth},
      'manual'
    )
    returning id
  `;
  const id = inserted[0]?.id;
  if (!id) return null;
  const enrolled = await enrollParticipant(tx, {
    participantId: id,
    cycleId: input.cycleId,
    groupId: input.groupId,
    status: input.status,
    groupIds: input.groupIds,
  });
  if (!enrolled) throw new Error("The enrollment was not saved");
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.created', 'participant', ${id}, ${tx.json({ cycleId: input.cycleId, groupId: input.groupId })})
  `;
  return id;
}

export async function enrollParticipant(
  tx: TransactionSql,
  input: {
    participantId: string;
    cycleId: string;
    groupId: string;
    status: EnrollmentStatus;
    groupIds: string[] | "ALL";
  },
): Promise<boolean> {
  if (!groupAllowed(input.groupIds, input.groupId)) return false;
  try {
    const rows = await tx.savepoint((sp) => sp<{ id: string }[]>`
      insert into tenant.enrollments (participant_id, cycle_id, group_id, status)
      select ${input.participantId}, ${input.cycleId}, ${input.groupId}, ${input.status}
      where exists (
        select 1 from tenant.participants
        where id = ${input.participantId}
      )
      and exists (
        select 1 from tenant.cycles
        where id = ${input.cycleId} and archived_at is null
      )
      and exists (
        select 1 from tenant.groups
        where id = ${input.groupId} and archived_at is null
      )
      returning id
    `);
    const id = rows[0]?.id;
    if (!id) return false;
    await tx`
      insert into public.audit_events (action, entity, entity_id, metadata)
      values (
        'enrollment.created',
        'enrollment',
        ${id},
        ${tx.json({ participantId: input.participantId, cycleId: input.cycleId, groupId: input.groupId })}
      )
    `;
    return true;
  } catch (error) {
    if (uniqueViolation(error)) return false;
    throw error;
  }
}

export async function updateParticipant(
  tx: TransactionSql,
  input: {
    id: string;
    firstName: string;
    lastName: string;
    preferredName: string;
    email: string;
    phone: string;
    language: "en" | "es";
    birthDate: string;
    groupIds: string[] | "ALL";
  },
): Promise<boolean> {
  if (input.groupIds !== "ALL" && input.groupIds.length === 0) return false;
  const visible =
    input.groupIds === "ALL"
      ? tx`true`
      : tx`exists (
          select 1 from tenant.enrollments as e
          where e.tenant_id = tenant.participants.tenant_id
            and e.participant_id = tenant.participants.id
            and e.group_id = any(${input.groupIds}::uuid[])
        )`;
  const birth = input.birthDate || null;
  const rows = await tx<{ id: string }[]>`
    update tenant.participants
    set
      first_name = ${input.firstName},
      last_name = ${input.lastName},
      preferred_name = ${input.preferredName},
      email = ${input.email},
      phone = ${input.phone},
      preferred_language = ${input.language},
      date_of_birth = ${birth}
    where id = ${input.id}
      and ${visible}
    returning id
  `;
  if (!rows[0]) return false;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.updated', 'participant', ${input.id}, ${tx.json({})})
  `;
  return true;
}

export async function updateEnrollment(
  tx: TransactionSql,
  input: {
    enrollmentId: string;
    participantId: string;
    groupId: string;
    status: EnrollmentStatus;
    groupIds: string[] | "ALL";
  },
): Promise<boolean> {
  if (!groupAllowed(input.groupIds, input.groupId)) return false;
  const currentScope =
    input.groupIds === "ALL" ? tx`true` : tx`group_id = any(${input.groupIds}::uuid[])`;
  const rows = await tx<{ id: string }[]>`
    update tenant.enrollments
    set group_id = ${input.groupId}, status = ${input.status}
    where id = ${input.enrollmentId}
      and participant_id = ${input.participantId}
      and ${currentScope}
      and exists (
        select 1 from tenant.groups
        where id = ${input.groupId} and archived_at is null
      )
    returning id
  `;
  if (!rows[0]) return false;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values (
      'enrollment.updated',
      'enrollment',
      ${input.enrollmentId},
      ${tx.json({ participantId: input.participantId, groupId: input.groupId, status: input.status })}
    )
  `;
  return true;
}

function groupAllowed(groupIds: string[] | "ALL", groupId: string): boolean {
  return groupIds === "ALL" || groupIds.includes(groupId);
}

function groupRows(rows: FlatRow[]): ParticipantRow[] {
  const people = new Map<string, ParticipantRow>();
  for (const row of rows) {
    const person = people.get(row.id) ?? {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      preferredName: row.preferred_name,
      email: row.email,
      phone: row.phone,
      language: row.preferred_language,
      birthDate: birthOf(row.date_of_birth),
      photoPath: row.photo_path,
      updatedAt: stampOf(row.updated_at),
      enrollments: [],
    };
    person.enrollments.push({
      id: row.enrollment_id,
      cycleId: row.cycle_id,
      cycleName: row.cycle_name,
      groupId: row.group_id,
      groupName: row.group_name,
      status: row.status,
    });
    people.set(row.id, person);
  }
  return [...people.values()];
}

export async function findParticipant(
  tx: TransactionSql,
  participantId: string,
  groupIds: string[] | "ALL",
): Promise<ParticipantRow | null> {
  if (groupIds !== "ALL" && groupIds.length === 0) return null;
  const groupFilter =
    groupIds === "ALL" ? tx`true` : tx`e.group_id = any(${groupIds}::uuid[])`;
  const rows = await tx<FlatRow[]>`
    select
      p.id,
      p.first_name,
      p.last_name,
      p.preferred_name,
      p.email,
      p.phone,
      p.preferred_language,
      p.date_of_birth,
      p.photo_path,
      p.updated_at,
      e.id as enrollment_id,
      e.cycle_id,
      c.name as cycle_name,
      e.group_id,
      g.name as group_name,
      e.status
    from tenant.participants as p
    join tenant.enrollments as e
      on e.tenant_id = p.tenant_id and e.participant_id = p.id
    join tenant.cycles as c
      on c.tenant_id = e.tenant_id and c.id = e.cycle_id
    join tenant.groups as g
      on g.tenant_id = e.tenant_id and g.id = e.group_id
    where p.id = ${participantId}
      and ${groupFilter}
    order by c.start_date, e.id
  `;
  return groupRows(rows)[0] ?? null;
}

export async function saveParticipantPhotoPath(
  tx: TransactionSql,
  input: { id: string; photoPath: string; groupIds: string[] | "ALL" },
): Promise<boolean> {
  if (input.groupIds !== "ALL" && input.groupIds.length === 0) return false;
  const visible =
    input.groupIds === "ALL"
      ? tx`true`
      : tx`exists (
          select 1 from tenant.enrollments as e
          where e.tenant_id = tenant.participants.tenant_id
            and e.participant_id = tenant.participants.id
            and e.group_id = any(${input.groupIds}::uuid[])
        )`;
  const rows = await tx<{ id: string }[]>`
    update tenant.participants
    set photo_path = ${input.photoPath}
    where id = ${input.id}
      and ${visible}
    returning id
  `;
  if (!rows[0]) return false;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.photo_saved', 'participant', ${input.id}, ${tx.json({})})
  `;
  return true;
}

function birthOf(value: Date | string | null): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function stampOf(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}
