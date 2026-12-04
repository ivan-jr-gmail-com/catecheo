import { normalizeInviteEmail, personName } from "./invitation.ts";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseLocalizedName(value: string): string | null {
  return personName(value);
}

export function parseDisplayName(value: string): string | null {
  if (/[\u0000-\u001f]/.test(value)) return null;
  const name = value.trim().replace(/ +/g, " ");
  if (name.length < 1 || name.length > 120) return null;
  return name;
}

export function parseOptionalLine(value: string, max: number): string | null {
  if (/[\u0000-\u001f]/.test(value)) return null;
  const text = value.trim().replace(/ +/g, " ");
  if (text.length > max) return null;
  return text;
}

/** Empty is allowed. A value must be one email. */
export function parseOptionalEmail(value: string): string | null {
  const text = value.trim();
  if (!text) return "";
  return normalizeInviteEmail(text);
}

/** Empty is allowed. A value must be an http(s) address with no login in it. */
export function parseOptionalWebsite(value: string): string | null {
  const text = value.trim();
  if (!text) return "";
  if (text.length > 300 || /[\u0000-\u001f\s]/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.toString();
}

export function parseCycleDate(value: string): string | null {
  const match = DATE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/** Empty means the ministry default of 75 (D-050). */
export function parseThreshold(value: string): number | null {
  const text = value.trim();
  if (!text) return 75;
  if (!/^\d{1,3}$/.test(text)) return null;
  const number = Number(text);
  if (number < 1 || number > 100) return null;
  return number;
}

export function parseGroupLanguage(value: string): "en" | "es" | null {
  if (value === "en" || value === "es") return value;
  return null;
}

/**
 * People who already serve in every current group are the suggested access
 * list for a new group (D-032). An empty parish has nobody to suggest.
 */
export function suggestedGroupAccess(
  people: { membershipId: string; role: string; groupIds: string[] }[],
  activeGroupIds: string[],
): string[] {
  if (activeGroupIds.length === 0) return [];
  return people
    .filter((person) => person.role === "coordinator" || person.role === "catechist")
    .filter((person) => activeGroupIds.every((id) => person.groupIds.includes(id)))
    .map((person) => person.membershipId);
}
