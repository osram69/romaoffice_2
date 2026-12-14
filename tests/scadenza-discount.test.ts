import assert from "node:assert/strict";
import { test } from "node:test";
import { additionalDiscountNote, buildScadenzaEmailHtml, defaultScontoApplicabile, postalRenewalPrices, renewalFeeFor, scadenzaDefaultMonths, scadenzaEmailSubject, scadenzaOfferMonths, scadenzaRecipients } from "../src/lib/dom-scadenza-email";

const client = { ragioneSociale: "ACME SRL", amministratore: "Mario Rossi", personaRif: null, scadenzaDom: "2027-03-31", inizioDom: "2026-03-31", prezzoRinnovo: 550 } as never;

test("renewalFeeFor applies the discount in whole euros and leaves the base alone otherwise", () => {
  assert.equal(renewalFeeFor(550, 1000), 495);
  assert.equal(renewalFeeFor(555, 1000), 500); // 499.5 rounds to the whole euro
  assert.equal(renewalFeeFor(550, 0), 550);
  assert.equal(renewalFeeFor(null, 1000), null);
});

test("the discount note follows the fee only when a discount applies", () => {
  assert.equal(additionalDiscountNote(1000), " (sconto del 10% per domiciliazione aggiuntiva)");
  assert.equal(additionalDiscountNote(0), "");
});

test("reminder email quotes the discounted fee plus the note for an aggiuntiva, the full fee otherwise", () => {
  const discounted = buildScadenzaEmailHtml(client, [], false, [], 1000);
  assert.match(discounted, /<span data-prezzo="1">495<\/span>&nbsp;€ \+ IVA \(sconto del 10% per domiciliazione aggiuntiva\)/);
  const plain = buildScadenzaEmailHtml(client, [], false, []);
  assert.match(plain, /<span data-prezzo="1">550<\/span>&nbsp;€ \+ IVA<\/p>/);
  assert.doesNotMatch(plain, /aggiuntiva/);
});

const prezzi = [6, 12, 24, 36, 48].map(mesi => ({ mesi, prezzoPieno: 1000, prezzoOfferta: 800, notaMensile: null, updatedAt: new Date() })) as never;

test("a postal reminder says postale everywhere and only offers 6 and 12 months, only when ticked", () => {
  const postale = { ...(client as object), tipologia: 1, inizioDom: "2026-03-31", scadenzaDom: "2026-09-30" } as never;
  assert.equal(scadenzaEmailSubject(postale), "Scadenza contratto domiciliazione postale ACME SRL - Roma Office Sharing");
  assert.equal(scadenzaOfferMonths(prezzi, true).join(), "6,12");
  assert.equal(scadenzaDefaultMonths(prezzi, 6, true).length, 0);
  assert.doesNotMatch(buildScadenzaEmailHtml(postale, prezzi, false), /Abbiamo altresì/);
  assert.match(buildScadenzaEmailHtml(postale, prezzi, false, [12]), /12 mesi/);
  const html = buildScadenzaEmailHtml(postale, prezzi, false, [6, 12, 24, 36, 48]);
  assert.match(html, /contratto di domiciliazione postale della società/);
  assert.doesNotMatch(html, /legale/);
  assert.match(html, /6 mesi/);
  assert.doesNotMatch(html, /(24|36|48) mesi/);
  assert.equal(defaultScontoApplicabile(postale), false);
});

test("a legal-address reminder is unchanged", () => {
  const legale = { ...(client as object), tipologia: 0 } as never;
  assert.equal(scadenzaEmailSubject(legale), "Scadenza contratto domiciliazione sede legale ACME SRL - Roma Office Sharing");
  assert.equal(scadenzaOfferMonths(prezzi).join(), "6,12,24,36,48");
  assert.match(buildScadenzaEmailHtml(legale, prezzi, false, [12, 24]), /contratto di domiciliazione legale della società/);
});

