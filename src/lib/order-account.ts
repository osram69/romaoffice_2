import { randomInt } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { domClients, type orders } from "@/db/schema";
import { hashPassword } from "./customer-auth";
import { emptyContract } from "./contract-data";
import { saveContractDraft } from "./contract-draft";
import type { OrderSnapshot } from "./order-access";
import type { RequestData } from "./request";

type OrderRow = typeof orders.$inferSelect;
/** addedCompany: the order created a new company that joined the customer's existing login (no new password). */
export type CustomerAccount = { email: string; password: string | null; phone: string; alreadyHadAccess: boolean; addedCompany?: boolean };

const GROUPS = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!#$%&*+-=?@"];
/** 14 characters, always satisfying the Area Clienti password policy; look-alike characters (0/O, 1/l/I) left out. */
export function generatePassword(): string {
  const all = GROUPS.join("");
  const chars = GROUPS.map(g => g[randomInt(g.length)]);
  while (chars.length < 14) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0); // 31 Jan + 1 month → end of February
  return d.toISOString().slice(0, 10);
}

/**
 * Online legal-address orders get their Area Clienti access straight away: a domiciliazione record is created
 * ("In Attivazione", ready for staff to move to "Attiva" once payment is checked) with the login email, a
 * temporary password the customer must change, the dates and renewal price of the order and a contract draft prefilled with
 * what they already typed — so they can complete and sign the contract online. Idempotent: if the confirmation
 * email is retried before the customer ever received it, the same record gets a fresh password.
 */
/** An online "domiciliazione aggiuntiva" is recorded as such, linked to the capofila the check matched. */
function parentFields(snapshot: OrderSnapshot): { aggiuntiva?: boolean; capofilaId?: number } {
  const check = snapshot.parentCheck;
  return check && check.status !== "rejected" && check.capofilaId ? { aggiuntiva: true, capofilaId: check.capofilaId } : {};
}
function parentNote(snapshot: OrderSnapshot): string {
  const check = snapshot.parentCheck;
  if (!check) return "";
  const declared = `capofila dichiarata «${check.declaredName}», referente ${check.declaredContact}`;
  return check.status === "verified"
    ? `. Domiciliazione aggiuntiva: ${declared} — verificata (nome, referente e contatti coincidono con l'anagrafica).`
    : check.reason === "first-name-differs"
    ? `. DA VERIFICARE — domiciliazione aggiuntiva: ${declared}; il cognome del referente coincide con quello di «${check.capofilaName}» ma il nome no. Controllare prima di confermare lo sconto.`
    : `. DA VERIFICARE — domiciliazione aggiuntiva: ${declared}; nome e referente coincidono con «${check.capofilaName}», ma email/telefono dell'acquirente non coincidono con quelli in anagrafica. Controllare prima di confermare lo sconto.`;
}

type Sharing = Pick<typeof domClients.$inferSelect, "id" | "ragioneSociale" | "areaClientiPasswordHash" | "mustChangePassword" | "note">;
export type AccountPlan =
  | { kind: "keep"; existing: Sharing }                       // the company is already there with its access: nothing to send
  | { kind: "joined-again"; existing: Sharing }               // retry for the scheda this very order created on an existing login
  | { kind: "regenerate"; existing: Sharing; sharedIds: number[] } // same company, password never changed: a fresh temporary one
  | { kind: "join"; sibling: Sharing }                        // new company of a customer who already has a login: same email and password
  | { kind: "new" };                                          // new customer: new scheda with a temporary password

/**
 * What to do for an online order, given the companies that already use the buyer's login email. A customer can have
 * several companies under one login, so the match is by company name among all of them.
 */
export function planAccountAccess(sharing: Sharing[], companyName: string, orderPublicId: string): AccountPlan {
  const existing = sharing.find(c => c.ragioneSociale === companyName.trim());
  if (existing) {
    const shared = existing.areaClientiPasswordHash ? sharing.some(c => c.id !== existing.id && c.areaClientiPasswordHash === existing.areaClientiPasswordHash) : false;
    if (existing.note?.includes(orderPublicId) && shared) return { kind: "joined-again", existing };
    if (!existing.mustChangePassword) return { kind: "keep", existing };
    const sharedIds = sharing.filter(c => c.id === existing.id || (existing.areaClientiPasswordHash && c.areaClientiPasswordHash === existing.areaClientiPasswordHash)).map(c => c.id);
    return { kind: "regenerate", existing, sharedIds };
  }
  const sibling = sharing.find(c => c.areaClientiPasswordHash);
  return sibling ? { kind: "join", sibling } : { kind: "new" };
}

