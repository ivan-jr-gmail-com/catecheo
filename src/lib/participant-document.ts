export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;

const TYPES = ["baptism_cert", "marriage_doc", "other"] as const;

export type DocumentType = (typeof TYPES)[number];

export type DocumentKind = {
  ext: "pdf" | "jpg" | "png";
  contentType: "application/pdf" | "image/jpeg" | "image/png";
};

export function parseDocumentType(value: string): DocumentType | null {
  return TYPES.includes(value as DocumentType) ? (value as DocumentType) : null;
}

export function parseDocumentName(value: string): string | null {
  const base = value.replace(/\\/g, "/").split("/").pop()?.trim() ?? "";
  if (!base || base.length > 120 || /[\u0000-\u001f]/.test(base)) return null;
  return base;
}

export function documentObjectPath(
  tenantId: string,
  participantId: string,
  documentId: string,
  ext: DocumentKind["ext"],
): string {
  return `tenants/${tenantId}/participants/${participantId}/documents/${documentId}.${ext}`;
}

export function documentPathMatches(
  path: string,
  tenantId: string,
  participantId: string,
  documentId: string,
): boolean {
  return (
    path === documentObjectPath(tenantId, participantId, documentId, "pdf") ||
    path === documentObjectPath(tenantId, participantId, documentId, "jpg") ||
    path === documentObjectPath(tenantId, participantId, documentId, "png")
  );
}

export function detectDocument(bytes: Uint8Array): DocumentKind | null {
  if (bytes.length < 4 || bytes.length > DOCUMENT_MAX_BYTES) return null;
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return { ext: "pdf", contentType: "application/pdf" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", contentType: "image/png" };
  }
  return null;
}
