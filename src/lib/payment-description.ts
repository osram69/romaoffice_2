import type { Lang } from "./pricing";

/** PayPal rejects a purchase-unit description longer than this; the same text goes to Stripe and SumUp. */
const MAX_LENGTH = 127;

/** What the payment provider shows for an online order, e.g.
 * "RSSMRA-261216-0735-DSL — Domiciliazione Esempio S.r.l. — 12 mesi — Mario Rossi (CF RSSMRA80A01H501U)".
 * The practice number already says which service was bought (DSL / DP), so the company, or future company, takes its
 * place. When the text is too long the buyer's name is dropped first (the codice fiscale stays), then the company is cut. */
export function paymentDescription(input: { practiceRef: string; companyName?: string; serviceLabel: string; months: string; buyerName: string; taxCode: string; lang: Lang }): string {
  const company = (input.companyName ?? "").replace(/\s+/g, " ").trim();
  const compose = (name: string, buyer: string) =>
    [input.practiceRef, name ? `${input.lang === "it" ? "Domiciliazione" : "Business address"} ${name}` : input.serviceLabel, input.months, buyer].join(" — ");
  const full = compose(company, `${input.buyerName} (CF ${input.taxCode})`);
  if (full.length <= MAX_LENGTH) return full;
  const short = compose(company, `CF ${input.taxCode}`);
  if (short.length <= MAX_LENGTH) return short;
  return compose(`${company.slice(0, company.length - (short.length - MAX_LENGTH) - 1).trimEnd()}…`, `CF ${input.taxCode}`);
}
