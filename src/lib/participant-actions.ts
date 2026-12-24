"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { labeledOrigin } from "@/lib/auth-redirect";
import { can } from "@/lib/authz";
import { withTenant, type TenantSession } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import {
  addParticipant,
  enrollParticipant,
  findParticipant,
  saveParticipantPhotoPath,
  updateEnrollment,
  updateParticipant,
} from "@/lib/participant-store";
import { detectPhoto, photoObjectPath, photoPathMatches } from "@/lib/participant-photo";
import { removeParticipantPhoto, uploadParticipantFile, uploadParticipantPhoto } from "@/lib/participant-photo-storage";
import { detectDocument, documentObjectPath, parseDocumentName, parseDocumentType } from "@/lib/participant-document";
import { saveDocument } from "@/lib/participant-document-store";
import { savePastoralRecord, saveSacramentRecord } from "@/lib/participant-record-store";
import {
  parseAnnulment,
  parseBaptismType,
  parseMaritalStatus,
  parseOfficiant,
  parseOptionalYesNo,
  parseProofStatus,
  parseRecordDate,
  parseRecordLine,
  parseRecordNotes,
  parseReview,
} from "@/lib/participant-record";
import {
  parseBirthDate,
  parseEnrollmentStatus,
  parseOptionalParticipantName,
  parseParticipantEmail,
  parseParticipantLanguage,
  parseParticipantName,
  parseParticipantPhone,
  parseLanguageFilter,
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
  if (!id) redirect(back("error=invalid"));
  redirect(`${labeledOrigin(requestHost, ctx.tenant.slug)}/participants/${id}?created=1`);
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

export async function savePhoto(formData: FormData) {
  const ctx = await requireEnroller();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const file = formData.get("photo");
  if (!UUID.test(participantId) || !(file instanceof File) || file.size === 0) {
    redirect(back("error=photo"));
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectPhoto(bytes);
  if (!kind) redirect(back("error=photo"));
  const person = await withTenant(sessionOf(ctx), (tx) =>
    findParticipant(tx, participantId, ctx.groupIds),
  );
  if (!person) redirect(back("error=invalid"));
  const path = photoObjectPath(ctx.tenant.id, participantId, kind.ext);
  const uploaded = await uploadParticipantPhoto(path, bytes, kind);
  if (!uploaded) redirect(back("error=photo"));
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    saveParticipantPhotoPath(tx, { id: participantId, photoPath: path, groupIds: ctx.groupIds }),
  );
  if (!saved) {
    await removeParticipantPhoto(path);
    redirect(back("error=invalid"));
  }
  if (person.photoPath && person.photoPath !== path && photoPathMatches(person.photoPath, ctx.tenant.id, participantId)) {
    await removeParticipantPhoto(person.photoPath);
  }
  redirect(back("photo=1"));
}

export async function saveDocumentFile(formData: FormData) {
  const ctx = await requireRecords();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const type = parseDocumentType(text(formData, "document_type"));
  const file = formData.get("document");
  if (!UUID.test(participantId) || !type || !(file instanceof File) || file.size === 0) {
    redirect(back("error=document"));
  }
  const fileName = parseDocumentName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectDocument(bytes);
  if (!fileName || !kind) redirect(back("error=document"));
  const person = await withTenant(sessionOf(ctx), (tx) =>
    findParticipant(tx, participantId, ctx.groupIds),
  );
  if (!person) redirect(back("error=invalid"));
  const documentId = crypto.randomUUID();
  const path = documentObjectPath(ctx.tenant.id, participantId, documentId, kind.ext);
  const uploaded = await uploadParticipantFile(path, bytes, kind.contentType);
  if (!uploaded) redirect(back("error=document"));
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    saveDocument(tx, {
      id: documentId,
      participantId,
      type,
      fileName,
      storagePath: path,
      contentType: kind.contentType,
      sizeBytes: bytes.length,
      groupIds: ctx.groupIds,
    }),
  );
  if (!saved) {
    await removeParticipantPhoto(path);
    redirect(back("error=invalid"));
  }
  redirect(back("document=1"));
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

export async function saveSacraments(formData: FormData) {
  const ctx = await requireRecords();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const baptismType = parseBaptismType(text(formData, "baptism_type"));
  const baptismDenomination = parseRecordLine(text(formData, "baptism_denomination"), 80);
  const baptismDate = parseRecordDate(text(formData, "baptism_date"));
  const baptismParish = parseRecordLine(text(formData, "baptism_parish"), 120);
  const baptismProofStatus = parseProofStatus(text(formData, "baptism_proof_status"));
  if (
    !UUID.test(participantId) ||
    !baptismType ||
    baptismDenomination === null ||
    baptismDate === null ||
    baptismParish === null ||
    !baptismProofStatus
  ) {
    redirect(back("error=invalid"));
  }
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    saveSacramentRecord(
      tx,
      participantId,
      {
        isBaptized: checked(formData, "is_baptized"),
        baptismType,
        baptismDenomination,
        baptismDate,
        baptismParish,
        baptismProofStatus,
        hasFirstCommunion: checked(formData, "has_first_communion"),
        hasConfirmation: checked(formData, "has_confirmation"),
      },
      ctx.groupIds,
    ),
  );
  redirect(back(saved ? "sacraments=1" : "error=invalid"));
}

