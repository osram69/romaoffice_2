import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { db } from "@/db";
import { staffLoginChallenges, staffUsers } from "@/db/schema";
import { constantEqual, otpDigest } from "./customer-auth";
import { sendMail, smtpConfigured, type MailPayload } from "./mailer";
import { digest, token, type StaffUser } from "./staff-auth";

export const STAFF_CHALLENGE_COOKIE = "ros_staff_challenge";
export const CODE_LENGTH = 6;
export const CODE_SECONDS = 10 * 60;
export const MAX_ATTEMPTS = 5;
export const MAX_SENDS = 3;
export const RESEND_SECONDS = 60;
export const STAFF_CODE_PATH = "/gestione-tariffe-x9k2m7/login/codice";

/** Keeps only the digits: a pasted "123 456" or "123-456" still works. */
export const normalizeCode = (value: string) => value.replace(/\D/g, "").slice(0, CODE_LENGTH);
export const isCompleteCode = (value: string) => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value);
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Lower-cased valid address, or null (also for an empty value). */
export function normalizeStaffEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return value.length <= 254 && EMAIL_PATTERN.test(value) ? value : null;
}

const secretFor = (challengeId: string) => `staff-login:${challengeId}`;
const newCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

export function buildStaffCodeEmail(to: string, username: string, code: string): MailPayload {
  const text = [
    `Ciao ${username},`, "",
    `il tuo codice di accesso alla dashboard Roma Office Sharing è: ${code}`, "",
    `Vale ${CODE_SECONDS / 60} minuti e si può usare una sola volta. Se non hai appena provato ad accedere, ignora questa email e cambia la password.`,
  ].join("\n");
  return {
    to, subject: "Codice di accesso dashboard | Roma Office Sharing", text, signature: false,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;color:#183229;line-height:1.6"><p style="font-size:20px"><strong style="color:#7f7f7f">ROMA</strong> <strong style="color:#f97300">OFFICESHARING</strong></p><p>Ciao ${username.replace(/[&<>"]/g, "")},</p><p>il tuo codice di accesso alla dashboard è:</p><p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:16px 0">${code}</p><p>Vale ${CODE_SECONDS / 60} minuti e si può usare una sola volta. Se non hai appena provato ad accedere, ignora questa email e cambia la password.</p></div>`,
  };
}

async function sendCode(email: string, username: string, code: string) {
  if (!smtpConfigured()) return false;
  return (await sendMail(buildStaffCodeEmail(email, username, code))).sent;
}

/** Creates the challenge and emails the code. Returns the raw token for the cookie, or null when the email could not be sent (the login then fails closed). */
export async function startStaffChallenge(user: { id: string; username: string; email: string }, nextPath: string): Promise<string | null> {
  const raw = token(); const code = newCode();
  await db.delete(staffLoginChallenges).where(and(eq(staffLoginChallenges.userId, user.id), lt(staffLoginChallenges.expiresAt, new Date())));
  const [row] = await db.insert(staffLoginChallenges).values({ userId: user.id, tokenHash: digest(raw), codeHash: "pending", nextPath: nextPath.slice(0, 300), expiresAt: new Date(Date.now() + CODE_SECONDS * 1000) }).returning({ id: staffLoginChallenges.id });
  await db.update(staffLoginChallenges).set({ codeHash: otpDigest(secretFor(row.id), code) }).where(eq(staffLoginChallenges.id, row.id));
  if (!(await sendCode(user.email, user.username, code))) { await db.delete(staffLoginChallenges).where(eq(staffLoginChallenges.id, row.id)); return null; }
  return raw;
}

export type ChallengeInfo = { maskedEmail: string; resendIn: number };
export const maskEmail = (email: string) => { const [name, domain] = email.split("@"); const keep = name.length <= 3 ? 1 : 2; return `${name.slice(0, keep)}${"•".repeat(name.length - keep)}@${domain}`; };

