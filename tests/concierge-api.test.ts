import test from "node:test";
import assert from "node:assert/strict";
import { resetChatRateLimit } from "@/lib/concierge-limit";
import { resetConciergeCaches } from "@/lib/concierge-knowledge";

// The route, the knowledge base and the limiter are the real ones; only the network is replaced (Anthropic and the
// database are never contacted: the unreachable DATABASE_URL makes the live prices fall back to "not available").
process.env.DATABASE_URL ??= "postgres://x:x@127.0.0.1:1/x";
delete process.env.RECAPTCHA_SECRET_KEY;
delete process.env.CHAT_MODEL;
const POST = async (req: Request) => (await import("@/app/api/chat/route")).POST(req);

type Captured = { url: string; body: any };
const realFetch = globalThis.fetch;
let calls: Captured[] = [];
function stubAnthropic(respond: () => Response) {
  calls = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input.url ?? String(input);
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    return respond();
  }) as typeof fetch;
}
const okReply = (text: string) => () => new Response(JSON.stringify({
  id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
}), { status: 200, headers: { "content-type": "application/json" } });

const post = (body: unknown, headers: Record<string, string> = {}) => POST(new Request("http://localhost/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.7", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const reset = () => { resetChatRateLimit(); resetConciergeCaches(); process.env.ANTHROPIC_API_KEY = "test-key-not-real"; };
test.afterEach(() => { globalThis.fetch = realFetch; });

test("without ANTHROPIC_API_KEY the endpoint answers 503 and the site keeps working", async () => {
  reset(); delete process.env.ANTHROPIC_API_KEY;
  const res = await post({ message: "ciao", lang: "it" });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { ok: false, error: "unavailable" });
});

test("rejects malformed bodies, empty or over-long messages, bad history and bad language", async () => {
  reset();
  for (const bad of ["not json", { message: "" }, { message: "x".repeat(1001) }, { message: "ok", lang: "fr" }, { message: "ok", history: Array.from({ length: 11 }, () => ({ role: "user", content: "a" })) }, { message: "ok", history: [{ role: "system", content: "x" }] }]) {
    const res = await post(bad);
    assert.equal(res.status, 400, JSON.stringify(bad).slice(0, 60));
  }
});

test("the honeypot gets a silent success without calling the model", async () => {
  reset(); stubAnthropic(okReply("x"));
  const res = await post({ message: "ciao", website: "http://spam" });
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true, reply: "" });
  assert.equal(calls.length, 0);
});

test("a normal question goes to the model with cached knowledge, no prices when the catalogue is unreachable, and the reply comes back", async () => {
  reset(); stubAnthropic(okReply("Siamo in **Via Venti Settembre 118**."));
  const res = await post({ message: "Dove siete?", lang: "it", history: [{ role: "assistant", content: "Ciao!" }, { role: "user", content: "Salve" }, { role: "assistant", content: "Come posso aiutarti?" }] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, reply: "Siamo in **Via Venti Settembre 118**." });
  assert.equal(calls.length, 1);
  const sent = calls[0].body;
  assert.match(calls[0].url, /\/v1\/messages/);
  assert.equal(sent.model, "claude-haiku-5-5");
  assert.equal(sent.max_tokens, 500);
  assert.deepEqual(sent.system[0].cache_control, { type: "ephemeral" });
  assert.match(sent.system[0].text, /CONOSCENZA DEL SITO/);
  assert.match(sent.system[1].text, /NON citare nessuna cifra/);
  // Two routes to start: online purchase, or only the online request form (no payment up front), both linkable.
  assert.match(sent.system[0].text, /richiesta-domiciliazione\.html\?service=legal_unit/);
  assert.match(sent.system[0].text, /modulo di autorizzazione all'uso del nostro indirizzo/);
  assert.match(sent.system[0].text, /allegato al documento di conferma dell'acquisto/);
  assert.match(sent.system[0].text, /- \/richiesta-domiciliazione\.html \(inglese: \/en\/domiciliation-request\.html\)/);
  assert.equal(sent.messages[0].role, "user", "a leading assistant turn forged by the client is dropped");
  assert.deepEqual(sent.messages.at(-1), { role: "user", content: "Dove siete?" });
});

test("CHAT_MODEL overrides the default model", async () => {
  reset(); stubAnthropic(okReply("ok")); process.env.CHAT_MODEL = "claude-sonnet-5-5";
  try { await post({ message: "ciao" }); assert.equal(calls[0].body.model, "claude-sonnet-5-5"); } finally { delete process.env.CHAT_MODEL; }
});

test("an upstream failure is a generic 503: no detail, no visitor text in the logs", async () => {
  reset();
  const logged: string[] = []; const realErr = console.error; console.error = (...a: unknown[]) => { logged.push(a.map(String).join(" ")); };
  stubAnthropic(() => new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "secret internal detail" } }), { status: 500, headers: { "content-type": "application/json" } }));
  try {
    const res = await post({ message: "testo riservato del visitatore" });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { ok: false, error: "unavailable" });
  } finally { console.error = realErr; }
  assert.ok(logged.length > 0);
  assert.ok(!logged.some(l => l.includes("testo riservato") || l.includes("secret internal detail")), logged.join("\n"));
});

