import { isIP } from "node:net";

// Rate limits of the site chat (POST /api/chat). In memory on purpose: Hostinger runs a single Node process, so a
// table in PostgreSQL would only add a write per message and a migration. The state is lost when the process restarts
// (accepted: the spending cap in the Anthropic console is the real brake). The maps live on globalThis so a module
// loaded twice (dev reloads, separate bundles) still shares one counter.
export const CHAT_LIMITS = { perMinute: 20, perDay: 100, globalPerDay: 1500, maxTrackedIps: 20000 } as const;

type Entry = { hits: number[]; day: string; dayCount: number };
type State = { ips: Map<string, Entry>; globalDay: string; globalCount: number; lastSweep: number };
type Verdict = { ok: true } | { ok: false; reason: "minute" | "day" | "global"; retryAfterSeconds: number };

const g = globalThis as typeof globalThis & { __rosChatLimit?: State };
const state: State = (g.__rosChatLimit ??= { ips: new Map<string, Entry>(), globalDay: "", globalCount: 0, lastSweep: 0 });

const MINUTE = 60_000;
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const secondsToMidnight = (now: number) => Math.max(1, Math.ceil((Date.parse(`${dayOf(now)}T00:00:00Z`) + 86_400_000 - now) / 1000));

function sweep(now: number) {
  if (now - state.lastSweep < MINUTE && state.ips.size <= CHAT_LIMITS.maxTrackedIps) return;
  state.lastSweep = now;
  const today = dayOf(now);
  for (const [ip, entry] of state.ips) {
    if (entry.day !== today && !entry.hits.some(t => now - t < MINUTE)) state.ips.delete(ip);
  }
}

/** Counts one request from `ip` and says whether it may go on. Call once per request, before any paid work. */
export function checkChatRateLimit(ip: string, now: number = Date.now()): Verdict {
  sweep(now);
  const today = dayOf(now);
  if (state.globalDay !== today) { state.globalDay = today; state.globalCount = 0; }
  if (state.globalCount >= CHAT_LIMITS.globalPerDay) return { ok: false, reason: "global", retryAfterSeconds: secondsToMidnight(now) };
  let entry = state.ips.get(ip);
  if (!entry) {
    // Memory guard: when the table is full of live entries nobody new gets in until the next sweep.
    if (state.ips.size >= CHAT_LIMITS.maxTrackedIps) return { ok: false, reason: "global", retryAfterSeconds: 60 };
    entry = { hits: [], day: today, dayCount: 0 };
    state.ips.set(ip, entry);
  }
  if (entry.day !== today) { entry.day = today; entry.dayCount = 0; }
  entry.hits = entry.hits.filter(t => now - t < MINUTE);
  if (entry.dayCount >= CHAT_LIMITS.perDay) return { ok: false, reason: "day", retryAfterSeconds: secondsToMidnight(now) };
  if (entry.hits.length >= CHAT_LIMITS.perMinute) {
    return { ok: false, reason: "minute", retryAfterSeconds: Math.max(1, Math.ceil((entry.hits[0] + MINUTE - now) / 1000)) };
  }
  entry.hits.push(now);
  entry.dayCount += 1;
  state.globalCount += 1;
  return { ok: true };
}

/** Test helper. */
export function resetChatRateLimit() { state.ips.clear(); state.globalDay = ""; state.globalCount = 0; state.lastSweep = 0; }

/**
 * Client address behind the host's reverse proxy. The proxy appends the address it saw to the END of
 * X-Forwarded-For, whereas the first entries can be written by the client itself, so the last valid entry is the one
 * to trust. Falls back to X-Real-IP, then to a single shared bucket (which the global cap keeps safe).
 */
export function clientIp(headers: Headers): string {
  const forwarded = (headers.get("x-forwarded-for") ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const last = forwarded[forwarded.length - 1];
  if (last && isIP(last)) return last;
  const real = headers.get("x-real-ip")?.trim();
  if (real && isIP(real)) return real;
  return "unknown";
}
