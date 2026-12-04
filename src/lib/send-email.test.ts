import assert from "node:assert/strict";
import { test } from "node:test";

import { chooseInvitationTransport } from "./send-email.ts";

test("local mail stays on Mailpit even when a Resend key is present", () => {
  assert.equal(
    chooseInvitationTransport({
      MAILPIT_URL: "http://zimablade:54324",
      RESEND_API_KEY: "re_test",
    }),
    "mailpit",
  );
});

test("hosted mail uses Resend when Mailpit is unset", () => {
  assert.equal(chooseInvitationTransport({ RESEND_API_KEY: "re_test" }), "resend");
  assert.equal(chooseInvitationTransport({ MAILPIT_URL: "  ", RESEND_API_KEY: "re_test" }), "resend");
});

test("an SMTP host is used only when Mailpit and Resend are unset", () => {
  assert.equal(chooseInvitationTransport({ INVITE_SMTP_HOST: "smtp.example" }), "smtp");
  assert.equal(chooseInvitationTransport({}), "none");
});
