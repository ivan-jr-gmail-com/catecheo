import assert from "node:assert/strict";
import { test } from "node:test";

import {
  detectDocument,
  documentPathMatches,
  parseDocumentName,
  parseDocumentType,
} from "./participant-document.ts";

test("a document is a PDF, JPEG, or PNG and keeps a plain file name", () => {
  assert.deepEqual(detectDocument(Uint8Array.of(0x25, 0x50, 0x44, 0x46)), {
    ext: "pdf",
    contentType: "application/pdf",
  });
  assert.equal(detectDocument(Uint8Array.of(0x00, 0x01)), null);
  assert.equal(parseDocumentType("baptism_cert"), "baptism_cert");
  assert.equal(parseDocumentType("resume"), null);
  assert.equal(parseDocumentName("folder/certificate.pdf"), "certificate.pdf");
  assert.equal(parseDocumentName("../secret.pdf"), "secret.pdf");
  assert.equal(parseDocumentName(""), null);
});

test("a stored document path stays inside that person", () => {
  const path = "tenants/parish-a/participants/person-1/documents/doc-1.pdf";
  assert.equal(documentPathMatches(path, "parish-a", "person-1", "doc-1"), true);
  assert.equal(documentPathMatches(path, "parish-b", "person-1", "doc-1"), false);
});