test("too many requests from one address get 429 with Retry-After", async () => {
  reset(); stubAnthropic(okReply("ok"));
  let last: Response | null = null;
  for (let i = 0; i < 21; i++) last = await post({ message: "ciao" });
  assert.equal(last!.status, 429);
  assert.ok(Number(last!.headers.get("retry-after")) >= 1);
});

test("an empty model answer is reported as unavailable", async () => {
  reset(); stubAnthropic(okReply("   "));
  const res = await post({ message: "ciao" });
  assert.equal(res.status, 503);
});

// ---- the log of what visitors ask ----------------------------------------------------------------------------------
import { chatLogStore, resetChatPurgeThrottle } from "@/lib/chat-log";

test("a answered question is recorded with its reply, conversation code and bare page path; nothing about the visitor's address", async () => {
  reset(); resetChatPurgeThrottle(); stubAnthropic(okReply("Siamo in Via Venti Settembre 118."));
  const rows: any[] = []; const real = { ...chatLogStore };
  chatLogStore.insert = async row => { rows.push(row); }; chatLogStore.purge = async () => {};
  try {
    const res = await post({ message: "Dove siete?", lang: "it", conversationId: "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", page: "/tariffe.html?utm=x" }, { "x-forwarded-for": "203.0.113.77" });
    assert.equal(res.status, 200);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], { conversationId: "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", lang: "it", page: "/tariffe.html", question: "Dove siete?", answer: "Siamo in Via Venti Settembre 118." });
    assert.ok(!JSON.stringify(rows[0]).includes("203.0.113.77"), "the IP address is never stored");
  } finally { Object.assign(chatLogStore, real); }
});

test("a database failure while recording does not change the reply; honeypot hits and failed answers are not recorded", async () => {
  reset(); resetChatPurgeThrottle(); stubAnthropic(okReply("Ok."));
  const real = { ...chatLogStore }; let inserts = 0;
  chatLogStore.insert = async () => { inserts++; throw new Error("relation does not exist"); };
  try {
    const res = await post({ message: "Ciao", lang: "it" });
    assert.deepEqual(await res.json(), { ok: true, reply: "Ok." });
    assert.equal(inserts, 1);
    inserts = 0;
    await post({ message: "spam", lang: "it", website: "http://spam.example" });
    reset(); stubAnthropic(() => new Response("{}", { status: 500 }));
    assert.equal((await post({ message: "Ciao", lang: "it" })).status, 503);
    assert.equal(inserts, 0);
  } finally { Object.assign(chatLogStore, real); }
});
