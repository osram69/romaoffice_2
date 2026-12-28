import type { PaymentSettings } from "./payment-copy";
import { DEFAULT_ADDRESS_TYPE, LOCAL_UNIT_HOURS, OFFICE_HOURS_ADDON, isAddressType, type AddressType } from "./address-type";
export type Lang = "it" | "en";
export type ServiceCode = "legal_unit" | "postal";
export type DurationMonths = 3 | 6 | 12 | 24 | 36 | 48;
export type PaymentMethod = "stripe" | "paypal" | "sumup" | "bank_transfer" | "on_site";
export type PriceTier = { months: number; listCents: number; offerCents: number | null; newActivation: boolean; additionalDomiciliation: boolean };
export type Addon = { code: string; titleIt: string; titleEn: string; priceCents: number; annualCents: number; billing: string; maxQuantity: number; selectable: boolean };
export type SelectedAddon = { code: string; quantity: number };
export type ProductOffer = { code: ServiceCode; vatBps: number; additionalDiscountBps: number; additionalDiscountEnabled: boolean; newActivationDiscountBps: number; newActivationDiscountEnabled: boolean; offerValidUntil: string | null; termsRevision: string; version: string; tiers: PriceTier[]; addons: Addon[]; smart3x24Active: boolean; smart6x24Active: boolean; onlineDiscountEnabled: boolean; onlineDiscountBps: number; includedOpenings: number; paymentSettings: PaymentSettings };
export type Catalog = Record<ServiceCode, ProductOffer>;
export type Quote = {
  service: ServiceCode; catalogVersion: string; months: number; listCents: number; baseCents: number; offerApplied: boolean;
  newActivationDiscountCents: number; additionalDomiciliationDiscountCents: number; onlineDiscountCents: number; discountCodeCents: number; discountCode: string | null; discountCodeBps: number; serviceNetCents: number;
  addonLines: (SelectedAddon & { titleIt: string; titleEn: string; monthlyCents: number; annualCents: number; totalCents: number })[];
  addonsCents: number; addressType: AddressType; netCents: number; vatBps: number; vatCents: number; totalCents: number; renewalBaseCents: number; newActivationEligible: boolean; additionalDomiciliationEligible: boolean; onlineDiscountApplied: boolean;
};
export const flag = (v: boolean | string | undefined) => v === true || v === "true";
export function offerActive(product: ProductOffer, now = new Date()) { return !product.offerValidUntil || now.getTime() <= new Date(product.offerValidUntil).getTime(); }
export function tierFor(product: ProductOffer, months: number) { return product.tiers.find(t => t.months === months); }
export function quote(product: ProductOffer, input: { months: number; newActivation?: boolean | string; additionalDomiciliation?: boolean | string; onlineActivation?: boolean | string; discountCode?: { code: string; bps: number; months?: number[] } | null; addons?: SelectedAddon[]; addressType?: string; now?: Date }): Quote | null {
  const tier = tierFor(product, input.months); if (!tier) return null;
  const offerApplied = offerActive(product, input.now) && tier.offerCents !== null;
  const baseCents = offerApplied ? tier.offerCents! : tier.listCents;
  const newActivationEligible = product.code === "legal_unit" && product.newActivationDiscountEnabled && offerApplied && tier.newActivation;
  const newActivationDiscountCents = newActivationEligible && flag(input.newActivation) ? Math.round(baseCents * product.newActivationDiscountBps / 10000) : 0;
  // Postal never offers this discount — enforced here regardless of the tier's own DB flag,
  // which historically defaulted to true for every service including postal.
  const additionalDomiciliationEligible = product.code !== "postal" && product.additionalDiscountEnabled && tier.additionalDomiciliation;
  const additionalDomiciliationDiscountCents = additionalDomiciliationEligible && flag(input.additionalDomiciliation) ? Math.round((baseCents - newActivationDiscountCents) * product.additionalDiscountBps / 10000) : 0;
  // Only granted when the caller explicitly marks this as the self-service online flow
  // (ActivationFlow) — a manually-quoted or staff-processed request never gets it, by design.
  const onlineDiscountApplied = product.onlineDiscountEnabled && flag(input.onlineActivation);
  const onlineDiscountCents = onlineDiscountApplied ? Math.round((baseCents - newActivationDiscountCents - additionalDomiciliationDiscountCents) * product.onlineDiscountBps / 10000) : 0;
  // A discount code (already validated by the caller: enabled, in its dates, right service) comes last, so it stacks
  // on top of every other discount; like them it only lowers the first period — renewals stay at renewalBaseCents.
  // A code limited to some durations (e.g. BLACK50: 6 and 12 months) is simply not applied to the others.
  const code = input.discountCode && input.discountCode.bps > 0 && input.discountCode.bps <= 10000 && (!input.discountCode.months || input.discountCode.months.includes(input.months)) ? input.discountCode : null;
  const discountCodeCents = code ? Math.round((baseCents - newActivationDiscountCents - additionalDomiciliationDiscountCents - onlineDiscountCents) * code.bps / 10000) : 0;
  const serviceNetCents = baseCents - newActivationDiscountCents - additionalDomiciliationDiscountCents - onlineDiscountCents - discountCodeCents;
  const seen = new Set<string>(); const addonLines: Quote["addonLines"] = [];
  for (const selection of input.addons || []) {
    // The office hours are only ever added by the local-unit rule below, never picked (or repeated) by the customer.
    const addon = product.addons.find(a => a.code === selection.code && a.selectable && a.code !== OFFICE_HOURS_ADDON);
    if (!addon || seen.has(addon.code) || !Number.isInteger(selection.quantity) || selection.quantity < 1 || selection.quantity > addon.maxQuantity) return null;
    seen.add(addon.code);
    addonLines.push({ ...selection, titleIt: addon.titleIt, titleEn: addon.titleEn, monthlyCents: addon.priceCents, annualCents: addon.annualCents, totalCents: selection.quantity * (addon.priceCents * tier.months + addon.annualCents * Math.ceil(tier.months / 12)) });
  }
  // Local unit: the office hours that justify the use of the address are part of the price, whatever the customer picks.
  const addressType: AddressType = product.code === "legal_unit" && isAddressType(input.addressType) ? input.addressType : DEFAULT_ADDRESS_TYPE;
  if (addressType === "local_unit") {
    const hours = product.addons.find(a => a.code === OFFICE_HOURS_ADDON);
    if (!hours) return null;
    addonLines.push({ code: hours.code, quantity: LOCAL_UNIT_HOURS, titleIt: hours.titleIt, titleEn: hours.titleEn, monthlyCents: hours.priceCents, annualCents: hours.annualCents, totalCents: LOCAL_UNIT_HOURS * hours.priceCents });
  }
  const addonsCents = addonLines.reduce((sum, line) => sum + line.totalCents, 0);
  const netCents = serviceNetCents + addonsCents; const vatCents = Math.round(netCents * product.vatBps / 10000);
  return { service: product.code, catalogVersion: product.version, months: tier.months, listCents: tier.listCents, baseCents, offerApplied, newActivationDiscountCents, additionalDomiciliationDiscountCents, onlineDiscountCents, discountCodeCents, discountCode: code ? code.code : null, discountCodeBps: code ? code.bps : 0, serviceNetCents, addonLines, addonsCents, addressType, netCents, vatBps: product.vatBps, vatCents, totalCents: netCents + vatCents, renewalBaseCents: baseCents, newActivationEligible, additionalDomiciliationEligible, onlineDiscountApplied };
}
/**
 * The renewal fee to show the customer: renewalBaseCents, less the additional-company discount when the quote has it (the
 * only one that lasts), in whole euros like in the contract. renewalBaseCents stays the full fee stored with the scheda.
 */
