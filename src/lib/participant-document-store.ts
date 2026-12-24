import type { TransactionSql } from "postgres";

import type { DocumentType } from "./participant-document.ts";

export type DocumentRow = {
  id: string;
  type: DocumentType;
  fileName: string;
  storagePath: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
};

export async function listDocuments(
  tx: TransactionSql,
  participantId: string,
  groupIds: string[] | "ALL",
): Promise<DocumentRow[]> {
  if (!(await participantVisible(tx, participantId, groupIds))) return [];
  const rows = await tx<
    {
      id: string;
      type: DocumentType;
      file_name: string;
      storage_path: string;
      content_type: string;
      size_bytes: number;
      uploaded_at: Date | string;
    }[]
  >`
    select id, type, file_name, storage_path, content_type, size_bytes, uploaded_at
    from tenant.documents
    where participant_id = ${participantId}
    order by uploaded_at desc, id
  `;
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    fileName: row.file_name,
    storagePath: row.storage_path,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    uploadedAt: row.uploaded_at instanceof Date ? row.uploaded_at.toISOString() : String(row.uploaded_at),
  }));
}

export async function saveDocument(
  tx: TransactionSql,
  input: {
    id: string;
    participantId: string;
    type: DocumentType;
    fileName: string;
    storagePath: string;
    contentType: string;
    sizeBytes: number;
    groupIds: string[] | "ALL";
  },
): Promise<string | null> {
  if (!(await participantVisible(tx, input.participantId, input.groupIds))) return null;
  const rows = await tx<{ id: string }[]>`
    insert into tenant.documents (
      id, participant_id, type, file_name, storage_path, content_type, size_bytes, uploaded_by
    )
    values (
      ${input.id}, ${input.participantId}, ${input.type}, ${input.fileName}, ${input.storagePath},
      ${input.contentType}, ${input.sizeBytes}, app.current_user_id()
    )
    returning id
  `;
  const id = rows[0]?.id;
  if (!id) return null;
  await tx`
    insert into public.audit_events (action, entity, entity_id, metadata)
    values ('participant.document_saved', 'participant', ${input.participantId}, ${tx.json({})})
  `;
  return id;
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
