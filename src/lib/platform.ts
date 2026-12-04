/** Slugs that are never a parish. Matches the tenants check and hostname routing. */
const RESERVED = new Set([
  "www",
  "app",
  "admin",
  "api",
  "docs",
  "mail",
  "status",
  "st-bart",
  "local",
  "preview",
  "send",
]);

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function parseParishName(value: string): string | null {
  if (/[\u0000-\u001f]/.test(value)) return null;
  const name = value.trim().replace(/ +/g, " ");
  if (name.length < 1 || name.length > 120) return null;
  return name;
}

export function parseParishSlug(value: string): string | null {
  const slug = value.trim().toLowerCase();
  if (!SLUG.test(slug) || RESERVED.has(slug)) return null;
  return slug;
}

/** Empty means the platform default (D-057). An unknown name is rejected. */
export function parseTimeZone(value: string): string | null {
  const zone = value.trim() || "America/Chicago";
  if (zone.length > 80 || /[\u0000-\u001f]/.test(zone)) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    return null;
  }
  return zone;
}

export function parseParishLocale(value: string): "en" | "es" | null {
  if (value === "en" || value === "es") return value;
  return null;
}
