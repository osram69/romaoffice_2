import test from "node:test";
import assert from "node:assert/strict";
import { buildStaffCodeEmail, isCompleteCode, maskEmail, normalizeCode, normalizeStaffEmail } from "@/lib/staff-2fa";
import { needsSecondFactor } from "@/lib/staff-auth";
import { parseCreateInput, parseDeleteInput, parseEmailInput } from "@/app/gestione-utenti-x9k2m7/parse";
import { digitsOnly } from "@/components/CodeBoxes";

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
const id = "11111111-1111-4111-8111-111111111111";

test("a pasted code keeps only its first six digits", () => {
  assert.equal(normalizeCode("123 456"), "123456");
  assert.equal(normalizeCode(" 12-34-56 "), "123456");
  assert.equal(normalizeCode("1234567890"), "123456");
  assert.equal(normalizeCode("abc"), "");
  assert.equal(digitsOnly("a1b2", 6), "12");
});

test("only six digits make a complete code", () => {
  assert.equal(isCompleteCode("123456"), true);
  assert.equal(isCompleteCode("12345"), false);
  assert.equal(isCompleteCode("12345a"), false);
});

test("staff emails are lower-cased and validated", () => {
  assert.equal(normalizeStaffEmail("  Mario@Example.COM "), "mario@example.com");
  assert.equal(normalizeStaffEmail("not-an-email"), null);
  assert.equal(normalizeStaffEmail(""), null);
  assert.equal(normalizeStaffEmail(`${"a".repeat(250)}@x.it`), null);
});

test("the email shown on the code page is masked", () => {
  assert.equal(maskEmail("mario.rossi@example.com"), "ma•••••••••@example.com");
});

test("the code email carries the code and its validity", () => {
  const mail = buildStaffCodeEmail("m@example.com", "mario", "042517");
  assert.equal(mail.to, "m@example.com");
  assert.ok(mail.text.includes("042517") && mail.text.includes("10 minuti") && mail.html.includes("042517"));
});

test("the second step needs an email and never applies to the accountant", () => {
  assert.equal(needsSecondFactor({ role: "admin", email: "a@x.it" }), true);
  assert.equal(needsSecondFactor({ role: "operatore", email: "a@x.it" }), true);
  assert.equal(needsSecondFactor({ role: "operatore", email: null }), false);
  assert.equal(needsSecondFactor({ role: "admin" }), false);
  assert.equal(needsSecondFactor({ role: "commercialista", email: "a@x.it" }), false);
});

test("admin form input: email, delete", () => {
  assert.deepEqual(parseEmailInput(form({ targetId: id, email: "a@x.it" })), { ok: true, targetId: id, email: "a@x.it" });
  assert.equal(parseEmailInput(form({ targetId: "x", email: "a@x.it" })).ok, false);
  assert.equal(parseEmailInput(form({ targetId: id, email: "a".repeat(300) })).ok, false);
  assert.deepEqual(parseDeleteInput(form({ targetId: id })), { ok: true, targetId: id });
  assert.equal(parseDeleteInput(form({ targetId: "../etc" })).ok, false);
  const created = parseCreateInput(form({ username: "Mario", role: "operatore", mode: "generate", email: "m@x.it" }));
  assert.equal(created.ok && created.email, "m@x.it");
});
