"use server";

import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { redirect } from "next/navigation";

import { getLocale } from "@/i18n/get-locale";
import { getDictionary } from "@/i18n/get-dictionary";
import { can } from "@/lib/authz";
import { appOrigin, labeledOrigin } from "@/lib/auth-redirect";
import { getAuthClaims } from "@/lib/auth-session";
import { getPrivilegedDatabase, withTenant, type TenantSession } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import {
  acceptInvitation,
  createInvitation,
  findInvitation,
  membershipStatus,
  revokeInvitation,
  revokeInvitationByHash,
} from "@/lib/invitation-store";
import {
  groupsForInvitation,
  hashInvitationToken,
  invitationExpiresAt,
  invitationMessage,
  newInvitationToken,
  normalizeInviteEmail,
  parseRole,
  personName,
} from "@/lib/invitation";
import { sendInvitationEmail } from "@/lib/send-email";
import { createSupabaseServer } from "@/lib/supabase/server";
import { createAuthUser } from "@/lib/supabase/admin";
import type { TenantContext } from "@/lib/tenant";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function inviteStaff(formData: FormData) {
  const ctx = await requireInviter();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => staffLocation(requestHost, ctx.tenant.slug, query);
  const email = normalizeInviteEmail(text(formData, "email"));
  const role = parseRole(text(formData, "role"));
  const groupIds = formData
    .getAll("group_id")
    .filter((value): value is string => typeof value === "string" && UUID.test(value));
  if (!email || !role) redirect(back("error=invalid"));

  const token = newInvitationToken();
  const tokenHash = hashInvitationToken(token);
  if (!tokenHash) redirect(back("error=invalid"));
  const session = sessionOf(ctx);
  const groups = groupsForInvitation(role, groupIds);
  const expiresAt = invitationExpiresAt(new Date());

  try {
    await withTenant(session, async (tx) => {
      const status = await membershipStatus(tx, email);
      if (status) throw new InviteRejected("member");
      await createInvitation(tx, {
        email,
        role,
        groupIds: groups,
        tokenHash,
        expiresAt,
        invitedBy: ctx.user.id,
      });
    });
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof InviteRejected) redirect(back("error=member"));
    redirect(back("error=invalid"));
  }

  const acceptUrl = `${appOrigin(requestHost)}/invite?token=${encodeURIComponent(token)}`;
  const english = getDictionary("en");
  const spanish = getDictionary("es");
  try {
    const message = invitationMessage({
      parishName: ctx.tenant.name,
      roleEn: english.auth.roles[role],
      roleEs: spanish.auth.roles[role],
      acceptUrl,
      expiresOn: expiresOn(expiresAt, ctx.tenant.timezone),
    });
    await sendInvitationEmail({ to: email, subject: message.subject, text: message.text });
  } catch (error) {
    unstable_rethrow(error);
    await withTenant(session, (tx) => revokeInvitationByHash(tx, tokenHash)).catch(() => undefined);
    redirect(back("error=mail"));
  }

  redirect(back("sent=1"));
}

export async function revokeStaffInvitation(formData: FormData) {
  const ctx = await requireInviter();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => staffLocation(requestHost, ctx.tenant.slug, query);
  const id = text(formData, "invitation_id");
  if (!UUID.test(id)) redirect(back("error=invalid"));
  const revoked = await withTenant(sessionOf(ctx), (tx) => revokeInvitation(tx, id));
  redirect(back(revoked ? "revoked=1" : "error=invalid"));
}

export async function acceptNewInvitation(formData: FormData) {
  const token = text(formData, "token");
  const tokenHash = hashInvitationToken(token);
  const firstName = personName(text(formData, "first_name"));
  const lastName = personName(text(formData, "last_name"));
  const password = text(formData, "password");
  if (!tokenHash || !firstName || !lastName) redirect(inviteLocation(token, "error", "1"));
  if (password.length < 8) redirect(inviteLocation(token, "error", "password"));

  const invitation = await findInvitation(getPrivilegedDatabase(), tokenHash);
  if (invitation.state !== "open") redirect(inviteLocation(token, "error", "1"));

  const created = await createAuthUser({ email: invitation.email, password });
  if ("error" in created) {
    const code = created.error === "exists" ? "signin" : created.error === "password" ? "password" : "1";
    redirect(inviteLocation(token, "error", code));
  }

  const result = await acceptInvitation(getPrivilegedDatabase(), {
    tokenHash,
    userId: created.id,
    email: invitation.email,
    firstName,
    lastName,
    locale: await getLocale(),
  });
  if (!result.ok) redirect(inviteLocation(token, "error", result.reason === "member" ? "member" : "1"));

  const host = (await headers()).get("host");
  const parishUrl = `${labeledOrigin(host, result.slug)}/`;
  const supabase = await createSupabaseServer();
  const signedIn = await supabase.auth.signInWithPassword({
    email: invitation.email,
    password,
  });
  if (signedIn.error) {
    redirect(`/login?next=${encodeURIComponent(parishUrl)}`);
  }
  redirect(parishUrl);
}

export async function acceptCurrentInvitation(formData: FormData) {
  const token = text(formData, "token");
  const tokenHash = hashInvitationToken(token);
  const auth = await getAuthClaims();
  if (!tokenHash || !auth) redirect(inviteLocation(token, "error", "1"));

  const email = normalizeInviteEmail(auth.email);
  if (!email) redirect(inviteLocation(token, "error", "1"));
  const result = await acceptInvitation(getPrivilegedDatabase(), {
    tokenHash,
    userId: auth.id,
    email,
    firstName: null,
    lastName: null,
    locale: await getLocale(),
  });
  if (!result.ok) {
    redirect(inviteLocation(token, "error", result.reason === "member" ? "member" : "1"));
  }
  const host = (await headers()).get("host");
  redirect(`${labeledOrigin(host, result.slug)}/`);
}

async function requireInviter(): Promise<TenantContext & { user: NonNullable<TenantContext["user"]> }> {
  const host = await getHostContext();
  if (host.area !== "parish") redirect("/");
  const ctx = await getTenantContext();
  if (!ctx.user || !can(ctx, "invite_staff")) redirect("/");
  return ctx as TenantContext & { user: NonNullable<TenantContext["user"]> };
}

function sessionOf(ctx: TenantContext & { user: NonNullable<TenantContext["user"]> }): TenantSession {
  return {
    tenantId: ctx.tenant.id,
    userId: ctx.user.id,
    role: ctx.membership?.role ?? "",
  };
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function staffLocation(host: string | null, slug: string, query: string): string {
  return `${labeledOrigin(host, slug)}/staff?${query}`;
}

function inviteLocation(token: string, key: string, value: string): string {
  const params = new URLSearchParams();
  if (hashInvitationToken(token)) params.set("token", token);
  params.set(key, value);
  return `/invite?${params.toString()}`;
}

function expiresOn(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

class InviteRejected extends Error {
  constructor(message: string) {
    super(message);
  }
}
