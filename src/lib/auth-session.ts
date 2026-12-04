import "server-only";

import { unstable_rethrow } from "next/navigation";
import { cache } from "react";

import { withUser } from "@/lib/db";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { ParishRole } from "@/lib/tenant";

export type AuthUser = {
  id: string;
  email: string;
};

export type StaffMembership = {
  id: string;
  role: ParishRole;
  groupIds: string[];
};

const ROLES = new Set<ParishRole>(["parish_admin", "coordinator", "catechist"]);

/** Verified session. The cookie alone is never treated as identity. */
export const getAuthClaims = cache(async (): Promise<AuthUser | null> => {
  try {
    const supabase = await createSupabaseServer();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims) return null;
    const id = data.claims.sub;
    if (typeof id !== "string" || id.length === 0) return null;
    const email = data.claims.email;
    return { id, email: typeof email === "string" ? email : "" };
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
});

export async function listMyParishes(userId: string): Promise<
  { slug: string; name: string; role: ParishRole }[]
> {
  const rows = await withUser(userId, async (tx) => {
    return tx<{ slug: string; name: string; role: string }[]>`
      select slug, name, role from app.my_parishes()
    `;
  });
  return rows.flatMap((row) => {
    if (!ROLES.has(row.role as ParishRole)) return [];
    return [{ slug: row.slug, name: row.name, role: row.role as ParishRole }];
  });
}

export const loadMembership = cache(async (
  userId: string,
  tenantId: string,
): Promise<StaffMembership | null> => {
  const rows = await withUser(userId, async (tx) => {
    return tx<{ membership_id: string; role: string; group_ids: string[] | null }[]>`
      select membership_id, role, group_ids
      from app.my_membership(${tenantId}::uuid)
    `;
  });
  const row = rows[0];
  if (!row || !ROLES.has(row.role as ParishRole)) return null;
  const role = row.role as ParishRole;
  return {
    id: row.membership_id,
    role,
    groupIds: role === "parish_admin" ? [] : (row.group_ids ?? []),
  };
});
