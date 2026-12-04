import assert from "node:assert/strict";
import { test } from "node:test";

import { classifyHost, isTenantHeader } from "./host.ts";
import { parishGate, type ParishPublic } from "./tenant.ts";

test("classifies each environment and area", () => {
  assert.deepEqual(classifyHost("localhost:3000"), {
    environment: "local",
    area: "app",
    slug: null,
  });
  assert.deepEqual(classifyHost("app.local.catecheo.com:3000"), {
    environment: "local",
    area: "app",
    slug: null,
  });
  assert.deepEqual(classifyHost("admin.preview.catecheo.com"), {
    environment: "preview",
    area: "admin",
    slug: null,
  });
  assert.deepEqual(classifyHost("catecheo.com"), {
    environment: "production",
    area: "marketing",
    slug: null,
  });
  assert.deepEqual(classifyHost("www.catecheo.com"), {
    environment: "production",
    area: "marketing",
    slug: null,
  });
  assert.deepEqual(classifyHost("demo-a.local.catecheo.com"), {
    environment: "local",
    area: "parish",
    slug: "demo-a",
  });
  assert.deepEqual(classifyHost("st-bart.catecheo.com"), {
    environment: "production",
    area: "reserved",
    slug: "st-bart",
  });
  assert.deepEqual(classifyHost("api.preview.catecheo.com"), {
    environment: "preview",
    area: "reserved",
    slug: "api",
  });
  assert.deepEqual(classifyHost("not a host"), {
    environment: "production",
    area: "unknown",
    slug: null,
  });
  assert.deepEqual(classifyHost("-bad.catecheo.com"), {
    environment: "production",
    area: "unknown",
    slug: null,
  });
});

test("a browser tenant header is recognizable so proxy can drop it", () => {
  assert.equal(isTenantHeader("X-Tenant-Id"), true);
  assert.equal(isTenantHeader("x-catecheo-slug"), true);
  assert.equal(isTenantHeader("x-parish-id"), true);
  assert.equal(isTenantHeader("host"), false);
  assert.equal(isTenantHeader("cookie"), false);
});

test("a missing parish 404s and a suspended parish does not open", () => {
  const parish: ParishPublic = {
    id: "1",
    slug: "demo-a",
    name: "Demo A",
    timezone: "America/Chicago",
    defaultLocale: "en",
    status: "active",
  };
  assert.equal(parishGate(null), "missing");
  assert.equal(parishGate({ ...parish, status: "suspended" }), "suspended");
  assert.equal(parishGate(parish), "ready");
});
