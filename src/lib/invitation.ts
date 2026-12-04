import { createHash, randomBytes } from "node:crypto";

import type { ParishRole } from "./tenant.ts";

const ROLES: readonly ParishRole[] = ["parish_admin", "coordinator", "catechist"];

/** One week, then the link stops working (D-043). */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;

export function parseRole(value: string): ParishRole | null {
  return ROLES.includes(value as ParishRole) ? (value as ParishRole) : null;
}

/** Lowercased mailbox, or null when it is not a single plain address. */
export function normalizeInviteEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return null;
  return email;
}

export function personName(value: string): string | null {
  if (/[\u0000-\u001f]/.test(value)) return null;
  const name = value.trim().replace(/ +/g, " ");
  if (name.length < 1 || name.length > 80) return null;
  return name;
}

export function newInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Null when the token is not the shape we issue, so a huge value is never hashed. */
export function hashInvitationToken(token: string): string | null {
  if (!TOKEN.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}

export function invitationExpiresAt(now: Date): Date {
  return new Date(now.getTime() + INVITATION_TTL_MS);
}

/** Parish admins cover every group, so an invite for that role stores none (D-032). */
export function groupsForInvitation(role: ParishRole, groupIds: string[]): string[] {
  if (role === "parish_admin") return [];
  return [...new Set(groupIds)];
}

export function groupLabel(name: unknown, locale: "en" | "es"): string {
  let value: unknown = name;
  if (typeof value === "string") {
    const text = value;
    try {
      value = JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  for (const key of [locale, "en", "es"]) {
    const label = record[key];
    if (typeof label === "string" && label.trim()) return label.trim();
  }
  return "";
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function invitationMessage(input: {
  parishName: string;
  roleEn: string;
  roleEs: string;
  acceptUrl: string;
  expiresOn: string;
}): { subject: string; text: string } {
  if (!/^https?:\/\//.test(input.acceptUrl)) {
    throw new Error("Invitation link must be an http(s) URL");
  }
  const parish = input.parishName.replace(/[\r\n]+/g, " ").trim() || "Catecheo";
  const subject = `Invitation to ${parish} / Invitación a ${parish}`;
  const text = [
    `You are invited to ${parish} on Catecheo as ${input.roleEn}.`,
    `Open this link to accept. It expires on ${input.expiresOn} and works once.`,
    "",
    input.acceptUrl,
    "",
    "---",
    "",
    `Te invitaron a ${parish} en Catecheo como ${input.roleEs}.`,
    `Abre este enlace para aceptar. Vence el ${input.expiresOn} y funciona una sola vez.`,
    "",
    input.acceptUrl,
    "",
  ].join("\r\n");
  return { subject, text };
}
