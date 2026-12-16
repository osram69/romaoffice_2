import test from "node:test";
import assert from "node:assert/strict";
import { scadenzaRowClass } from "@/lib/dom-status";

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); };
const row = (extra: object) => ({ scadenzaDom: day(-3), scadenzaPagamento: null, scadenzaInviata: false, sospensioneInviataAt: null, ...extra }) as never;

test("an expired domiciliation is red, dark red once the suspension notice has been sent", () => {
  assert.equal(scadenzaRowClass(row({})), "scad-red");
  assert.equal(scadenzaRowClass(row({ sospensioneInviataAt: new Date() })), "scad-red-dark");
});

test("the suspension notice only changes the colour of an expired row", () => {
  assert.equal(scadenzaRowClass(row({ scadenzaDom: day(10), sospensioneInviataAt: new Date() })), "scad-yellow");
  assert.equal(scadenzaRowClass(row({ scadenzaDom: day(90), sospensioneInviataAt: new Date() })), "");
});
