"use server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { domClients, domCustomerChallenges, domCustomerSessions, domMailScans, domRinnovoPrezzi, serviceCatalog, siteConfig, servicePrices } from "@/db/schema";
import { requireOperational } from "@/lib/staff-guards";
import { decryptBytes, readMailScanDecrypted, removeEncrypted, removeMailScanEncrypted, saveEncrypted, type DocType, DOC_TYPES } from "@/lib/dom-archive";
import { PRESENZA_FILE_BITS, cleanText, isPostale } from "@/lib/dom-status";
import { buildScadenzaEmailHtml, contractMonths, personalGreeting, defaultScontoApplicabile, postalRenewalPrices, scadenzaDefaultMonths, scadenzaEmailSubject, scadenzaOfferMonths, scadenzaRecipients } from "@/lib/dom-scadenza-email";
import { buildRitiroEmailHtml, ritiroEmailSubject } from "@/lib/dom-ritiro-email";
import { buildSospensioneEmailHtml, isPlausibleNoticeDate, noticeSentDay, romeDay, sospensioneEligibility, sospensioneEmailSubject } from "@/lib/dom-sospensione-email";
import { adminEmail, sendDomMail, sendMail, type DomMailAccount } from "@/lib/mailer";
import { emailSignatureHtml } from "@/lib/email-signature";
import { generatePassword } from "@/lib/order-account";
import { buildNewPasswordEmail, NEW_PASSWORD_SUBJECT } from "@/lib/customer-password-email";
import { BASE_URL } from "@/lib/site";
import { hashPassword } from "@/lib/customer-auth";
import { passwordMeetsPolicy } from "@/lib/password-policy";

const BASE_PATH = "/gestione-domiciliazioni-x9k2m7";

function str(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || null;
}
function dateOrNull(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || null;
}
function fields(formData: FormData) {
  return {
    ragioneSociale: String(formData.get("ragioneSociale") ?? "").trim(),
    sede: Number(formData.get("sede")) || 0,
    emailPosta: String(formData.get("emailPosta") ?? "").trim().toLowerCase(),
    emailPec: str(formData, "emailPec")?.toLowerCase() ?? null,
    partitaIva: str(formData, "partitaIva")?.replace(/\s+/g, "") ?? null,
    codiceSdi: str(formData, "codiceSdi")?.replace(/\s+/g, "").toUpperCase() ?? null,
    amministratore: str(formData, "amministratore"),
    telefonoAmm: str(formData, "telefonoAmm"),
    personaRif: str(formData, "personaRif"),
    telefono: str(formData, "telefono"),
    telefonoUrg: str(formData, "telefonoUrg"),
    inizioDom: dateOrNull(formData, "inizioDom"),
    scadenzaDom: dateOrNull(formData, "scadenzaDom"),
    scadenzaPagamento: dateOrNull(formData, "scadenzaPagamento"),
    stato: Number(formData.get("stato")),
    note: str(formData, "note"),
    indSpedPosta: str(formData, "indSpedPosta"),
    tipologia: Number(formData.get("tipologia")) || 0,
    raccoglitore: Number(formData.get("raccoglitore")) || 0,
    prezzoRinnovo: formData.get("prezzoRinnovo") ? Math.round(Number(formData.get("prezzoRinnovo"))) : null,
    areaClientiEmail: str(formData, "areaClientiEmail")?.toLowerCase() ?? null,
    aggiuntiva: formData.get("aggiuntiva") === "on",
    capofilaId: formData.get("aggiuntiva") === "on" && Number(formData.get("capofilaId")) > 0 ? Number(formData.get("capofilaId")) : null,
  };
}

// A capofila must be an existing, active company other than the one being saved.
async function validCapofila(values: { aggiuntiva: boolean; capofilaId: number | null }, selfId?: number) {
  if (!values.aggiuntiva || values.capofilaId === null) return null;
  if (values.capofilaId === selfId) return null;
  const [row] = await db.select({ id: domClients.id, stato: domClients.stato }).from(domClients).where(eq(domClients.id, values.capofilaId)).limit(1);
  return row && row.stato === 1 ? row.id : null;
}

export async function createDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const values = fields(formData);
  await db.insert(domClients).values({ ...values, capofilaId: await validCapofila(values) });
  revalidatePath(BASE_PATH);
}

export async function updateDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  const values = { ...fields(formData) };
  values.capofilaId = await validCapofila(values, id);
  const [previous] = await db.select({ scadenzaDom: domClients.scadenzaDom }).from(domClients).where(eq(domClients.id, id)).limit(1);
  // A new scadenza starts a new reminder cycle: the "già inviata" flag, the saved draft (which
  // quotes the old date) and the suspension notice (when it went out, and its text) all belong to the previous one.
  const newCycle = previous !== undefined && previous.scadenzaDom !== values.scadenzaDom;
  await db.update(domClients).set(newCycle ? { ...values, scadenzaInviata: false, scadenzaInviataAt: null, testoScadenza: null, sospensioneInviataAt: null, testoSospensione: null } : values).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
}

