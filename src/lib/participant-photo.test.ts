import assert from "node:assert/strict";
import { test } from "node:test";

import { detectPhoto, photoObjectPath, photoPathMatches } from "./participant-photo.ts";

test("a photo is a JPEG, PNG, or WebP and stays under the size limit", () => {
  assert.deepEqual(detectPhoto(Uint8Array.of(0xff, 0xd8, 0xff, 0x00)), {
    ext: "jpg",
    contentType: "image/jpeg",
  });
  assert.equal(detectPhoto(Uint8Array.of(0x00, 0x01, 0x02)), null);
  assert.equal(detectPhoto(new Uint8Array(2 * 1024 * 1024 + 1)), null);
});

test("a stored photo path stays inside that person in that parish", () => {
  const path = photoObjectPath("parish-a", "person-1", "jpg");
  assert.equal(photoPathMatches(path, "parish-a", "person-1"), true);
  assert.equal(photoPathMatches(path, "parish-b", "person-1"), false);
  assert.equal(photoPathMatches("tenants/parish-a/participants/person-1/../secret.jpg", "parish-a", "person-1"), false);
});
