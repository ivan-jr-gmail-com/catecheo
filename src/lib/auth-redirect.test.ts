import assert from "node:assert/strict";
import { test } from "node:test";

import { authCookieOptions } from "./auth-cookie.ts";
import {
  destinationAfterLogin,
  loopbackAppOrigin,
  loopbackForwardHost,
  safeNext,
} from "./auth-redirect.ts";

test("loopback moves to the shared local app host", () => {
  assert.equal(loopbackAppOrigin("localhost:3000"), "http://app.local.catecheo.com:3000");
  assert.equal(loopbackAppOrigin("127.0.0.1:3000"), "http://app.local.catecheo.com:3000");
  assert.equal(loopbackAppOrigin("app.local.catecheo.com:3000"), null);
});

test("a loopback follow-up keeps the local page that sent it", () => {
  assert.equal(
    loopbackForwardHost(
      "localhost:3000",
      "http://admin.local.catecheo.com:3000/?created=1",
      null,
    ),
    "admin.local.catecheo.com:3000",
  );
  assert.equal(
    loopbackForwardHost("localhost:3000", null, "http://evil.example"),
    null,
  );
  assert.equal(
    loopbackForwardHost("admin.local.catecheo.com:3000", "http://app.local.catecheo.com:3000/", null),
    null,
  );
});

test("next is kept only on a real host in the same environment", () => {
  const host = "app.local.catecheo.com:3000";
  assert.equal(
    safeNext("http://demo-a.local.catecheo.com:3000/groups", host),
    "http://demo-a.local.catecheo.com:3000/groups",
  );
  assert.equal(safeNext("https://evil.example/phish", host), null);
  assert.equal(safeNext("http://demo-a.preview.catecheo.com/", host), null);
  assert.equal(safeNext("http://st-bart.local.catecheo.com:3000/", host), null);
  assert.equal(safeNext("javascript:alert(1)", host), null);
  assert.equal(safeNext("http://user:pass@demo-a.local.catecheo.com:3000/", host), null);
});

test("one parish goes straight there, and several go to the picker", () => {
  const host = "app.local.catecheo.com:3000";
  assert.equal(
    destinationAfterLogin({
      host,
      next: null,
      parishes: [{ slug: "demo-a" }],
    }),
    "http://demo-a.local.catecheo.com:3000/",
  );
  assert.equal(
    destinationAfterLogin({
      host,
      next: "http://demo-b.local.catecheo.com:3000/",
      parishes: [{ slug: "demo-a" }, { slug: "demo-b" }],
    }),
    "http://demo-b.local.catecheo.com:3000/",
  );
  assert.equal(
    destinationAfterLogin({
      host,
      next: null,
      parishes: [{ slug: "demo-a" }, { slug: "demo-b" }],
    }),
    "/parishes",
  );
});

test("the login cookie is named per environment and shared across parish hosts", () => {
  assert.deepEqual(authCookieOptions("app.local.catecheo.com:3000"), {
    name: "sb-catecheo-local-auth-token",
    domain: ".local.catecheo.com",
    path: "/",
    sameSite: "lax",
    secure: false,
    httpOnly: true,
  });
  assert.equal(authCookieOptions("localhost:3000").domain, undefined);
  assert.equal(authCookieOptions("app.catecheo.com").domain, ".catecheo.com");
  assert.equal(authCookieOptions("app.catecheo.com").secure, true);
  assert.equal(authCookieOptions("app.preview.catecheo.com").name, "sb-catecheo-preview-auth-token");
});
