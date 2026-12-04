import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseParishLocale,
  parseParishName,
  parseParishSlug,
  parseTimeZone,
} from "./platform.ts";

test("a parish address is a short slug and not a reserved name", () => {
  assert.equal(parseParishSlug("  St-Anne "), "st-anne");
  assert.equal(parseParishSlug("admin"), null);
  assert.equal(parseParishSlug("st-bart"), null);
  assert.equal(parseParishSlug("-anne"), null);
  assert.equal(parseParishSlug("a"), "a");
});

test("parish names and time zones stay plain", () => {
  assert.equal(parseParishName("  Saint   Anne "), "Saint Anne");
  assert.equal(parseParishName("Anne\nParish"), null);
  assert.equal(parseTimeZone(""), "America/Chicago");
  assert.equal(parseTimeZone("America/Chicago"), "America/Chicago");
  assert.equal(parseTimeZone("Not/AZone"), null);
  assert.equal(parseParishLocale("es"), "es");
  assert.equal(parseParishLocale("fr"), null);
});
