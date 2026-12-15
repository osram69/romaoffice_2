import test from "node:test";
import assert from "node:assert/strict";
import { quote, shortServiceLabel, bankTransfer, type ProductOffer } from "@/lib/pricing";
import { addressTypeNotices, addressTypeLabel, ADDRESS_TYPES, LOCAL_UNIT_HOURS } from "@/lib/address-type";

const hoursAddon = { code: "legal_office_hours", titleIt: "Affitto ufficio temporaneo attrezzato", titleEn: "Temporary equipped office rental", priceCents: 2500, annualCents: 0, billing: "per_hour", maxQuantity: 1, selectable: false };
const tiers = [
  { months: 6, listCents: 35000, offerCents: 30000, newActivation: true, additionalDomiciliation: true },
  { months: 12, listCents: 65000, offerCents: 55000, newActivation: true, additionalDomiciliation: true },
];
const base = {
  code: "legal_unit", vatBps: 2200, additionalDiscountBps: 1000, additionalDiscountEnabled: true,
  newActivationDiscountBps: 1000, newActivationDiscountEnabled: true, offerValidUntil: null, termsRevision: "t", version: "v",
  tiers, addons: [hoursAddon], smart3x24Active: false, smart6x24Active: false, onlineDiscountEnabled: true, onlineDiscountBps: 500, includedOpenings: 5,
  paymentSettings: {},
};
const product = base as unknown as ProductOffer;
const noHoursCatalog = { ...base, addons: [] } as unknown as ProductOffer;
const postal = { ...base, code: "postal", tiers: [{ months: 6, listCents: 30000, offerCents: 28000, newActivation: false, additionalDomiciliation: false }] } as unknown as ProductOffer;

test("a registered-office quote is the same with or without the address type", () => {
  const plain = quote(product, { months: 12 })!;
  const typed = quote(product, { months: 12, addressType: "registered_office" })!;
  assert.equal(typed.totalCents, plain.totalCents);
  assert.deepEqual(typed.addonLines, []);
  assert.equal(typed.addressType, "registered_office");
});

test("a local unit adds 5 office hours at the catalogue price, VAT included in the total", () => {
  const sede = quote(product, { months: 12 })!;
  const unit = quote(product, { months: 12, addressType: "local_unit" })!;
  assert.equal(unit.addonLines.length, 1);
  assert.deepEqual({ code: unit.addonLines[0].code, quantity: unit.addonLines[0].quantity, totalCents: unit.addonLines[0].totalCents }, { code: "legal_office_hours", quantity: LOCAL_UNIT_HOURS, totalCents: 12500 });
  assert.equal(unit.netCents, unit.serviceNetCents + 12500);
  assert.equal(unit.vatCents, Math.round(unit.netCents * 0.22));
  assert.equal(unit.renewalBaseCents, sede.renewalBaseCents);
});

test("discounts and discount codes never reduce the office hours", () => {
  const plain = quote(product, { months: 12, addressType: "local_unit" })!;
  const discounted = quote(product, { months: 12, addressType: "local_unit", newActivation: true, additionalDomiciliation: true, onlineActivation: true, discountCode: { code: "X", bps: 1000 } })!;
  assert.equal(discounted.addonLines[0].totalCents, 12500);
  assert.ok(discounted.serviceNetCents < plain.serviceNetCents);
  assert.equal(discounted.netCents, discounted.serviceNetCents + 12500);
});

test("a secondary office is priced like a registered office", () => {
  const sede = quote(product, { months: 12 })!;
  const second = quote(product, { months: 12, addressType: "secondary_office" })!;
  assert.equal(second.totalCents, sede.totalCents);
  assert.deepEqual(second.addonLines, []);
});

test("a local unit without the office-hours item in the catalogue cannot be quoted", () => {
  assert.equal(quote(noHoursCatalog, { months: 12, addressType: "local_unit" }), null);
});

test("the postal service ignores the address type", () => {
  const plain = quote(postal, { months: 6 })!;
  const typed = quote(postal, { months: 6, addressType: "local_unit" })!;
  assert.equal(typed.totalCents, plain.totalCents);
  assert.deepEqual(typed.addonLines, []);
});