// Permanent deletion is only allowed for records that were never activated (stato 0,
// "In Attivazione"). Everywhere else the record must be soft-"decaduta" instead — enforced
// here server-side, not just by hiding the button, since this is a real data-safety rule.
export async function deleteDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  await db.delete(domClients).where(and(eq(domClients.id, id), eq(domClients.stato, 0)));
  revalidatePath(BASE_PATH);
}

export async function decadiDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  await db.update(domClients).set({ stato: 2 }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
}

export async function ripristinaDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  await db.update(domClients).set({ stato: 1 }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
}

export async function attivaDomiciliazioneAction(formData: FormData) {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  await db.update(domClients).set({ stato: 1 }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
}

async function clientFileId(id: number) {
  const [row] = await db.select({ legacyId: domClients.legacyId, presenzaFile: domClients.presenzaFile }).from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!row) throw new Error("Domiciliazione non trovata");
  return { fileId: row.legacyId ?? id, presenzaFile: row.presenzaFile };
}

// Files are stored encrypted (AES-256-CTR, same format as the legacy PHP tool) directly in the
// archivio_dmcl folder on disk — not in Postgres, these PDFs run into the gigabytes in total.
export async function uploadDomDocumentAction(id: number, docType: DocType, file: File): Promise<{ success: boolean; message?: string; presenzaFile?: number }> {
  "use server";
  await requireOperational(BASE_PATH);
  if (!DOC_TYPES.includes(docType)) return { success: false, message: "Tipo documento non valido" };
  try {
    const { fileId, presenzaFile } = await clientFileId(id);
    const buffer = Buffer.from(await file.arrayBuffer());
    await saveEncrypted(fileId, docType, buffer);
    const newPresenzaFile = presenzaFile | PRESENZA_FILE_BITS[docType];
    await db.update(domClients).set({ presenzaFile: newPresenzaFile }).where(eq(domClients.id, id));
    revalidatePath(BASE_PATH);
    return { success: true, presenzaFile: newPresenzaFile };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Errore durante il caricamento" };
  }
}

export async function removeDomDocumentAction(id: number, docType: DocType): Promise<{ success: boolean; message?: string; presenzaFile?: number }> {
  "use server";
  await requireOperational(BASE_PATH);
  if (!DOC_TYPES.includes(docType)) return { success: false, message: "Tipo documento non valido" };
  try {
    const { fileId, presenzaFile } = await clientFileId(id);
    await removeEncrypted(fileId, docType);
    const newPresenzaFile = presenzaFile & ~PRESENZA_FILE_BITS[docType];
    await db.update(domClients).set({ presenzaFile: newPresenzaFile }).where(eq(domClients.id, id));
    revalidatePath(BASE_PATH);
    return { success: true, presenzaFile: newPresenzaFile };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Errore durante la rimozione" };
  }
}

export type MailScanSummary = { id: number; createdAt: string; scannedBy: string | null };

export type ScannerConfig = {
  host: string | null; port: number | null; https: boolean;
  color: "color" | "gray"; source: "platen" | "feeder" | "feederDuplex"; resolution: number;
};

// Read-only for any staff role (operatore included, since scanning is part of day-to-day mail
// handling) — only admins can change it, in Configurazione Web (see updateScannerConfigAction).
export async function getScannerConfigAction(): Promise<ScannerConfig> {
  "use server";
  await requireOperational(BASE_PATH);
  const [row] = await db.select().from(siteConfig).where(eq(siteConfig.id, 1)).limit(1);
  return {
    host: row?.scannerHost ?? null,
    port: row?.scannerPort ?? null,
    https: row?.scannerHttps ?? false,
    color: row?.scannerColorDefault === "color" ? "color" : "gray",
    source: row?.scannerSourceDefault === "feeder" || row?.scannerSourceDefault === "feederDuplex" ? row.scannerSourceDefault : "platen",
    resolution: row?.scannerResolutionDefault ?? 200,
  };
}

// Read-only for any staff role, like getScannerConfigAction above — only admins can upload/replace
// it, in Configurazione Web. Decrypted here (server-side, staff-authenticated) and handed to the
// contract-processing tool as a data URL; never written to disk or exposed unauthenticated.
export async function getFirmaDomiciliatarioAction(): Promise<{ success: boolean; dataUrl?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const [row] = await db.select({ firmaDomiciliatarioPng: siteConfig.firmaDomiciliatarioPng }).from(siteConfig).where(eq(siteConfig.id, 1)).limit(1);
  if (!row?.firmaDomiciliatarioPng) return { success: false };
  const png = decryptBytes(row.firmaDomiciliatarioPng);
  return { success: true, dataUrl: `data:image/png;base64,${png.toString("base64")}` };
}

