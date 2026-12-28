import type { InferSelectModel } from "drizzle-orm";
import type { domClients } from "@/db/schema";
import { personalGreeting } from "./dom-scadenza-email";
import { cleanText, isPostale } from "./dom-status";

type DomClient = InferSelectModel<typeof domClients>;

const MONTHS_IT = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
/** Days between the day the suspension is sent and the payment deadline it states. */
export const SUSPENSION_GRACE_DAYS = 7;

/** "YYYY-MM-DD" of a moment as the calendar day it is in Rome. */
export function romeDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Payment deadline: a week after the day the suspension is sent; a Saturday or Sunday moves to the Monday after. */
export function suspensionDeadline(sentOn: Date, days = SUSPENSION_GRACE_DAYS): string {
  const [y, m, d] = romeDay(sentOn).split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1, d + days));
  const weekday = target.getUTCDay(); // 0 Sunday, 6 Saturday
  if (weekday === 6) target.setUTCDate(target.getUTCDate() + 2);
  if (weekday === 0) target.setUTCDate(target.getUTCDate() + 1);
  return target.toISOString().slice(0, 10);
}

/**
 * A day typed for the expiry notice: a real calendar date, from the year 2000 on, not after `today` (YYYY-MM-DD).
 * While someone types a year into a date field the value is first "0002-11-10": that must not count as a date.
 */
export function isPlausibleNoticeDate(value: string, today: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 2000) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  return value <= today;
}

/** "3/11/2026" (no leading zeros, as written in the letter). */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}/${m}/${y}`;
}
/** "30 Novembre 2026". */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS_IT[m - 1]} ${y}`;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export function sospensioneEmailSubject(client: Pick<DomClient, "ragioneSociale">): string {
  return `Sospensione servizi di domiciliazione per mancato pagamento ${oneLine(client.ragioneSociale)} - Roma Office Sharing`;
}

export type SospensioneEligibility = { ok: true } | { ok: false; reason: string };
/**
 * The suspension can be sent only for a legal-address domiciliation whose expiry notice has already gone out and whose
 * expiry date has passed (the date shown on red in the list).
 */
export function sospensioneEligibility(client: Pick<DomClient, "scadenzaDom" | "scadenzaInviata" | "tipologia">, now = new Date()): SospensioneEligibility {
  if (isPostale(client)) return { ok: false, reason: "La sospensione per mancato pagamento è prevista solo per la domiciliazione sede legale." };
  if (!client.scadenzaInviata) return { ok: false, reason: "Si può inviare solo dopo l’avviso di scadenza: invia prima la mail da “Gestione Scadenza”." };
  if (!client.scadenzaDom || client.scadenzaDom >= romeDay(now)) return { ok: false, reason: "Si può inviare solo quando la domiciliazione è scaduta (data su fondo rosso)." };
  return { ok: true };
}

/** The day the expiry notice went out (YYYY-MM-DD, Rome) when it was recorded, otherwise null. */
export function noticeSentDay(client: Pick<DomClient, "scadenzaInviataAt">): string | null {
  return client.scadenzaInviataAt ? romeDay(client.scadenzaInviataAt) : null;
}

/**
 * Draft of the suspension notice: staff review it before sending. `noticeDate` (YYYY-MM-DD) overrides the recorded day the
 * expiry notice was sent, for notices sent before the date was recorded; without either, the sentence has no date.
 */
export function buildSospensioneEmailHtml(client: Pick<DomClient, "ragioneSociale" | "amministratore" | "personaRif" | "scadenzaDom" | "scadenzaInviataAt" | "emailPec">, now = new Date(), noticeDate?: string | null): string {
  const greeting = personalGreeting(client) || "Buongiorno,";
  const channel = cleanText(client.emailPec) ? "via PEC" : "via email";
  const day = noticeDate && isPlausibleNoticeDate(noticeDate, romeDay(now)) ? noticeDate : noticeSentDay(client);
  const sent = `inviato ${channel}${day ? ` in data ${shortDate(day)}` : ""}`;
  const expired = client.scadenzaDom ? `, scaduto in data <strong>${shortDate(client.scadenzaDom)}</strong>` : "";
  return `<p>${escapeHtml(greeting)}</p>
<p>con la presente La informiamo che, non avendo ricevuto né risposta all’avviso di scadenza ${sent}, né il pagamento del rinnovo del servizio di domiciliazione sede legale per la società <strong>${escapeHtml(oneLine(client.ragioneSociale))}</strong>${expired}, a partire da oggi e fino a pagamento avvenuto sono sospesi i servizi di apertura, scansione del contenuto e inoltro della corrispondenza.</p>
<p>Finché il contratto è in vigore continueremo a ricevere la corrispondenza e gli atti giudiziari a Lei indirizzati e ad avvisarLa del loro arrivo.</p>
<p>La invitiamo a effettuare il pagamento entro il <strong>${longDate(suspensionDeadline(now))}</strong>. In mancanza, trascorsi 30 giorni dal termine di pagamento previsto dal contratto, potremo risolvere il contratto e revocare l’autorizzazione all’uso dell’indirizzo, dandone comunicazione all’Agenzia delle Entrate.</p>
<p>Per regolarizzare la posizione o per qualsiasi chiarimento può rispondere a questa email.</p>
<p>Cordiali saluti<br>Amministrazione Roma Office Sharing</p>`;
}
