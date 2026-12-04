export type ParishStatus = "active" | "suspended";

export type ParishRole = "parish_admin" | "coordinator" | "catechist";

/** Public fields returned by the parish lookup (design-tenant-isolation §1). */
export type ParishPublic = {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  defaultLocale: "en" | "es";
  status: ParishStatus;
};

export type TenantContext = {
  tenant: ParishPublic;
  user: { id: string; email: string; locale: "en" | "es" } | null;
  membership: { id: string; role: ParishRole } | null;
  /** `ALL` only for a parish admin (D-032). */
  groupIds: string[] | "ALL";
  support: { grantId: string; expiresAt: string } | null;
};

export type ParishGate = "missing" | "suspended" | "ready";

export function parishGate(parish: ParishPublic | null): ParishGate {
  if (!parish) return "missing";
  if (parish.status === "suspended") return "suspended";
  return "ready";
}