export async function listMailScansAction(domClientId: number): Promise<{ success: boolean; message?: string; scans?: MailScanSummary[] }> {
  "use server";
  await requireOperational(BASE_PATH);
  const rows = await db.select().from(domMailScans).where(eq(domMailScans.domClientId, domClientId)).orderBy(desc(domMailScans.createdAt));
  return { success: true, scans: rows.map(r => ({ id: r.id, createdAt: r.createdAt.toISOString(), scannedBy: r.scannedByUsername })) };
}

// The "Allega" button's scan panel used to persist the scanned PDF through a Server Action
// (attachMailScanAction, removed) — passing the merged PDF as a base64 string argument tripped a
// React Flight "Maximum array nesting exceeded" guard on multi-page scans (the string chunking
// the RSC protocol does internally scales with length, not byte size). It's now POST /api/dom-
// mail-scans (see that route), a plain HTTP body upload that never goes through RSC serialization.

export async function removeMailScanAction(scanId: number, domClientId: number): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  await db.delete(domMailScans).where(and(eq(domMailScans.id, scanId), eq(domMailScans.domClientId, domClientId)));
  await removeMailScanEncrypted(scanId);
  revalidatePath(BASE_PATH);
  return { success: true };
}

// "Invia" (ordinary email) and "PEC" notify the client that mail arrived, with the scan attached.
// "Aperta" is for when staff opened the letter and read its content to the client over the phone —
// still an email (so there's a written record), but says so instead of just "see attached".
// Subject/greeting/recipients/disclaimers below are ported verbatim from the legacy tool's
// ajax_send_mail.php (case "PEC" / "Aperta" / "Invia"/default) — same wording, same fixed
// "posta@romaofficesharing.it" internal address, same disclaimer paragraphs in IT and EN.
export type MailScanChannel = "ordinaria" | "pec" | "aperta";

const MAIL_SCAN_INTERNAL_ADDRESS = "posta@romaofficesharing.it";

// Shared by all three channels (legacy: identical in every case's $mail->Body).
const DISCLAIMER_PRIVACY_HTML = `<br><p style="font-size:11px;"><b>Avviso di Riservatezza</b> - Questo documento è riservato esclusivamente al destinatario. Tutte le informazioni ivi contenute, compresi eventuali allegati, sono soggette a riservatezza a termini del vigente D.Lgs. 196/2003 in materia di privacy e del Regolamento europeo 679/2016 - GDPR - e quindi ne è proibita l'utilizzazione ulteriore non autorizzata. Se avete ricevuto per errore questo messaggio, Vi preghiamo di informare immediatamente il mittente e cancellare l'e-mail. Grazie.</p>
<p style="font-size:11px;"><b>Confidentiality Notice</b> - This document is intended exclusively for the recipient. All information contained herein, including any attachments, is subject to confidentiality under the current Legislative Decree 196/2003 on privacy and the European Regulation 679/2016 - GDPR - and therefore any unauthorized further use is prohibited. If you have received this message in error, please immediately inform the sender and delete the email. Thank you.</p>`;

// "Invia" and "PEC" share this exact disclaimer wording (legacy: same $mail->Body block in both
// the "PEC" and default/"Invia" cases); "Aperta" has its own wording below.
const DISCLAIMER_GENERIC_HTML = `<br><p style="font-size:11px;"><b>Esclusione di responsabilità</b> - Il documento allegato alla presente si riferisce alla scansione della corrispondenza arrivata presso la nostra sede. La presente scansione è fornita <strong>esclusivamente a scopo informativo</strong>. Non garantiamo l'accuratezza o la completezza delle informazioni fornite, poiché potrebbero verificarsi errori o omissioni. Pertanto, la scansione non esonera la società domiciliataria in oggetto o il professionista, dall'obbligo di provvedere urgentemente al ritiro dell'atto in originale. Si consiglia di verificare il contenuto originale della corrispondenza.</p>
<p style="font-size:11px;"><b>Disclaimer</b> - The document attached hereto refers to the scanned correspondence received at our office. This scan is provided <strong>for informational purposes only</strong>. We do not guarantee the accuracy or completeness of the information supplied, as errors or omissions may occur. Therefore, the scan does not release the domiciliary company in question or the professional from the obligation to promptly collect the original document. You are advised to verify the original contents of the correspondence.</p>${DISCLAIMER_PRIVACY_HTML}`;

