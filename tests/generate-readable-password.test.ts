import assert from "node:assert/strict";
import test from "node:test";
import { generateReadablePassword, passwordMeetsPolicy } from "../src/lib/password-policy";

test("a generated password always meets the policy and avoids look-alike characters", () => {
  for (let i = 0; i < 500; i++) {
    const password = generateReadablePassword();
    assert.equal(password.length, 14);
    assert.ok(passwordMeetsPolicy(password), password);
    assert.ok(!/[0O1lI]/.test(password), password);
  }
});

test("generated passwords differ from one another", () => {
  assert.equal(new Set(Array.from({ length: 200 }, generateReadablePassword)).size, 200);
});
