import assert from "node:assert/strict";
import test from "node:test";
import { bankTransfer } from "../src/lib/pricing";

test("the bank transfer reason names the company, then the practice reference", () => {
  assert.equal(bankTransfer("it", "legal_unit", "Esempio Innovazione S.r.l.", "MBTMRT-261201-1212-DSL").reason, "Domiciliazione Sede Legale - Esempio Innovazione S.r.l. - Rif. MBTMRT-261201-1212-DSL");
  assert.equal(bankTransfer("en", "legal_unit", "Acme Ltd", "AAA-1").reason, "Registered Office Address - Acme Ltd - Ref. AAA-1");
  assert.equal(bankTransfer("it", "postal", "Acme Srl", "AAA-1").reason, "Domiciliazione Postale - Acme Srl - Rif. AAA-1");
});

test("extra spaces are collapsed and a very long name is capped", () => {
  assert.equal(bankTransfer("it", "legal_unit", "  Acme   Srl  ", "R1").reason, "Domiciliazione Sede Legale - Acme Srl - Rif. R1");
  const reason = bankTransfer("it", "legal_unit", "X".repeat(200), "RSSMRA-261201-1015-DSL").reason;
  assert.ok(reason.length <= 140, `${reason.length} characters`);
});

test("without a name or a reference the reason is just the service", () => {
  assert.equal(bankTransfer("it", "legal_unit").reason, "Domiciliazione Sede Legale");
  assert.equal(bankTransfer("it", "legal_unit", "", "R1").reason, "Domiciliazione Sede Legale");
});