const DISCLAIMER_APERTA_HTML = `<br><p style="font-size:11px;"><b>Esclusione di responsabilità</b> - Il documento allegato alla presente si riferisce alla scansione del contenuto della corrispondenza arrivata presso la nostra sede, di cui la società domiciliataria in oggetto ha espressamente richiesto l'apertura. La presente scansione è fornita <strong>esclusivamente a scopo informativo</strong>. Non garantiamo l'accuratezza o la completezza delle informazioni fornite, poiché potrebbero verificarsi errori o omissioni. Pertanto, la scansione non esonera la società domiciliataria in oggetto, dall'obbligo di provvedere urgentemente al ritiro dell'atto in originale. Si consiglia di verificare il contenuto originale della corrispondenza.</p>
<p style="font-size:11px;"><b>Disclaimer</b> - The attached document refers to the scan of the content of the correspondence received at our office, which the company specified in the email subject, has explicitly requested to open. This scan is provided <strong>exclusively for informational purposes</strong>. We do not guarantee the accuracy or completeness of the information provided, as errors or omissions may occur. Therefore, the scan does not exempt the company specified in the email subject from the obligation to promptly retrieve the document. It is advised to verify the original content of the correspondence.</p>${DISCLAIMER_PRIVACY_HTML}`;

function mailScanDisclaimerHtml(channel: MailScanChannel): string {
  return channel === "aperta" ? DISCLAIMER_APERTA_HTML : DISCLAIMER_GENERIC_HTML;
}
function mailScanPageTitle(channel: MailScanChannel): string {
  if (channel === "pec") return "Scansione Atto - Roma Office Sharing";
  if (channel === "aperta") return "Apertura corrispondenza - Roma Office Sharing";
  return "Scansione corrispondenza - Roma Office Sharing";
}
// Legacy: str_pad(rand(0,99999), 5, "0", STR_PAD_LEFT) — a random 5-digit reference the client can
// quote when replying (PEC only: "rispondere... lasciando inalterato il codice ID nell'oggetto").
function randomIdCode(): string {
  return String(Math.floor(Math.random() * 100000)).padStart(5, "0");
}
// Legacy: $ragioneSoc = str_ireplace(['(Solo Postale)', '*'], ['', ''], $ragioneSoc) before use in Subject.
function cleanRagioneSocialeForSubject(ragioneSociale: string): string {
  return ragioneSociale.replace(/\(Solo Postale\)/gi, "").replace(/\*/g, "").trim();
}

function mailScanDraftContent(channel: MailScanChannel, ragioneSociale: string): { subject: string; text: string } {
  const ragioneSoc = cleanRagioneSocialeForSubject(ragioneSociale);
  if (channel === "pec") {
    return {
      subject: `[ID${randomIdCode()}] Scansione Atto/Raccomandata ${ragioneSoc} - Roma Office Sharing`,
      text: "Buongiorno,\n\nsi allega alla presente l'Atto Giudiziario/Amministrativo/Raccomandata pervenuto a Vostro nome presso i nostri uffici.\n\nQualora si desideri ricevere la scansione del contenuto, rispondere direttamente alla presente, lasciando inalterato il codice ID contenuto nell'oggetto.\n\nCordiali saluti\nSegreteria Roma Office Sharing",
    };
  }
  if (channel === "aperta") {
    return {
      subject: `Apertura corrispondenza ${ragioneSoc} - Roma Office Sharing`,
      text: "Buongiorno,\n\nsi allega alla presente la scansione del contenuto della busta richiesta\n\nCordiali saluti\nSegreteria Roma Office Sharing",
    };
  }
  return {
    subject: `[ID${randomIdCode()}] Scansione corrispondenza ${ragioneSoc} - Roma Office Sharing`,
    text: "Buongiorno,\n\nsi allega alla presente la scansione della corrispondenza arrivata in sede a Vs nome.\n\nCordiali saluti\nSegreteria Roma Office Sharing",
  };
}

