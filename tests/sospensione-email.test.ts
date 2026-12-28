import assert from "node:assert/strict";
import test from "node:test";
import { buildSospensioneEmailHtml, isPlausibleNoticeDate, longDate, noticeSentDay, shortDate, sospensioneEligibility, sospensioneEmailSubject, suspensionDeadline } from "../src/lib/dom-sospensione-email";

// 23/11/2026 is a Monday.
const monday = new Date("2026-11-23T10:00:00Z");
const client = { ragioneSociale: "R4B S.r.l.s.", amministratore: "Mario Samartinaro", personaRif: null, scadenzaDom: "2026-11-20", scadenzaInviataAt: new Date("2026-11-03T09:30:00Z"), emailPec: "r4b@pec.it" };

test("the payment deadline is a week after sending, never on a Saturday or Sunday", () => {
  assert.equal(suspensionDeadline(monday), "2026-11-30");                                // Monday + 7 = Monday
  assert.equal(suspensionDeadline(new Date("2026-11-24T10:00:00Z")), "2026-12-01");      // Tuesday + 7 = Tuesday
  assert.equal(suspensionDeadline(new Date("2026-11-27T10:00:00Z")), "2026-12-04");      // Friday + 7 = Friday
  assert.equal(suspensionDeadline(new Date("2026-11-28T10:00:00Z")), "2026-12-07");      // Saturday + 7 = Saturday -> Monday
  assert.equal(suspensionDeadline(new Date("2026-11-29T10:00:00Z")), "2026-12-07");      // Sunday + 7 = Sunday -> Monday
  assert.equal(suspensionDeadline(new Date("2026-12-28T10:00:00Z")), "2027-01-04");      // across the year
});

test("the deadline counts the day it is in Rome, not in UTC", () => {
  // 23:30 UTC on Sunday 22/11 is already Monday 23/11 in Rome: deadline Monday 30/11
  assert.equal(suspensionDeadline(new Date("2026-11-22T23:30:00Z")), "2026-11-30");
});

test("dates are written as in the letter", () => {
  assert.equal(shortDate("2026-11-03"), "3/11/2026");
  assert.equal(shortDate("2026-11-20"), "20/11/2026");
  assert.equal(longDate("2026-11-30"), "30 Novembre 2026");
  assert.equal(longDate("2026-03-01"), "1 Marzo 2026");
});

test("the subject names the company", () => {
  assert.equal(sospensioneEmailSubject({ ragioneSociale: "R4B  S.r.l.s." }), "Sospensione servizi di domiciliazione per mancato pagamento R4B S.r.l.s. - Roma Office Sharing");
});

test("the text carries the notice date, the expiry date and the deadline", () => {
  const html = buildSospensioneEmailHtml(client, monday);
  const text = html.replace(/<br\s*\/?>/g, "\n").replace(/<\/p>/g, "\n").replace(/<[^>]+>/g, "");
  assert.match(text, /^Buongiorno Sig\. Samartinaro,/);
  assert.match(text, /La informiamo che, non avendo ricevuto né risposta all’avviso di scadenza inviato via PEC in data 3\/11\/2026, né il pagamento del rinnovo del servizio di domiciliazione sede legale per la società R4B S\.r\.l\.s\., scaduto in data 20\/11\/2026, a partire da oggi e fino a pagamento avvenuto sono sospesi i servizi di apertura, scansione del contenuto e inoltro della corrispondenza\./);
  assert.match(text, /Finché il contratto è in vigore continueremo a ricevere la corrispondenza e gli atti giudiziari a Lei indirizzati e ad avvisarLa del loro arrivo\./);
  assert.doesNotMatch(text, /ritiro corrispondenza/);
  assert.match(text, /La invitiamo a effettuare il pagamento entro il 30 Novembre 2026\. In mancanza, trascorsi 30 giorni dal termine di pagamento previsto dal contratto, potremo risolvere il contratto e revocare l’autorizzazione all’uso dell’indirizzo, dandone comunicazione all’Agenzia delle Entrate\./);
  assert.doesNotMatch(text, /decaduta/);
  assert.match(text, /Cordiali saluti\nAmministrazione Roma Office Sharing\n?$/);
});

