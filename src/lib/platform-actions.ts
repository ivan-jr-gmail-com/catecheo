"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";

import { getDictionary } from "@/i18n/get-dictionary";
import { appOrigin, labeledOrigin } from "@/lib/auth-redirect";
import { getAuthClaims } from "@/lib/auth-session";
import { getPrivilegedDatabase, withUser } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import {
  hashInvitationToken,
  invitationExpiresAt,
  invitationMessage,
  newInvitationToken,
  normalizeInviteEmail,
} from "@/lib/invitation";
import {
  createPlatformParish,
  invitePlatformAdmin,
  parishNameForInvite,
  revokePlatformInvitation,
  setPlatformParishStatus,
} from "@/lib/platform-store";
import {
  parseParishLocale,
  parseParishName,
  parseParishSlug,
  parseTimeZone,
} from "@/lib/platform";
import { sendInvitationEmail } from "@/lib/send-email";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createParish(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const name = parseParishName(text(formData, "name"));
  const slug = parseParishSlug(text(formData, "slug"));
  const timezone = parseTimeZone(text(formData, "timezone"));
  const locale = parseParishLocale(text(formData, "locale"));
  const email = normalizeInviteEmail(text(formData, "email"));
  if (!name || !slug || !timezone || !locale || !email) redirect(admin.back("error=invalid"));

  const token = newInvitationToken();
  const tokenHash = hashInvitationToken(token);
  if (!tokenHash) redirect(admin.back("error=invalid"));
  const expiresAt = invitationExpiresAt(new Date());

  try {
    await createPlatformParish(getPrivilegedDatabase(), {
      name,
      slug,
      timezone,
      locale,
      actorId: admin.id,
      adminEmail: email,
      tokenHash,
      expiresAt,
    });
  } catch (error) {
    unstable_rethrow(error);
    redirect(admin.back(postgresCode(error) === "23505" ? "error=taken" : "error=invalid"));
  }

  const sent = await deliverInvite({
    host: admin.host,
    email,
    parishName: name,
    role: "parish_admin",
    token,
    expiresAt,
  });
  if (!sent) {
    await revokePlatformInvitation(getPrivilegedDatabase(), tokenHash, admin.id).catch(() => undefined);
    redirect(admin.back("error=mail"));
  }
  redirect(admin.back("created=1"));
}

export async function inviteFirstAdmin(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const tenantId = text(formData, "tenant_id");
  const email = normalizeInviteEmail(text(formData, "email"));
  if (!UUID.test(tenantId) || !email) redirect(admin.back("error=invalid"));

  const parish = await parishNameForInvite(getPrivilegedDatabase(), tenantId);
  if (!parish) redirect(admin.back("error=invalid"));
  const token = newInvitationToken();
  const tokenHash = hashInvitationToken(token);
  const expiresAt = invitationExpiresAt(new Date());
  if (!tokenHash) redirect(admin.back("error=invalid"));

  const created = await invitePlatformAdmin(getPrivilegedDatabase(), {
    tenantId,
    email,
    actorId: admin.id,
    tokenHash,
    expiresAt,
  });
  if (!created) redirect(admin.back("error=invalid"));

  const sent = await deliverInvite({
    host: admin.host,
    email,
    parishName: parish.name,
    role: "parish_admin",
    token,
    expiresAt,
  });
  if (!sent) {
    await revokePlatformInvitation(getPrivilegedDatabase(), tokenHash, admin.id).catch(() => undefined);
    redirect(admin.back("error=mail"));
  }
  redirect(admin.back("sent=1"));
}

export async function setParishStatus(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const id = text(formData, "parish_id");
  const status = text(formData, "status");
  if (!UUID.test(id) || (status !== "active" && status !== "suspended")) {
    redirect(admin.back("error=invalid"));
  }
  const changed = await setPlatformParishStatus(getPrivilegedDatabase(), {
    id,
    status,
    actorId: admin.id,
  });
  redirect(admin.back(changed ? "updated=1" : "error=invalid"));
}

async function requirePlatformAdmin(): Promise<{ id: string; host: string | null; back: (query: string) => string }> {
  const requestHost = (await headers()).get("host");
  const home = `${labeledOrigin(requestHost, "admin")}/`;
  const back = (query: string) => `${home}?${query}`;
  const host = await getHostContext();
  if (host.area !== "admin") redirect(home);

  const auth = await getAuthClaims();
  if (!auth) {
    redirect(`${appOrigin(requestHost)}/login?next=${encodeURIComponent(home)}`);
  }
  const rows = await withUser(auth.id, async (tx) => {
    return tx<{ ok: boolean }[]>`select app.am_platform_admin() as ok`;
  });
  if (rows[0]?.ok !== true) redirect(back("error=access"));
  return { id: auth.id, host: requestHost, back };
}

async function deliverInvite(input: {
  host: string | null;
  email: string;
  parishName: string;
  role: "parish_admin";
  token: string;
  expiresAt: Date;
}): Promise<boolean> {
  const english = getDictionary("en");
  const spanish = getDictionary("es");
  try {
    const message = invitationMessage({
      parishName: input.parishName,
      roleEn: english.auth.roles[input.role],
      roleEs: spanish.auth.roles[input.role],
      acceptUrl: `${appOrigin(input.host)}/invite?token=${encodeURIComponent(input.token)}`,
      expiresOn: input.expiresAt.toISOString().slice(0, 10),
    });
    await sendInvitationEmail({ to: input.email, subject: message.subject, text: message.text });
    return true;
  } catch (error) {
    unstable_rethrow(error);
    return false;
  }
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function postgresCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}