// Sends immediately (no staff-editable preview — subject/opening text/disclaimer are fixed, ported
// from the legacy tool) to the most recent not-yet-handled scan for this client, then deletes the
// scan — per team decision, a handled mail scan isn't kept as a permanent record like the contract
// documents are; the email sent (in each mailbox's own Sent folder) is the record.
//
// Recipients ported verbatim from ajax_send_mail.php: email_posta's first address is always the
// primary "to" (remaining email_posta addresses CC'd); PEC additionally "to"s email_pec and CCs the
// fixed internal address; Invia/Aperta additionally BCC the fixed internal address instead (legacy
// only skipped this BCC for a "generic" scan not tied to any client record — doesn't apply here).
export async function sendMailScanAction(domClientId: number, channel: MailScanChannel): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);

  const [client] = await db.select().from(domClients).where(eq(domClients.id, domClientId)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const [scan] = await db.select().from(domMailScans).where(eq(domMailScans.domClientId, domClientId)).orderBy(desc(domMailScans.createdAt)).limit(1);
  if (!scan) return { success: false, message: 'Nessuna scansione in attesa per questa società. Usa prima "Allega".' };

  const ordinarie = cleanText(client.emailPosta).split(";").map(s => s.trim()).filter(Boolean);
  const pec = cleanText(client.emailPec);
  if (!ordinarie.length) return { success: false, message: "Questa società non ha un indirizzo email ordinario configurato." };
  if (channel === "pec" && !pec) return { success: false, message: "Questa società non ha un indirizzo PEC configurato." };

  const account: DomMailAccount = channel === "pec" ? "pec" : "ordinaria";
  const to = channel === "pec" ? [ordinarie[0], pec].join(",") : ordinarie[0];
  const cc = channel === "pec" ? [...ordinarie.slice(1), MAIL_SCAN_INTERNAL_ADDRESS] : ordinarie.slice(1);
  const bcc = channel === "pec" ? undefined : MAIL_SCAN_INTERNAL_ADDRESS;

  let pdf: Buffer;
  try {
    pdf = await readMailScanDecrypted(scan.id);
  } catch {
    return { success: false, message: "Impossibile leggere il file della scansione (forse già gestita altrove)" };
  }

  const { subject, text } = mailScanDraftContent(channel, client.ragioneSociale);
  const bodyHtml = `<p>${text.trim().replace(/\n/g, "<br>\n")}</p>`;
  // The signature goes before the legal disclaimer, which stays the last thing in the message.
  const html = `<html>\n<head>\n<title>${mailScanPageTitle(channel)}</title>\n</head>\n<body>\n${bodyHtml}\n${emailSignatureHtml()}\n${mailScanDisclaimerHtml(channel)}\n</body>\n</html>`;

  const result = await sendDomMail(account, {
    to, cc: cc.join(","), bcc, subject, html, text: html.replace(/<[^>]+>/g, " "), signature: false,
    // A reply to a PEC-sent scan must reach the office mailbox, not bounce back to the PEC sender address.
    replyTo: channel === "pec" ? MAIL_SCAN_INTERNAL_ADDRESS : undefined,
    // Fixed name (legacy: PHPMailer's addAttachment() on the local tmp/scansione.pdf file) rather
    // than one derived per company — matches ajax_send_mail.php exactly.
    attachments: [{ filename: "scansione.pdf", content: pdf, contentType: "application/pdf" }],
  });
  if (!result.sent) return { success: false, message: `Invio non riuscito (${result.reason})` };

  await db.delete(domMailScans).where(eq(domMailScans.id, scan.id));
  await removeMailScanEncrypted(scan.id);
  revalidatePath(BASE_PATH);
  // Success wording ported from ajax_send_mail.php's $success_message per case, for the per-row
  // status message in the dashboard (see DomiciliazioniTable).
  const successPrefix = channel === "pec" ? "PEC inviata a " : channel === "aperta" ? "Apertura corrispondenza inviata a " : "Mail inviata a ";
  return { success: true, message: successPrefix + to };
}

// Discount (in basis points) that the renewal fee of this company carries: the additional-domiciliation
// discount when it is an "aggiuntiva" whose capofila is still domiciled (stato 1) and the discount is on in
// the catalogue; 0 for a capofila / standalone company or an aggiuntiva that lost its capofila.
async function additionalRenewalDiscount(client: { aggiuntiva: boolean; capofilaId: number | null }): Promise<{ bps: number; reason: string }> {
  if (!client.aggiuntiva) return { bps: 0, reason: "Non è una domiciliazione aggiuntiva: nessuno sconto." };
  if (!client.capofilaId) return { bps: 0, reason: "È segnata come aggiuntiva ma la società capofila non è indicata: sconto NON applicato. Modifica la domiciliazione e seleziona la capofila." };
  const [capofila] = await db.select({ stato: domClients.stato, name: domClients.ragioneSociale }).from(domClients).where(eq(domClients.id, client.capofilaId)).limit(1);
  if (!capofila || capofila.stato !== 1) return { bps: 0, reason: `La società capofila${capofila ? ` «${capofila.name}»` : ""} non è più attiva: sconto NON applicato.` };
  const [catalog] = await db.select({ bps: serviceCatalog.additionalDiscountBps, enabled: serviceCatalog.additionalDiscountEnabled }).from(serviceCatalog).where(eq(serviceCatalog.code, "legal_unit")).limit(1);
  if (!catalog?.enabled) return { bps: 0, reason: "Lo «Sconto domiciliazioni aggiuntive» è disattivato in Configurazione Web: sconto NON applicato." };
  if (!(catalog.bps > 0)) return { bps: 0, reason: "La percentuale dello sconto per domiciliazioni aggiuntive è 0: sconto NON applicato." };
  return { bps: catalog.bps, reason: `Aggiuntiva con capofila «${capofila.name}» attiva: sconto del ${catalog.bps / 100}% applicato al canone.` };
}

async function postalPrices() {
  const [tiers, [catalog]] = await Promise.all([
    db.select({ months: servicePrices.months, listCents: servicePrices.listCents, offerCents: servicePrices.offerCents }).from(servicePrices).where(and(eq(servicePrices.service, "postal"), eq(servicePrices.active, true))),
    db.select({ validUntil: serviceCatalog.offerValidUntil }).from(serviceCatalog).where(eq(serviceCatalog.code, "postal")).limit(1),
  ]);
  return postalRenewalPrices(tiers, !catalog?.validUntil || Date.now() <= catalog.validUntil.getTime());
}

