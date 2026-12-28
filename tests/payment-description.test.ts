import test from "node:test";
import assert from "node:assert/strict";
import { paymentDescription } from "@/lib/payment-description";

const base = { practiceRef: "RSSMRA-261216-0735-DSL", companyName: "Esempio S.r.l.", serviceLabel: "Domiciliazione Sede Legale", months: "12 mesi", buyerName: "Mario Rossi", taxCode: "RSSMRA80A01H501U", lang: "it" as const };

test("the payment description names the company (or future company) instead of the kind of service", () => {
  assert.equal(paymentDescription(base), "RSSMRA-261216-0735-DSL — Domiciliazione Esempio S.r.l. — 12 mesi — Mario Rossi (CF RSSMRA80A01H501U)");
  assert.equal(paymentDescription({ ...base, companyName: "  Esempio \n  S.r.l. " }), paymentDescription(base));
  assert.equal(paymentDescription({ ...base, lang: "en", months: "12 months" }), "RSSMRA-261216-0735-DSL — Business address Esempio S.r.l. — 12 months — Mario Rossi (CF RSSMRA80A01H501U)");
});

test("without a company name the service label is kept", () => {
  assert.equal(paymentDescription({ ...base, companyName: " " }), "RSSMRA-261216-0735-DSL — Domiciliazione Sede Legale — 12 mesi — Mario Rossi (CF RSSMRA80A01H501U)");
});

test("the description never exceeds PayPal's 127 characters: the buyer's name goes first, then the company is shortened", () => {
  const long = paymentDescription({ ...base, companyName: "Società Italiana Servizi Integrati S.r.l.", buyerName: "Maria Antonietta Della Valle" });
  assert.ok(long.length <= 127);
  assert.equal(long, "RSSMRA-261216-0735-DSL — Domiciliazione Società Italiana Servizi Integrati S.r.l. — 12 mesi — CF RSSMRA80A01H501U");
  const longest = paymentDescription({ ...base, companyName: "A".repeat(200) });
  assert.equal(longest.length, 127);
  assert.match(longest, /^RSSMRA-261216-0735-DSL — Domiciliazione A+… — 12 mesi — CF RSSMRA80A01H501U$/);
});
