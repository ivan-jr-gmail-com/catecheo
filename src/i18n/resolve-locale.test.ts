import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { resolveLocale } from "./locales.ts";

test("a saved choice wins over the visitor language", () => {
  assert.equal(resolveLocale("es", "en-US,en;q=0.9"), "es");
  assert.equal(resolveLocale("en", "es-MX,es;q=0.9"), "en");
});

test("an unknown choice falls through to Accept-Language", () => {
  assert.equal(resolveLocale("fr", "es-MX,es;q=0.8,en;q=0.7"), "es");
  assert.equal(resolveLocale(undefined, "en-US,en;q=0.8"), "en");
});

test("quality values are honored", () => {
  assert.equal(resolveLocale(null, "es;q=0.2,en;q=0.9"), "en");
});

test("the fallback is English", () => {
  assert.equal(resolveLocale(null, null), "en");
  assert.equal(resolveLocale(null, "fr-FR,fr;q=0.9"), "en");
});

test("English and Spanish dictionaries have the same keys", () => {
  const en = JSON.parse(
    readFileSync(new URL("./dictionaries/en.json", import.meta.url), "utf8"),
  );
  const es = JSON.parse(
    readFileSync(new URL("./dictionaries/es.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(keys(es), keys(en));
});

function keys(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      keys(item, prefix ? `${prefix}.${index}` : String(index)),
    );
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      keys(child, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [prefix];
}