// Draft the scadenza reminder for staff to review/edit before sending — never sent unmodified.
// Reuses a previously edited/sent draft (testoScadenza) unless `regenerate` asks for a fresh one;
// `includeSconto`, when given, overrides the automatic (contract-duration-based) default for the
// "sconto attivazioni non più applicabile" disclaimer while regenerating; same for `includeMonths`
// and which renewal-offer durations (6/12/24/36/48) get listed.
export async function getScadenzaDraftAction(id: number, regenerate = false, includeSconto?: boolean, includeMonths?: number[]): Promise<{ success: boolean; message?: string; subject?: string; html?: string; prezzoRinnovo?: number | null; additionalDiscountBps?: number; discountReason?: string; staleDraft?: boolean; scontoDefault?: boolean; availableMonths?: number[]; defaultMonths?: number[]; postale?: boolean; hasPec?: boolean }> {
  "use server";
  await requireOperational(BASE_PATH);
  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  // Postal: the 6/12-month offers come from the postal price table; legal address: from the renewal prices table.
  const prezzi = isPostale(client) ? await postalPrices() : await db.select().from(domRinnovoPrezzi);
  const { bps: additionalDiscountBps, reason: discountReason } = await additionalRenewalDiscount(client);
  const scontoDefault = defaultScontoApplicabile(client);
  const postale = isPostale(client);
  const defaultMonths = scadenzaDefaultMonths(prezzi, contractMonths(client), postale);
  const stored = !regenerate ? client.testoScadenza?.trim() : "";
  return {
    success: true,
    subject: scadenzaEmailSubject(client),
    html: stored || buildScadenzaEmailHtml(client, prezzi, includeSconto ?? scontoDefault, includeMonths ?? defaultMonths, additionalDiscountBps),
    prezzoRinnovo: client.prezzoRinnovo,
    additionalDiscountBps,
    discountReason,
    // a saved draft written before the discount existed still quotes the full fee: staff must regenerate it
    staleDraft: Boolean(stored) && additionalDiscountBps > 0 && !(stored ?? "").includes("per domiciliazione aggiuntiva"),
    scontoDefault,
    availableMonths: scadenzaOfferMonths(prezzi, postale),
    defaultMonths,
    postale,
    // the "ordinary mail instead of PEC" choice only makes sense for a legal-address company that has a PEC on file
    hasPec: Boolean(cleanText(client.emailPec)),
  };
}

// Mirrors ajax_invia_scadenza.php: PEC is used (with the ordinary addresses CC'd) whenever the
// client has one on file, otherwise the first ordinary address is the recipient and the rest are
// CC'd — always with a fixed internal CC so the office keeps a copy either way.
export async function inviaScadenzaAction(formData: FormData): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  const html = String(formData.get("html") ?? "");
  const prezzoRaw = formData.get("prezzoRinnovo");

  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  if (!html.trim()) return { success: false, message: "Testo email vuoto" };

  // Staff can tick "posta ordinaria" (legal-address companies only) to skip the PEC even when one is on file.
  const forceOrdinary = formData.get("ordinaria") === "1" && !isPostale(client);
  const recipients = scadenzaRecipients({ emailPec: cleanText(client.emailPec), emailPosta: cleanText(client.emailPosta) }, forceOrdinary);
  if (!recipients) return { success: false, message: forceOrdinary ? "Nessun indirizzo di posta ordinaria per questa società" : "Nessun indirizzo email valido per questa società" };

  const result = await sendDomMail(recipients.channel, {
    to: recipients.to, cc: recipients.cc.join(","), subject: scadenzaEmailSubject(client),
    text: html.replace(/<[^>]+>/g, " "), html,
    // Replies must reach the office mailbox, not the PEC sender address (cubeng@pec.it) the message goes out from.
    replyTo: "info@romaofficesharing.it",
  });
  if (!result.sent) return { success: false, message: `Invio non riuscito (${result.reason})` };

  const prezzoRinnovo = prezzoRaw !== null && prezzoRaw !== "" ? Math.round(Number(prezzoRaw)) : client.prezzoRinnovo;
  await db.update(domClients).set({ scadenzaInviata: true, scadenzaInviataAt: new Date(), prezzoRinnovo, testoScadenza: html }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
  return { success: true };
}

// Draft the suspension notice (PEC) for a domiciliation that expired without payment, for staff to review before sending.
// A text that was already sent (testoSospensione) is shown again unless `regenerate` asks for a fresh one, whose payment
// deadline counts from today. Only possible once the expiry notice has been sent and the domiciliation has expired.
export async function getSospensioneDraftAction(id: number, regenerate = false, noticeDate?: string): Promise<{ success: boolean; message?: string; subject?: string; html?: string; sentAt?: string | null; hasPec?: boolean; noticeDate?: string | null }> {
  "use server";
  await requireOperational(BASE_PATH);
  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const eligibility = sospensioneEligibility(client);
  if (!eligibility.ok) return { success: false, message: eligibility.reason };
  const stored = !regenerate ? client.testoSospensione?.trim() : "";
  return {
    success: true,
    subject: sospensioneEmailSubject(client),
    html: stored || buildSospensioneEmailHtml(client, new Date(), noticeDate),
    noticeDate: noticeSentDay(client),
    sentAt: client.sospensioneInviataAt ? client.sospensioneInviataAt.toISOString() : null,
    hasPec: Boolean(cleanText(client.emailPec)),
  };
}