test("notices: INPS warning verbatim, hours stated, IT and EN stay in step", () => {
  const it = addressTypeNotices("local_unit", "it", "25€");
  assert.ok(it.includes("Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori."));
  assert.ok(it.some(n => n.includes("5 ore") && n.includes("25€")));
  assert.ok(it.some(n => n.includes("non è responsabile") && n.includes("non è rimborsabile")));
  assert.ok(addressTypeNotices("secondary_office", "it", "25€").some(n => n.includes("rappresentante stabile")));
  for (const type of ADDRESS_TYPES) assert.equal(addressTypeNotices(type, "en", "€25.00").length, addressTypeNotices(type, "it", "25€").length, type);
  assert.deepEqual(addressTypeNotices("registered_office", "it", "25€"), []);
  assert.deepEqual(ADDRESS_TYPES.map(t => addressTypeLabel(t, "it")), ["Sede legale", "Unità locale", "Sede secondaria"]);
});

test("the service label and the bank-transfer reason name the address type", () => {
  assert.equal(shortServiceLabel("legal_unit", "it"), "Domiciliazione Sede Legale");
  assert.equal(shortServiceLabel("legal_unit", "it", "local_unit"), "Domiciliazione Unità Locale");
  assert.equal(shortServiceLabel("legal_unit", "it", "secondary_office"), "Domiciliazione Sede Secondaria");
  assert.equal(shortServiceLabel("postal", "it", "local_unit"), "Domiciliazione Postale");
  assert.ok(bankTransfer("it", "legal_unit", "Esempio S.r.l.", "RIF", "local_unit").reason.startsWith("Domiciliazione Unità Locale - Esempio S.r.l."));
});

// ---- Task 2: terms text per address type ------------------------------------------------------------------------
import { createHash } from "node:crypto";
import { termsText } from "@/lib/offer-terms";

const termsAddons = [
  hoursAddon,
  { code: "legal_secretary", titleIt: "Segreteria", titleEn: "Secretary", priceCents: 4000, annualCents: 5000, billing: "monthly", maxQuantity: 1, selectable: true },
  { code: "legal_extra_opening", titleIt: "Apertura", titleEn: "Opening", priceCents: 150, annualCents: 0, billing: "per_envelope", maxQuantity: 1, selectable: false },
  { code: "legal_archive", titleIt: "Archivio", titleEn: "Archive", priceCents: 800, annualCents: 0, billing: "monthly", maxQuantity: 5, selectable: true },
  { code: "legal_forwarding", titleIt: "Inoltro", titleEn: "Forwarding", priceCents: 1000, annualCents: 0, billing: "per_shipment", maxQuantity: 1, selectable: false },
];
const termsProduct = { ...base, addons: termsAddons } as unknown as ProductOffer;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

test("the registered-office terms are exactly what they were before address types", () => {
  assert.equal(termsText(termsProduct, "it"), termsText(termsProduct, "it", "registered_office"));
  assert.equal(termsText(termsProduct, "en"), termsText(termsProduct, "en", "registered_office"));
  assert.equal(sha(termsText(termsProduct, "it")), "a70cacebc087b91d1909f8ee3ece3fef244cedfe6f9b486459cfe4fae2c8d898");
  assert.equal(sha(termsText(termsProduct, "en")), "73bacccb46fe82f74bfa41de7df8d4bb97e09f5772992c4e5ff2465b92010eaf");
});

test("local-unit terms state the hours, the no-refund rule and the INPS warning", () => {
  const it = termsText(termsProduct, "it", "local_unit");
  assert.match(it, /5 ore/);
  assert.match(it, /non è rimborsabile/);
  assert.match(it, /non è responsabile dell’eventuale indisponibilità delle sale/);
  assert.ok(it.includes("Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori."));
  assert.match(it, /5 ore di utilizzo ufficio \(25€ \+ IVA\/ora\)/);
  assert.match(termsText(termsProduct, "en", "local_unit"), /Warning: our address cannot be given to INPS/);
});

test("secondary-office terms mention the stable representative and INPS but no hours", () => {
  const it = termsText(termsProduct, "it", "secondary_office");
  assert.match(it, /rappresentante stabile/);
  assert.match(it, /INPS/);
  assert.doesNotMatch(it, /5 ore di utilizzo/);
});