test("greeting: Sig.ra for a woman's name, plain Buongiorno when the name is unknown", () => {
  assert.match(buildSospensioneEmailHtml({ ...client, amministratore: "Maria Rossi" }, monday), /<p>Buongiorno Sig\.ra Rossi,<\/p>/);
  assert.match(buildSospensioneEmailHtml({ ...client, amministratore: null, personaRif: null }, monday), /<p>Buongiorno,<\/p>/);
});

test("the recorded day of the expiry notice is used, a typed one fills in when none was recorded", () => {
  assert.equal(noticeSentDay(client), "2026-11-03");
  assert.equal(noticeSentDay({ scadenzaInviataAt: null }), null);
  const unrecorded = { ...client, scadenzaInviataAt: null };
  assert.match(buildSospensioneEmailHtml(unrecorded, monday), /avviso di scadenza inviato via PEC, né il pagamento/, "no date: the sentence still reads well");
  assert.match(buildSospensioneEmailHtml(unrecorded, monday, "2026-11-05"), /inviato via PEC in data 5\/11\/2026,/);
  assert.match(buildSospensioneEmailHtml(unrecorded, monday, "boh"), /inviato via PEC, né/, "a date that is not a date is ignored");
  assert.match(buildSospensioneEmailHtml({ ...unrecorded, emailPec: null }, monday), /inviato via email, né/);
});

test("a company name with special characters is escaped", () => {
  assert.match(buildSospensioneEmailHtml({ ...client, ragioneSociale: "Rossi & Figli <srl>" }, monday), /Rossi &amp; Figli &lt;srl&gt;/);
});

test("the suspension is possible only for a legal-address domiciliation with the notice sent and the expiry passed", () => {
  const today = new Date("2026-11-23T10:00:00Z");
  const base = { scadenzaDom: "2026-11-20", scadenzaInviata: true, tipologia: 0 };
  assert.deepEqual(sospensioneEligibility(base, today), { ok: true });
  assert.equal(sospensioneEligibility({ ...base, scadenzaInviata: false }, today).ok, false, "notice not sent");
  assert.equal(sospensioneEligibility({ ...base, scadenzaInviata: null }, today).ok, false, "notice never recorded");
  assert.equal(sospensioneEligibility({ ...base, scadenzaDom: "2026-11-23" }, today).ok, false, "expires today: not expired yet");
  assert.equal(sospensioneEligibility({ ...base, scadenzaDom: "2026-12-05" }, today).ok, false, "not expired");
  assert.equal(sospensioneEligibility({ ...base, scadenzaDom: null }, today).ok, false, "no expiry date");
  assert.equal(sospensioneEligibility({ ...base, tipologia: 1 }, today).ok, false, "postal");
});

test("a date typed digit by digit is not taken for a date until it is one", () => {
  const today = "2026-12-01";
  assert.equal(isPlausibleNoticeDate("0002-11-10", today), false, "year being typed: 2");
  assert.equal(isPlausibleNoticeDate("0020-11-10", today), false, "year being typed: 20");
  assert.equal(isPlausibleNoticeDate("0202-11-10", today), false, "year being typed: 202");
  assert.equal(isPlausibleNoticeDate("2026-11-10", today), true);
  assert.equal(isPlausibleNoticeDate("2026-12-01", today), true, "today");
  assert.equal(isPlausibleNoticeDate("2026-12-02", today), false, "in the future");
  assert.equal(isPlausibleNoticeDate("2026-02-30", today), false, "not a calendar day");
  assert.equal(isPlausibleNoticeDate("", today), false);
  assert.equal(isPlausibleNoticeDate("boh", today), false);
  // an implausible date does not reach the text
  const client = { ragioneSociale: "X Srl", amministratore: null, personaRif: null, scadenzaDom: "2026-11-20", scadenzaInviataAt: null, emailPec: "x@pec.it" };
  assert.doesNotMatch(buildSospensioneEmailHtml(client, new Date("2026-12-01T10:00:00Z"), "0002-11-10"), /0002|2\/11\/2/);
});
