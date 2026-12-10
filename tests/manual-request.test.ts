import test from "node:test";
import assert from "node:assert/strict";
import { manualRequestSchema, buildManualRequestEmail } from "@/lib/manual-request";
import type { ProductOffer } from "@/lib/pricing";

const future = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const base = {
  service: "legal_unit", lang: "it", companyName: "Acme Srl", legalForm: "srl_spa_snc", companyExists: false,
  representativeName: "mario rossi", birthPlace: "Roma", birthDate: "1985-12-10",
  residenceAddress: "Via Roma 1", residenceCity: "Roma", residenceCap: "00185", residenceProvince: "rm",
  representativeTaxCode: "RSSMRA85T10A562S", email: "Mario@Example.com", representativePhone: "333 1234567",
  months: "12", startDate: future, consent: true,
};
const exists = {
  ...base, companyExists: true, companyAddress: "Via Milano 2", companyCity: "Roma", companyCap: "00184", companyProvince: "RM",
  companyTaxCode: "12345678901", companyVat: "12345678901", companyRegister: "RM-123456", companyEmail: "info@acme.it", companyPec: "acme@pec.it", companySdi: "",
};
const parse = (o: object) => manualRequestSchema.safeParse(o);
const failedPaths = (o: object) => { const r = parse(o); return r.success ? [] : r.error.issues.map(i => String(i.path[0])); };

test("accepts a complete company being formed and normalizes name, email, phone, province", () => {
  const r = parse({ ...base, representativePhone: "+39 333 1234567" });
  assert.equal(r.success, true); if (!r.success) return;
  assert.equal(r.data.email, "mario@example.com"); assert.equal(r.data.representativePhone, "+393331234567"); assert.equal(r.data.residenceProvince, "RM");
});

test("accepts a complete constituted company", () => {
  assert.equal(parse({ ...exists, representativePhone: "+393331234567" }).success, true);
});

test("rejects phone without international prefix", () => {
  assert.ok(failedPaths({ ...base, representativePhone: "333 1234567" }).includes("representativePhone"));
});

test("rejects constituted company without PEC and SDI", () => {
  assert.ok(failedPaths({ ...exists, companyPec: "", companySdi: "", representativePhone: "+393331234567" }).includes("companyPec"));
});

test("accepts constituted company with SDI only", () => {
  assert.equal(parse({ ...exists, companyPec: "", companySdi: "ABC1234", representativePhone: "+393331234567" }).success, true);
});

test("rejects constituted company missing its address and register", () => {
  const paths = failedPaths({ ...exists, companyAddress: "", companyRegister: "", representativePhone: "+393331234567" });
  assert.ok(paths.includes("companyAddress")); assert.ok(paths.includes("companyRegister"));
});

test("company fields are not required while the company is being formed", () => {
  assert.equal(parse({ ...base, representativePhone: "+393331234567" }).success, true);
});

test("smart contracts only for companies being formed", () => {
  const phone = { representativePhone: "+393331234567" };
  assert.equal(parse({ ...base, ...phone, months: "smart3x24" }).success, true);
  assert.ok(failedPaths({ ...exists, ...phone, months: "smart6x24" }).includes("months"));
});

test("postal requires an existing company and 6 or 12 months", () => {
  const phone = { representativePhone: "+393331234567" };
  assert.ok(failedPaths({ ...base, ...phone, service: "postal", months: "12" }).includes("companyExists"));
  assert.ok(failedPaths({ ...exists, ...phone, service: "postal", months: "24" }).includes("months"));
  assert.equal(parse({ ...exists, ...phone, service: "postal", months: "12" }).success, true);
});

test("rejects past start date, future birth date and missing consent", () => {
  const phone = { representativePhone: "+393331234567" };
  assert.ok(failedPaths({ ...base, ...phone, startDate: "2020-01-01" }).includes("startDate"));
  assert.ok(failedPaths({ ...base, ...phone, birthDate: "2999-01-01" }).includes("birthDate"));
  assert.ok(failedPaths({ ...base, ...phone, consent: false }).includes("consent"));
});

