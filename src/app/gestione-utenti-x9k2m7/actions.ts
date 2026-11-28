"use server";
import { revalidatePath } from "next/cache";
import { requireAdminUser } from "@/lib/staff-guards";
import { logSafeError } from "@/lib/safe-log";
import { createStaffUser, deleteStaffUser, generatePassword, resetStaffPassword, setStaffActive, setStaffEmail } from "@/lib/staff-users";
import { parseCreateInput, parseDeleteInput, parseEmailInput, parseResetInput, parseToggleInput, type ActionResult } from "./parse";

const BASE_PATH = "/gestione-utenti-x9k2m7";
const UNAVAILABLE = "Servizio momentaneamente non disponibile, riprova tra qualche minuto.";

// Only async functions may be exported here: each export is a public endpoint. The library functions do not
// check who is calling, so each action authenticates as admin first and takes the actor from the session, never from the form.
// Neither the typed nor the generated password is ever logged; a generated one is only returned to the caller.
// Failures are logged through logSafeError only (error class and SQLSTATE): a Drizzle error message carries the
// query parameters, i.e. the password hash and the username.

export async function createUserAction(formData: FormData): Promise<ActionResult> {
  await requireAdminUser(BASE_PATH);
  const input = parseCreateInput(formData);
  if (!input.ok) return { ok: false, message: input.message };
  const password = input.generate ? generatePassword() : input.password!;
  try {
    const result = await createStaffUser({ username: input.username, role: input.role, password, email: input.email });
    if (!result.ok) return { ok: false, message: result.message };
  } catch (error) {
    logSafeError("staff user creation failed", error);
    return { ok: false, message: UNAVAILABLE };
  }
  revalidatePath(BASE_PATH);
  return { ok: true, message: "Utente creato. Al primo accesso dovrà scegliere una nuova password.", ...(input.generate ? { generatedPassword: password } : {}) };
}

export async function resetUserPasswordAction(formData: FormData): Promise<ActionResult> {
  await requireAdminUser(BASE_PATH);
  const input = parseResetInput(formData);
  if (!input.ok) return { ok: false, message: input.message };
  const password = input.generate ? generatePassword() : input.password!;
  try {
    const result = await resetStaffPassword(input.targetId, password);
    if (!result.ok) return { ok: false, message: result.message };
  } catch (error) {
    logSafeError("staff password reset failed", error);
    return { ok: false, message: UNAVAILABLE };
  }
  revalidatePath(BASE_PATH);
  return { ok: true, message: "Password reimpostata. Le sessioni dell'utente sono state chiuse e dovrà sceglierne una nuova al prossimo accesso.", ...(input.generate ? { generatedPassword: password } : {}) };
}

export async function toggleUserActiveAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminUser(BASE_PATH);
  const input = parseToggleInput(formData);
  if (!input.ok) return { ok: false, message: input.message };
  try {
    const result = await setStaffActive(admin.id, input.targetId, input.active);
    if (!result.ok) return { ok: false, message: result.message };
  } catch (error) {
    logSafeError("staff user activation change failed", error);
    return { ok: false, message: UNAVAILABLE };
  }
  revalidatePath(BASE_PATH);
  return { ok: true, message: input.active ? "Utente riattivato." : "Utente disattivato." };
}

export async function setUserEmailAction(formData: FormData): Promise<ActionResult> {
  await requireAdminUser(BASE_PATH);
  const input = parseEmailInput(formData);
  if (!input.ok) return { ok: false, message: input.message };
  try {
    const result = await setStaffEmail(input.targetId, input.email);
    if (!result.ok) return { ok: false, message: result.message };
  } catch (error) {
    logSafeError("staff user email change failed", error);
    return { ok: false, message: UNAVAILABLE };
  }
  revalidatePath(BASE_PATH);
  return { ok: true, message: input.email.trim() ? "Email salvata: l'accesso richiederà il codice inviato a questo indirizzo." : "Email rimossa: l'utente accede di nuovo solo con la password." };
}

export async function deleteUserAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminUser(BASE_PATH);
  const input = parseDeleteInput(formData);
  if (!input.ok) return { ok: false, message: input.message };
  try {
    const result = await deleteStaffUser(admin.id, input.targetId);
    if (!result.ok) return { ok: false, message: result.message };
  } catch (error) {
    logSafeError("staff user deletion failed", error);
    return { ok: false, message: UNAVAILABLE };
  }
  revalidatePath(BASE_PATH);
  return { ok: true, message: "Utente eliminato." };
}
