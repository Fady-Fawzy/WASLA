// These tests pin which displayed values become call or email links on phones.
import test from "node:test";
import assert from "node:assert/strict";
import { contactHref, contactKindOf } from "./contact.js";

test("contactHref builds mailto and tel links only for real addresses and numbers", () => {
  assert.equal(contactHref("email", " ops@northline.example "), "mailto:ops@northline.example");
  assert.equal(contactHref("phone", "+20 100 555 0199"), "tel:+201005550199");
  assert.equal(contactHref("phone", "(02) 2345-6789"), "tel:0223456789");
  assert.equal(contactHref("email", "not an email"), null);
  assert.equal(contactHref("phone", "—"), null);
  assert.equal(contactHref("phone", "12-34"), null);
  assert.equal(contactHref("phone", undefined), null);
  assert.equal(contactHref("fax", "+20 100 555 0199"), null);
});

test("contactKindOf reads the kind from a fact label", () => {
  assert.equal(contactKindOf("Email"), "email");
  assert.equal(contactKindOf("Client email"), "email");
  assert.equal(contactKindOf("Phone"), "phone");
  assert.equal(contactKindOf("Mobile"), "phone");
  assert.equal(contactKindOf("Address"), null);
  assert.equal(contactKindOf("Telemetry"), null);
});