export function renewalCents(product: Pick<ProductOffer, "additionalDiscountBps">, q: Pick<Quote, "renewalBaseCents" | "additionalDomiciliationDiscountCents">): number {
  if (!(q.additionalDomiciliationDiscountCents > 0)) return q.renewalBaseCents;
  return Math.round((Math.round(q.renewalBaseCents / 100) * (10000 - product.additionalDiscountBps)) / 10000) * 100;
}
/** "Rinnovi successivi" in one sentence: for an additional company the reduced fee holds only while the main company stays. */
export function renewalSentence(product: Pick<ProductOffer, "additionalDiscountBps">, q: Pick<Quote, "renewalBaseCents" | "additionalDomiciliationDiscountCents">, lang: Lang): string {
  const it = lang === "it"; const vat = it ? "+ IVA" : "+ VAT";
  const fee = renewalCents(product, q); const full = `${formatEur(q.renewalBaseCents, lang)} ${vat}`;
  if (fee === q.renewalBaseCents) return `${it ? "Rinnovi successivi" : "Subsequent renewals"}: ${full}.`;
  return it ? `Rinnovi successivi: ${formatEur(fee, lang)} ${vat} solo se la società capofila resta domiciliata, altrimenti ${full}.`
    : `Subsequent renewals: ${formatEur(fee, lang)} ${vat} only while the main company keeps its address with us, otherwise ${full}.`;
}
/**
 * What the contract states as the first-period fee, stored with the scheda of an online order; null = no separate fee.
 * An additional company always has it when a discount applied (its contract shows both fees), the others only on the
 * 6/12-month offer.
 */
