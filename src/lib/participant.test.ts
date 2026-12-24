import assert from "node:assert/strict";
import { test } from "node:test";

import { can } from "./authz.ts";
import {
  parseBirthDate,
  parseEnrollmentStatus,
  parseRequiredEnrollmentStatus,
  parseLanguageFilter,
  parseParticipantSearch,
  participantSearchPattern,
  participantsListSearch,
} from "./participant.ts";
import type { TenantContext } from "./tenant.ts";

function ctx(role: "parish_admin" | "coordinator" | "catechist"): TenantContext {
  return {
    tenant: {
      id: "parish",
      slug: "demo-a",
      name: "Demo",
      timezone: "America/Chicago",
      defaultLocale: "en",
      status: "active",
    },
    user: { id: "user", email: "ada@catecheo.test", locale: "en" },
    membership: { id: "member", role },
    groupIds: role === "parish_admin" ? "ALL" : ["group"],
    support: null,
  };
}

test("a name search is trimmed and wildcards stay literal", () => {
  assert.equal(parseParticipantSearch("  Ana  "), "Ana");
  assert.equal(parseParticipantSearch(""), "");
  assert.equal(parseParticipantSearch("a\u0000"), null);
  assert.equal(participantSearchPattern("100%"), "%100\\%%");
  assert.equal(participantSearchPattern(""), null);
  assert.equal(parseLanguageFilter("es"), "es");
  assert.equal(parseLanguageFilter("en"), "en");
  assert.equal(parseLanguageFilter(""), "");
  assert.equal(parseLanguageFilter("fr"), "");
  assert.equal(participantsListSearch("Ana", "es"), "?q=Ana&lang=es");
  assert.equal(participantsListSearch("", ""), "");
});

test("a birth date can be before 2000 and cannot be in the future", () => {
  const today = new Date("2026-12-04T12:00:00Z");
  assert.equal(parseBirthDate("", today), "");
  assert.equal(parseBirthDate("1984-03-02", today), "1984-03-02");
  assert.equal(parseBirthDate("2026-12-05", today), null);
  assert.equal(parseBirthDate("1899-01-01", today), null);
  assert.equal(parseEnrollmentStatus(""), "active");
  assert.equal(parseEnrollmentStatus("completed"), "completed");
  assert.equal(parseEnrollmentStatus("graduated"), null);
  assert.equal(parseRequiredEnrollmentStatus(""), null);
  assert.equal(parseRequiredEnrollmentStatus("inactive"), "inactive");
});

test("a catechist can see people and cannot enroll them", () => {
  assert.equal(can(ctx("catechist"), "view_participants"), true);
  assert.equal(can(ctx("catechist"), "enroll_participant"), false);
  assert.equal(can(ctx("coordinator"), "enroll_participant"), true);
  assert.equal(can(ctx("parish_admin"), "enroll_participant"), true);
  assert.equal(can(ctx("catechist"), "edit_records"), false);
  assert.equal(can(ctx("coordinator"), "edit_records"), true);
});