// Sent like the expiry notice: from the PEC account to the company's PEC with its ordinary addresses in copy (or, with no
// PEC, from the ordinary account to the first ordinary address), plus the office address (ADMIN_EMAIL) in copy; replies
// go to ADMIN_EMAIL. Remembers when it went out; that is cleared when the expiry date is changed (customer paid).
export async function inviaSospensioneAction(formData: FormData): Promise<{ success: boolean; message?: string; sentAt?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  const html = String(formData.get("html") ?? "");

  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const eligibility = sospensioneEligibility(client);
  if (!eligibility.ok) return { success: false, message: eligibility.reason };
  if (!html.trim()) return { success: false, message: "Testo email vuoto" };

  const pec = cleanText(client.emailPec);
  const ordinarie = cleanText(client.emailPosta).split(";").map(s => s.trim()).filter(Boolean);
  const usaPec = Boolean(pec);
  const to = usaPec ? pec : ordinarie[0];
  if (!to) return { success: false, message: "Nessun indirizzo email valido per questa società" };
  const office = adminEmail();
  const ccList = [...(usaPec ? ordinarie : ordinarie.slice(1)), office];

  const result = await sendDomMail(usaPec ? "pec" : "ordinaria", {
    to, cc: ccList.join(","), subject: sospensioneEmailSubject(client),
    text: html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, "").trim(), html,
    // Replies must reach the office mailbox, not the PEC sender address the message goes out from.
    replyTo: office,
  });
  if (!result.sent) return { success: false, message: `Invio non riuscito (${result.reason})` };

  const sentAt = new Date();
  // An expiry notice sent before its date was recorded: the day staff typed in the panel is kept from now on.
  const typed = String(formData.get("noticeDate") ?? "");
  const noticeAt = !client.scadenzaInviataAt && isPlausibleNoticeDate(typed, romeDay(sentAt)) ? new Date(`${typed}T12:00:00Z`) : null;
  await db.update(domClients).set({ sospensioneInviataAt: sentAt, testoSospensione: html, ...(noticeAt ? { scadenzaInviataAt: noticeAt } : {}) }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
  return { success: true, sentAt: sentAt.toISOString() };
}

// Draft the "richiesta ritiro corrispondenza" email for staff to review/edit before sending —
// unlike scadenza this has no per-client dynamic content, so the base text is either the admin's
// custom template (Configurazione Web, site_config.ritiroTestoTemplate) or DEFAULT_RITIRO_EMAIL_HTML.
// Reuses a previously edited/sent draft (testoRitiro) unless `regenerate` asks for a fresh one.
export async function getRitiroDraftAction(id: number, regenerate = false): Promise<{ success: boolean; message?: string; subject?: string; html?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const [config] = await db.select({ ritiroTestoTemplate: siteConfig.ritiroTestoTemplate, ritiroOggettoTemplate: siteConfig.ritiroOggettoTemplate }).from(siteConfig).where(eq(siteConfig.id, 1));
  const stored = !regenerate ? client.testoRitiro?.trim() : "";
  return {
    success: true,
    subject: ritiroEmailSubject(client, config?.ritiroOggettoTemplate),
    html: stored || buildRitiroEmailHtml(client, config?.ritiroTestoTemplate),
  };
}

// Unlike inviaScadenzaAction, this never uses PEC even when the client has one on file (staff's
// explicit choice — a pickup reminder isn't the kind of formal notice PEC is meant for): by default
// the "ordinaria" account, to the first ordinary address with the rest CC'd, plus posta@ as the
// fixed internal CC (scadenza's is info@ instead — different inbox, staff's explicit choice).
export async function inviaRitiroAction(formData: FormData): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const id = Number(formData.get("id"));
  const html = String(formData.get("html") ?? "");

  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  if (!html.trim()) return { success: false, message: "Testo email vuoto" };
  const subject = String(formData.get("subject") ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!subject) return { success: false, message: "Oggetto email vuoto" };

  // Default: ordinary mail to the first ordinary address (the rest CC'd). With the PEC switch: sent from the PEC
  // account to the client's PEC, with all their ordinary addresses CC'd — like the scadenza email.
  const ordinarie = cleanText(client.emailPosta).split(";").map(s => s.trim()).filter(Boolean);
  const usaPec = formData.get("pec") === "on";
  const pec = cleanText(client.emailPec);
  if (usaPec && !pec) return { success: false, message: "Questa società non ha un indirizzo PEC: togli la spunta PEC per inviare via email ordinaria" };
  const to = usaPec ? pec : ordinarie[0];
  if (!to) return { success: false, message: "Nessun indirizzo email ordinario per questa società" };
  const ccList = [...(usaPec ? ordinarie : ordinarie.slice(1)), "posta@romaofficesharing.it"];

  const result = await sendDomMail(usaPec ? "pec" : "ordinaria", {
    to, cc: ccList.join(","), subject,
    text: html.replace(/<[^>]+>/g, " "), html,
    // Replies must reach the office mailbox, not the PEC sender address the message goes out from.
    ...(usaPec ? { replyTo: "posta@romaofficesharing.it" } : {}),
  });
  if (!result.sent) return { success: false, message: `Invio non riuscito (${result.reason})` };

  await db.update(domClients).set({ testoRitiro: html, ritiroInviatoAt: new Date() }).where(eq(domClients.id, id));
  revalidatePath(BASE_PATH);
  return { success: true };
}

