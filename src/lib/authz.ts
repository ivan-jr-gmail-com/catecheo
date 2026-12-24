import type { TenantContext } from "./tenant.ts";

/** App-level permissions (D-037). Tenant isolation stays in the database. */
export type AuthzAction =
  | "invite_staff"
  | "manage_parish"
  | "view_participants"
  | "enroll_participant"
  | "edit_records";

export function can(ctx: TenantContext, action: AuthzAction): boolean {
  if (ctx.support) return false;
  if (ctx.tenant.status !== "active") return false;
  if (!ctx.user || !ctx.membership) return false;
  if (action === "view_participants") return true;
  if (action === "enroll_participant" || action === "edit_records") {
    return ctx.membership.role === "parish_admin" || ctx.membership.role === "coordinator";
  }
  if (action === "invite_staff" || action === "manage_parish") {
    return ctx.membership.role === "parish_admin";
  }
  return false;
}

/** `ALL` only for a parish admin. Everyone else gets an explicit group list (D-032). */
export function groupScope(ctx: TenantContext): string[] | "ALL" {
  return ctx.groupIds;
}
