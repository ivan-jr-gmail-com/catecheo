import "server-only";

import { cache } from "react";

import { getDatabase } from "@/lib/db";
import type { ParishPublic, ParishStatus } from "@/lib/tenant";

type ParishRow = {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  default_locale: "en" | "es";
  status: ParishStatus;
};

/**
 * Public parish fields for a hostname slug (design-tenant-isolation §1).
 * `app.lookup_parish` is SECURITY DEFINER and returns only those fields.
 * Archived and unknown slugs come back empty, which the caller turns into a 404.
 */
export const lookupParish = cache(async (slug: string): Promise<ParishPublic | null> => {
  const rows = await getDatabase()<ParishRow[]>`
    select id, slug, name, timezone, default_locale, status
    from app.lookup_parish(${slug})
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.default_locale !== "en" && row.default_locale !== "es") return null;
  if (row.status !== "active" && row.status !== "suspended") return null;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    timezone: row.timezone,
    defaultLocale: row.default_locale,
    status: row.status,
  };
});
