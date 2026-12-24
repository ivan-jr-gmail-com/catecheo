import { parseBirthDate } from "./participant.ts";
import { parseOptionalLine } from "./parish.ts";

const BAPTISM_TYPES = ["none", "catholic", "other_valid", "other_unverified"] as const;
const PROOF = ["none", "certificate", "letter", "other"] as const;
const MARITAL = ["single", "married", "separated", "divorced", "widowed"] as const;
const OFFICIANT = ["priest", "deacon", "other", "unknown"] as const;
const ANNULMENT = ["none", "pending", "granted"] as const;
const REVIEW = ["not_reviewed", "referred", "convalidation_scheduled", "resolved"] as const;

export type BaptismType = (typeof BAPTISM_TYPES)[number];
export type ProofStatus = (typeof PROOF)[number];
export type MaritalStatus = (typeof MARITAL)[number];
export type Officiant = (typeof OFFICIANT)[number];
export type AnnulmentStatus = (typeof ANNULMENT)[number];
export type ReviewStatus = (typeof REVIEW)[number];

export type SacramentRecord = {
  isBaptized: boolean;
  baptismType: BaptismType;
  baptismDenomination: string;
  baptismDate: string;
  baptismParish: string;
  baptismProofStatus: ProofStatus;
  hasFirstCommunion: boolean;
  hasConfirmation: boolean;
};

export type PastoralRecord = {
  maritalStatus: MaritalStatus;
  spouseName: string;
  marriedToCatholic: boolean | null;
  marriageOfficiant: Officiant;
  hadPriorMarriage: boolean;
  spouseHadPriorMarriage: boolean;
  annulmentStatus: AnnulmentStatus;
  marriageCertReceived: boolean;
  cohabiting: boolean | null;
  canonicalReviewStatus: ReviewStatus;
  hasChildren: boolean | null;
  childrenNotes: string;
  pastoralNotes: string;
};

export const emptySacraments: SacramentRecord = {
  isBaptized: false,
  baptismType: "none",
  baptismDenomination: "",
  baptismDate: "",
  baptismParish: "",
  baptismProofStatus: "none",
  hasFirstCommunion: false,
  hasConfirmation: false,
};

export const emptyPastoral: PastoralRecord = {
  maritalStatus: "single",
  spouseName: "",
  marriedToCatholic: null,
  marriageOfficiant: "unknown",
  hadPriorMarriage: false,
  spouseHadPriorMarriage: false,
  annulmentStatus: "none",
  marriageCertReceived: false,
  cohabiting: null,
  canonicalReviewStatus: "not_reviewed",
  hasChildren: null,
  childrenNotes: "",
  pastoralNotes: "",
};

export function parseChoice<T extends string>(value: string, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

export function parseBaptismType(value: string): BaptismType | null {
  return parseChoice(value, BAPTISM_TYPES);
}

export function parseProofStatus(value: string): ProofStatus | null {
  return parseChoice(value, PROOF);
}

export function parseMaritalStatus(value: string): MaritalStatus | null {
  return parseChoice(value, MARITAL);
}

export function parseOfficiant(value: string): Officiant | null {
  return parseChoice(value, OFFICIANT);
}

export function parseAnnulment(value: string): AnnulmentStatus | null {
  return parseChoice(value, ANNULMENT);
}

export function parseReview(value: string): ReviewStatus | null {
  return parseChoice(value, REVIEW);
}

/** Empty means unknown. */
export function parseOptionalYesNo(value: string): boolean | null | undefined {
  const text = value.trim();
  if (!text) return null;
  if (text === "yes") return true;
  if (text === "no") return false;
  return undefined;
}

export function parseRecordDate(value: string): string | null {
  return parseBirthDate(value);
}

export function parseRecordLine(value: string, max: number): string | null {
  return parseOptionalLine(value, max);
}

export function parseRecordNotes(value: string): string | null {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return null;
  const text = value.trim();
  if (text.length > 2000) return null;
  return text;
}