export async function provisionCustomerAccount(order: OrderRow, data: RequestData, snapshot: OrderSnapshot): Promise<CustomerAccount | null> {
  if (snapshot.product.code !== "legal_unit") return null;
  const email = data.email.trim().toLowerCase();
  const digits = (v: string) => v.replace(/\D/g, "");
  // Every company that already uses this login email (a customer can have several companies under one login).
  const sharing = await db.select().from(domClients).where(eq(domClients.areaClientiEmail, email));
  const plan = planAccountAccess(sharing, data.companyName, order.publicId);
  // The company is already in the list (entered by reception before the order): the VAT number and SDI code typed in
  // the order are copied into its scheda, but only where the scheda has none, so nothing staff entered is overwritten.
  if ("existing" in plan) {
    const existing = sharing.find(c => c.id === plan.existing.id)!;
    const fill = { ...(!existing.partitaIva && digits(data.companyVat) ? { partitaIva: digits(data.companyVat) } : {}), ...(!existing.codiceSdi && data.companySdi ? { codiceSdi: data.companySdi.toUpperCase() } : {}) };
    if (Object.keys(fill).length) await db.update(domClients).set(fill).where(eq(domClients.id, existing.id));
  }
  if (plan.kind === "joined-again") return { email, password: null, phone: data.phone, alreadyHadAccess: true, addedCompany: true };
  if (plan.kind === "keep") return { email, password: null, phone: data.phone, alreadyHadAccess: true };
  if (plan.kind === "regenerate") {
    const password = generatePassword();
    const passwordHash = await hashPassword(password);
    // The companies that still share this scheda's (temporary) password get the new one too, so the login stays one.
    await db.update(domClients).set({ areaClientiPasswordHash: passwordHash, mustChangePassword: true }).where(inArray(domClients.id, plan.sharedIds));
    return { email, password, phone: data.phone, alreadyHadAccess: false };
  }

  // New company: it joins the login of a sibling (same email and password, no new temporary password) or gets its own.
  const sibling = plan.kind === "join" ? plan.sibling : undefined;
  const password = sibling ? null : generatePassword();
  const passwordHash = sibling ? (sibling.areaClientiPasswordHash as string) : await hashPassword(password as string);
  const mustChangePassword = sibling ? sibling.mustChangePassword : true;

  const inizio = data.startDate;
  // prezzoRinnovo is what the customer will pay at expiry: the offer price of the chosen term ("Rinnovi successivi"
  // on the quote), without the one-off new-activation and online discounts — not the discounted amount paid today.
  // The contract states the first-period fee next to the renewal fee only when the 6/12-month offer is active, the
  // one-off discounts really lowered the first period, and it is not an "aggiuntiva" order (its own contract wording).
  const parent = parentFields(snapshot);
  const { quote } = snapshot;
  const prezzoPrimoPeriodoCents = !parent.aggiuntiva && quote.offerApplied && [6, 12].includes(quote.months) && quote.serviceNetCents < quote.renewalBaseCents ? quote.serviceNetCents : null;
  const [client] = await db.insert(domClients).values({
    ragioneSociale: data.companyName.trim(), emailPosta: email, amministratore: data.representativeName, personaRif: data.representativeName,
    telefono: data.phone, emailPec: data.companyPec || null,
    partitaIva: digits(data.companyVat) || null, codiceSdi: (data.companySdi || "").toUpperCase() || null, inizioDom: inizio, scadenzaDom: addMonths(inizio, data.months), prezzoRinnovo: Math.round(snapshot.quote.renewalBaseCents / 100),
    prezzoPrimoPeriodoCents, ...parent,
    stato: 0, tipologia: 0, areaClientiEmail: email, areaClientiPasswordHash: passwordHash, mustChangePassword,
    note: `Creata automaticamente dall'ordine online ${order.publicId}${parentNote(snapshot)}`,
  }).returning();

  await saveContractDraft(client, {
    ...emptyContract(),
    societa: client.ragioneSociale, denominazioneForma: client.ragioneSociale, sedeVia: data.companyAddress, sedeCap: (data.companyCap || "").trim(), sedeCitta: (data.companyCity || "").trim(), cfRegImp: (data.companyTaxCode || "").toUpperCase(),
    piva: digits(data.companyVat), cfSocieta: (data.companyTaxCode || data.companyVat || "").toUpperCase(), pivaSocieta: digits(data.companyVat),
    repQualifica: data.representativeRole, repNome: data.representativeName, repCf: data.representativeTaxCode.toUpperCase(), repEmail: email,
    telUrgenze: data.phone, emailScansioni: email, pec: data.companyPec, sdi: (data.companySdi || "").toUpperCase(),
  });
  return { email, password, phone: data.phone, alreadyHadAccess: Boolean(sibling), ...(sibling ? { addedCompany: true } : {}) };
}