// Staff sets or resets the Area Clienti password directly (no email-link dance): used both for
// the very first password on a new client and later if the customer loses theirs. Either way the
// customer is forced to change it on next login, and any live session/pending SMS code is revoked.
// Staff generates a new temporary Area Clienti password and emails it to the customer's login address. The old
// password stops working at once; the customer must pick a new one at the next login. If the email cannot be sent the
// previous password is put back, so nobody is ever locked out by a failed send. The password is never logged.
export async function sendNewAreaClientiPasswordAction(id: number): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const to = client.areaClientiEmail?.trim().toLowerCase();
  if (!to) return { success: false, message: "Manca l'email area clienti: inseriscila nella scheda, salva e riprova." };
  // One email is one login: the new password goes to every company that shares it (they are listed in the form).
  const group = await sameLoginClients(client);
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const groupIds = group.map(c => c.id);
  await db.update(domClients).set({ areaClientiPasswordHash: passwordHash, mustChangePassword: true }).where(inArray(domClients.id, groupIds));
  const mail = buildNewPasswordEmail({ greeting: personalGreeting(client), email: to, password, areaUrl: `${BASE_URL}/area-clienti.html` });
  const result = await sendMail({ to, subject: NEW_PASSWORD_SUBJECT, text: mail.text, html: mail.html, replyTo: "info@romaofficesharing.it", signature: false });
  if (!result.sent) {
    for (const previous of group) await db.update(domClients).set({ areaClientiPasswordHash: previous.areaClientiPasswordHash, mustChangePassword: previous.mustChangePassword }).where(eq(domClients.id, previous.id));
    return { success: false, message: `Invio non riuscito (${result.reason ?? "errore"}): la password precedente è rimasta valida.` };
  }
  await db.delete(domCustomerSessions).where(inArray(domCustomerSessions.domClientId, groupIds));
  await db.delete(domCustomerChallenges).where(inArray(domCustomerChallenges.domClientId, groupIds));
  revalidatePath(BASE_PATH);
  return { success: true, message: group.length > 1 ? `Nuova password inviata a ${to} (vale per le ${group.length} società con questa email).` : `Nuova password inviata a ${to}.` };
}

/** The companies that share this client's login email (the client itself included): they all use one password. */
async function sameLoginClients(client: typeof domClients.$inferSelect) {
  const email = client.areaClientiEmail?.trim().toLowerCase();
  if (!email) return [client];
  const rows = await db.select().from(domClients).where(eq(domClients.areaClientiEmail, email));
  return rows.some(r => r.id === client.id) ? rows : [client, ...rows];
}

export async function setAreaClientiPasswordAction(id: number, newPassword: string): Promise<{ success: boolean; message?: string }> {
  "use server";
  await requireOperational(BASE_PATH);
  if (!passwordMeetsPolicy(newPassword)) return { success: false, message: "La password deve avere almeno 12 caratteri e includere maiuscola, minuscola, numero e carattere speciale" };
  const [client] = await db.select().from(domClients).where(eq(domClients.id, id)).limit(1);
  if (!client) return { success: false, message: "Domiciliazione non trovata" };
  const passwordHash = await hashPassword(newPassword);
  // One email is one login: the password is set on every company that shares it.
  const groupIds = (await sameLoginClients(client)).map(c => c.id);
  await db.update(domClients).set({ areaClientiPasswordHash: passwordHash, mustChangePassword: true }).where(inArray(domClients.id, groupIds));
  await db.delete(domCustomerSessions).where(inArray(domCustomerSessions.domClientId, groupIds));
  await db.delete(domCustomerChallenges).where(inArray(domCustomerChallenges.domClientId, groupIds));
  revalidatePath(BASE_PATH);
  return { success: true, message: groupIds.length > 1 ? `Password impostata su ${groupIds.length} società con la stessa email.` : undefined };
}
