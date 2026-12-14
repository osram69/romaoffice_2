import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkChatRateLimit, clientIp } from "@/lib/concierge-limit";
import { INSTRUCTIONS, getLiveFacts, knowledgeText, langLine } from "@/lib/concierge-knowledge";
import { pageListForPrompt } from "@/lib/concierge-links";
import { verifyRecaptcha } from "@/lib/recaptcha";
import { logSafeError } from "@/lib/safe-log";
import { recordChatRequest } from "@/lib/chat-log";

// POST /api/chat — the site's AI concierge. The answer comes only from the knowledge base and the live catalogue
// (see concierge-knowledge.ts). Each answered question is kept with its reply in chat_requests (lib/chat-log.ts: no IP, no
// visitor id, deleted after 12 months) to follow what visitors need; the server log only has one line with token counts.
export const maxDuration = 30;

const DEFAULT_MODEL = "claude-haiku-5-5";
const MAX_BODY_BYTES = 40_000;
const MAX_HISTORY_CHARS = 8000;
const MODEL_TIMEOUT_MS = 20_000;

const schema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(10).default([]),
  lang: z.enum(["it", "en"]).default("it"),
  website: z.string().max(200).optional(), // honeypot: real visitors leave it empty
  recaptchaToken: z.string().max(4000).optional(),
  conversationId: z.string().max(64).optional(), // random code made by the browser for this conversation (not an identifier of the person)
  page: z.string().max(300).optional(), // path of the page the chat was opened on
});

function fail(error: string, status: number, headers?: HeadersInit) { return NextResponse.json({ ok: false, error }, { status, headers }); }

function modelName() {
  const configured = process.env.CHAT_MODEL?.trim();
  return configured && /^[A-Za-z0-9._:-]{1,80}$/.test(configured) ? configured : DEFAULT_MODEL;
}

/** The client sends the earlier turns, so they are untrusted: clamp size, make the thread start with the visitor and end with the new message. */
function buildMessages(history: { role: "user" | "assistant"; content: string }[], message: string) {
  const turns = history.map(t => ({ role: t.role, content: t.content.trim() })).filter(t => t.content);
  while (turns.length && turns[0].role !== "user") turns.shift();
  let total = 0;
  const kept: typeof turns = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    total += turns[i].content.length;
    if (total > MAX_HISTORY_CHARS) break;
    kept.unshift(turns[i]);
  }
  while (kept.length && kept[0].role !== "user") kept.shift();
  return [...kept, { role: "user" as const, content: message }];
}

export async function POST(req: Request) {
  const limit = checkChatRateLimit(clientIp(req.headers));
  if (!limit.ok) return fail("rate-limited", 429, { "Retry-After": String(limit.retryAfterSeconds) });

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return fail("invalid-request", 413);
  let body: z.infer<typeof schema>;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return fail("invalid-request", 413);
    body = schema.parse(JSON.parse(text));
  } catch {
    return fail("invalid-request", 400);
  }
  if (body.website) return NextResponse.json({ ok: true, reply: "" });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail("unavailable", 503);
  if (!(await verifyRecaptcha(body.recaptchaToken, "chat"))) return fail("recaptcha-failed", 403);

  try {
    const live = await getLiveFacts();
    const client = new Anthropic({ apiKey, timeout: MODEL_TIMEOUT_MS, maxRetries: 1 });
    const response = await client.messages.create({
      model: modelName(),
      max_tokens: 500,
      system: [
        // Stable block: cached by the API between visitors. Prices and the language line stay outside it.
        { type: "text", text: `${INSTRUCTIONS}\n\n${knowledgeText()}\n\n${pageListForPrompt()}`, cache_control: { type: "ephemeral" } },
        { type: "text", text: live },
        { type: "text", text: langLine(body.lang) },
      ],
      messages: buildMessages(body.history, body.message),
    });
    const reply = response.content.flatMap(block => (block.type === "text" ? [block.text] : [])).join("\n").trim();
    if (!reply) return fail("unavailable", 503);
    const u = response.usage;
    await recordChatRequest({ conversationId: body.conversationId, page: body.page, lang: body.lang, question: body.message, answer: reply });
    console.info(`Chat reply: in=${u.input_tokens} out=${u.output_tokens} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0}`);
    return NextResponse.json({ ok: true, reply });
  } catch (error) {
    logSafeError("Chat reply failed", error);
    const status = error instanceof Anthropic.APIError && typeof error.status === "number" ? error.status : null;
    if (status) console.error(`Chat upstream status ${status}`);
    return fail("unavailable", 503);
  }
}
