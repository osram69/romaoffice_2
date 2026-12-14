import test from "node:test";
import assert from "node:assert/strict";
import { CHAT_RETENTION_DAYS, chatLogStore, chatRequestsCsv, chatRetentionCutoff, cleanChatLog, recordChatRequest, resetChatPurgeThrottle } from "@/lib/chat-log";

process.env.DATABASE_URL ??= "postgres://x:x@127.0.0.1:1/x";

test("the visitor's text is stored as it is, trimmed and capped; only a clean conversation code and a bare page path are kept", () => {
  const row = cleanChatLog({ conversationId: "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", page: "/tariffe.html?email=mario@example.com#x", lang: "it", question: "  Quanto costa?  ", answer: "Dipende.".padEnd(5000, "x") });
  assert.equal(row.conversationId, "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab");
  assert.equal(row.page, "/tariffe.html", "query string and fragment may carry personal data and are dropped");
  assert.equal(row.question, "Quanto costa?");
  assert.equal(row.answer.length, 4000);
  assert.equal(row.lang, "it");
});

test("a forged conversation code or page is stored as nothing, never as given", () => {
  for (const conversationId of ["", "x", "a b c d e f g h", "<script>alert(1)</script>", "a".repeat(80), 42, null, undefined])
    assert.equal(cleanChatLog({ conversationId, lang: "en", question: "q", answer: "a" }).conversationId, null, String(conversationId));
  for (const page of ["tariffe", "https://evil.example/x", "//evil.example", "/a b", "/<x>", "/".padEnd(300, "a"), 5, null])
    assert.equal(cleanChatLog({ page, lang: "en", question: "q", answer: "a" }).page, null, String(page));
  assert.equal(cleanChatLog({ page: "/en/pricing.html", lang: "en", question: "q", answer: "a" }).page, "/en/pricing.html");
});

test("retention is 12 months and the cutoff is exactly that far back", () => {
  assert.equal(CHAT_RETENTION_DAYS, 365);
  const now = new Date("2026-12-14T10:00:00Z");
  assert.equal(chatRetentionCutoff(now).toISOString(), "2025-12-14T10:00:00.000Z");
});

test("recording writes one row and purges old ones at most once an hour", async () => {
  const inserted: unknown[] = []; const purged: Date[] = [];
  const real = { ...chatLogStore };
  chatLogStore.insert = async row => { inserted.push(row); };
  chatLogStore.purge = async cutoff => { purged.push(cutoff); };
  try {
    resetChatPurgeThrottle();
    const t0 = new Date("2026-12-14T10:00:00Z");
    await recordChatRequest({ lang: "it", question: "Dove siete?", answer: "In Via Venti Settembre 118." }, t0);
    await recordChatRequest({ lang: "it", question: "E gli orari?", answer: "Dalle 9." }, new Date(t0.getTime() + 10 * 60_000));
    await recordChatRequest({ lang: "it", question: "Grazie", answer: "Prego." }, new Date(t0.getTime() + 61 * 60_000));
    assert.equal(inserted.length, 3);
    assert.equal(purged.length, 2, "first request and the one after more than an hour");
    assert.equal(purged[0].toISOString(), "2025-12-14T10:00:00.000Z");
  } finally { Object.assign(chatLogStore, real); }
});

test("a failing database never makes recording throw", async () => {
  const real = { ...chatLogStore };
  chatLogStore.insert = async () => { throw new Error('relation "chat_requests" does not exist'); };
  try { resetChatPurgeThrottle(); await recordChatRequest({ lang: "it", question: "q", answer: "a" }); } finally { Object.assign(chatLogStore, real); }
});

test("CSV export quotes fields and neutralizes spreadsheet formulas typed by visitors", () => {
  const csv = chatRequestsCsv([{ id: 1, createdAt: new Date("2026-12-14T10:00:00Z"), conversationId: "abc12345-x", lang: "it", page: "/tariffe.html", question: '=HYPERLINK("http://x","y"), ciao\n"ok"', answer: "+1 risposta" }]);
  const [header, ...rest] = csv.split("\r\n").filter(Boolean);
  assert.equal(header, "data,conversazione,lingua,pagina,domanda,risposta");
  const body = rest.join("\n");
  assert.match(body, /'=HYPERLINK\(""http:\/\/x"",""y""\), ciao/);
  assert.match(body, /"'\+1 risposta"|'\+1 risposta/);
  assert.ok(body.startsWith("2026-12-14T10:00:00.000Z,abc12345-x,it,/tariffe.html,"));
});

import { parseChatFilters, likePattern } from "@/lib/chat-log-admin";

test("admin filters: text, language, dates, conversation and page number are parsed defensively", () => {
  const f = parseChatFilters({ q: "  sede legale  ", lang: "en", from: "2026-12-01", to: "2026-12-14", c: "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", p: "3" });
  assert.deepEqual({ q: f.q, lang: f.lang, c: f.conversation, page: f.page }, { q: "sede legale", lang: "en", c: "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", page: 3 });
  assert.equal(f.from?.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(f.to?.toISOString(), "2026-12-15T00:00:00.000Z", "the last day is included");
  const bad = parseChatFilters({ q: "x".repeat(500), lang: "fr", from: "2026-13-45", to: "ieri", c: "<x>", p: "-4" });
  assert.equal(bad.q.length, 100); assert.equal(bad.lang, null); assert.equal(bad.from, null); assert.equal(bad.to, null); assert.equal(bad.conversation, null); assert.equal(bad.page, 1);
  assert.equal(parseChatFilters({}).page, 1);
});

test("LIKE wildcards typed in the search box are matched literally", () => {
  assert.equal(likePattern("50%_off\\"), "%50\\%\\_off\\\\%");
});

test("the CSV export is closed to anyone without an admin session", async () => {
  const { GET } = await import("@/app/api/chat-requests-export/route");
  const { NextRequest } = await import("next/server");
  const res = await GET(new NextRequest("http://localhost/api/chat-requests-export"));
  assert.equal(res.status, 401);
  assert.ok(!(await res.text()).includes("question"));
});
