import { normalizeCompanyName } from "./company-name-normalize";

// "Domiciliazione aggiuntiva" carries a discount only for someone who already has an active domiciliation with
// us. The buyer types the name of that "società capofila" (never picks it from a list, so the list of our clients
// is not exposed) and the referente; this module checks the claim against the active records. The registro
// imprese is public — anyone can read a company's address and administrator there — so name + referente alone
// prove little: what only a real client has is the contact data we hold (email, phone), which is checked too.

export type ParentCheck = {
  /** verified: name, referente and one of our contacts match. to-check: name and referente match, contacts do not
   * (could be a real client using another email, or someone who read the registro imprese): flagged for reception. */
  status: "verified" | "to-check" | "rejected";
  declaredName: string;
  declaredContact: string;
  capofilaId?: number;
  capofilaName?: string;
  /** to-check only. "first-name-differs": the surname of the declared referente matches the one on file but the first
   * name does not. "no-admin-on-file": the record has no administrator, so only the company name could be checked. */
  reason?: "first-name-differs" | "no-admin-on-file";
};

export type ParentCandidate = {
  id: number; ragioneSociale: string; amministratore: string | null; personaRif: string | null;
  emailPosta: string | null; emailPec: string | null; areaClientiEmail: string | null;
  telefono: string | null; telefonoAmm: string | null; telefonoUrg: string | null;
};

export type ParentClaim = { companyName: string; contactName: string; contactFirstName?: string; contactLastName?: string; buyerEmail: string; buyerPhone: string };

const NAME_THRESHOLD = 0.85;

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** 0..1: how alike two company names are, ignoring case, accents, punctuation and legal form ("Rossi S.r.l." = "ROSSI"). */
export function companyNameScore(a: string, b: string): number {
  const na = normalizeCompanyName(a), nb = normalizeCompanyName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = na.split(" "), tb = nb.split(" ");
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  // one name is the other plus extra words ("Rossi Consulting" / "Rossi Consulting Group")
  if (short.length >= 2 && short.every(token => long.includes(token))) return 0.9;
  return 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
}

function personTokens(name: string): string[] {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z]+/).filter(token => token.length >= 2);
}

/** Same person written differently: "Mario Rossi" = "ROSSI Mario" = "Mario Giuseppe Rossi". Needs at least two words. */
export function samePerson(a: string, b: string): boolean {
  const ta = personTokens(a), tb = personTokens(b);
  if (ta.length < 2 || tb.length < 2) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return short.every(token => long.includes(token));
}

const phoneKey = (value: string) => value.replace(/\D/g, "").slice(-9);
function phoneKeys(value: string | null): string[] {
  return (value ?? "").split(/[;,/]+/).map(part => phoneKey(part.replace(/[\s.()-]/g, ""))).filter(key => key.length >= 9);
}
function emailKeys(...values: (string | null)[]): string[] {
  return values.flatMap(value => (value ?? "").split(/[;,\s]+/)).map(v => v.trim().toLowerCase()).filter(Boolean);
}

export function contactMatches(candidate: ParentCandidate, claim: Pick<ParentClaim, "buyerEmail" | "buyerPhone">): boolean {
  const email = claim.buyerEmail.trim().toLowerCase();
  if (email && emailKeys(candidate.emailPosta, candidate.emailPec, candidate.areaClientiEmail).includes(email)) return true;
  const phone = phoneKey(claim.buyerPhone);
  return phone.length >= 9 && [candidate.telefono, candidate.telefonoAmm, candidate.telefonoUrg].some(value => phoneKeys(value).includes(phone));
}

/** How the declared referente matches a person on file: "full" (first name and surname), "surname" (only the surname:
 * could be a relative or a colleague, so it is flagged) or null. Without a separate first name and surname the whole name is compared. */
export function personMatch(person: string, claim: Pick<ParentClaim, "contactName" | "contactFirstName" | "contactLastName">): "full" | "surname" | null {
  const first = personTokens(claim.contactFirstName ?? ""), last = personTokens(claim.contactLastName ?? "");
  if (!first.length || !last.length) return samePerson(person, claim.contactName) ? "full" : null;
  const tokens = personTokens(person);
  if (!last.every(token => tokens.includes(token))) return null;
  return first.every(token => tokens.includes(token)) ? "full" : "surname";
}

const rank = { full: 2, surname: 1, "name-only": 0 };

