import type { InferSelectModel } from "drizzle-orm";
import type { domClients, domRinnovoPrezzi } from "@/db/schema";
import { titleFor } from "./italian-title";
import { isPostale } from "./dom-status";

type DomClient = InferSelectModel<typeof domClients>;
type RinnovoPrezzo = InferSelectModel<typeof domRinnovoPrezzi>;

// Mirrors getCognome() in the legacy domiciliazioni.php: last word of amministratore if present,
// else last word of persona_rif — not necessarily a real surname, just what the field contains.
export function personaDi(client: Pick<DomClient, "amministratore" | "personaRif">): string {
  return client.amministratore?.trim() || client.personaRif?.trim() || "";
}

export function cognomeDi(client: Pick<DomClient, "amministratore" | "personaRif">): string {
  const source = personaDi(client);
  if (!source) return "";
  const parts = source.split(/\s+/);
  return parts[parts.length - 1];
}

/** "Buongiorno Sig.ra Rossi," from the administrator (or, failing that, the reference person); "" when neither is on file. */
export function personalGreeting(client: Pick<DomClient, "amministratore" | "personaRif">): string {
  const persona = personaDi(client);
  const cognome = cognomeDi(client);
  return persona && cognome ? `Buongiorno ${titleFor(persona)} ${cognome},` : "";
}

