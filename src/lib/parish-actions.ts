"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { labeledOrigin } from "@/lib/auth-redirect";
import { can } from "@/lib/authz";
import { withTenant, type TenantSession } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import {
  archiveCycle,
  archiveGroup,
  createCycle,
  createGroup,
  saveParishSettings,
  saveStaffAssignment,
  setCurrentCycle,
} from "@/lib/parish-store";
import {
  parseCycleDate,
  parseDisplayName,
  parseGroupLanguage,
  parseLocalizedName,
  parseOptionalEmail,
  parseOptionalLine,
  parseOptionalWebsite,
  parseThreshold,
} from "@/lib/parish";
import type { TenantContext } from "@/lib/tenant";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function requireParishAdmin(): Promise<
  TenantContext & { user: NonNullable<TenantContext["user"]>; membership: NonNullable<TenantContext["membership"]> }
> {
  const host = await getHostContext();
  if (host.area !== "parish") redirect("/");
  const ctx = await getTenantContext();
  if (!ctx.user || !ctx.membership || !can(ctx, "manage_parish")) redirect("/");
  return ctx as TenantContext & {
    user: NonNullable<TenantContext["user"]>;
    membership: NonNullable<TenantContext["membership"]>;
  };
}

function sessionOf(ctx: TenantContext & { user: { id: string } }): TenantSession {
  return {
    tenantId: ctx.tenant.id,
    userId: ctx.user.id,
    role: ctx.membership?.role ?? "",
  };
}

function place(host: string | null, slug: string, path: string, query: string): string {
  return `${labeledOrigin(host, slug)}${path}?${query}`;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function ids(formData: FormData, name: string): string[] {
  return formData
    .getAll(name)
    .filter((value): value is string => typeof value === "string" && UUID.test(value));
}

export async function saveSettings(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => place(requestHost, ctx.tenant.slug, "/settings", query);
  const nameEn = parseDisplayName(text(formData, "name_en"));
  const nameEs = parseDisplayName(text(formData, "name_es"));
  const contactEmail = parseOptionalEmail(text(formData, "contact_email"));
  const contactPhone = parseOptionalLine(text(formData, "contact_phone"), 40);
  const address = parseOptionalLine(text(formData, "address"), 200);
  const website = parseOptionalWebsite(text(formData, "website"));
  if (!nameEn || !nameEs || contactEmail === null || contactPhone === null || address === null || website === null) {
    redirect(back("error=invalid"));
  }
  await withTenant(sessionOf(ctx), (tx) =>
    saveParishSettings(tx, { nameEn, nameEs, contactEmail, contactPhone, address, website }),
  );
  redirect(back("saved=1"));
}

export async function addGroup(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => place(requestHost, ctx.tenant.slug, "/groups", query);
  const nameEn = parseLocalizedName(text(formData, "name_en"));
  const nameEs = parseLocalizedName(text(formData, "name_es"));
  const language = parseGroupLanguage(text(formData, "language"));
  if (!nameEn || !nameEs || !language) redirect(back("error=invalid"));
  await withTenant(sessionOf(ctx), (tx) =>
    createGroup(tx, { nameEn, nameEs, language, membershipIds: ids(formData, "membership_id") }),
  );
  redirect(back("created=1"));
}

export async function hideGroup(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const id = text(formData, "group_id");
  if (!UUID.test(id)) redirect(place(requestHost, ctx.tenant.slug, "/groups", "error=invalid"));
  await withTenant(sessionOf(ctx), (tx) => archiveGroup(tx, id));
  redirect(place(requestHost, ctx.tenant.slug, "/groups", "archived=1"));
}

export async function addCycle(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => place(requestHost, ctx.tenant.slug, "/cycles", query);
  const name = parseDisplayName(text(formData, "name"));
  const startDate = parseCycleDate(text(formData, "start_date"));
  const endDate = parseCycleDate(text(formData, "end_date"));
  const threshold = parseThreshold(text(formData, "threshold"));
  if (!name || !startDate || !endDate || endDate < startDate || threshold === null) {
    redirect(back("error=invalid"));
  }
  await withTenant(sessionOf(ctx), (tx) =>
    createCycle(tx, { name, startDate, endDate, threshold }),
  );
  redirect(back("created=1"));
}

export async function chooseCurrentCycle(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const id = text(formData, "cycle_id");
  if (!UUID.test(id)) redirect(place(requestHost, ctx.tenant.slug, "/cycles", "error=invalid"));
  await withTenant(sessionOf(ctx), (tx) => setCurrentCycle(tx, id));
  redirect(place(requestHost, ctx.tenant.slug, "/cycles", "updated=1"));
}

export async function hideCycle(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const id = text(formData, "cycle_id");
  if (!UUID.test(id)) redirect(place(requestHost, ctx.tenant.slug, "/cycles", "error=invalid"));
  await withTenant(sessionOf(ctx), (tx) => archiveCycle(tx, id));
  redirect(place(requestHost, ctx.tenant.slug, "/cycles", "archived=1"));
}

export async function saveAssignment(formData: FormData) {
  const ctx = await requireParishAdmin();
  const requestHost = (await headers()).get("host");
  const membershipId = text(formData, "membership_id");
  const role = text(formData, "role");
  if (!UUID.test(membershipId) || (role !== "coordinator" && role !== "catechist")) {
    redirect(place(requestHost, ctx.tenant.slug, "/staff", "error=invalid"));
  }
  await withTenant(sessionOf(ctx), (tx) =>
    saveStaffAssignment(tx, { membershipId, role, groupIds: ids(formData, "group_id") }),
  );
  redirect(place(requestHost, ctx.tenant.slug, "/staff", "groups=1"));
}