test("postal terms do not change with the address type", () => {
  const postalProduct = { ...postal, addons: [
    { code: "virtual_secretary", titleIt: "S", titleEn: "S", priceCents: 4000, annualCents: 5000, billing: "monthly", maxQuantity: 1, selectable: true },
    { code: "extra_opening", titleIt: "A", titleEn: "A", priceCents: 100, annualCents: 0, billing: "per_envelope", maxQuantity: 1, selectable: false },
    { code: "archive", titleIt: "A", titleEn: "A", priceCents: 600, annualCents: 0, billing: "monthly", maxQuantity: 5, selectable: true },
    { code: "personal_fax", titleIt: "F", titleEn: "F", priceCents: 1500, annualCents: 0, billing: "monthly", maxQuantity: 1, selectable: true },
    { code: "registered_mail", titleIt: "R", titleEn: "R", priceCents: 500, annualCents: 0, billing: "per_letter", maxQuantity: 1, selectable: false },
    { code: "fax_send", titleIt: "F", titleEn: "F", priceCents: 100, annualCents: 0, billing: "per_fax", maxQuantity: 1, selectable: false },
    { code: "mail_forwarding", titleIt: "M", titleEn: "M", priceCents: 1000, annualCents: 0, billing: "per_shipment", maxQuantity: 1, selectable: false },
  ] } as unknown as ProductOffer;
  assert.equal(termsText(postalProduct, "it", "local_unit"), termsText(postalProduct, "it"));
});

// ---- Task 3: online request schema ------------------------------------------------------------------------------
import { requestSchema } from "@/lib/request";

const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });
const hex64 = "a".repeat(64);
const validRequest = (extra: Record<string, unknown> = {}) => ({
  lang: "it", service: "legal_unit", catalogVersion: hex64, termsVersion: hex64, termsAccepted: true,
  companyExists: true, companyName: "Acme Srl", companyPec: "acme@pec.it",
  representativeFirstName: "Mario", representativeLastName: "Rossi", representativeTaxCode: "RSSMRA85T10A562S",
  email: "mario@example.com", phone: "+393331234567", months: 12, startDate: tomorrow, consent: true, ...extra,
});

test("an online request without the address type is a registered office", () => {
  const parsed = requestSchema.safeParse(validRequest());
  assert.ok(parsed.success);
  assert.equal(parsed.data.addressType, "registered_office");
});

test("a local unit or a secondary office is accepted for an existing company", () => {
  for (const addressType of ["local_unit", "secondary_office"]) {
    const parsed = requestSchema.safeParse(validRequest({ addressType }));
    assert.ok(parsed.success, addressType);
    assert.equal(parsed.data.addressType, addressType);
  }
});

test("a local unit for a company not yet incorporated is rejected", () => {
  const parsed = requestSchema.safeParse(validRequest({ addressType: "local_unit", companyExists: false }));
  assert.ok(!parsed.success);
  assert.ok(parsed.error.issues.some(i => i.message === "address-type-needs-existing-company" && i.path[0] === "addressType"));
});

test("an address type on the postal service, or an unknown one, is rejected", () => {
  const postalRequest = requestSchema.safeParse(validRequest({ service: "postal", months: 6, companyTaxCode: "RSSMRA85T10A562S", addressType: "local_unit" }));
  assert.ok(!postalRequest.success);
  assert.ok(postalRequest.error.issues.some(i => i.message === "address-type-invalid"));
  assert.ok(!requestSchema.safeParse(validRequest({ addressType: "villa" })).success);
});

test("the price recomputed when the order is paid equals the price stored when it was created", () => {
  const data = requestSchema.parse(validRequest({ addressType: "local_unit" }));
  const created = quote(product, { ...data, onlineActivation: true, discountCode: null })!;
  const again = quote(product, { ...data, onlineActivation: true, discountCode: null })!;
  assert.equal(created.addressType, "local_unit");
  assert.equal(again.totalCents, created.totalCents);
});

// ---- Task 5: documents (PDF, confirmation email) -----------------------------------------------------------------
import { PDFDocument } from "pdf-lib";
import { buildRequestPdf } from "@/lib/pdf";
import { buildConfirmationEmail } from "@/lib/order-email";