function fmtDateIT(value: string | null): string {
  if (!value) return "";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

function fmtEuro(cents: number | null): string {
  if (cents === null || cents === undefined) return "";
  return cents.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}



/** The renewal fee shown in the reminder. The stored "Prezzo rinnovo" is always the standard price of the
 * contract; an "aggiuntiva" company whose capofila is still active renews with the additional-domiciliation
 * discount (discountBps > 0), so the email quotes the discounted whole-euro amount. */
export function renewalFeeFor(base: number | null, discountBps = 0): number | null {
  if (base === null || base === undefined) return null;
  if (!(discountBps > 0)) return base;
  return Math.round((base * (10000 - Math.min(discountBps, 10000))) / 10000);
}

/** " (sconto del 10% per domiciliazione aggiuntiva)" — the note that follows the fee when the discount applies. */
export function additionalDiscountNote(discountBps: number): string {
  if (!(discountBps > 0)) return "";
  const percent = discountBps / 100;
  return ` (sconto del ${Number.isInteger(percent) ? percent : String(percent).replace(".", ",")}% per domiciliazione aggiuntiva)`;
}

/** Rounds the (inizio_dom -> scadenza_dom) span to the nearest whole month, used to decide which
 * renewal offers count as upsells. */
export function contractMonths(client: Pick<DomClient, "inizioDom" | "scadenzaDom">): number | null {
  if (!client.inizioDom || !client.scadenzaDom) return null;
  const start = new Date(client.inizioDom);
  const end = new Date(client.scadenzaDom);
  const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  return Math.max(1, Math.round(months));
}

/** Only 6- and 12-month contracts ever carried the one-time "sconto attivazioni" 10% discount
 * (24/36/48-month contracts never had it); this is the automatic default for the checkbox staff
 * can still override per send, per the user's explicit correction to the earlier primoRinnovo
 * flag — a contract's own duration is more reliable than a hand-tracked "first renewal" flag. */
export function defaultScontoApplicabile(client: Pick<DomClient, "inizioDom" | "scadenzaDom"> & { tipologia?: number | null }): boolean {
  if (isPostale(client)) return false; // the one-off activation discount never existed for the postal service
  const months = contractMonths(client);
  return months !== null && months >= 6 && months <= 12;
}

/** The "sconto attivazioni non più applicabile" disclaimer added on top of the legacy template.
 * `includeSconto` is an explicit, staff-controlled choice (seeded from defaultScontoApplicabile)
 * — never inferred silently inside the builder. Cites the exact activation year from inizio_dom
 * when known, falling back to no year if that date is missing. */
function scontoClause(client: Pick<DomClient, "inizioDom">, includeSconto: boolean): string {
  if (!includeSconto) return "";
  const year = client.inizioDom ? new Date(client.inizioDom).getFullYear() : null;
  return ` (lo sconto una-tantum attivazioni${year ? ` ${year}` : ""} non è più applicabile)`;
}

/** The postal reminder takes its prices from the postal service's own price table (Tariffe e Offerte > Domiciliazione Postale),
 * not from the legal-address renewal prices: the 6 and 12 month tiers, in euros, shaped like the renewal table so the same
 * rows are rendered. A tier without an offer price, or any tier once the offer has expired, is still offered, at the list
 * price only (prezzoOfferta null): staff always find both terms to tick. */
export function postalRenewalPrices(tiers: { months: number; listCents: number; offerCents: number | null }[], offerActive: boolean): RinnovoPrezzo[] {
  return tiers.filter(t => POSTALE_OFFER_MONTHS.includes(t.months)).sort((a, b) => a.months - b.months)
    .map(t => ({ mesi: t.months, prezzoPieno: t.listCents / 100, prezzoOfferta: offerActive && t.offerCents !== null ? t.offerCents / 100 : null, notaMensile: null, updatedAt: new Date(0) }));
}

/** Renewal durations that actually have a usable price on file, in order — used both to render the
 * offer rows and to let staff know, via checkboxes, which durations exist to toggle. */
/** The postal service is only sold for 6 and 12 months: its reminder never offers the longer legal-address terms. */
export const POSTALE_OFFER_MONTHS = [6, 12];
export function scadenzaOfferMonths(prezzi: RinnovoPrezzo[], postale = false): number[] {
  // Legal address: only durations with both prices; postal: also those at the list price alone (no offer).
  return prezzi.filter(p => p.prezzoPieno !== null && (postale ? POSTALE_OFFER_MONTHS.includes(p.mesi) : p.prezzoOfferta !== null)).map(p => p.mesi).sort((a, b) => a - b);
}

/** Which of those durations are on by default: only renewals *longer* than the client's current
 * contract (mirrors the legacy behavior — offering the same or a shorter term as an "upsell" makes
 * no sense) — staff can still override per-send via the checkboxes in the panel. */
export function scadenzaDefaultMonths(prezzi: RinnovoPrezzo[], currentMonths: number | null, postale = false): number[] {
  if (postale) return []; // postal: the offers are listed only when staff tick them
  return scadenzaOfferMonths(prezzi, postale).filter(m => currentMonths === null || m > currentMonths);
}

function offerteRows(prezzi: RinnovoPrezzo[], includeMonths: number[], postale = false): string {
  const rows = prezzi
    .filter(p => p.prezzoPieno !== null && (postale || p.prezzoOfferta !== null))
    .filter(p => includeMonths.includes(p.mesi))
    .sort((a, b) => a.mesi - b.mesi);
  if (rows.length === 0) return "";
  return rows.map(p => {
    if (p.prezzoOfferta === null) return `<p>${p.mesi} mesi &nbsp;&nbsp;&nbsp;&nbsp; <strong>€ ${fmtEuro(p.prezzoPieno)} + IVA</strong></p>`; // postal term without an offer
    const nota = p.notaMensile ? `, ${p.notaMensile}` : "";
    return `<p>${p.mesi} mesi &nbsp;&nbsp;&nbsp;&nbsp; <s>€ ${fmtEuro(p.prezzoPieno)} + IVA</s> &nbsp;&nbsp;&nbsp;&nbsp; <strong>€ ${fmtEuro(p.prezzoOfferta)} + IVA</strong> &nbsp;&nbsp;&nbsp; (Attuale offerta${nota})</p>`;
  }).join("\n");
}

export function scadenzaEmailSubject(client: Pick<DomClient, "ragioneSociale"> & { tipologia?: number | null }): string {
  return `Scadenza contratto domiciliazione ${isPostale(client) ? "postale" : "sede legale"} ${client.ragioneSociale} - Roma Office Sharing`;
}

/** Builds the draft scadenza reminder email exactly in the shape of the legacy templateScadenza,
 * plus the (new) activation-discount disclaimer. This is meant to be shown to staff for review/
 * editing before sending — never sent unmodified — but is also a stable building block a future
 * automation (local agent / AI) can call directly with the same DomClient + pricing shape. */
export function buildScadenzaEmailHtml(client: DomClient, prezzi: RinnovoPrezzo[], includeSconto: boolean, includeMonths?: number[], additionalDiscountBps = 0): string {
  const months = contractMonths(client);
  const fee = renewalFeeFor(client.prezzoRinnovo, additionalDiscountBps);
  const prezzoRinnovo = fee !== null ? String(fee) : "[PREZZO]";
  const postale = isPostale(client);
  // Whatever the caller asks for, a postal reminder only ever lists the postal terms.
  const offerMonths = (includeMonths ?? scadenzaDefaultMonths(prezzi, months, postale)).filter(m => !postale || POSTALE_OFFER_MONTHS.includes(m));
  // No offer row selected -> no "Abbiamo altresì attive le seguenti offerte:" intro either.
  const offerte = offerteRows(prezzi, offerMonths, postale);

  return `<p>Buongiorno ${titleFor(personaDi(client))} ${cognomeDi(client)},</p>
<p>con la presente volevamo informarLa che in data <strong>${fmtDateIT(client.scadenzaDom)}</strong>, scadrà il contratto di domiciliazione ${postale ? "postale" : "legale"} della società <strong>${client.ragioneSociale}</strong></p>
<p>Qualora desideri interrompere la domiciliazione, La preghiamo di inviarci richiesta scritta (raccomandata o PEC al nostro indirizzo <a href="mailto:cubeng@pec.it">cubeng@pec.it</a>) oppure di comunicarci l'intento al rinnovo rispondendo a questa email.</p>
<p>Per il rinnovo possiamo mantenere le stesse condizioni precedenti con canone pari a <span data-prezzo="1">${prezzoRinnovo}</span>&nbsp;€ + IVA${additionalDiscountNote(additionalDiscountBps)}${scontoClause(client, includeSconto)}</p>
<p><u>Nel caso di pagamento tardivo, non sarà possibile rinnovare alle stesse condizioni.</u></p>
${offerte ? `<p>Abbiamo altresì attive le seguenti offerte:</p>
${offerte}
` : ""}<p>Nel caso di conferma intento al rinnovo, provvederemo ad inviarle relativa fattura proforma per il pagamento, altrimenti La preghiamo di inviarci raccomandata/PEC con comunicazione di recesso.</p>
<p>Restiamo in attesa di un cortese riscontro</p>
<p>Cordiali saluti<br>Amministrazione Roma Office Sharing</p>`;
}

/** Who the expiry notice goes to. By default the company's PEC (its ordinary addresses in copy), or the first ordinary
 * address when it has no PEC; staff can tick "ordinary mail" to skip the PEC. The office address is always in copy.
 * null when there is nobody to send to. */
export function scadenzaRecipients(client: { emailPec: string | null; emailPosta: string | null }, forceOrdinary: boolean): { channel: "pec" | "ordinaria"; to: string; cc: string[] } | null {
  const pec = (client.emailPec ?? "").trim();
  const ordinarie = (client.emailPosta ?? "").split(";").map(a => a.trim()).filter(Boolean);
  const office = "info@romaofficesharing.it";
  if (pec && !forceOrdinary) return { channel: "pec", to: pec, cc: [...ordinarie, office] };
  if (!ordinarie.length) return null;
  return { channel: "ordinaria", to: ordinarie[0], cc: [...ordinarie.slice(1), office] };
}
