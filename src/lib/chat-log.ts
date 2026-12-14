import { lt } from "drizzle-orm";
import { db } from "@/db";
import { chatRequests } from "@/db/schema";
import { logSafeError } from "./safe-log";

// Log of what visitors ask the virtual assistant, to follow the needs of people passing through the site.
// What is kept: the question, the reply, language, the page path (no query string) and a random per-conversation code
// made by the browser. NOT kept: IP address, cookies, any visitor identifier. Rows older than 12 months are deleted.
// Recording is best effort: it can never make a chat reply fail (e.g. before the table exists).

export const CHAT_RETENTION_DAYS = 365;
const MAX_QUESTION = 1000;
const MAX_ANSWER = 4000;
const PURGE_EVERY_MS = 60 * 60_000;

export type ChatLogRow = { conversationId: string | null; lang: "it" | "en"; page: string | null; question: string; answer: string };
export type ChatLogInput = { conversationId?: unknown; page?: unknown; lang: "it" | "en"; question: string; answer: string };

const CONVERSATION_ID = /^[A-Za-z0-9-]{8,64}$/;
const PAGE_PATH = /^\/[A-Za-z0-9/_.%~-]{0,199}$/;

export function cleanChatLog(input: ChatLogInput): ChatLogRow {
  const conversationId = typeof input.conversationId === "string" && CONVERSATION_ID.test(input.conversationId) ? input.conversationId : null;
  // A page address can carry personal data in its query string or fragment: keep the bare path only.
  const bare = typeof input.page === "string" ? input.page.split(/[?#]/)[0] : "";
  const page = PAGE_PATH.test(bare) && !bare.startsWith("//") ? bare : null;
  return { conversationId, lang: input.lang, page, question: input.question.trim().slice(0, MAX_QUESTION), answer: input.answer.trim().slice(0, MAX_ANSWER) };
}

export function chatRetentionCutoff(now: Date = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - CHAT_RETENTION_DAYS);
  return cutoff;
}

/** Database access, replaceable in tests. */
export const chatLogStore = {
  insert: async (row: ChatLogRow): Promise<void> => { await db.insert(chatRequests).values(row); },
  purge: async (cutoff: Date): Promise<void> => { await db.delete(chatRequests).where(lt(chatRequests.createdAt, cutoff)); },
};

let lastPurge = 0;
export function resetChatPurgeThrottle() { lastPurge = 0; }

/** Deletes what is older than the retention period; called when something is recorded and when the admin page opens. */
export async function purgeOldChatRequests(now: Date = new Date(), force = false): Promise<void> {
  if (!force && lastPurge && now.getTime() - lastPurge < PURGE_EVERY_MS) return;
  lastPurge = now.getTime();
  try { await chatLogStore.purge(chatRetentionCutoff(now)); } catch (error) { logSafeError("Chat log purge failed", error); }
}

/** Never throws. */
export async function recordChatRequest(input: ChatLogInput, now: Date = new Date()): Promise<void> {
  const row = cleanChatLog(input);
  if (!row.question) return;
  try { await chatLogStore.insert(row); } catch (error) { logSafeError("Chat log insert failed", error); return; }
  await purgeOldChatRequests(now);
}

export type ChatRequestRecord = ChatLogRow & { id: number; createdAt: Date };

/** A visitor can type anything, so a cell that a spreadsheet would read as a formula is defused with a leading apostrophe. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function chatRequestsCsv(rows: ChatRequestRecord[]): string {
  const lines = [["data", "conversazione", "lingua", "pagina", "domanda", "risposta"].join(",")];
  for (const r of rows) lines.push([r.createdAt.toISOString(), r.conversationId ?? "", r.lang, r.page ?? "", r.question, r.answer].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}
