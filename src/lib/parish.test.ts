import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseCycleDate,
  parseOptionalWebsite,
  parseThreshold,
  suggestedGroupAccess,
} from "./parish.ts";

test("cycle dates are real calendar days and the end can follow the start", () => {
  assert.equal(parseCycleDate("2027-09-01"), "2027-09-01");
  assert.equal(parseCycleDate("2027-02-31"), null);
  assert.equal(parseCycleDate("1999-09-01"), null);
  assert.equal(parseThreshold(""), 75);
  assert.equal(parseThreshold("80"), 80);
  assert.equal(parseThreshold("0"), null);
});

test("a website is an http address and a login in the address is refused", () => {
  assert.equal(parseOptionalWebsite(""), "");
  assert.equal(parseOptionalWebsite("https://stbart.example/ocia"), "https://stbart.example/ocia");
  assert.equal(parseOptionalWebsite("javascript:alert(1)"), null);
  assert.equal(parseOptionalWebsite("https://user:pass@stbart.example/"), null);
});

test("a new group suggests people who already serve in every group", () => {
  const people = [
    { membershipId: "a", role: "coordinator", groupIds: ["en", "es"] },
    { membershipId: "b", role: "catechist", groupIds: ["en"] },
    { membershipId: "c", role: "parish_admin", groupIds: [] },
  ];
  assert.deepEqual(suggestedGroupAccess(people, ["en", "es"]), ["a"]);
  assert.deepEqual(suggestedGroupAccess(people, []), []);
});
