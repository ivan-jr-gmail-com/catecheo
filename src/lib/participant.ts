import { personName } from "./invitation.ts";
import { parseGroupLanguage, parseOptionalEmail, parseOptionalLine } from "./parish.ts";

const STATUSES = ["active", "inactive", "withdrawn", "completed"] as const;

export type EnrollmentStatus = (typeof STATUSES)[number];

export function parseParticipantName(value: string): string | null {
  return personName(value);
}

/** Empty is allowed. A value is a name of at most 80 characters. */
export function parseOptionalParticipantName(value: string): string | null {
  const text = value.trim();
  if (!text) return "";
  return personName(text);
}

/** Empty means "show the roster". A value is a name search of at most 80 characters. */
export function parseParticipantSearch(value: string): string | null {
  if (/[\u0000-\u001f]/.test(value)) return null;
  const text = value.trim().replace(/ +/g, " ");
  if (text.length > 80) return null;
  return text;
}

/** LIKE pattern. Empty search does not filter. Wildcards in the query stay literal. */
export function participantSearchPattern(query: string): string | null {
  if (!query) return null;
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** Empty means every language. Anything other than en or es is ignored. */
export function parseLanguageFilter(value: string): "" | "en" | "es" {
  return value === "en" || value === "es" ? value : "";
}

export function participantsListSearch(query: string, language: "" | "en" | "es"): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (language) params.set("lang", language);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function parseEnrollmentStatus(value: string): EnrollmentStatus | null {
  const text = value.trim();
  if (!text) return "active";
  return parseRequiredEnrollmentStatus(text);
}

/** A status must be chosen. Empty is not treated as active. */
export function parseRequiredEnrollmentStatus(value: string): EnrollmentStatus | null {
  const text = value.trim();
  return STATUSES.includes(text as EnrollmentStatus) ? (text as EnrollmentStatus) : null;
}

/** Empty is allowed. A value is a real calendar day from 1900 through today. */
export function parseBirthDate(value: string, today = new Date()): string | null {
  const text = value.trim();
  if (!text) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100) return null;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  const endOfToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (parsed.getTime() > endOfToday) return null;
  return text;
}

export function parseParticipantLanguage(value: string): "en" | "es" | null {
  return parseGroupLanguage(value);
}

export function parseParticipantEmail(value: string): string | null {
  return parseOptionalEmail(value);
}

export function parseParticipantPhone(value: string): string | null {
  return parseOptionalLine(value, 40);
}
