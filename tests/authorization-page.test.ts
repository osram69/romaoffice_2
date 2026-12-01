import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { addresseeAddressLines, appendAuthorizationPage, authorizationBody, authorizationProtocol, DOMICILIATION_ADDRESS, italianDate } from "../src/lib/authorization-page";

const input = { companyName: "Loki  Solutions S.r.l.s", representativeName: "Mario Rossi", startDate: "2026-11-13", companyExists: true, shortRef: "RSSMRA-261113-1030-DSL", date: new Date("2026-11-13T10:00:00Z") };

test("italianDate formats an ISO date and leaves anything else alone", () => {
  assert.equal(italianDate("2026-11-13"), "13/11/2026");
  assert.equal(italianDate("boh"), "boh");
});

test("the protocol is built from the day of the year and the time (Rome), and is stable", () => {
  assert.equal(authorizationProtocol(new Date("2026-12-01T09:30:00Z")), "AUT335-1030/26");
  assert.equal(authorizationProtocol(new Date("2026-12-01T09:30:00Z")), authorizationProtocol(new Date("2026-12-01T09:30:59Z")));
  assert.equal(authorizationProtocol(new Date("2026-01-01T00:05:00Z")), "AUT001-0105/26");
  assert.equal(authorizationProtocol(new Date("2026-07-01T22:30:00Z")), "AUT183-0030/26");
  assert.notEqual(authorizationProtocol(new Date("2026-12-01T09:30:00Z")), authorizationProtocol(new Date("2026-12-01T09:31:00Z")));
});

test("an existing company shows its current address under the name, a new one only the name", () => {
  const address = { companyAddress: "Via Giacomo Peroni, 130", companyCap: "00131", companyCity: "Roma", companyCountry: "Italia" };
  assert.deepEqual(addresseeAddressLines({ companyExists: true, ...address }), ["Via Giacomo Peroni, 130", "00131 Roma"]);
  assert.deepEqual(addresseeAddressLines({ companyExists: false, ...address }), []);
  assert.deepEqual(addresseeAddressLines({ companyExists: true, ...address, companyCountry: "Francia" }), ["Via Giacomo Peroni, 130", "00131 Roma", "Francia"]);
  assert.deepEqual(addresseeAddressLines({ companyExists: true }), [], "orders without an address print nothing");
  assert.deepEqual(addresseeAddressLines({ companyExists: true, companyAddress: "Via Roma 1" }), ["Via Roma 1"]);
});

test("the body names the company, the address and the start date", () => {
  const text = authorizationBody(input).map(s => s.text).join("");
  assert.match(text, /autorizza la società Loki Solutions S\.r\.l\.s ad utilizzare l'indirizzo di Via Venti Settembre 118 - 00187 - Roma, quale propria sede legale/);
  assert.match(text, /a partire dalla data del 13\/11\/2026\.$/);
  assert.ok(text.includes(DOMICILIATION_ADDRESS));
});

test("a company not yet incorporated is called as such", () => {
  const text = authorizationBody({ ...input, companyExists: false }).map(s => s.text).join("");
  assert.match(text, /la società in corso di costituzione Loki Solutions/);
});

test("the authorization is added as one more page and the PDF stays valid", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  await appendAuthorizationPage(pdf, input);
  assert.equal(pdf.getPageCount(), 2);
  const reloaded = await PDFDocument.load(await pdf.save());
  assert.equal(reloaded.getPageCount(), 2);
});

test("a very long company name still fits", async () => {
  const pdf = await PDFDocument.create();
  await appendAuthorizationPage(pdf, { ...input, companyName: "Società Italiana di Consulenza Ingegneristica e Servizi Generali per le Costruzioni S.r.l. Unipersonale", representativeName: "" });
  assert.equal(pdf.getPageCount(), 1);
});
