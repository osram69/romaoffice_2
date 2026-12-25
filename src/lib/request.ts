import { residenceRequired } from "./residence";
import { startDatePastMonths, startDateProblem } from "./start-date";
import { z } from "zod";
import { isValidTaxCode } from "./codice-fiscale";
import { formatPersonName, splitPersonName } from "./person-name";
import { lowerEmail } from "./email-format";
import { ADDRESS_TYPES, DEFAULT_ADDRESS_TYPE } from "./address-type";
/** "Via Roma 1, 00185 Roma, Italia": the current registered address as one line, leaving out whatever was not filled in
 * (orders placed before the postal code, city and country fields existed only have the street part). */
export function formatCompanyAddress(d: { companyAddress?: string; companyCap?: string; companyCity?: string; companyCountry?: string }): string {
  const clean = (value?: string) => (value ?? "").trim();
  const cityLine = [clean(d.companyCap), clean(d.companyCity)].filter(Boolean).join(" ");
  return [clean(d.companyAddress), cityLine, clean(d.companyCountry)].filter(Boolean).join(", ");
}
const fullName = (first: string, last: string, whole: string) => (first && last ? `${first} ${last}` : whole || [first, last].filter(Boolean).join(" ")).trim();
/** first name, surname and full name, filling whichever the caller did not send. */
function personParts(first: string, last: string, whole: string) {
  const full = fullName(first, last, whole);
  return first && last ? { firstName: first, lastName: last, fullName: full } : { ...splitPersonName(full), fullName: full };
}
export const normalizePhone = (value: string) => value.trim().replace(/^00/, "+").replace(/[\s.()\/-]/g, "");
export const requestSchema = z.object({
  lang: z.enum(["it", "en"]).default("it"), service: z.enum(["legal_unit", "postal"]).default("legal_unit"),
  addressType: z.enum(ADDRESS_TYPES).default(DEFAULT_ADDRESS_TYPE),
  orderId: z.string().uuid().optional(), catalogVersion: z.string().regex(/^[a-f\d]{64}$/), termsVersion: z.string().regex(/^[a-f\d]{64}$/), termsAccepted: z.boolean().default(false),
  companyExists: z.boolean().default(false), companyName: z.string().trim().min(2).max(200),
  companyVat: z.string().trim().max(30).default(""), companyTaxCode: z.string().trim().max(30).default(""),
  companyAddress: z.string().trim().max(240).default(""), companyCap: z.string().trim().max(10).default(""), companyCity: z.string().trim().max(80).default(""), companyCountry: z.string().trim().max(60).default(""), companyRegister: z.string().trim().max(120).default(""),
  companyPec: z.string().max(254).transform(lowerEmail).default(""), companySdi: z.string().trim().max(7).default(""),
  // The form sends first name and surname separately (the capofila check compares them one by one); the full
  // name stays available as representativeName for the PDF, the emails and the records. A caller that sends only
  // representativeName still works: it is split at the first word.
  representativeFirstName: z.string().trim().max(100).transform(formatPersonName).default(""), representativeLastName: z.string().trim().max(100).transform(formatPersonName).default(""),
  representativeName: z.string().trim().max(200).transform(formatPersonName).default(""), representativeRole: z.string().trim().max(80).default(""),
  representativeTaxCode: z.string().trim().min(1).max(40).refine(isValidTaxCode, "invalid-tax-code"),
  // Home address of the buyer, to invoice them in their own name: only asked where residenceRequired says so.
  representativeResAddress: z.string().trim().max(240).default(""), representativeResCap: z.string().trim().max(10).default(""),
  representativeResCity: z.string().trim().max(80).default(""), representativeResProv: z.string().trim().max(60).default("").transform(v => v.toUpperCase()),
  email: z.string().trim().email().max(254).transform(lowerEmail),
  phone: z.string().max(40).transform(normalizePhone).refine(s => /^\+[1-9]\d{7,14}$/.test(s), "invalid-phone"),
  months: z.union([z.literal(3), z.literal(6), z.literal(12), z.literal(24), z.literal(36), z.literal(48)]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), newActivation: z.boolean().default(false), additionalDomiciliation: z.boolean().default(false),
  // "Domiciliazione aggiuntiva": the buyer types the name of the capofila (already domiciled with us) and, if it is not the buyer, its referente.
  parentCompanyName: z.string().trim().max(200).default(""), parentContactSame: z.boolean().default(true), parentContactName: z.string().trim().max(200).transform(formatPersonName).default(""),
  parentContactFirstName: z.string().trim().max(100).transform(formatPersonName).default(""), parentContactLastName: z.string().trim().max(100).transform(formatPersonName).default(""),
  addons: z.array(z.object({ code: z.string().max(50), quantity: z.number().int().min(1).max(5) })).max(3).default([]),
  // Optional discount code from the price summary: re-checked on the server, never trusted as typed.
  discountCode: z.string().trim().max(60).transform(v => v.toUpperCase().replace(/\s+/g, "")).default(""),
  consent: z.literal(true), website: z.string().max(0).optional(),
}).superRefine((v, ctx) => {
  if (fullName(v.representativeFirstName, v.representativeLastName, v.representativeName).length < 2) ctx.addIssue({ code: "custom", path: ["representativeName"], message: "name-required" });
  if (residenceRequired(v.service, v.companyExists)) {
    for (const key of ["representativeResAddress", "representativeResCap", "representativeResCity", "representativeResProv"] as const) {
      // the province is the two-letter code ("EE" for a residence abroad)
      if (key === "representativeResProv" ? !/^[A-Z]{2}$/.test(v[key]) : !v[key]) ctx.addIssue({ code: "custom", path: [key], message: "residence-required" });
    }
  }
  const startProblem = startDateProblem(v.startDate, { pastMonths: startDatePastMonths(v.service, v.companyExists), months: v.months });
  if (startProblem) ctx.addIssue({ code: "custom", path: ["startDate"], message: startProblem === "expired" ? "start-date-expired" : "invalid-date" });
  if (v.service === "postal" && (![6, 12].includes(v.months) || v.newActivation)) ctx.addIssue({ code: "custom", path: ["months"], message: "postal-duration-invalid" });
  // Local unit and secondary office presuppose a registered office elsewhere: only for a company that already exists, and never for the postal service.
  if (v.addressType !== DEFAULT_ADDRESS_TYPE && v.service === "postal") ctx.addIssue({ code: "custom", path: ["addressType"], message: "address-type-invalid" });
  else if (v.addressType !== DEFAULT_ADDRESS_TYPE && !v.companyExists) ctx.addIssue({ code: "custom", path: ["addressType"], message: "address-type-needs-existing-company" });
  if (!v.termsAccepted) ctx.addIssue({ code: "custom", path: ["termsAccepted"], message: "terms-required" });
  if (v.service === "postal" && !isValidTaxCode(v.companyTaxCode)) ctx.addIssue({ code: "custom", path: ["companyTaxCode"], message: "invalid-tax-code" });
  // A legal-address company that already exists must give its PEC (the postal service can be bought by a private citizen without one): it is where registered mail and official notices are sent. The SDI code is only for e-invoicing and does not replace it.
  const pecOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.companyPec); const sdiOk = /^[A-Za-z0-9]{7}$/.test(v.companySdi);
  if (v.service !== "postal" && v.companyExists) {
    if (!v.companyPec) ctx.addIssue({ code: "custom", path: ["companyPec"], message: "pec-required" }); // a malformed one is reported as invalid-pec below
  }
  if (v.companyPec && !pecOk) ctx.addIssue({ code: "custom", path: ["companyPec"], message: "invalid-pec" });
  if (v.companySdi && !sdiOk) ctx.addIssue({ code: "custom", path: ["companySdi"], message: "invalid-sdi" });
  if (v.service === "legal_unit" && v.additionalDomiciliation) {
    if (v.parentCompanyName.length < 2) ctx.addIssue({ code: "custom", path: ["parentCompanyName"], message: "parent-required" });
    if (!v.parentContactSame && fullName(v.parentContactFirstName, v.parentContactLastName, v.parentContactName).length < 2) ctx.addIssue({ code: "custom", path: ["parentContactName"], message: "parent-contact-required" });
  }
  if (v.service === "legal_unit" && v.addons.length) ctx.addIssue({ code: "custom", path: ["addons"], message: "invalid-addons" });
}).transform(v => {
  const rep = personParts(v.representativeFirstName, v.representativeLastName, v.representativeName);
  const parent = personParts(v.parentContactFirstName, v.parentContactLastName, v.parentContactName);
  const noResidence = residenceRequired(v.service, v.companyExists) ? {} : { representativeResAddress: "", representativeResCap: "", representativeResCity: "", representativeResProv: "" };
  return { ...v, ...noResidence, representativeFirstName: rep.firstName, representativeLastName: rep.lastName, representativeName: rep.fullName, parentContactFirstName: parent.firstName, parentContactLastName: parent.lastName, parentContactName: parent.fullName };
});
export type RequestData = z.infer<typeof requestSchema>;
export const paymentMethodSchema = z.enum(["stripe", "paypal", "sumup", "bank_transfer", "on_site"]);
export type PaymentMethodValue = z.infer<typeof paymentMethodSchema>;
