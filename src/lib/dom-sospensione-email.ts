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
  return `Sospensione servizio di domiciliazione e ritiro corrispondenza per mancato pagamento ${oneLine(client.ragioneSociale)} - Roma Office Sharing`;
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

/** Draft of the suspension notice: staff review it before sending. */
export function buildSospensioneEmailHtml(client: Pick<DomClient, "ragioneSociale" | "amministratore" | "personaRif" | "scadenzaDom" | "scadenzaInviataAt" | "emailPec">, now = new Date()): string {
  const greeting = personalGreeting(client) || "Buongiorno,";
  const notice = cleanText(client.emailPec) ? "PEC" : "email";
  const noticeDate = client.scadenzaInviataAt ? ` inviata in data ${shortDate(romeDay(client.scadenzaInviataAt))}` : " inviata";
  const expired = client.scadenzaDom ? ` scaduto in data <strong>${shortDate(client.scadenzaDom)}</strong>,` : "";
  return `<p>${escapeHtml(greeting)}</p>
<p>con la presente si comunica che non avendo ricevuto né risposta alla ${notice} di avviso scadenza${noticeDate}, né pagamento del rinnovo del servizio di domiciliazione sede legale per la <strong>${escapeHtml(oneLine(client.ragioneSociale))}</strong>,${expired} il servizio di ritiro corrispondenza e domiciliazione verrà sospeso a partire da oggi fino a pagamento avvenuto.</p>
<p>Qualora il pagamento non pervenga entro la data del <strong>${longDate(suspensionDeadline(now))}</strong> la domiciliazione verrà considerata decaduta con conseguente comunicazione alla Agenzia Delle Entrate.</p>
<p>Cordiali saluti<br>Amministrazione Roma Office Sharing</p>`;
}