test("the confirmation email lists the data and the SMS verification time", () => {
  const product = { code: "legal_unit", vatBps: 2200, tiers: [{ months: 12, listCents: 60000, offerCents: null, newActivation: false, additionalDomiciliation: false }], newActivationDiscountEnabled: false, additionalDiscountEnabled: false, smart3x24Active: true, smart6x24Active: true } as unknown as ProductOffer;
  const parsed = parse({ ...exists, representativePhone: "+393331234567" }); assert.equal(parsed.success, true); if (!parsed.success) return;
  const mail = buildManualRequestEmail(parsed.data, product, new Date("2026-11-28T10:30:00Z"));
  assert.equal(mail.to, "mario@example.com");
  for (const piece of ["Acme Srl", "+393331234567", "RSSMRA85T10A562S", "acme@pec.it", "SMS", "28/11/2026"]) assert.ok(mail.text.includes(piece), piece);
});

test("the standard offer email points to the online request form", async () => {
  const { buildStandardOfferEmail } = await import("@/lib/standard-offer-email");
  const product = { code: "legal_unit", vatBps: 2200, tiers: [], newActivationDiscountEnabled: false, additionalDiscountEnabled: false, offerValidUntil: null, termsRevision: "x", version: "x".repeat(64), addons: ["legal_office_hours", "legal_secretary", "legal_archive", "legal_forwarding", "legal_extra_opening", "extra_opening", "registered_mail", "mail_forwarding"].map(code => ({ code, titleIt: code, titleEn: code, priceCents: 1000, annualCents: 0, billing: "monthly", maxQuantity: 1, selectable: true })), smart3x24Active: false, smart6x24Active: false, onlineDiscountEnabled: false, onlineDiscountBps: 0, includedOpenings: 0, additionalDiscountBps: 0, newActivationDiscountBps: 0, paymentSettings: {} } as unknown as ProductOffer;
  const base = { requestId: "00000000-0000-4000-8000-000000000000", service: "legal_unit" as const, title: "Mr" as const, firstName: "Mario", lastName: "Rossi", email: "m@example.com", notes: "", consent: true as const };
  const it = buildStandardOfferEmail({ ...base, lang: "it" }, product);
  assert.ok(it.text.includes("/richiesta-domiciliazione.html?service=legal_unit"));
  assert.equal(it.attachments, undefined, "no PDF attached: the customer fills in the online form");
  assert.ok(!/in allegato|restituire compilato/i.test(it.text));
  assert.match(it.html, /<a href="https?:\/\/[^"]+\/richiesta-domiciliazione\.html\?service=legal_unit"/, "the link is clickable in the HTML body");
  const en = buildStandardOfferEmail({ ...base, lang: "en" }, product);
  assert.ok(en.text.includes("/en/domiciliation-request.html?service=legal_unit"));
  assert.equal(en.attachments, undefined);
  assert.match(en.html, /<a href="https?:\/\/[^"]+\/en\/domiciliation-request\.html\?service=legal_unit"/);
});

