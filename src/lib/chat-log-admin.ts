import { and, count, countDistinct, desc, eq, gte, ilike, lt, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { chatRequests } from "@/db/schema";
import type { ChatRequestRecord } from "./chat-log";

// Reading side of the assistant's request log (admin page and CSV export).

export const CHAT_PAGE_SIZE = 50;
export const CHAT_EXPORT_MAX = 5000;

export type ChatFilters = { q: string; lang: "it" | "en" | null; from: Date | null; to: Date | null; conversation: string | null; page: number };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
function day(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function parseChatFilters(params: Record<string, string | string[] | undefined>): ChatFilters {
  const lang = first(params.lang);
  const to = day(first(params.to));
  const conversation = first(params.c);
  const page = Number.parseInt(first(params.p), 10);
  return {
    q: first(params.q).trim().slice(0, 100),
    lang: lang === "it" || lang === "en" ? lang : null,
    from: day(first(params.from)),
    to: to ? new Date(to.getTime() + 86_400_000) : null, // the chosen day is included
    conversation: /^[A-Za-z0-9-]{8,64}$/.test(conversation) ? conversation : null,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** Escapes % _ and \ so that what the staff types in the search box is matched literally. */
export const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

function where(f: ChatFilters): SQL | undefined {
  const parts: (SQL | undefined)[] = [
    f.q ? or(ilike(chatRequests.question, likePattern(f.q)), ilike(chatRequests.answer, likePattern(f.q))) : undefined,
    f.lang ? eq(chatRequests.lang, f.lang) : undefined,
    f.from ? gte(chatRequests.createdAt, f.from) : undefined,
    f.to ? lt(chatRequests.createdAt, f.to) : undefined,
    f.conversation ? eq(chatRequests.conversationId, f.conversation) : undefined,
  ];
  return and(...parts);
}

export async function searchChatRequests(f: ChatFilters) {
  const condition = where(f);
  const [[totals], rows] = await Promise.all([
    db.select({ requests: count(), conversations: countDistinct(chatRequests.conversationId) }).from(chatRequests).where(condition),
    db.select().from(chatRequests).where(condition).orderBy(desc(chatRequests.createdAt), desc(chatRequests.id)).limit(CHAT_PAGE_SIZE).offset((f.page - 1) * CHAT_PAGE_SIZE),
  ]);
  return { requests: Number(totals?.requests ?? 0), conversations: Number(totals?.conversations ?? 0), rows };
}

export async function exportChatRequests(f: ChatFilters): Promise<ChatRequestRecord[]> {
  const rows = await db.select().from(chatRequests).where(where(f)).orderBy(desc(chatRequests.createdAt), desc(chatRequests.id)).limit(CHAT_EXPORT_MAX);
  return rows.map(r => ({ id: r.id, createdAt: r.createdAt, conversationId: r.conversationId, lang: r.lang === "en" ? "en" : "it", page: r.page, question: r.question, answer: r.answer }));
}