export function firstPeriodCents(q: Pick<Quote, "offerApplied" | "months" | "serviceNetCents" | "renewalBaseCents">, additional: boolean): number | null {
  return q.serviceNetCents < q.renewalBaseCents && (additional || (q.offerApplied && [6, 12].includes(q.months))) ? q.serviceNetCents : null;
}
export function formatEur(cents: number, lang: Lang = "it") { return new Intl.NumberFormat(lang === "it" ? "it-IT" : "en-GB", { style: "currency", currency: "EUR" }).format(cents / 100); }
export function monthlyEquivalent(cents: number, months: number, lang: Lang = "it") { return formatEur(Math.round(cents / months), lang); }
export function renewalNote(product: ProductOffer, lang: Lang) {
  const it = lang === "it";
  if (!offerActive(product)) return it ? "Le offerte promozionali sono scadute: il canone applicato, anche ai rinnovi, è quello di listino." : "Promotional offers have expired: the standard rate applies, including at renewal.";
  const base = it
    ? "Il canone di rinnovo resta quello mostrato in tabella (colonna “Offerta”, dove presente): non si torna al listino barrato."
    : "The renewal fee stays the amount shown in the table (the “Offer” column, where present): it never reverts to the struck-through standard rate.";
  // Postal never offers this discount (pricing.ts quote()), and it can be switched off for
  // legal_unit in Configurazione Web — this note shouldn't dangle a reference to it either way.
  if (product.code !== "legal_unit" || !product.newActivationDiscountEnabled) return base;
  return base + (it ? " Lo sconto nuove attivazioni si applica una sola volta, alla prima sottoscrizione." : " The new-activation discount applies once only, at first sign-up.");
}
export function validity(product: ProductOffer, lang: Lang) {
  if (!product.offerValidUntil) return lang === "it" ? "Attuale offerta" : "Current offer";
  return `${lang === "it" ? "Offerte valide fino al" : "Offers valid until"} ${new Date(product.offerValidUntil).toLocaleDateString(lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" })}`;
}
export function activationHref(service: ServiceCode, lang: Lang) { return `${lang === "it" ? "/attiva.html" : "/en/activate.html"}?service=${service}`; }
// Short form of the service name, without the "/ Unità Locale" suffix: used wherever space is
// tight (bank-transfer causale, payment-provider transaction description), since the full
// copyFor(...).name is too long for those fields.
export function shortServiceLabel(service: ServiceCode, lang: Lang, addressType: AddressType = DEFAULT_ADDRESS_TYPE) {
  const it = lang === "it";
  if (service === "postal") return it ? "Domiciliazione Postale" : "Business Mailing Address";
  if (addressType === "local_unit") return it ? "Domiciliazione Unità Locale" : "Local Unit Address";
  if (addressType === "secondary_office") return it ? "Domiciliazione Sede Secondaria" : "Secondary Office Address";
  return it ? "Domiciliazione Sede Legale" : "Registered Office Address";
}
/** Bank-transfer reason: the service, the company (or future company) name and the practice reference, e.g.
 * "Domiciliazione Sede Legale - Esempio S.r.l. - Rif. RSSMRA-261201-1015-DSL". The name is capped so the whole reason
 * stays well inside the length banks accept. */
export function bankTransfer(lang: Lang, service: ServiceCode = "legal_unit", companyName?: string, orderRef?: string, addressType?: AddressType) {
  const it = lang === "it";
  const serviceLabel = shortServiceLabel(service, lang, addressType);
  const name = (companyName ?? "").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  const reason = name && orderRef ? `${serviceLabel} - ${name} - ${it ? "Rif." : "Ref."} ${orderRef}` : serviceLabel;
  return {
    holder: process.env.BANK_HOLDER || "Cube Engineering s.r.l.",
    iban: process.env.BANK_IBAN || (lang === "it" ? "[IBAN da configurare]" : "[IBAN to be configured]"),
    bic: process.env.BANK_BIC || (lang === "it" ? "[BIC/SWIFT da configurare]" : "[BIC/SWIFT to be configured]"),
    bank: process.env.BANK_NAME || (lang === "it" ? "[Banca da configurare]" : "[Bank to be configured]"),
    reason,
  };
}
export const offerCopy = {
  it: { name: "Domiciliazione Sede Legale / Unità Locale", nameShort: "Sede Legale / Unità Locale", description: "Consente di eleggere o trasferire la sede legale (primaria o secondaria) della propria Azienda o Ditta Individuale e utilizzare lo stesso per ricevere posta e plichi che verranno poi consegnati al Legale Rappresentante o suo delegato.", duration: "Durata", rate: "Tariffa", offer: "Offerta", months: (m: number) => `${m} mesi` },
  en: { name: "Registered Office / Local Unit Address", nameShort: "Registered Office / Local Unit", description: "It allows you to establish or transfer the registered office (primary or secondary) of your company or sole proprietorship, and to use the same address to receive mail and parcels, which are then handed over to the legal representative or their delegate.", duration: "Duration", rate: "Standard rate", offer: "Offer", months: (m: number) => `${m} months` },
};
export function copyFor(service: ServiceCode, lang: Lang) {
  if (service === "legal_unit") return offerCopy[lang];
  return { ...offerCopy[lang], name: lang === "it" ? "Domiciliazione Postale / Commerciale" : "Business Mailing / Commercial Address", nameShort: lang === "it" ? "Domiciliazione Postale" : "Business Mailing Address", description: lang === "it" ? "Un recapito postale e commerciale a Roma per la tua attività, con ricezione della corrispondenza, scansione delle buste e servizi dedicati. Non comprende l’utilizzo dell’indirizzo come sede legale." : "A business mailing and commercial address in Rome, with receipt of correspondence, envelope scanning and dedicated services. It does not include use of the address as a registered office." };
}
