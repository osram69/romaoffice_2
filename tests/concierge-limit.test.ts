import test from "node:test";
import assert from "node:assert/strict";
import { CHAT_LIMITS, checkChatRateLimit, clientIp, resetChatRateLimit } from "@/lib/concierge-limit";

test("allows up to the per-minute cap, then answers with a retry delay", () => {
  resetChatRateLimit();
  const t0 = Date.UTC(2026, 11, 10, 10, 0, 0);
  for (let i = 0; i < CHAT_LIMITS.perMinute; i++) assert.equal(checkChatRateLimit("1.1.1.1", t0 + i * 10).ok, true);
  const blocked = checkChatRateLimit("1.1.1.1", t0 + 500);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) { assert.equal(blocked.reason, "minute"); assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60); }
  assert.equal(checkChatRateLimit("2.2.2.2", t0 + 500).ok, true, "another address is not affected");
  assert.equal(checkChatRateLimit("1.1.1.1", t0 + 61_000).ok, true, "the window slides");
});

test("per-address daily cap, reset at midnight UTC", () => {
  resetChatRateLimit();
  const t0 = Date.UTC(2026, 11, 10, 8, 0, 0);
  for (let i = 0; i < CHAT_LIMITS.perDay; i++) assert.equal(checkChatRateLimit("3.3.3.3", t0 + i * 61_000).ok, true);
  const blocked = checkChatRateLimit("3.3.3.3", t0 + CHAT_LIMITS.perDay * 61_000);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.reason, "day");
  assert.equal(checkChatRateLimit("3.3.3.3", Date.UTC(2026, 11, 11, 0, 0, 1)).ok, true);
});

test("global daily cap protects the spending even against many addresses", () => {
  resetChatRateLimit();
  const t0 = Date.UTC(2026, 11, 10, 9, 0, 0);
  for (let i = 0; i < CHAT_LIMITS.globalPerDay; i++) assert.equal(checkChatRateLimit(`10.0.${Math.floor(i / 200)}.${i % 200}`, t0 + i).ok, true);
  const blocked = checkChatRateLimit("9.9.9.9", t0 + 5000);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.reason, "global");
});

test("clientIp trusts the last X-Forwarded-For entry, not the first (client-written)", () => {
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" })), "203.0.113.9");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "not-an-ip", "x-real-ip": "198.51.100.4" })), "198.51.100.4");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "2001:db8::1" })), "2001:db8::1");
  assert.equal(clientIp(new Headers()), "unknown");
});
