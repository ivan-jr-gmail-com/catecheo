export const PHOTO_BUCKET = "participant-files";
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

export type PhotoKind = {
  ext: "jpg" | "png" | "webp";
  contentType: "image/jpeg" | "image/png" | "image/webp";
};

export function photoObjectPath(
  tenantId: string,
  participantId: string,
  ext: PhotoKind["ext"],
): string {
  return `tenants/${tenantId}/participants/${participantId}/photo.${ext}`;
}

export function photoPathMatches(
  path: string,
  tenantId: string,
  participantId: string,
): boolean {
  return (
    path === photoObjectPath(tenantId, participantId, "jpg") ||
    path === photoObjectPath(tenantId, participantId, "png") ||
    path === photoObjectPath(tenantId, participantId, "webp")
  );
}

export function photoContentType(path: string): PhotoKind["contentType"] | null {
  if (path.endsWith(".jpg")) return "image/jpeg";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  return null;
}

/** JPEG, PNG, or WebP, identified by the file bytes. */
export function detectPhoto(bytes: Uint8Array): PhotoKind | null {
  if (bytes.length < 3 || bytes.length > PHOTO_MAX_BYTES) return null;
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
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

export function photoInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase() || "?";
}
