import assert from "node:assert/strict";
import test from "node:test";
import { buildSospensioneEmailHtml, longDate, shortDate, sospensioneEligibility, sospensioneEmailSubject, suspensionDeadline } from "../src/lib/dom-sospensione-email";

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
  assert.equal(sospensioneEmailSubject({ ragioneSociale: "R4B  S.r.l.s." }), "Sospensione servizio di domiciliazione e ritiro corrispondenza per mancato pagamento R4B S.r.l.s. - Roma Office Sharing");
});

test("the text follows the model letter", () => {
  const html = buildSospensioneEmailHtml(client, monday);
  const text = html.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "");
  assert.match(text, /^Buongiorno Sig\. Samartinaro,/);
  assert.match(text, /non avendo ricevuto né risposta alla PEC di avviso scadenza inviata in data 3\/11\/2026, né pagamento del rinnovo del servizio di domiciliazione sede legale per la R4B S\.r\.l\.s\., scaduto in data 20\/11\/2026, il servizio di ritiro corrispondenza e domiciliazione verrà sospeso a partire da oggi fino a pagamento avvenuto\./);
  assert.match(text, /entro la data del 30 Novembre 2026 la domiciliazione verrà considerata decaduta con conseguente comunicazione alla Agenzia Delle Entrate\./);
  assert.match(text, /Cordiali saluti\nAmministrazione Roma Office Sharing$/);
});

test("greeting: Sig.ra for a woman's name, plain Buongiorno when the name is unknown", () => {
  assert.match(buildSospensioneEmailHtml({ ...client, amministratore: "Maria Rossi" }, monday), /<p>Buongiorno Sig\.ra Rossi,<\/p>/);
  assert.match(buildSospensioneEmailHtml({ ...client, amministratore: null, personaRif: null }, monday), /<p>Buongiorno,<\/p>/);
});

test("without a recorded notice date or a PEC the text still reads well", () => {
  const html = buildSospensioneEmailHtml({ ...client, scadenzaInviataAt: null, emailPec: null }, monday);
  assert.match(html, /alla email di avviso scadenza inviata, né pagamento/);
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