const pdfProduct = { ...base, addons: termsAddons, paymentSettings: { cardProcessor: "stripe", paypalEnabled: true, bankTransferEnabled: true } } as unknown as ProductOffer;
async function pdfPages(addressType: string) {
  const data = requestSchema.parse(validRequest({ addressType }));
  const priced = quote(pdfProduct, { ...data, onlineActivation: true, discountCode: null })!;
  const bytes = await buildRequestPdf({ data, lang: "it", shortRef: "RSSMRA-261211-1000-DSL", paymentMethod: "bank_transfer", product: pdfProduct, priced, createdAt: new Date("2026-12-10T10:00:00Z") });
  return (await PDFDocument.load(bytes)).getPageCount();
}

test("the authorization-to-use-the-address page is only added for a registered office", async () => {
  const sede = await pdfPages("registered_office");
  assert.equal(await pdfPages("local_unit"), sede - 1);
  assert.equal(await pdfPages("secondary_office"), sede - 1);
});

test("the confirmation email names the address type and keeps the office-hours line", () => {
  const mail = buildConfirmationEmail({
    lang: "it", postal: false, serviceName: "Domiciliazione Sede Legale / Unità Locale", addressTypeLabel: "Unità locale", shortRef: "REF", durationText: "12 mesi", startDate: "2026-12-20",
    representativeName: "Mario Rossi", representativeTaxCode: "RSSMRA85T10A562S", email: "mario@example.com", phone: "+393331234567",
    addonLines: [{ label: "Affitto ufficio temporaneo attrezzato × 5", amount: "125,00 € + IVA" }], net: "675,00 €", vat: "148,50 €", vatPercent: "22%", total: "823,50 €",
    paymentMethod: "stripe", paymentLabel: "Stripe", account: null, areaUrl: "https://www.romaofficesharing.it/area-clienti.html",
  });
  assert.match(mail.text, /Tipologia: Unità locale/);
  assert.match(mail.html, /Unità locale/);
  assert.match(mail.text, /Affitto ufficio temporaneo attrezzato × 5/);
});

test("an order saved before address types existed (no value) still gets the authorization page", async () => {
  const data = requestSchema.parse(validRequest());
  const legacy = { ...data } as Partial<typeof data>; delete legacy.addressType;
  const priced = quote(pdfProduct, { ...data, onlineActivation: true, discountCode: null })!;
  const bytes = await buildRequestPdf({ data: legacy as typeof data, lang: "it", shortRef: "RSSMRA-261211-1000-DSL", paymentMethod: "bank_transfer", product: pdfProduct, priced, createdAt: new Date("2026-12-10T10:00:00Z") });
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), await pdfPages("registered_office"));
});

// ---- Task 7: the virtual assistant tells the three address types apart --------------------------------------------
import { knowledgeText, INSTRUCTIONS, addressTypesLiveText } from "@/lib/concierge-knowledge";

test("the assistant's site knowledge explains the three address types without quoting a price", () => {
  const text = knowledgeText();
  const start = text.indexOf("Tipologie di sede"); assert.ok(start >= 0, "paragraph missing");
  const block = text.slice(start, start + 2600);
  for (const word of [/sede legale/i, /unità locale/i, /sede secondaria/i, /Registro imprese/, /rappresentante stabile/, /commercialista/]) assert.match(block, word);
  assert.doesNotMatch(block, /125|25 ?€|25,00/);
});

test("the assistant must not promise acceptance by Camera di Commercio or INPS", () => {
  assert.match(INSTRUCTIONS, /Camera di Commercio/);
  assert.match(INSTRUCTIONS, /INPS/);
});

test("live facts carry the office-hours price from the catalogue and the INPS warning; no hours addon means no line", () => {
  const live = addressTypesLiveText({ legal_unit: pdfProduct } as never);
  assert.match(live, /5 ore/); assert.match(live, /25,00\s€/); assert.match(live, /125,00\s€/);
  assert.match(live, /Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori\./);
  const without = addressTypesLiveText({ legal_unit: { ...pdfProduct, addons: [] } } as never);
  assert.equal(without, "");
});

