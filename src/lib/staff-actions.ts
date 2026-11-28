"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, login, needsSecondFactor, postLoginPath, staffLoginAllowed, STAFF_SESSION_COOKIE, STAFF_SESSION_SECONDS } from "./staff-auth";
import { CODE_SECONDS, normalizeCode, resendStaffChallenge, startStaffChallenge, STAFF_CHALLENGE_COOKIE, STAFF_CODE_PATH, verifyStaffChallenge } from "./staff-2fa";

const LOGIN_PATH = "/gestione-tariffe-x9k2m7/login";
type FormState = { error: boolean; message?: string };
const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/", maxAge });

async function openSession(userId: string) {
  const raw = await createSession(userId);
  (await cookies()).set(STAFF_SESSION_COOKIE, raw, cookieOptions(STAFF_SESSION_SECONDS));
}

export async function staffLoginAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "") || "/gestione-domiciliazioni-x9k2m7";
  // Too many attempts for this user name looks exactly like a wrong password.
  if (!(await staffLoginAllowed(username))) return { error: true };
  const user = await login(username, password);
  if (!user) return { error: true };
  if (needsSecondFactor(user)) {
    // Second step: the session only exists after the code sent to the registered email.
    const raw = await startStaffChallenge({ id: user.id, username: user.username, email: user.email as string }, next);
    if (!raw) return { error: true, message: "Non è stato possibile inviare il codice di accesso. Riprova tra poco." };
    (await cookies()).set(STAFF_CHALLENGE_COOKIE, raw, cookieOptions(CODE_SECONDS));
    redirect(STAFF_CODE_PATH);
  }
  await openSession(user.id);
  redirect(postLoginPath(user, next));
}

export async function staffVerifyCodeAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const store = await cookies();
  const result = await verifyStaffChallenge(store.get(STAFF_CHALLENGE_COOKIE)?.value, normalizeCode(String(formData.get("code") ?? "")));
  if (!result.ok) {
    if (result.reason === "dead") { store.delete(STAFF_CHALLENGE_COOKIE); redirect(`${LOGIN_PATH}?expired=1`); }
    return { error: true, message: result.reason === "invalid" ? "Inserisci le 6 cifre del codice." : "Codice errato. Riprova." };
  }
  store.delete(STAFF_CHALLENGE_COOKIE);
  await openSession(result.user.id);
  redirect(postLoginPath(result.user, result.nextPath || "/gestione-domiciliazioni-x9k2m7"));
}

export async function staffResendCodeAction(_prevState: FormState): Promise<FormState> {
  const result = await resendStaffChallenge((await cookies()).get(STAFF_CHALLENGE_COOKIE)?.value);
  if (result === "invalid") redirect(`${LOGIN_PATH}?expired=1`);
  const messages = { sent: "Ti abbiamo inviato un nuovo codice.", wait: "Attendi un minuto prima di chiedere un nuovo codice.", limited: "Troppi invii: torna al login e ricomincia.", mail: "Non è stato possibile inviare il codice. Riprova tra poco." } as const;
  return { error: result !== "sent", message: messages[result] };
}

export async function staffLogoutAction() {
  const store = await cookies();
  await destroySession(store.get(STAFF_SESSION_COOKIE)?.value);
  store.delete(STAFF_SESSION_COOKIE);
  redirect(LOGIN_PATH);
}
