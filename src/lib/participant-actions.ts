"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { labeledOrigin } from "@/lib/auth-redirect";
import { can } from "@/lib/authz";
import { withTenant, type TenantSession } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { addParticipant, enrollParticipant, updateEnrollment, updateParticipant } from "@/lib/participant-store";
import {
  parseBirthDate,
  parseEnrollmentStatus,
  parseOptionalParticipantName,
  parseParticipantEmail,
  parseParticipantLanguage,
  parseParticipantName,
  parseParticipantPhone,
  parseParticipantSearch,
  parseRequiredEnrollmentStatus,
} from "@/lib/participant";
import type { TenantContext } from "@/lib/tenant";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function requireEnroller(): Promise<
  TenantContext & { user: NonNullable<TenantContext["user"]>; membership: NonNullable<TenantContext["membership"]> }
> {
  const host = await getHostContext();
  if (host.area !== "parish") redirect("/");
  const ctx = await getTenantContext();
  if (!ctx.user || !ctx.membership || !can(ctx, "enroll_participant")) redirect("/");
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

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function addPerson(formData: FormData) {
  const ctx = await requireEnroller();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const firstName = parseParticipantName(text(formData, "first_name"));
  const lastName = parseParticipantName(text(formData, "last_name"));
  const preferredName = parseOptionalParticipantName(text(formData, "preferred_name"));
  const email = parseParticipantEmail(text(formData, "email"));
  const phone = parseParticipantPhone(text(formData, "phone"));
  const language = parseParticipantLanguage(text(formData, "language"));
  const birthDate = parseBirthDate(text(formData, "birth_date"));
  const status = parseEnrollmentStatus(text(formData, "status"));
  const cycleId = text(formData, "cycle_id");
  const groupId = text(formData, "group_id");
  if (
    !firstName ||
    !lastName ||
    preferredName === null ||
    email === null ||
    phone === null ||
    !language ||
    birthDate === null ||
    !status ||
    !UUID.test(cycleId) ||
    !UUID.test(groupId)
  ) {
    redirect(back("error=invalid"));
  }
  let id: string | null = null;
  try {
    id = await withTenant(sessionOf(ctx), (tx) =>
      addParticipant(tx, {
        firstName,
        lastName,
        preferredName,
        email,
        phone,
        language,
        birthDate,
        cycleId,
        groupId,
        status,
        groupIds: ctx.groupIds,
      }),
    );
  } catch (error) {
    if (error instanceof Error && error.message === "The enrollment was not saved") {
      redirect(back("error=invalid"));
    }
    throw error;
  }
  redirect(back(id ? "created=1" : "error=invalid"));
}

export async function addEnrollment(formData: FormData) {
  const ctx = await requireEnroller();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const cycleId = text(formData, "cycle_id");
  const groupId = text(formData, "group_id");
  const status = parseEnrollmentStatus(text(formData, "status"));
  if (!UUID.test(participantId) || !UUID.test(cycleId) || !UUID.test(groupId) || !status) {
    redirect(back("error=invalid"));
  }
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    enrollParticipant(tx, {
      participantId,
      cycleId,
      groupId,
      status,
      groupIds: ctx.groupIds,
    }),
  );
  redirect(back(saved ? "enrolled=1" : "error=invalid"));
}

export async function savePerson(formData: FormData) {
  const ctx = await requireEnroller();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const id = text(formData, "participant_id");
  const firstName = parseParticipantName(text(formData, "first_name"));
  const lastName = parseParticipantName(text(formData, "last_name"));
  const preferredName = parseOptionalParticipantName(text(formData, "preferred_name"));
  const email = parseParticipantEmail(text(formData, "email"));
  const phone = parseParticipantPhone(text(formData, "phone"));
  const language = parseParticipantLanguage(text(formData, "language"));
  const birthDate = parseBirthDate(text(formData, "birth_date"));
  if (
    !UUID.test(id) ||
    !firstName ||
    !lastName ||
    preferredName === null ||
    email === null ||
    phone === null ||
    !language ||
    birthDate === null
  ) {
    redirect(back("error=invalid"));
  }
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    updateParticipant(tx, {
      id,
      firstName,
      lastName,
      preferredName,
      email,
      phone,
      language,
      birthDate,
      groupIds: ctx.groupIds,
    }),
  );
  redirect(back(saved ? "updated=1" : "error=invalid"));
}

export async function saveEnrollment(formData: FormData) {
  const ctx = await requireEnroller();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const enrollmentId = text(formData, "enrollment_id");
  const groupId = text(formData, "group_id");
  const status = parseRequiredEnrollmentStatus(text(formData, "status"));
  if (!UUID.test(participantId) || !UUID.test(enrollmentId) || !UUID.test(groupId) || !status) {
    redirect(back("error=invalid"));
  }
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    updateEnrollment(tx, {
      enrollmentId,
      participantId,
      groupId,
      status,
      groupIds: ctx.groupIds,
    }),
  );
  redirect(back(saved ? "enrollment=1" : "error=invalid"));
}

function backTo(requestHost: string | null, slug: string, formData: FormData, query: string): string {
  const search = parseParticipantSearch(text(formData, "q"));
  const edit = text(formData, "edit");
  const params = new URLSearchParams(query);
  if (search) params.set("q", search);
  if (UUID.test(edit)) params.set("edit", edit);
  return `${labeledOrigin(requestHost, slug)}/participants?${params.toString()}`;
}
