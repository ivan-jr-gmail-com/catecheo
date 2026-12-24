import type { TransactionSql } from "postgres";

import {
  emptyPastoral,
  emptySacraments,
  type PastoralRecord,
  type SacramentRecord,
} from "./participant-record.ts";

export async function readSacramentRecord(
  tx: TransactionSql,
  participantId: string,
): Promise<SacramentRecord> {
  const rows = await tx<
    {
      is_baptized: boolean;
      baptism_type: SacramentRecord["baptismType"];
      baptism_denomination: string;
      baptism_date: Date | string | null;
      baptism_parish: string;
      baptism_proof_status: SacramentRecord["baptismProofStatus"];
      has_first_communion: boolean;
      has_confirmation: boolean;
    }[]
  >`
    select
      is_baptized, baptism_type, baptism_denomination, baptism_date, baptism_parish,
      baptism_proof_status, has_first_communion, has_confirmation
    from tenant.participant_sacraments
    where participant_id = ${participantId}
  `;
  const row = rows[0];
  if (!row) return emptySacraments;
  return {
    isBaptized: row.is_baptized,
    baptismType: row.baptism_type,
    baptismDenomination: row.baptism_denomination,
    baptismDate: dateOf(row.baptism_date),
    baptismParish: row.baptism_parish,
    baptismProofStatus: row.baptism_proof_status,
    hasFirstCommunion: row.has_first_communion,
    hasConfirmation: row.has_confirmation,
  };
}

export async function readPastoralRecord(
  tx: TransactionSql,
  participantId: string,
): Promise<PastoralRecord> {
  const rows = await tx<
    {
      marital_status: PastoralRecord["maritalStatus"];
      spouse_name: string;
      married_to_catholic: boolean | null;
      marriage_officiant: PastoralRecord["marriageOfficiant"];
      had_prior_marriage: boolean;
      spouse_had_prior_marriage: boolean;
      annulment_status: PastoralRecord["annulmentStatus"];
      marriage_cert_received: boolean;
      cohabiting: boolean | null;
      canonical_review_status: PastoralRecord["canonicalReviewStatus"];
      has_children: boolean | null;
      children_notes: string;
      pastoral_notes: string;
    }[]
  >`
    select
      marital_status, spouse_name, married_to_catholic, marriage_officiant,
      had_prior_marriage, spouse_had_prior_marriage, annulment_status, marriage_cert_received,
      cohabiting, canonical_review_status, has_children, children_notes, pastoral_notes
    from tenant.participant_pastoral
    where participant_id = ${participantId}
  `;
  const row = rows[0];
  if (!row) return emptyPastoral;
  return {
    maritalStatus: row.marital_status,
    spouseName: row.spouse_name,
    marriedToCatholic: row.married_to_catholic,
    marriageOfficiant: row.marriage_officiant,
    hadPriorMarriage: row.had_prior_marriage,
    spouseHadPriorMarriage: row.spouse_had_prior_marriage,
    annulmentStatus: row.annulment_status,
    marriageCertReceived: row.marriage_cert_received,
    cohabiting: row.cohabiting,
    canonicalReviewStatus: row.canonical_review_status,
    hasChildren: row.has_children,
    childrenNotes: row.children_notes,
    pastoralNotes: row.pastoral_notes,
  };
}

export async function saveSacramentRecord(
  tx: TransactionSql,
  participantId: string,
  record: SacramentRecord,
  groupIds: string[] | "ALL",
): Promise<boolean> {
  if (!(await participantVisible(tx, participantId, groupIds))) return false;
  const baptismDate = record.baptismDate || null;
  await tx`
    insert into tenant.participant_sacraments (
      participant_id, is_baptized, baptism_type, baptism_denomination, baptism_date,
      baptism_parish, baptism_proof_status, has_first_communion, has_confirmation
    )
    values (
      ${participantId}, ${record.isBaptized}, ${record.baptismType}, ${record.baptismDenomination},
      ${baptismDate}, ${record.baptismParish}, ${record.baptismProofStatus},
      ${record.hasFirstCommunion}, ${record.hasConfirmation}
    )
    on conflict (tenant_id, participant_id) do update set
      is_baptized = excluded.is_baptized,
      baptism_type = excluded.baptism_type,
      baptism_denomination = excluded.baptism_denomination,
      baptism_date = excluded.baptism_date,
      baptism_parish = excluded.baptism_parish,
      baptism_proof_status = excluded.baptism_proof_status,
      has_first_communion = excluded.has_first_communion,
      has_confirmation = excluded.has_confirmation
  `;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.sacraments_saved', 'participant', ${participantId}, ${tx.json({})})
  `;
  return true;
}

export async function savePastoralRecord(
  tx: TransactionSql,
  participantId: string,
  record: PastoralRecord,
  groupIds: string[] | "ALL",
): Promise<boolean> {
  if (!(await participantVisible(tx, participantId, groupIds))) return false;
  await tx`
    insert into tenant.participant_pastoral (
      participant_id, marital_status, spouse_name, married_to_catholic, marriage_officiant,
      had_prior_marriage, spouse_had_prior_marriage, annulment_status, marriage_cert_received,
      cohabiting, canonical_review_status, has_children, children_notes, pastoral_notes
    )
    values (
      ${participantId}, ${record.maritalStatus}, ${record.spouseName}, ${record.marriedToCatholic},
      ${record.marriageOfficiant}, ${record.hadPriorMarriage}, ${record.spouseHadPriorMarriage},
      ${record.annulmentStatus}, ${record.marriageCertReceived}, ${record.cohabiting},
      ${record.canonicalReviewStatus}, ${record.hasChildren}, ${record.childrenNotes}, ${record.pastoralNotes}
    )
    on conflict (tenant_id, participant_id) do update set
      marital_status = excluded.marital_status,
      spouse_name = excluded.spouse_name,
      married_to_catholic = excluded.married_to_catholic,
      marriage_officiant = excluded.marriage_officiant,
      had_prior_marriage = excluded.had_prior_marriage,
      spouse_had_prior_marriage = excluded.spouse_had_prior_marriage,
      annulment_status = excluded.annulment_status,
      marriage_cert_received = excluded.marriage_cert_received,
      cohabiting = excluded.cohabiting,
      canonical_review_status = excluded.canonical_review_status,
      has_children = excluded.has_children,
      children_notes = excluded.children_notes,
      pastoral_notes = excluded.pastoral_notes
  `;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.pastoral_saved', 'participant', ${participantId}, ${tx.json({})})
  `;
  return true;
}

async function participantVisible(
  tx: TransactionSql,
  participantId: string,
  groupIds: string[] | "ALL",
): Promise<boolean> {
  if (groupIds !== "ALL" && groupIds.length === 0) return false;
  const scope =
    groupIds === "ALL"
      ? tx`true`
      : tx`exists (
          select 1 from tenant.enrollments as e
          where e.participant_id = tenant.participants.id
            and e.group_id = any(${groupIds}::uuid[])
        )`;
  const rows = await tx<{ id: string }[]>`
    select id from tenant.participants
    where id = ${participantId} and ${scope}
  `;
  return Boolean(rows[0]);
}

function dateOf(value: Date | string | null): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
