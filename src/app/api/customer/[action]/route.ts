import { randomInt } from "node:crypto";
import { NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { domClients, domCustomerChallenges, domCustomerSessions } from "@/db/schema";
import { CHALLENGE_COOKIE, SESSION_COOKIE, OTP_SECONDS, SESSION_SECONDS, CustomerError, clientIp, constantEqual, digest, failed, getDomCustomer, hashPassword, json, limit, maskPhone, matchingPasswordHolders, otpDigest, protectMutation, sendLoginSms, setCookie, token } from "@/lib/customer-auth";
import { PICK_COOKIE, PICK_SECONDS, readPick, signPick } from "@/lib/customer-pick";
import { readClientDocDecrypted, readDecrypted } from "@/lib/dom-archive";
import { smsBypassEnabled } from "@/lib/sms-bypass";
import { PRESENZA_FILE_BITS } from "@/lib/dom-status";
import { normalizePhone } from "@/lib/request";
import { PASSWORD_MAX_LENGTH, passwordMeetsPolicy } from "@/lib/password-policy";

type Props = { params: Promise<{ action: string }> };
export const dynamic = "force-dynamic";
const credentials = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(256), lang: z.enum(["it", "en"]).default("it") });
const language = (v: unknown) => v === "en" ? "en" : "it";

/** Sends the SMS code to the company's registered mobile and opens the challenge the code is checked against. */
async function startSmsChallenge(client: typeof domClients.$inferSelect, email: string, lang: "it" | "en") {
  // Debug-only shortcut (set via env, never in source): skips the real SMS send and phone
  // validation below for this one address, using a fixed code instead — for testing without
  // burning SMS credits. Unset DEBUG_BYPASS_EMAIL, or switch it off in Configurazione Web, to disable it.
  const bypassEmail = process.env.DEBUG_BYPASS_EMAIL?.trim().toLowerCase();
  const isBypass = Boolean(bypassEmail && email === bypassEmail) && await smsBypassEnabled();
  const phone = isBypass ? "" : normalizePhone(client.telefono || "");
  if (!isBypass && !/^\+[1-9]\d{7,14}$/.test(phone)) throw new CustomerError("phoneInvalid", 503);
  const raw = token(); const code = isBypass ? (process.env.DEBUG_BYPASS_CODE || "888888") : String(randomInt(0, 1_000_000)).padStart(6, "0");
  const codeHash = otpDigest(raw, code);
  if (!isBypass) await sendLoginSms(phone, code, lang);
  await db.delete(domCustomerChallenges).where(eq(domCustomerChallenges.domClientId, client.id));
  await db.insert(domCustomerChallenges).values({ domClientId: client.id, tokenHash: digest(raw), codeHash, expiresAt: new Date(Date.now() + OTP_SECONDS * 1000) });
  const response = json({ step: "sms", phone: maskPhone(phone || client.telefono || "debug"), resendAfter: 60, expiresIn: OTP_SECONDS });
  setCookie(response, CHALLENGE_COOKIE, raw, OTP_SECONDS);
  return response;
}

export async function GET(req: NextRequest, { params }: Props) {
  try {
    const { action } = await params;
    const client = await getDomCustomer(req);
    if (action === "me") {
      const has = (bit: number) => (client.presenzaFile & bit) === bit;
      const hasContract = has(PRESENZA_FILE_BITS.con);
      // Which documents the customer can download, switched on one by one as reception loads them. The administrator's
      // document is also available as soon as the customer has uploaded it, before reception has processed it.
      const docs = { con: hasContract, all: has(PRESENZA_FILE_BITS.all), mod: has(PRESENZA_FILE_BITS.mod), doc: has(PRESENZA_FILE_BITS.doc) || Boolean(client.docAmmClienteAt) };
      return json({ client: { ragioneSociale: client.ragioneSociale, email: client.areaClientiEmail, phone: maskPhone(client.telefono || ""), mustChangePassword: client.mustChangePassword }, hasContract, docs });
    }
    if (action === "dom-contract") {
      await limit(`download:${client.id}`, 40, 300);
      // Only these four documents are ever offered to the customer (not the adeguata verifica, revocation, etc.).
      const type = req.nextUrl.searchParams.get("type") || "con";
      const names = { con: "contratto-domiciliazione-firmato", all: "allegato-1", mod: "modulo-tenuta-libri-contabili", doc: "documento-amministratore" } as const;
      if (!(type in names)) throw new CustomerError("notFound", 404);
      const kind = type as keyof typeof names;
      const fileId = client.legacyId ?? client.id;
      let data: Buffer;
      if ((client.presenzaFile & PRESENZA_FILE_BITS[kind]) === PRESENZA_FILE_BITS[kind]) data = await readDecrypted(fileId, kind);
      else if (kind === "doc" && client.docAmmClienteAt) data = await readClientDocDecrypted(fileId);
      else throw new CustomerError("notFound", 404);
      return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/pdf", "Content-Length": String(data.length), "Content-Disposition": `attachment; filename="${names[kind]}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" } });
    }
    throw new CustomerError("notFound", 404);
  } catch (error) { return failed(error); }
}