test("postal offers come from the postal price table, not from the legal-address renewal prices", () => {
  const postale = { ...(client as object), tipologia: 1, inizioDom: "2026-03-31", scadenzaDom: "2026-09-30" } as never;
  const rows = postalRenewalPrices([{ months: 6, listCents: 18000, offerCents: 15000 }, { months: 12, listCents: 30000, offerCents: 24000 }, { months: 3, listCents: 9000, offerCents: null }], true);
  assert.deepEqual(rows.map(r => r.mesi), [6, 12]);
  const html = buildScadenzaEmailHtml(postale, rows, false, [12]);
  assert.match(html, /12 mesi.*€ 300,00 \+ IVA.*€ 240,00 \+ IVA/);
  assert.doesNotMatch(html, /€ (1000|800),00/); // the legal-address table values used above
  // An expired offer no longer removes the options: they are listed at the list price (see the next test).
  assert.deepEqual(postalRenewalPrices([{ months: 12, listCents: 30000, offerCents: 24000 }], false).map(r => [r.mesi, r.prezzoOfferta]), [[12, null]]);
});

test("a postal reminder can always add the 6 and 12 month options, at the list price when there is no offer", () => {
  const postale = { ...(client as object), tipologia: 1, inizioDom: "2026-03-31", scadenzaDom: "2026-09-30" } as never;
  // 12 months has no offer price, and the 6-month offer has expired: both are still selectable.
  const rows = postalRenewalPrices([{ months: 6, listCents: 18000, offerCents: 15000 }, { months: 12, listCents: 30000, offerCents: null }, { months: 3, listCents: 9000, offerCents: null }], false);
  assert.deepEqual(rows.map(r => r.mesi), [6, 12], "only the two postal terms, whatever the offer state");
  assert.equal(scadenzaOfferMonths(rows, true).join(), "6,12");
  const html = buildScadenzaEmailHtml(postale, rows, false, [12]);
  assert.match(html, /Abbiamo altresì attive le seguenti offerte:/);
  assert.match(html, /<p>12 mesi[^<]*<strong>€ 300,00 \+ IVA<\/strong><\/p>/);
  assert.doesNotMatch(html, /<s>|Attuale offerta/);
  // with a valid offer the row is unchanged: list price struck through, offer price, "Attuale offerta"
  const withOffer = buildScadenzaEmailHtml(postale, postalRenewalPrices([{ months: 12, listCents: 30000, offerCents: 24000 }], true), false, [12]);
  assert.match(withOffer, /<s>€ 300,00 \+ IVA<\/s>.*<strong>€ 240,00 \+ IVA<\/strong>.*Attuale offerta/);
  // the legal-address table never lists a row without an offer price
  assert.equal(scadenzaOfferMonths([{ mesi: 12, prezzoPieno: 1000, prezzoOfferta: null, notaMensile: null, updatedAt: new Date() }] as never).length, 0);
});

test("who receives the expiry notice: PEC when the company has one, unless staff ticked ordinary mail", () => {
  const withPec = { emailPec: "acme@pec.it", emailPosta: "a@acme.it; b@acme.it" };
  assert.deepEqual(scadenzaRecipients(withPec, false), { channel: "pec", to: "acme@pec.it", cc: ["a@acme.it", "b@acme.it", "info@romaofficesharing.it"] });
  assert.deepEqual(scadenzaRecipients(withPec, true), { channel: "ordinaria", to: "a@acme.it", cc: ["b@acme.it", "info@romaofficesharing.it"] });
  assert.deepEqual(scadenzaRecipients({ emailPec: null, emailPosta: "a@acme.it" }, false), { channel: "ordinaria", to: "a@acme.it", cc: ["info@romaofficesharing.it"] });
  assert.equal(scadenzaRecipients({ emailPec: "acme@pec.it", emailPosta: "" }, true), null, "ordinary mail ticked but no ordinary address: nothing to send to");
  assert.equal(scadenzaRecipients({ emailPec: null, emailPosta: null }, false), null);
});