test("the standard offer email lays out prices, the new-activation example and the online steps", async () => {
  const { buildStandardOfferEmail } = await import("@/lib/standard-offer-email");
  const addon = (code: string, priceCents: number) => ({ code, titleIt: code, titleEn: code, priceCents, annualCents: 0, billing: "monthly", maxQuantity: 5, selectable: true });
  const tier = (months: number, listCents: number, offerCents: number | null, newActivation = false) => ({ months, listCents, offerCents, newActivation, additionalDomiciliation: true });
  const product = { code: "legal_unit", vatBps: 2200, tiers: [tier(6, 48000, 38000, true), tier(12, 66000, 55000, true), tier(36, 142000, 115000)], newActivationDiscountEnabled: true, newActivationDiscountBps: 1000, additionalDiscountEnabled: true, additionalDiscountBps: 1000, offerValidUntil: "2999-12-31T22:59:59Z", termsRevision: "x", version: "x".repeat(64), addons: ["legal_office_hours", "legal_secretary", "legal_archive", "legal_extra_opening", "legal_forwarding"].map(c => addon(c, 1000)), smart3x24Active: true, smart6x24Active: false, includedOpenings: 5, onlineDiscountEnabled: false, onlineDiscountBps: 0, paymentSettings: { cardProcessor: "none", paypalEnabled: false, bankTransferEnabled: true } } as unknown as ProductOffer;
  const base = { requestId: "00000000-0000-4000-8000-000000000000", service: "legal_unit" as const, title: "Ms" as const, firstName: "Anna", lastName: "Verdi", email: "a@example.com", notes: "Vorrei spostare la sede", consent: true as const };
  const mail = buildStandardOfferEmail({ ...base, lang: "it" }, product);
  assert.ok(mail.text.includes("Gentile Sig.ra Anna Verdi,") && mail.text.includes("Vorrei spostare la sede"));
  assert.ok(mail.text.includes("1.420,00") && mail.text.includes("1.150,00"), "thousands separator on four-digit prices");
  assert.ok(mail.text.includes("account per accedere all’Area Clienti") && mail.text.includes("in autonomia"), "the reply email will carry the Area Clienti account, where contract and ID document can be uploaded");
  assert.ok(mail.html.includes("Area Clienti"));
  assert.ok(mail.text.replace(/ /g, " ").includes("Esempio: contratto di 12 mesi, attivazione al costo di 495,00 € + IVA e rinnovi successivi al costo di 550,00 € + IVA"), "example: 550 - 10% = 495");
  assert.ok(mail.text.includes("(6 e 12 mesi)") && mail.text.includes("Smart-Start 3+24") && !mail.text.includes("Smart-Start 6+24"));
  assert.ok(/COME PROCEDERE/.test(mail.text) && mail.text.includes("non c’è nulla da stampare"));
  assert.ok(!/ROMA OFFICESHARING\nCube Engineering/.test(mail.text), "the company signature is added by the mailer, not written here too");
  assert.ok(mail.html.includes("line-through") && mail.html.includes("Compila il modulo online"));
  assert.equal((mail.html.match(/https?:\/\/[^"<\s]+richiesta-domiciliazione\.html\?service=legal_unit/g) ?? []).length >= 3, true, "link at the top, in the button and in the fallback line");
  const expired = buildStandardOfferEmail({ ...base, lang: "it" }, { ...product, offerValidUntil: "2000-01-01T00:00:00Z" } as ProductOffer);
  assert.ok(!expired.text.includes("Esempio:") && !expired.text.includes("(*)") && !expired.html.includes("line-through"), "no offer column once the offers have expired");
});

// ---- address type (sede legale / unità locale / sede secondaria) --------------------------------------------------
const hoursProduct = { code: "legal_unit", vatBps: 2200, tiers: [{ months: 12, listCents: 60000, offerCents: null, newActivation: false, additionalDomiciliation: false }], newActivationDiscountEnabled: false, additionalDiscountEnabled: false, smart3x24Active: false, smart6x24Active: false,
  addons: [{ code: "legal_office_hours", titleIt: "Affitto ufficio temporaneo attrezzato", titleEn: "Temporary equipped office rental", priceCents: 2500, annualCents: 0, billing: "per_hour", maxQuantity: 1, selectable: false }] } as unknown as ProductOffer;
const mailFor = (extra: object) => {
  const parsed = parse({ ...exists, representativePhone: "+393331234567", ...extra }); assert.equal(parsed.success, true); if (!parsed.success) throw new Error("invalid fixture");
  return buildManualRequestEmail(parsed.data, hoursProduct, new Date("2026-11-28T10:30:00Z")).text;
};

test("without an address type the request is a registered office and the email says so", () => {
  const text = mailFor({});
  assert.match(text, /Tipologia: Sede legale/);
  assert.doesNotMatch(text, /Ore ufficio incluse|INPS/);
});

test("a local unit email lists the 5 office hours at the catalogue price and the INPS warning", () => {
  const text = mailFor({ addressType: "local_unit" });
  assert.match(text, /Tipologia: Unità locale/);
  assert.match(text, /Ore ufficio incluse: 5 × 25,00/);
  assert.ok(text.includes("Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori."));
  assert.match(text, /Contratto: 12 mesi: .*600,00/);
});

test("a secondary office email has the stable-representative notice and no hours", () => {
  const text = mailFor({ addressType: "secondary_office" });
  assert.match(text, /Tipologia: Sede secondaria/);
  assert.match(text, /rappresentante stabile/);
  assert.doesNotMatch(text, /Ore ufficio incluse/);
});

test("a local unit or secondary office needs an existing company and the legal-address service", () => {
  assert.ok(failedPaths({ ...base, addressType: "local_unit", representativePhone: "+393331234567" }).includes("addressType"));
  assert.ok(failedPaths({ ...exists, service: "postal", months: "6", addressType: "secondary_office", representativePhone: "+393331234567" }).includes("addressType"));
  assert.equal(parse({ ...exists, addressType: "local_unit", representativePhone: "+393331234567" }).success, true);
  assert.ok(!parse({ ...exists, addressType: "villa", representativePhone: "+393331234567" }).success);
});
