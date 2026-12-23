import test from "node:test";
import assert from "node:assert/strict";
import { startDateProblem, startDateMin, startDatePastMonths } from "@/lib/start-date";

const now = new Date("2026-12-23T10:00:00Z");
const problem = (date: string, extra: Partial<{ pastMonths: number; months: number }> = {}) => startDateProblem(date, { pastMonths: 48, months: 48, now, ...extra });

test("an incorporated company may start the contract up to 48 months ago", () => {
  assert.equal(startDateMin(48, now), "2022-12-23");
  assert.equal(problem("2026-12-01"), "");
  assert.equal(problem("2022-12-24"), "");
  assert.equal(problem("2022-12-22"), "invalid");
});

test("otherwise the start date cannot be in the past; 24 months ahead is still the limit", () => {
  assert.equal(startDateMin(0, now), "2026-12-23");
  assert.equal(problem("2026-12-23", { pastMonths: 0 }), "");
  assert.equal(problem("2026-12-22", { pastMonths: 0 }), "invalid");
  assert.equal(problem("2028-12-24"), "invalid");
  assert.equal(problem("2026-02-30"), "invalid");
  assert.equal(problem(""), "invalid");
});

test("a backdated contract must not be already expired", () => {
  assert.equal(problem("2025-12-24", { months: 12 }), "");
  assert.equal(problem("2025-12-23", { months: 12 }), "expired");
  assert.equal(problem("2024-01-10", { months: 3 }), "expired");
});

test("started 6 months ago: 3 and 6 month contracts are too short, 12 is accepted", () => {
  assert.equal(problem("2026-06-23", { months: 3 }), "expired");
  assert.equal(problem("2026-06-23", { months: 6 }), "expired");
  assert.equal(problem("2026-06-23", { months: 12 }), "");
});

test("a company not yet incorporated may backdate by one month only (deed signed a few days ago)", () => {
  assert.equal(startDatePastMonths("legal_unit", false), 1);
  assert.equal(startDatePastMonths("legal_unit", true), 48);
  assert.equal(startDatePastMonths("postal", true), 0);
  assert.equal(problem("2026-12-18", { pastMonths: 1, months: 12 }), "");
  assert.equal(problem("2026-11-23", { pastMonths: 1, months: 12 }), "");
  assert.equal(problem("2026-11-22", { pastMonths: 1, months: 12 }), "invalid");
});
