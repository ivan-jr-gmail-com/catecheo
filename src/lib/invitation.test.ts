import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { can, groupScope } from "./authz.ts";
import {
  fillTemplate,
  groupsForInvitation,
  groupLabel,
  hashInvitationToken,
  invitationExpiresAt,
  invitationMessage,
  INVITATION_TTL_MS,
  newInvitationToken,
  normalizeInviteEmail,
  parseRole,
  personName,
} from "./invitation.ts";
import type { TenantContext } from "./tenant.ts";

test("invitation tokens hash to a stable sha256 and expire in seven days", () => {
  const token = newInvitationToken();
  const hash = hashInvitationToken(token);
  assert.equal(hash, createHash("sha256").update(token).digest("hex"));
  assert.equal(hashInvitationToken("short"), null);
  assert.equal(hashInvitationToken(`${"a".repeat(200)}`), null);

  const start = new Date("2026-03-01T12:00:00.000Z");
  assert.equal(invitationExpiresAt(start).getTime() - start.getTime(), INVITATION_TTL_MS);
});

test("invite emails and names stay a single plain value", () => {
  assert.equal(normalizeInviteEmail("  Ada@Parish.Test "), "ada@parish.test");
  assert.equal(normalizeInviteEmail("ada@parish.test\nBcc: x@y.z"), null);
  assert.equal(normalizeInviteEmail("not-an-email"), null);
  assert.equal(personName("  Ana   López "), "Ana López");
  assert.equal(personName("Ana\nLópez"), null);
  assert.equal(parseRole("catechist"), "catechist");
  assert.equal(parseRole("owner"), null);
});

test("a parish admin invite stores no groups", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(groupsForInvitation("parish_admin", [id, id]), []);
  assert.deepEqual(groupsForInvitation("catechist", [id, id]), [id]);
});

test("the invitation email is both languages and keeps the link in the body", () => {
  const message = invitationMessage({
    parishName: "Demo\r\nParish",
    roleEn: "Catechist",
    roleEs: "Catequista",
    acceptUrl: "http://app.local.catecheo.com:3000/invite?token=abc",
    expiresOn: "2026-03-08",
  });
  assert.equal(message.subject.includes("\n"), false);
  assert.equal(message.subject.includes("\r"), false);
  assert.equal(message.text.includes("Catechist"), true);
  assert.equal(message.text.includes("Catequista"), true);
  assert.equal(
    message.text.includes("http://app.local.catecheo.com:3000/invite?token=abc"),
    true,
  );
  assert.throws(() =>
    invitationMessage({
      parishName: "Demo",
      roleEn: "Catechist",
      roleEs: "Catequista",
      acceptUrl: "javascript:alert(1)",
      expiresOn: "2026-03-08",
    }),
  );
});

test("only a parish admin of an active parish can invite", () => {
  const admin = context("parish_admin");
  const catechist = context("catechist");
  assert.equal(can(admin, "invite_staff"), true);
  assert.equal(can(admin, "manage_parish"), true);
  assert.equal(can(catechist, "manage_parish"), false);
  assert.equal(can(catechist, "invite_staff"), false);
  assert.equal(can({ ...admin, support: { grantId: "g", expiresAt: "2026-01-01" } }, "invite_staff"), false);
  assert.equal(
    can({ ...admin, tenant: { ...admin.tenant, status: "suspended" } }, "invite_staff"),
    false,
  );
  assert.equal(groupScope(admin), "ALL");
  assert.deepEqual(groupScope(catechist), ["group-1"]);
});

test("group labels follow the visitor language", () => {
  const name = { en: "English adults", es: "Adultos en inglés" };
  assert.equal(groupLabel(name, "es"), "Adultos en inglés");
  assert.equal(groupLabel({ en: "English adults" }, "es"), "English adults");
  assert.equal(fillTemplate("Join {parish} as {role}.", { parish: "Demo", role: "Catechist" }), "Join Demo as Catechist.");
});

function context(role: "parish_admin" | "catechist"): TenantContext {
  return {
    tenant: {
      id: "tenant",
      slug: "demo-a",
      name: "Demo",
      timezone: "America/Chicago",
      defaultLocale: "en",
      status: "active",
    },
    user: { id: "user", email: "ada@parish.test", locale: "en" },
    membership: { id: "membership", role },
    groupIds: role === "parish_admin" ? "ALL" : ["group-1"],
    support: null,
  };
}
