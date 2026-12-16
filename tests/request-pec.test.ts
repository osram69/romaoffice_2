import test from "node:test";
import assert from "node:assert/strict";
import { requestSchema } from "@/lib/request";

const hex = "a".repeat(64);
const base = {
  catalogVersion: hex, termsVersion: hex, termsAccepted: true, representativeName: "Mario Rossi", representativeTaxCode: "RSSMRA80A01H501U",
  email: "mario@gmail.com", phone: "+393331234567", months: 12, consent: true,
  startDate: new Date(Date.now() + 7 * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" }),
};
const issues = (extra: object) => { const r = requestSchema.safeParse({ ...base, ...extra }); return r.success ? [] : r.error.issues.map(i => `${i.path.join(".")}:${i.message}`); };

test("buying for a company that already exists requires its PEC, an SDI code no longer replaces it", () => {
  const exists = { companyName: "Acme Srl", companyExists: true };
  assert.deepEqual(issues({ ...exists, companyPec: "acme@pec.it" }), []);
  assert.deepEqual(issues({ ...exists, companyPec: "acme@pec.it", companySdi: "ABC1234" }), []);
  assert.ok(issues({ ...exists }).includes("companyPec:pec-required"));
  assert.ok(issues({ ...exists, companySdi: "ABC1234" }).includes("companyPec:pec-required"), "SDI alone is not enough");
  assert.ok(issues({ ...exists, companyPec: "not-an-email" }).includes("companyPec:invalid-pec"));
});

test("the postal service may be bought by a private citizen: neither PEC nor SDI is required, but a PEC given must be valid", () => {
  const postal = { service: "postal", companyName: "Mario Rossi", companyExists: true, companyTaxCode: "RSSMRA80A01H501U" };
  assert.ok(!issues({ ...postal }).some(i => i.startsWith("companyPec") || i.startsWith("companySdi")));
  assert.ok(!issues({ ...postal, companyPec: "mario@pec.it" }).some(i => i.startsWith("companyPec")));
  assert.ok(issues({ ...postal, companyPec: "not-an-email" }).includes("companyPec:invalid-pec"));
  assert.ok(issues({ ...postal, companySdi: "ab" }).includes("companySdi:invalid-sdi"));
});

test("a company still to be incorporated is not asked for a PEC", () => {
  assert.ok(!issues({ companyName: "Acme Srl", companyExists: false }).some(i => i.startsWith("companyPec")));
});