/** What the code page shows. Null when the cookie is missing, unknown, used or expired. */
export async function getChallengeInfo(raw: string | undefined): Promise<ChallengeInfo | null> {
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  const [row] = await db.select({ c: staffLoginChallenges, email: staffUsers.email }).from(staffLoginChallenges).innerJoin(staffUsers, eq(staffUsers.id, staffLoginChallenges.userId))
    .where(and(eq(staffLoginChallenges.tokenHash, digest(raw)), isNull(staffLoginChallenges.consumedAt), gt(staffLoginChallenges.expiresAt, new Date()))).limit(1);
  if (!row?.email) return null;
  return { maskedEmail: maskEmail(row.email), resendIn: Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - row.c.sentAt.getTime()) / 1000)) };
}

export type ResendResult = "sent" | "wait" | "limited" | "invalid" | "mail";
export async function resendStaffChallenge(raw: string | undefined): Promise<ResendResult> {
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return "invalid";
  const [row] = await db.select({ c: staffLoginChallenges, u: staffUsers }).from(staffLoginChallenges).innerJoin(staffUsers, eq(staffUsers.id, staffLoginChallenges.userId))
    .where(and(eq(staffLoginChallenges.tokenHash, digest(raw)), isNull(staffLoginChallenges.consumedAt), gt(staffLoginChallenges.expiresAt, new Date()))).limit(1);
  if (!row || !row.u.email || !row.u.active) return "invalid";
  if (row.c.sends >= MAX_SENDS || row.c.attempts >= MAX_ATTEMPTS) return "limited";
  if (Date.now() - row.c.sentAt.getTime() < RESEND_SECONDS * 1000) return "wait";
  const code = newCode();
  // Conditional on the send count we read: two simultaneous requests cannot both pass.
  const updated = await db.update(staffLoginChallenges).set({ codeHash: otpDigest(secretFor(row.c.id), code), sends: row.c.sends + 1, sentAt: new Date(), expiresAt: new Date(Date.now() + CODE_SECONDS * 1000), attempts: 0 })
    .where(and(eq(staffLoginChallenges.id, row.c.id), eq(staffLoginChallenges.sends, row.c.sends))).returning({ id: staffLoginChallenges.id });
  if (!updated.length) return "wait";
  return (await sendCode(row.u.email, row.u.username, code)) ? "sent" : "mail";
}

export type VerifyResult = { ok: true; user: StaffUser; nextPath: string } | { ok: false; reason: "invalid" | "wrong" | "dead" };
/** "wrong": try again; "dead": the challenge is over (expired, used, too many attempts) and the login must restart. */
export async function verifyStaffChallenge(raw: string | undefined, code: string): Promise<VerifyResult> {
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return { ok: false, reason: "dead" };
  return db.transaction(async tx => {
    const [row] = await tx.select({ c: staffLoginChallenges, u: staffUsers }).from(staffLoginChallenges).innerJoin(staffUsers, eq(staffUsers.id, staffLoginChallenges.userId))
      .where(eq(staffLoginChallenges.tokenHash, digest(raw))).for("update", { of: staffLoginChallenges }).limit(1);
    if (!row || row.c.consumedAt || row.c.expiresAt < new Date() || row.c.attempts >= MAX_ATTEMPTS || !row.u.active) return { ok: false as const, reason: "dead" as const };
    if (!isCompleteCode(code)) return { ok: false as const, reason: "invalid" as const };
    const accepted = constantEqual(row.c.codeHash, otpDigest(secretFor(row.c.id), code));
    if (!accepted) { await tx.update(staffLoginChallenges).set({ attempts: row.c.attempts + 1 }).where(eq(staffLoginChallenges.id, row.c.id)); return { ok: false as const, reason: row.c.attempts + 1 >= MAX_ATTEMPTS ? "dead" as const : "wrong" as const }; }
    await tx.update(staffLoginChallenges).set({ consumedAt: new Date() }).where(eq(staffLoginChallenges.id, row.c.id));
    await tx.update(staffUsers).set({ lastLoginAt: new Date() }).where(eq(staffUsers.id, row.u.id));
    return { ok: true as const, nextPath: row.c.nextPath, user: { id: row.u.id, username: row.u.username, role: row.u.role, mustChangePassword: row.u.mustChangePassword, email: row.u.email } };
  });
}
