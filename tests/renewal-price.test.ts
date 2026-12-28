import test from "node:test";
import assert from "node:assert/strict";
import { quote, renewalCents, renewalSentence, type ProductOffer } from "@/lib/pricing";

// Offer prices of the legal-address service as quoted today (euro cents); list prices are higher.
const product = {
  code: "legal_unit", vatBps: 2200, additionalDiscountBps: 1000, additionalDiscountEnabled: true,
  newActivationDiscountBps: 1000, newActivationDiscountEnabled: true, offerValidUntil: null, termsRevision: "t", version: "v",
  tiers: [
    { months: 6, listCents: 35000, offerCents: 30000, newActivation: true, additionalDomiciliation: true },
    { months: 12, listCents: 65000, offerCents: 55000, newActivation: true, additionalDomiciliation: true },
    { months: 24, listCents: 110000, offerCents: 88000, newActivation: false, additionalDomiciliation: true },
    { months: 36, listCents: 150000, offerCents: 115000, newActivation: false, additionalDomiciliation: true },
  ],
  addons: [], smart3x24Active: false, smart6x24Active: false, onlineDiscountEnabled: true, onlineDiscountBps: 500, includedOpenings: 5,
  paymentSettings: {},
} as unknown as ProductOffer;

test("the renewal price is the offer price: no new-activation and no online discount", () => {
  const online = quote(product, { months: 12, newActivation: true, onlineActivation: true })!;
  assert.ok(online.serviceNetCents < 55000, "what the customer pays today is discounted");
  assert.equal(online.renewalBaseCents, 55000);
  assert.equal(Math.round(online.renewalBaseCents / 100), 550);
});

test("6, 24 and 36 months renew at their offer price whatever discounts apply today", () => {
  for (const [months, euro] of [[6, 300], [24, 880], [36, 1150]] as const) {
    const q = quote(product, { months, newActivation: true, additionalDomiciliation: true, onlineActivation: true })!;
    assert.equal(Math.round(q.renewalBaseCents / 100), euro, `${months} months`);
  }
});

test("the summary shows an additional company the renewal fee of its contract: only that discount is kept", () => {
  const shown = (months: number, additionalDomiciliation: boolean) => renewalCents(product, quote(product, { months, newActivation: true, additionalDomiciliation, onlineActivation: true })!);
  assert.equal(shown(12, true), 49500);
  assert.equal(shown(12, false), 55000);
  assert.equal(shown(24, true), 79200);
  // discount switched off in the rates: full fee
  const off = { ...product, additionalDiscountEnabled: false };
  assert.equal(renewalCents(off, quote(off, { months: 12, additionalDomiciliation: true })!), 55000);
});

test("the reduced renewal fee is stated with its condition: the main company must stay", () => {
  const text = (additionalDomiciliation: boolean, lang: "it" | "en") => renewalSentence(product, quote(product, { months: 12, newActivation: true, additionalDomiciliation })!, lang).replace(/\u00a0/g, " ");
  assert.equal(text(true, "it"), "Rinnovi successivi: 495,00 € + IVA solo se la società capofila resta domiciliata, altrimenti 550,00 € + IVA.");
  assert.equal(text(false, "it"), "Rinnovi successivi: 550,00 € + IVA.");
  assert.match(text(true, "en"), /€495\.00 \+ VAT only while the main company .* otherwise €550\.00 \+ VAT\./);
});
