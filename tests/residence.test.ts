import test from "node:test";
import assert from "node:assert/strict";
import { requestSchema } from "@/lib/request";
import { buyerCard, formatResidence, residenceRequired } from "@/lib/residence";

const base = {
  catalogVersion: "a".repeat(64), termsVersion: "a".repeat(64), termsAccepted: true, companyName: "Nuova Srl",
  representativeFirstName: "Luca", representativeLastName: "Verdi", representativeTaxCode: "RSSMRA80A01H501U",
  email: "luca@nuova.it", phone: "+39 333 1112222", months: 12, consent: true,
  startDate: new Date(Date.now() + 7 * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" }),
};
const home = { representativeResAddress: "Via Roma 1", representativeResCap: "00185", representativeResCity: "Roma", representativeResProv: "rm" };
const paths = (extra: object) => { const r = requestSchema.safeParse({ ...base, ...extra }); return r.success ? [] : r.error.issues.map(i => String(i.path[0])); };
const residenceFields = Object.keys(home);

test("residence is asked to a company not yet incorporated and for the postal service, not to an incorporated company", () => {
  assert.ok(residenceRequired("legal_unit", false));
  assert.ok(residenceRequired("postal", true));
  assert.ok(!residenceRequired("legal_unit", true));
});

test("the request is refused field by field when a required residence is missing", () => {
  for (const extra of [{}, { service: "postal", months: 6, companyExists: true, companyTaxCode: "RSSMRA80A01H501U" }]) {
    assert.deepEqual(residenceFields.filter(f => paths(extra).includes(f)), residenceFields);
    assert.deepEqual(paths({ ...extra, ...home }), []);
  }
  assert.deepEqual(paths({ ...home, representativeResProv: "Roma" }), ["representativeResProv"]);
});

test("an incorporated company is not asked, and a residence typed before ticking the box is not kept", () => {
  const data = requestSchema.parse({ ...base, ...home, companyExists: true, companyPec: "nuova@pec.it" });
  assert.equal(data.representativeResAddress, "");
  assert.equal(data.representativeResProv, "");
  assert.ok(requestSchema.safeParse({ ...base, companyExists: true, companyPec: "nuova@pec.it" }).success);
});

test("residence is printed on one line, province in capitals", () => {
  assert.equal(formatResidence(requestSchema.parse({ ...base, ...home })), "Via Roma 1, 00185 Roma (RM)");
  assert.equal(formatResidence({}), "");
});

test("buyer card: what was typed in the order", () => {
  const card = buyerCard({ ...requestSchema.parse({ ...base, ...home }) });
  assert.deepEqual(card, { firstName: "Luca", lastName: "Verdi", fullName: "Luca Verdi", taxCode: "RSSMRA80A01H501U", residence: "Via Roma 1, 00185 Roma (RM)", residenceFromContract: false, email: "luca@nuova.it", phone: "+393331112222" });
});

test("buyer card: an order without residence takes it from the contract the customer filled in", () => {
  const old = { representativeName: "Luca Verdi", representativeTaxCode: "rssmra80a01h501u" };
  const contract = { repResVia: "Via Po 2", repResCap: "00198", repResCitta: "Roma", repResProv: "RM", rappresentante: { resVia: "", resCap: "", resComune: "", resProv: "" } };
  const card = buyerCard(old, contract)!;
  assert.equal(card.residence, "Via Po 2, 00198 Roma (RM)");
  assert.equal(card.residenceFromContract, true);
  assert.equal(card.firstName, ""); // old orders only have the whole name: never guess which part is the surname
  assert.equal(card.fullName, "Luca Verdi");
  assert.equal(card.taxCode, "RSSMRA80A01H501U");
  // the Allegato 3 block, which the customer fills in last, wins over page 1
  assert.equal(buyerCard(old, { ...contract, rappresentante: { resVia: "Via Arno 3", resCap: "00199", resComune: "Roma", resProv: "rm" } })!.residence, "Via Arno 3, 00199 Roma (RM)");
});

test("buyer card: nothing to show for an order with no buyer data", () => {
  assert.equal(buyerCard(null), null);
  assert.equal(buyerCard({}), null);
});