export async function POST(req: NextRequest, { params }: Props) {
  try {
    protectMutation(req);
    const { action } = await params;
    const body = await req.json();
    if (action === "login") {
      const data = credentials.safeParse(body);
      if (!data.success) throw new CustomerError("credentials", 401);
      const email = data.data.email.trim().toLowerCase();
      await limit(`login-ip:${clientIp(req)}`, 40, 900);
      await limit(`login-account:${email}`, 8, 900);
      // The same email can belong to several companies of one customer: keep those whose password matches.
      const matches = await matchingPasswordHolders(await db.select().from(domClients).where(eq(domClients.areaClientiEmail, email)).orderBy(asc(domClients.ragioneSociale)).limit(20), data.data.password);
      if (!matches.length) throw new CustomerError("credentials", 401);
      if (matches.length > 1) {
        const response = json({ step: "choose", companies: matches.map(c => ({ id: c.id, name: c.ragioneSociale })) });
        setCookie(response, PICK_COOKIE, signPick(matches.map(c => c.id)), PICK_SECONDS);
        return response;
      }
      return await startSmsChallenge(matches[0], email, data.data.lang);
    }
    if (action === "choose") {
      // Second step for a customer with several companies: the company picked among those the password matched.
      const pickCookie = req.cookies.get(PICK_COOKIE)?.value;
      const allowed = readPick(pickCookie);
      if (!pickCookie || !allowed) throw new CustomerError("expired", 401);
      await limit(`choose:${digest(pickCookie)}`, 10, 600);
      const id = typeof body.clientId === "number" ? body.clientId : Number.NaN;
      if (!allowed.includes(id)) throw new CustomerError("invalid", 400);
      const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
      if (!client?.areaClientiPasswordHash || !client.areaClientiEmail) throw new CustomerError("expired", 401);
      const response = await startSmsChallenge(client, client.areaClientiEmail.trim().toLowerCase(), language(body.lang));
      setCookie(response, PICK_COOKIE, "", 0);
      return response;
    }
    if (action === "verify" || action === "resend") {
      const raw = req.cookies.get(CHALLENGE_COOKIE)?.value;
      if (!raw || !/^[a-f\d]{64}$/.test(raw)) throw new CustomerError("expired", 401);
      await limit(`verify:${digest(raw)}`, 20, 600);
      const result = await db.transaction(async tx => {
        const [challenge] = await tx.select().from(domCustomerChallenges).where(eq(domCustomerChallenges.tokenHash, digest(raw))).for("update").limit(1);
        if (!challenge || challenge.consumedAt || challenge.expiresAt < new Date()) return { error: "expired" };
        if (challenge.attempts >= 5) return { error: "attempts" };
        const [client] = await tx.select().from(domClients).where(eq(domClients.id, challenge.domClientId)).limit(1);
        if (!client) return { error: "expired" };
        if (action === "resend") {
          if (challenge.sends >= 3) return { error: "limited" };
          if (Date.now() - challenge.sentAt.getTime() < 60000) return { error: "wait" };
          const phone = normalizePhone(client.telefono || "");
          const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
          await sendLoginSms(phone, code, language(body.lang));
          await tx.update(domCustomerChallenges).set({ codeHash: otpDigest(raw, code), sends: challenge.sends + 1, sentAt: new Date(), expiresAt: new Date(Date.now() + OTP_SECONDS * 1000) }).where(eq(domCustomerChallenges.id, challenge.id));
          return { resent: true };
        }
        const code = typeof body.code === "string" ? body.code : "";
        if (!/^\d{6}$/.test(code) || !constantEqual(challenge.codeHash, otpDigest(raw, code))) {
          await tx.update(domCustomerChallenges).set({ attempts: challenge.attempts + 1 }).where(eq(domCustomerChallenges.id, challenge.id));
          return { error: challenge.attempts >= 4 ? "attempts" : "code" };
        }
        const session = token();
        await tx.update(domCustomerChallenges).set({ consumedAt: new Date() }).where(eq(domCustomerChallenges.id, challenge.id));
        await tx.insert(domCustomerSessions).values({ domClientId: client.id, tokenHash: digest(session), expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000) });
        return { session };
      });
      if (result.error) throw new CustomerError(result.error, result.error === "wait" || result.error === "limited" ? 429 : 400);
      const response = json({ ok: true, resendAfter: 60 });
      if (result.session) {
        setCookie(response, SESSION_COOKIE, result.session, SESSION_SECONDS);
        setCookie(response, CHALLENGE_COOKIE, "", 0);
      } else setCookie(response, CHALLENGE_COOKIE, raw, OTP_SECONDS);
      return response;
    }
    if (action === "logout") {
      const raw = req.cookies.get(SESSION_COOKIE)?.value;
      if (raw) await db.delete(domCustomerSessions).where(eq(domCustomerSessions.tokenHash, digest(raw)));
      const challenge = req.cookies.get(CHALLENGE_COOKIE)?.value;
      if (challenge) await db.delete(domCustomerChallenges).where(eq(domCustomerChallenges.tokenHash, digest(challenge)));
      const response = json({ ok: true });
      setCookie(response, SESSION_COOKIE, "", 0); setCookie(response, CHALLENGE_COOKIE, "", 0); setCookie(response, PICK_COOKIE, "", 0);
      return response;
    }
    if (action === "set-password") {
      const client = await getDomCustomer(req);
      const data = z.object({ password: z.string().max(PASSWORD_MAX_LENGTH).refine(passwordMeetsPolicy) }).safeParse(body);
      if (!data.success) throw new CustomerError("password");
      const passwordHash = await hashPassword(data.data.password);
      // One email is one login: the new password is valid for every company that shares it.
      await db.update(domClients).set({ areaClientiPasswordHash: passwordHash, mustChangePassword: false }).where(client.areaClientiEmail ? eq(domClients.areaClientiEmail, client.areaClientiEmail) : eq(domClients.id, client.id));
      return json({ ok: true });
    }
    throw new CustomerError("notFound", 404);
  } catch (error) { return failed(error); }
}
