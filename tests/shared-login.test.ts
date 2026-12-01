import assert from "node:assert/strict";
import test from "node:test";

// The modules below import the database client, which only needs a URL to exist (the pool connects lazily): these tests never query.
process.env.DATABASE_URL ||= "postgres://user:pass@127.0.0.1:5432/unused";
process.env.AUTH_SECRET = "x".repeat(40);
const load = async () => ({ ...(await import("../src/lib/customer-auth")), ...(await import("../src/lib/customer-pick")), ...(await import("../src/lib/order-account")) });

test("the choice cookie carries the matched companies, expires and cannot be tampered with", async () => {
  const { PICK_SECONDS, readPick, signPick } = await load();
  const now = Date.UTC(2026, 11, 1, 10, 0, 0);
  const cookie = signPick([12, 7, 130], now);
  assert.deepEqual(readPick(cookie, now), [12, 7, 130]);
  assert.deepEqual(readPick(cookie, now + (PICK_SECONDS - 1) * 1000), [12, 7, 130]);
  assert.equal(readPick(cookie, now + (PICK_SECONDS + 2) * 1000), null, "expired");
  const [expires, ids, mac] = cookie.split(".");
  assert.equal(readPick(`${expires}.${ids}-99.${mac}`, now), null, "an added company");
  assert.equal(readPick(`${expires}.${ids.replace("12", "13")}.${mac}`, now), null, "a changed company");
  assert.equal(readPick(`${Number(expires) + 600}.${ids}.${mac}`, now), null, "a longer lifetime");
  assert.equal(readPick(undefined, now), null);
  assert.equal(readPick("garbage", now), null);
});

test("only the companies whose password matches are listed", async () => {
  const { hashPassword, matchingPasswordHolders } = await load();
  const [a, b, c] = [await hashPassword("Shared-pass-1!"), await hashPassword("Shared-pass-1!"), await hashPassword("Other-pass-2@")];
  const rows = [{ id: 1, areaClientiPasswordHash: a }, { id: 2, areaClientiPasswordHash: b }, { id: 3, areaClientiPasswordHash: c }, { id: 4, areaClientiPasswordHash: null }];
  assert.deepEqual((await matchingPasswordHolders(rows, "Shared-pass-1!")).map(r => r.id), [1, 2]);
  assert.deepEqual((await matchingPasswordHolders(rows, "Other-pass-2@")).map(r => r.id), [3]);
  assert.deepEqual(await matchingPasswordHolders(rows, "wrong"), []);
  assert.deepEqual(await matchingPasswordHolders([], "whatever"), []);
  assert.deepEqual(await matchingPasswordHolders([{ areaClientiPasswordHash: null }], "whatever"), []);
});

type Row = { id: number; ragioneSociale?: string; areaClientiPasswordHash?: string | null; mustChangePassword?: boolean; note?: string | null };
const row = (over: Row) => ({ ragioneSociale: "Alfa Srl", areaClientiPasswordHash: "h1", mustChangePassword: false, note: null, ...over });

test("a new customer gets a new scheda with a temporary password", async () => {
  const { planAccountAccess } = await load();
  assert.deepEqual(planAccountAccess([], "Alfa Srl", "ord-1"), { kind: "new" });
});

test("a second company of a customer with a login joins that login (no new password, no clash)", async () => {
  const { planAccountAccess } = await load();
  const plan = planAccountAccess([row({ id: 1 })], "Beta Srl", "ord-2");
  assert.equal(plan.kind, "join");
  assert.equal(plan.kind === "join" && plan.sibling.id, 1);
  // a record with that email but no password cannot be joined: the customer gets their own login
  assert.deepEqual(planAccountAccess([row({ id: 1, areaClientiPasswordHash: null })], "Beta Srl", "ord-2"), { kind: "new" });
});

test("the same company already there keeps its access, unless its password was never changed", async () => {
  const { planAccountAccess } = await load();
  assert.equal(planAccountAccess([row({ id: 1 })], "Alfa Srl", "ord-3").kind, "keep");
  const plan = planAccountAccess([row({ id: 1, mustChangePassword: true }), row({ id: 2, ragioneSociale: "Beta Srl", mustChangePassword: true }), row({ id: 3, ragioneSociale: "Gamma", areaClientiPasswordHash: "other" })], "Alfa Srl", "ord-3");
  assert.equal(plan.kind, "regenerate");
  assert.deepEqual(plan.kind === "regenerate" && plan.sharedIds, [1, 2], "the companies sharing that temporary password follow");
});

test("a retry for the company this order added to an existing login changes nothing", async () => {
  const { planAccountAccess } = await load();
  const rows = [row({ id: 1 }), row({ id: 2, ragioneSociale: "Beta Srl", mustChangePassword: true, note: "Creata automaticamente dall'ordine online ord-9" })];
  assert.equal(planAccountAccess(rows, "Beta Srl", "ord-9").kind, "joined-again");
  assert.notEqual(planAccountAccess(rows, "Beta Srl", "ord-10").kind, "joined-again", "another order does not count as a retry");
});