export async function savePastoral(formData: FormData) {
  const ctx = await requireRecords();
  const requestHost = (await headers()).get("host");
  const back = (query: string) => backTo(requestHost, ctx.tenant.slug, formData, query);
  const participantId = text(formData, "participant_id");
  const maritalStatus = parseMaritalStatus(text(formData, "marital_status"));
  const spouseName = parseRecordLine(text(formData, "spouse_name"), 80);
  const marriedToCatholic = parseOptionalYesNo(text(formData, "married_to_catholic"));
  const marriageOfficiant = parseOfficiant(text(formData, "marriage_officiant"));
  const annulmentStatus = parseAnnulment(text(formData, "annulment_status"));
  const cohabiting = parseOptionalYesNo(text(formData, "cohabiting"));
  const canonicalReviewStatus = parseReview(text(formData, "canonical_review_status"));
  const hasChildren = parseOptionalYesNo(text(formData, "has_children"));
  const childrenNotes = parseRecordNotes(text(formData, "children_notes"));
  const pastoralNotes = parseRecordNotes(text(formData, "pastoral_notes"));
  if (
    !UUID.test(participantId) ||
    !maritalStatus ||
    spouseName === null ||
    marriedToCatholic === undefined ||
    !marriageOfficiant ||
    !annulmentStatus ||
    cohabiting === undefined ||
    !canonicalReviewStatus ||
    hasChildren === undefined ||
    childrenNotes === null ||
    pastoralNotes === null
  ) {
    redirect(back("error=invalid"));
  }
  const saved = await withTenant(sessionOf(ctx), (tx) =>
    savePastoralRecord(
      tx,
      participantId,
      {
        maritalStatus,
        spouseName,
        marriedToCatholic,
        marriageOfficiant,
        hadPriorMarriage: checked(formData, "had_prior_marriage"),
        spouseHadPriorMarriage: checked(formData, "spouse_had_prior_marriage"),
        annulmentStatus,
        marriageCertReceived: checked(formData, "marriage_cert_received"),
        cohabiting,
        canonicalReviewStatus,
        hasChildren,
        childrenNotes,
        pastoralNotes,
      },
      ctx.groupIds,
    ),
  );
  redirect(back(saved ? "pastoral=1" : "error=invalid"));
}

async function requireRecords(): Promise<
  TenantContext & { user: NonNullable<TenantContext["user"]>; membership: NonNullable<TenantContext["membership"]> }
> {
  const host = await getHostContext();
  if (host.area !== "parish") redirect("/");
  const ctx = await getTenantContext();
  if (!ctx.user || !ctx.membership || !can(ctx, "edit_records")) redirect("/");
  return ctx as TenantContext & {
    user: NonNullable<TenantContext["user"]>;
    membership: NonNullable<TenantContext["membership"]>;
  };
}

function checked(formData: FormData, name: string): boolean {
  return formData.get(name) === "on";
}

function backTo(requestHost: string | null, slug: string, formData: FormData, query: string): string {
  const search = parseParticipantSearch(text(formData, "q"));
  const language = parseLanguageFilter(text(formData, "lang"));
  const person = text(formData, "participant_id") || text(formData, "edit");
  const tab = text(formData, "tab");
  const params = new URLSearchParams(query);
  if (search) params.set("q", search);
  if (language) params.set("lang", language);
  if (tab === "profile" || tab === "sacramental" || tab === "pastoral" || tab === "enrollment" || tab === "documents") {
    params.set("tab", tab);
  }
  if (text(formData, "editing") === "1") params.set("edit", "1");
  const path = UUID.test(person) ? `/participants/${person}` : "/participants";
  const suffix = params.toString();
  return `${labeledOrigin(requestHost, slug)}${path}${suffix ? `?${suffix}` : ""}`;
}