test("the office hours can never be picked by the customer, even if staff made the catalogue item selectable", () => {
  const selectable = { ...pdfProduct, addons: (pdfProduct as unknown as { addons: { code: string }[] }).addons.map(a => a.code === "legal_office_hours" ? { ...a, selectable: true, maxQuantity: 40 } : a) } as unknown as ProductOffer;
  const input = { months: 12, newActivation: false, additionalDomiciliation: false, onlineActivation: true, discountCode: null };
  assert.equal(quote(selectable, { ...input, addressType: "local_unit", addons: [{ code: "legal_office_hours", quantity: 10 }] }), null);
  assert.equal(quote(selectable, { ...input, addons: [{ code: "legal_office_hours", quantity: 1 }] }), null);
  const plain = quote(selectable, { ...input, addressType: "local_unit" })!;
  assert.equal(plain.addonLines.filter(l => l.code === "legal_office_hours").length, 1);
});

// ---- the assistant knows the rules of the standard domiciliation contract ----------------------------------------
test("the assistant knows the contract rules: SCIA, INPS/INAIL, catastrophe policy, signs, parcels, penalties", () => {
  const text = knowledgeText();
  const start = text.indexOf("Regole del contratto di domiciliazione"); assert.ok(start >= 0, "contract section missing");
  const block = text.slice(start, start + 9000);
  for (const word of [/SCIA/, /dati catastali/, /INPS/, /INAIL/, /polizza catastrofale/i, /L\. 213\/2023/, /D\.M\. 18\/2025/, /targhe/, /citofono/, /35 x 40 x 20/, /3 kg/, /5 aperture/, /Guardia di Finanza/, /antiriciclaggio/i, /preavviso/i, /Allegato 2/])
    assert.match(block, word, String(word));
  assert.match(block, /non è tenuto a stipulare/);
  assert.match(block, /commercialista/);
});

test("the assistant may quote the fixed amounts of the standard contract, but only as contract conditions", () => {
  assert.match(INSTRUCTIONS, /contratto standard/);
});

test("the confirmation email repeats the address-type notices (rooms, refund, INPS) and escapes them", () => {
  const notices = addressTypeNotices("local_unit", "it", "25,00 €");
  const mail = buildConfirmationEmail({
    lang: "it", postal: false, serviceName: "Domiciliazione Sede Legale / Unità Locale", addressTypeLabel: "Unità locale", addressNotices: [...notices, "<b>x</b>"], shortRef: "REF", durationText: "12 mesi", startDate: "2026-12-20",
    representativeName: "Mario Rossi", representativeTaxCode: "RSSMRA85T10A562S", email: "mario@example.com", phone: "+393331234567",
    addonLines: [], net: "675,00 €", vat: "148,50 €", vatPercent: "22%", total: "823,50 €", paymentMethod: "stripe", paymentLabel: "Stripe", account: null, areaUrl: "https://www.romaofficesharing.it/area-clienti.html",
  });
  for (const n of notices) { assert.ok(mail.text.includes(n), n); assert.ok(mail.html.includes(n.replace(/’/g, "’")), n); }
  assert.ok(mail.html.includes("&lt;b&gt;x&lt;/b&gt;") && !mail.html.includes("<b>x</b>"));
  const plain = buildConfirmationEmail({ ...(JSON.parse("{}")), lang: "it", postal: false, serviceName: "S", shortRef: "R", durationText: "1", startDate: "2026-12-20", representativeName: "M", representativeTaxCode: "X", email: "a@b.it", phone: "1", addonLines: [], net: "1", vat: "1", vatPercent: "22%", total: "1", paymentMethod: "stripe", paymentLabel: "Stripe", account: null, areaUrl: "https://x" });
  assert.doesNotMatch(plain.text, /INPS/);
});

test("the assistant says a new company's contract must start on the incorporation date (or a few days before)", () => {
  const text = knowledgeText();
  const start = text.indexOf("Società ancora da costituire"); assert.ok(start >= 0, "section missing");
  const block = text.slice(start, start + 2500);
  assert.match(block, /visura/);
  assert.match(block, /data di costituzione/);
  assert.match(block, /decorrenza[^.]*(coincid|antecedente)|(coincid|antecedente)[^.]*decorrenza/);
  assert.match(block, /pochi giorni/);
  assert.match(block, /non (consigliare|suggerire)[^.]*(successiv|posticipa)/i); // never advise a later start to postpone payment
});