/** Pure decision, given the active companies: see ParentCheck. */
export function evaluateParent(claim: ParentClaim, candidates: ParentCandidate[]): ParentCheck {
  const base = { declaredName: claim.companyName.trim(), declaredContact: claim.contactName.trim() };
  const matches = candidates
    .map(candidate => ({ candidate, score: companyNameScore(claim.companyName, candidate.ragioneSociale) }))
    .filter(m => m.score >= NAME_THRESHOLD)
    .flatMap(m => {
      const levels = [m.candidate.amministratore, m.candidate.personaRif].map(person => (person ? personMatch(person, claim) : null));
      // No administrator recorded: there is nothing to compare the referente with, so the name is enough (flagged).
      const level = levels.includes("full") ? ("full" as const) : levels.includes("surname") ? ("surname" as const) : !m.candidate.amministratore?.trim() ? ("name-only" as const) : null;
      return level ? [{ ...m, level }] : [];
    })
    .sort((x, y) => rank[y.level] - rank[x.level] || Number(contactMatches(y.candidate, claim)) - Number(contactMatches(x.candidate, claim)) || y.score - x.score);
  const best = matches[0];
  if (!best) return { status: "rejected", ...base };
  const found = { capofilaId: best.candidate.id, capofilaName: best.candidate.ragioneSociale };
  if (best.level === "name-only") return { status: "to-check", ...base, ...found, reason: "no-admin-on-file" };
  if (best.level === "surname") return { status: "to-check", ...base, ...found, reason: "first-name-differs" };
  return { status: contactMatches(best.candidate, claim) ? "verified" : "to-check", ...base, ...found };
}

/** Appended to the note of the domiciliazione record created from the order. */
export function parentNote(check: ParentCheck | undefined): string {
  if (!check) return "";
  const declared = `capofila dichiarata «${check.declaredName}», referente ${check.declaredContact}`;
  return check.status === "verified"
    ? `. Domiciliazione aggiuntiva: ${declared} — verificata (nome, referente e contatti coincidono con l'anagrafica).`
    : check.reason === "first-name-differs"
    ? `. DA VERIFICARE — domiciliazione aggiuntiva: ${declared}; il cognome del referente coincide con quello di «${check.capofilaName}» ma il nome no. Controllare prima di confermare lo sconto.`
    : check.reason === "no-admin-on-file"
    ? `. DA VERIFICARE — domiciliazione aggiuntiva: ${declared}; su «${check.capofilaName}» l'amministratore non è registrato, quindi è stato confrontato solo il nome della società. Controllare prima di confermare lo sconto e completare la scheda.`
    : `. DA VERIFICARE — domiciliazione aggiuntiva: ${declared}; nome e referente coincidono con «${check.capofilaName}», ma email/telefono dell'acquirente non coincidono con quelli in anagrafica. Controllare prima di confermare lo sconto.`;
}

/** Highlighted box of the admin copy of the confirmation email. */
export function parentNotice(parent: ParentCheck) {
  return parent.status === "verified"
    ? { tone: "ok" as const, title: "Domiciliazione aggiuntiva — capofila verificata", lines: [`Capofila dichiarata: ${parent.declaredName}; referente: ${parent.declaredContact}.`, `Corrisponde a «${parent.capofilaName}» (nome, referente e contatti dell'acquirente coincidono con l'anagrafica).`] }
    : parent.reason === "first-name-differs"
      ? { tone: "warn" as const, title: "ATTENZIONE — domiciliazione aggiuntiva DA VERIFICARE", lines: [`Capofila dichiarata: ${parent.declaredName}; referente: ${parent.declaredContact}.`, `Il COGNOME del referente coincide con quello di «${parent.capofilaName}» ma il NOME no: potrebbe essere un'altra persona (parente, collega) o qualcuno che ha letto il registro imprese. Controlla prima di concedere lo sconto.`] }
      : parent.reason === "no-admin-on-file"
      ? { tone: "warn" as const, title: "ATTENZIONE — domiciliazione aggiuntiva DA VERIFICARE", lines: [`Capofila dichiarata: ${parent.declaredName}; referente: ${parent.declaredContact}.`, `Su «${parent.capofilaName}» l'amministratore non è registrato, quindi è stato confrontato solo il nome della società: controlla che il richiedente sia davvero il referente prima di concedere lo sconto e completa la scheda.`] }
      : { tone: "warn" as const, title: "ATTENZIONE — domiciliazione aggiuntiva da verificare", lines: [`Capofila dichiarata: ${parent.declaredName}; referente: ${parent.declaredContact}.`, `Nome e referente coincidono con «${parent.capofilaName}», ma l'email e il telefono dell'acquirente NON risultano in anagrafica: controlla che il richiedente sia davvero il referente prima di concedere lo sconto (le informazioni su società e amministratore sono pubbliche nel registro imprese).`] };
}
