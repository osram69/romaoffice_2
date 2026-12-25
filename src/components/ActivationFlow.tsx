"use client";
import { residenceRequired } from "@/lib/residence";
import { startDateMin, startDatePastMonths, startDateProblem } from "@/lib/start-date";
import Link from "next/link";
import { BadgePercent, Check, CheckCircle2, LoaderCircle, RefreshCw, ShieldCheck, Tag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { copyFor, activationHref, validity, formatEur, quote, offerActive, type Catalog, type ServiceCode, type SelectedAddon, type Lang } from "@/lib/pricing";
import { enabledPaymentMethodsList, type PaymentSettings } from "@/lib/payment-copy";
import { isValidTaxCode } from "@/lib/codice-fiscale";
import { codeFitsMonths, type AppliedDiscount, type Promo } from "@/lib/discount-code";
import { track, trackOnce } from "@/lib/analytics";
import { OfferTermsConsent } from "./OfferTerms";
import { AddressTypeField } from "./AddressTypeField";
import { DEFAULT_ADDRESS_TYPE, OFFICE_HOURS_ADDON, type AddressType } from "@/lib/address-type";
import { ManualRequestModal } from "./ManualRequestModal";
import { LegalLinkModal } from "./LegalLinkModal";
import { PrivacyNoticeContent } from "./LegalContent";
type FormState = {
  companyExists: boolean; companyName: string; companyVat: string; companyTaxCode: string; companyAddress: string; companyCap: string; companyCity: string; companyCountry: string; companyRegister: string; companyPec: string; companySdi: string;
  representativeFirstName: string; representativeLastName: string; representativeRole: string; representativeTaxCode: string; email: string; phone: string;
  representativeResAddress: string; representativeResCap: string; representativeResCity: string; representativeResProv: string;
  months: number; startDate: string; newActivation: boolean; additionalDomiciliation: boolean; parentCompanyName: string; parentContactSame: boolean; parentContactFirstName: string; parentContactLastName: string; consent: boolean; website: string; termsAccepted: boolean; addons: SelectedAddon[]; addressType: AddressType;
};

type BankDetails = { holder: string; iban: string; bic: string; bank: string; causale: string; amount: string };
type FinalizeResult = { paymentMethod: string; orderRef: string; shortRef?: string; emailSent: boolean; pdfBase64?: string; message?: string; totalCents?: number; bankTransferDetails?: BankDetails; paymentUnavailable?: boolean; paymentConfirmed?: boolean };

export function ActivationFlow({ lang, catalog: initialCatalog, initialService, paymentSettings, promo = null }: { lang: Lang; catalog: Catalog; initialService: ServiceCode; paymentSettings: PaymentSettings; promo?: Promo | null }) {
  const it = lang === "it";
  const [catalog, setCatalog] = useState(initialCatalog);
  const service = initialService; const product = catalog[service]; const postal = service === "postal";
  const copy = copyFor(service, lang);
  const officeHours = product.addons.find(a => a.code === OFFICE_HOURS_ADDON); const hourPrice = officeHours ? formatEur(officeHours.priceCents, lang) : "";
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(c => c - 1), 1000); return () => clearTimeout(timer); }, [cooldown]);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [otp, setOtp] = useState("");
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const firstAvailablePayment = () => {
    if (paymentSettings.cardProcessor !== "none") return paymentSettings.cardProcessor;
    if (paymentSettings.paypalEnabled) return "paypal";
    if (paymentSettings.bankTransferEnabled) return "bank_transfer";
    return postal ? "on_site" : "stripe";
  };
  const [payment, setPayment] = useState<"stripe" | "paypal" | "sumup" | "bank_transfer" | "on_site">(firstAvailablePayment);
  const [result, setResult] = useState<FinalizeResult | null>(null);
  // Discount code: only a preview here; the server checks it again when the request is sent.
  const [discount, setDiscount] = useState<AppliedDiscount | null>(null);
  const [codeInput, setCodeInput] = useState(""); const [codeOpen, setCodeOpen] = useState(false); const [codeBusy, setCodeBusy] = useState(false); const [codeMsg, setCodeMsg] = useState("");
  const [form, setForm] = useState<FormState>({
    companyExists: postal, companyName: "", companyVat: "", companyTaxCode: "", companyAddress: "", companyCap: "", companyCity: "", companyCountry: it ? "Italia" : "Italy", companyRegister: "", companyPec: "", companySdi: "",
    representativeFirstName: "", representativeLastName: "", representativeRole: it ? "Legale rappresentante" : "Legal representative", representativeTaxCode: "", email: "", phone: "",
    representativeResAddress: "", representativeResCap: "", representativeResCity: "", representativeResProv: "",
    months: postal ? 6 : 12, startDate: "", newActivation: !postal, additionalDomiciliation: false, parentCompanyName: "", parentContactSame: true, parentContactFirstName: "", parentContactLastName: "", consent: false, website: "", termsAccepted: false, addons: [], addressType: DEFAULT_ADDRESS_TYPE,
  });

  const t = {
    steps: [it ? "Dati richiesta" : "Request data", it ? "Verifica SMS" : "SMS verification", it ? "Invio e pagamento" : "Submit & payment", it ? "Conferma" : "Confirmation"],
    companyTitle: postal ? (it ? "Dati del richiedente (persona o società già esistente)" : "Applicant data (already-existing individual or company)") : (it ? "Dati azienda / ditta individuale (se già esistente)" : "Company / sole proprietorship data (if already existing)"),
    companyHint: postal ? (it ? "La domiciliazione postale è riservata a un soggetto già esistente: non è prevista per società in fase di costituzione." : "The mailing address service is only available to an already-existing individual or company: it is not available during company formation.") : (it ? "Indica la denominazione anche se la società è ancora in fase di costituzione. Gli altri campi vanno compilati solo se è già costituita." : "Enter the company name even if it is still being incorporated. The other fields are only needed if it already exists."),
    companyExists: it ? "L’azienda è già costituita" : "The company is already incorporated",
    companyName: it ? "Denominazione / Ragione sociale" : "Company name",
    companyVat: it ? "Partita IVA" : "VAT number", companyTaxCode: it ? "Codice fiscale" : "Tax code",
    companyAddress: it ? "Sede attuale (via e numero civico)" : "Current registered address (street and number)",
    companyCap: it ? "CAP" : "Postal code", companyCity: it ? "Città" : "City", companyCountry: it ? "Nazione" : "Country", companyRegister: it ? "REA / Registro imprese" : "REA / Company register",
    repTitle: it ? "Legale rappresentante / Amministratore (obbligatorio)" : "Legal representative / administrator (mandatory)",
    repFirstName: it ? "Nome" : "First name", repLastName: it ? "Cognome" : "Last name", repRole: it ? "Ruolo" : "Role",
    repTaxCode: it ? "Codice fiscale" : "Tax code", email: "Email", phone: it ? "Cellulare (per il codice SMS)" : "Mobile number (for the SMS code)",
    resAddress: it ? "Indirizzo di residenza (via e numero civico)" : "Home address (street and number)",
    resCap: it ? "CAP di residenza" : "Home postal code", resCity: it ? "Comune di residenza" : "Town of residence", resProv: it ? "Provincia" : "Province",
    resHint: it ? "La residenza serve per l’eventuale fattura a tuo nome. Provincia: la sigla, ad es. RM (EE se risiedi all’estero)." : "Your home address is used if the invoice is made out to you. Province: two-letter code, e.g. RM (EE if you live outside Italy).",
    invalidProv: it ? "Inserisci la sigla di 2 lettere (EE se estero)." : "Enter the 2-letter code (EE if abroad).",
    phoneHint: it ? "Inserisci il numero in formato internazionale, ad es. +39 333 1234567." : "Enter the number in international format, e.g. +39 333 1234567.",
    contractTitle: it ? "Contratto di domiciliazione" : "Registered office address agreement",
    duration: it ? "Durata del contratto" : "Contract duration", startDate: it ? "Data di inizio contratto" : "Contract start date",
    newActivation: it ? "Nuova attivazione (nuovo cliente/società)" : "New activation (new client/company)",
    additional: it ? "Domiciliazione aggiuntiva con stesso referente/amministratore" : "Additional address service with the same contact/administrator",
    parentTitle: it ? "Società già domiciliata presso di noi (capofila)" : "Company already domiciled with us (main company)",
    parentHint: it ? "Lo sconto è riservato a chi ha già una domiciliazione attiva presso Roma Office Sharing con lo stesso referente/amministratore. Scrivi il nome esatto della società già domiciliata: verrà verificato prima di procedere." : "The discount is reserved for those who already have an active domiciliation with Roma Office Sharing with the same contact/administrator. Enter the exact name of the company already domiciled with us: it will be checked before you continue.",
    parentName: it ? "Nome della società già domiciliata presso di noi" : "Name of the company already domiciled with us",
    parentSame: it ? "Il referente/amministratore di quella società sono io (stesso nome indicato sopra)" : "I am the contact/administrator of that company (same name as entered above)",
    parentFirstName: it ? "Nome del referente/amministratore di quella società" : "First name of that company's contact/administrator", parentLastName: it ? "Cognome del referente/amministratore di quella società" : "Last name of that company's contact/administrator",
    parentNotVerified: it ? "Non siamo riusciti a verificare la società indicata. Controlla il nome e il referente: lo sconto per domiciliazione aggiuntiva è riservato a chi ha già una domiciliazione attiva con noi con lo stesso referente/amministratore. Se pensi sia un errore contatta la reception al 06 2111 6268, oppure togli la spunta per procedere senza sconto." : "We could not verify the company you entered. Please check the name and the contact person: the additional-address discount is reserved for those who already have an active domiciliation with us with the same contact/administrator. If you think this is a mistake call reception on +39 06 21.11.6268, or untick the option to continue without the discount.",
    consent: it ? "Acconsento al trattamento dei dati personali per la gestione della richiesta e dell’eventuale contratto" : "I consent to the processing of personal data to handle this request and any agreement",
    sendCode: it ? "INVIA IL CODICE DI VERIFICA" : "SEND VERIFICATION CODE",
    otpLabel: it ? "Codice ricevuto via SMS (6 cifre)" : "Code received by SMS (6 digits)",
    verify: it ? "VERIFICA IL CODICE" : "VERIFY CODE", resend: it ? "Invia di nuovo" : "Resend",
    back: it ? "Modifica i dati" : "Edit data",
    payTitle: it ? "Invio della richiesta e pagamento" : "Submit request and payment",
    payHint: it ? "La richiesta verrà inviata via email. Puoi pagare con PayPal, carta di credito oppure scegliere il bonifico bancario." : "Your request will be sent by email. You can pay by PayPal, credit card, or choose a bank transfer.",
    submit: it ? "INVIA RICHIESTA E PROCEDI" : "SUBMIT REQUEST & CONTINUE",
    required: it ? "Campo obbligatorio" : "Required field",
    invalidEmail: it ? "Inserisci un indirizzo email valido" : "Enter a valid email address",
    invalidPhone: it ? "Inserisci un cellulare valido con prefisso internazionale, ad esempio +39." : "Enter a valid mobile number with an international prefix, for example +39.",
    invalidDatePast: it ? "Inserisci una data valida (non oltre 48 mesi fa, entro 24 mesi in avanti)" : "Enter a valid date (no more than 48 months ago, within 24 months ahead)",
    invalidDateMonth: it ? "Inserisci una data valida (non oltre 1 mese fa, entro 24 mesi in avanti)" : "Enter a valid date (no more than 1 month ago, within 24 months ahead)",
    monthStartHint: it ? "Atto costitutivo già firmato? Puoi indicare la sua data, fino a 1 mese fa." : "Deed of incorporation already signed? You may enter its date, up to 1 month ago.",
    startDateExpired: it ? "Non è possibile scegliere un contratto più corto del periodo che deve coprire (dalla data di inizio a oggi): scegli una durata maggiore." : "You cannot choose a contract shorter than the period it has to cover (from the start date to today): choose a longer duration.",
    pastStartHint: it ? "Società già costituita: puoi indicare una data passata (fino a 48 mesi), per esempio la data di costituzione. La durata del contratto decorre da quella data." : "Incorporated company: you may enter a past date (up to 48 months), e.g. the incorporation date. The contract duration runs from that date.",
    invalidDate: it ? "Inserisci una data valida (non nel passato, entro 24 mesi)" : "Enter a valid date (not in the past, within 24 months)",
    invalidTaxCode: it ? "Codice fiscale non valido." : "Invalid tax code.",
    companyPec: it ? "PEC della società" : "Company certified email (PEC)", companySdi: it ? "Codice SDI (fatturazione elettronica)" : "SDI code (e-invoicing)",
    pecHint: it ? "La PEC della società è obbligatoria: serve per le comunicazioni ufficiali e l’invio della corrispondenza (raccomandate, ecc.). Il codice SDI, facoltativo, serve solo per la fatturazione elettronica e non la sostituisce." : "The company PEC is required: it is used for official notices and for sending correspondence (registered mail, etc.). The SDI code, optional, is only for e-invoicing and does not replace it.",
    pecOptionalHint: it ? "PEC e codice SDI sono facoltativi: se li hai, indicali (la PEC serve per le comunicazioni ufficiali e la corrispondenza)." : "PEC and SDI code are optional: if you have them, enter them (the PEC is used for official notices and correspondence).",
    pecRequired: it ? "Inserisci la PEC della società." : "Enter the company PEC.",
    invalidPec: it ? "Indirizzo PEC non valido." : "Invalid PEC address.", invalidSdi: it ? "Il codice SDI è di 7 caratteri (lettere e numeri)." : "The SDI code has 7 characters (letters and digits).",
  };

  const priced = useMemo(() => quote(product, { months: form.months, newActivation: form.newActivation, additionalDomiciliation: form.additionalDomiciliation, onlineActivation: true, discountCode: discount, addons: form.addons, addressType: form.addressType }), [product, form.months, form.newActivation, form.additionalDomiciliation, form.addons, form.addressType, discount]);

  async function applyCode(raw: string) {
    const typed = raw.trim(); if (!typed) return;
    setCodeBusy(true); setCodeMsg("");
    try {
      const res = await fetch("/api/discount-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: typed, service }) });
      const data = await res.json();
      if (data.valid) { setDiscount({ code: data.code, bps: data.bps, months: Array.isArray(data.months) ? data.months : undefined }); setCodeInput(""); setCodeOpen(false); setCodeMsg(""); track("discount_code_applied", { service, lang }); }
      else { setDiscount(null); setCodeOpen(true); setCodeInput(typed); setCodeMsg(res.status === 429 ? (it ? "Troppi tentativi: riprova tra qualche minuto." : "Too many attempts: please try again in a few minutes.") : (it ? "Codice non valido, scaduto o non utilizzabile per questo servizio." : "This code is not valid, has expired or cannot be used for this service.")); }
    } catch { setCodeOpen(true); setCodeMsg(it ? "Impossibile verificare il codice ora. Riprova." : "Could not check the code right now. Please try again."); }
    finally { setCodeBusy(false); }
  }
  // Arriving from a promotion banner: /attiva.html?codice=XXXX applies the code straight away.
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("codice");
    if (!fromLink) return;
    const timer = setTimeout(() => applyCode(fromLink), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const state = params.get("payment");
    const order = params.get("order");
    const provider = params.get("provider");
    if (!state || !order) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (state === "return" && provider) {
      setStatus(it ? "Verifica del pagamento in corso…" : "Verifying payment…");
      // The page reloaded fresh on the way back from the payment provider, so the finalize()
      // result saved just before redirecting (in sessionStorage) never had a pdfBase64/email
      // status — those are only produced now, by verify-payment, once payment is confirmed.
      // Merge them in rather than trusting whatever (if anything) was stashed pre-redirect.
      const stored = sessionStorage.getItem(`ros-order-${order}`);
      let base: FinalizeResult = { paymentMethod: provider, orderRef: order, emailSent: true };
      if (stored) { try { base = JSON.parse(stored); } catch { /* keep fallback */ } sessionStorage.removeItem(`ros-order-${order}`); }
      fetch("/api/verify-payment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order, provider, sessionId: params.get("session_id") }) })
        .then(r => r.json()).then(d => {
          if (!d.paid) {
            const ref = base.shortRef || order.slice(0, 8);
            setStatus(it
              ? `Non siamo riusciti a confermare subito il pagamento. Se lo hai completato, riceverai comunque la conferma via email a breve; in caso contrario riprova oppure contattaci indicando il riferimento ${ref}.`
              : `We could not confirm the payment right away. If you completed it, you will still receive email confirmation shortly; otherwise try again or contact us quoting reference ${ref}.`);
            return;
          }
          setStatus("");
          setResult({ ...base, paymentMethod: provider, shortRef: d.shortRef ?? base.shortRef, emailSent: d.emailSent ?? base.emailSent, pdfBase64: d.pdfBase64 ?? base.pdfBase64, paymentConfirmed: true,
            message: it ? "Riceverai a breve un’email con il contratto, l’autorizzazione e tutte le informazioni per la compilazione." : "You will shortly receive an email with the agreement, the authorization and all the information needed to complete it." });
          setStep(4);
        }).catch(() => setStatus(it ? "Verifica non riuscita." : "Verification failed."));
    } else if (state === "cancelled") setStatus(it ? "Pagamento annullato. Puoi riprendere la procedura quando vuoi." : "Payment cancelled. You can resume whenever you like.");
  }, [it]);

  function validateNamePart(value: string) { return value.trim().length < 2 ? t.required : ""; }
  function validateEmailField(value: string) { return /^\S+@\S+\.\S+$/.test(value) ? "" : t.invalidEmail; }
  function validatePhoneField(value: string) { return /^\+[1-9]\d{7,14}$/.test(value.trim().replace(/^00/, "+").replace(/[\s.()\/-]/g, "")) ? "" : t.invalidPhone; }
  // Legal address: backdating to the incorporation, 48 months (incorporated) or 1 month (not yet).
  const pastMonths = startDatePastMonths(postal ? "postal" : "legal_unit", form.companyExists);
  function validateStartDateField(value: string) {
    const problem = startDateProblem(value, { pastMonths, months: form.months });
    return problem === "expired" ? t.startDateExpired : problem ? (pastMonths === 48 ? t.invalidDatePast : pastMonths ? t.invalidDateMonth : t.invalidDate) : "";
  }
  // Shown as soon as the date or the duration changes, not only on leaving the field.
  const tooShort = startDateProblem(form.startDate, { pastMonths, months: form.months }) === "expired";
  const askResidence = residenceRequired(service, form.companyExists);
  const validateProvField = (value: string) => /^[A-Za-z]{2}$/.test(value.trim()) ? "" : t.invalidProv;
  const validateFilled = (value: string) => value.trim() ? "" : t.required;
  function validateCompanyNameField(value: string) { return value.trim().length < 2 ? t.required : ""; }
  function validateTaxCodeField(value: string) { return isValidTaxCode(value) ? "" : t.invalidTaxCode; }
  // The company's own tax code is mandatory for postal (always an already-existing entity) so we
  // can verify the declared company is real; for legal_unit it's only validated if filled in.
  function validateCompanyTaxCodeField(value: string) {
    if (!value.trim()) return postal ? t.required : "";
    return isValidTaxCode(value) ? "" : t.invalidTaxCode;
  }
  // The PEC is mandatory for an existing company (postal is always an existing company): registered mail goes there. The SDI code is optional and only for e-invoicing.
  const isPec = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  const isSdi = (v: string) => /^[A-Za-z0-9]{7}$/.test(v.trim());
  function pecSdiErrors(pec: string, sdi: string, pecRequired = true) {
    const out: Record<string, string> = {};
    if (pec.trim() && !isPec(pec)) out.companyPec = t.invalidPec;
    if (sdi.trim() && !isSdi(sdi)) out.companySdi = t.invalidSdi;
    if (pecRequired && !pec.trim()) out.companyPec = t.pecRequired;
    return out;
  }
  function setFieldError(key: string, message: string) { setErrors(prev => { if (!message) { if (!(key in prev)) return prev; const { [key]: _drop, ...rest } = prev; return rest; } return { ...prev, [key]: message }; }); }

  function validate() {
    const next: Record<string, string> = {};
    const firstNameErr = validateNamePart(form.representativeFirstName); if (firstNameErr) next.representativeFirstName = firstNameErr;
    const lastNameErr = validateNamePart(form.representativeLastName); if (lastNameErr) next.representativeLastName = lastNameErr;
    const taxCodeErr = validateTaxCodeField(form.representativeTaxCode); if (taxCodeErr) next.representativeTaxCode = taxCodeErr;
    if (askResidence) {
      for (const key of ["representativeResAddress", "representativeResCap", "representativeResCity"] as const) { const e2 = validateFilled(form[key]); if (e2) next[key] = e2; }
      const provErr = validateProvField(form.representativeResProv); if (provErr) next.representativeResProv = provErr;
    }
    const emailErr = validateEmailField(form.email); if (emailErr) next.email = emailErr;
    const phoneErr = validatePhoneField(form.phone); if (phoneErr) next.phone = phoneErr;
    if (!product.tiers.some(x => x.months === form.months)) next.months = t.required;
    const dateErr = validateStartDateField(form.startDate); if (dateErr) next.startDate = dateErr;
    const companyErr = validateCompanyNameField(form.companyName); if (companyErr) next.companyName = companyErr;
    const companyTaxCodeErr = validateCompanyTaxCodeField(form.companyTaxCode); if (companyTaxCodeErr) next.companyTaxCode = companyTaxCodeErr;
    if (postal || form.companyExists) Object.assign(next, pecSdiErrors(form.companyPec, form.companySdi, !postal));
    if (!postal && form.additionalDomiciliation) {
      if (form.parentCompanyName.trim().length < 2) next.parentCompanyName = t.required;
      if (!form.parentContactSame && form.parentContactFirstName.trim().length < 2) next.parentContactFirstName = t.required;
      if (!form.parentContactSame && form.parentContactLastName.trim().length < 2) next.parentContactLastName = t.required;
    }
    if (!form.consent) next.consent = t.required;
    if (!form.termsAccepted) next.terms = it ? "Leggi e accetta integralmente le condizioni dell’offerta prima di proseguire." : "Read and accept the full offer terms before continuing.";
    return next;
  }

  async function sendCode() {
    const next = validate(); setErrors(next);
    if (Object.keys(next).length) { requestAnimationFrame(() => document.getElementById(`err-${Object.keys(next)[0]}`)?.focus()); return; }
    setBusy(true); setStatus(it ? "Invio del codice in corso…" : "Sending your code…");
    try {
      const res = await fetch("/api/domiciliation-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, lang, service, discountCode: discount?.code ?? "", catalogVersion: product.version, termsVersion: product.version, orderId: orderId || undefined }) });
      const data = await res.json();
      if (data.error === "company-name-taken") {
        setStatus("");
        setFieldError("companyName", it ? "Esiste già una società con questo nome domiciliata presso di noi. Se sei già nostro cliente contatta la reception, altrimenti scegli una denominazione diversa." : "A company with this name is already domiciled with us. If you are an existing client please contact reception, otherwise choose a different name.");
        requestAnimationFrame(() => document.getElementById("err-companyName")?.focus());
        return;
      }
      if (data.error === "discount-code-invalid") {
        setDiscount(null); setCodeOpen(true); setCodeMsg(it ? "Il codice sconto non è più valido: il totale è stato aggiornato. Controlla il riepilogo e riprova." : "The discount code is no longer valid: the total has been updated. Please review the summary and try again.");
        setStatus(""); return;
      }
      if (data.error === "parent-not-verified") {
        setStatus("");
        setFieldError("parentCompanyName", t.parentNotVerified);
        requestAnimationFrame(() => document.getElementById("err-parentCompanyName")?.focus());
        return;
      }
      if (res.status === 409 && data.catalog) { setCatalog(data.catalog); setForm(f => ({ ...f, termsAccepted: false })); setStatus(it ? "Le tariffe sono state aggiornate. Controlla il nuovo riepilogo e accetta nuovamente le condizioni." : "Prices have changed. Review the new summary and accept the terms again."); return; }
      if (!res.ok) throw new Error(data.error || "error");
      setOrderId(data.orderId);
      track("begin_checkout", { currency: "EUR", value: (priced?.totalCents ?? 0) / 100, service: product.code, months: priced?.months, lang });
      const otpRes = await fetch("/api/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: data.orderId, phone: form.phone }) });
      if (!otpRes.ok) { setStatus(it ? "Impossibile inviare l’SMS al momento. I dati sono salvati: riprova o contatta la reception." : "SMS sending is unavailable right now. Your details are saved: retry or contact reception."); return; }
      setStatus(it ? "Codice inviato al tuo numero. Inseriscilo entro 10 minuti." : "Code sent to your number. Enter it within 10 minutes."); setCooldown(60);
      setStep(2);
    } catch {
      setStatus(it ? "Invio non riuscito: controlla i dati o chiamaci al 06 2111 6268." : "Could not send: please check your details or call +39 06 21.11.6268.");
    } finally { setBusy(false); }
  }

  // Purchase = card/PayPal payment confirmed; bank-transfer orders are a lead until the transfer arrives.
  useEffect(() => {
    if (step !== 4 || !result) return;
    const params = { transaction_id: result.shortRef || result.orderRef, currency: "EUR", value: (result.totalCents ?? 0) / 100, service: product.code, payment_method: result.paymentMethod, lang };
    if (result.paymentConfirmed) trackOnce(`purchase-${result.orderRef}`, "purchase", params);
    else if (!result.paymentUnavailable) trackOnce(`order-${result.orderRef}`, "order_submitted", params);
  }, [step, result, product.code, lang]);

  async function resendCode() {
    setBusy(true); setStatus("");
    try { const r = await fetch("/api/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, phone: form.phone }) }); if (!r.ok) throw new Error(); setCooldown(60); setOtp(""); setStatus(it ? "Nuovo codice inviato." : "New code sent."); }
    catch { setStatus(it ? "Invio non riuscito o limite raggiunto. Attendi prima di riprovare." : "Could not resend, or the limit was reached. Please wait before retrying."); }
    finally { setBusy(false); }
  }
  async function verifyCode() {
    setBusy(true);
    try {
      const res = await fetch("/api/verify-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, phone: form.phone, code: otp }) });
      if (!res.ok) { setStatus(it ? "Codice non valido o scaduto." : "Invalid or expired code."); return; }
      setStatus(""); setStep(3);
    } catch { setStatus(it ? "Verifica non riuscita." : "Verification failed."); } finally { setBusy(false); }
  }

  async function finalize() {
    setBusy(true); setStatus("");
    try {
      const res = await fetch("/api/domiciliation-request/finalize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, paymentMethod: payment }) });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "prices-changed") { setStatus(it ? "Tariffe o condizioni aggiornate. Ricarica la pagina e controlla il nuovo riepilogo prima di proseguire." : "Prices or terms have changed. Reload and review the new summary before continuing."); return; }
        if (data.error === "otp-required") { setStatus(it ? "La verifica SMS è scaduta: ricomincia la richiesta per ricevere un nuovo codice." : "SMS verification has expired. Start a new application to receive another code."); return; }
        throw new Error(data.error || "error");
      }
      if (data.url) {
        try { sessionStorage.setItem(`ros-order-${orderId}`, JSON.stringify(data)); } catch { /* storage may be unavailable (e.g. private mode) — the return page falls back gracefully */ }
        window.location.href = data.url; return;
      }
      setResult(data); setStep(4);
    } catch {
      setStatus(it ? "Invio non riuscito. Riprova o chiamaci." : "Submission failed. Please retry or call us.");
    } finally { setBusy(false); }
  }

  const err = (key: string) => errors[key] ? <span id={`err-${key}`} className="field-error" role="alert" tabIndex={-1}>{errors[key]}</span> : null;
  const aria = (key: string) => ({ "aria-invalid": errors[key] ? true : undefined, "aria-describedby": errors[key] ? `err-${key}` : undefined });

  return <div className="activation" data-service={service}>
    <div className="activation-service-selector" role="group" aria-label={it ? "Servizio da attivare" : "Service to activate"}>{(["legal_unit", "postal"] as ServiceCode[]).map(s => <Link key={s} href={activationHref(s, lang)} className={s === service ? "selected" : ""} aria-current={s === service ? "page" : undefined}>{copyFor(s, lang).nameShort}</Link>)}</div>
    {product.onlineDiscountEnabled && <div className="online-discount-banner"><BadgePercent/>{it ? `Sconto extra del ${product.onlineDiscountBps / 100}% attivando qui, online.` : `Extra ${product.onlineDiscountBps / 100}% discount for activating here, online.`}</div>}
    {promo && <div className="online-discount-banner promo-banner"><BadgePercent/><span>{promo.text}</span>{discount?.code === promo.code ? <b className="promo-applied"><Check/>{it ? "Codice applicato" : "Code applied"}</b> : <button type="button" className="promo-apply" disabled={codeBusy} onClick={() => applyCode(promo.code)}>{it ? "APPLICA IL CODICE" : "APPLY THE CODE"}</button>}</div>}
    <ol className="activation-steps">
      {t.steps.map((label, index) => {
        const n = index + 1;
        const status = step > n ? "done" : step === n ? "current" : "upcoming";
        return <li key={label} className={status} aria-current={status === "current" ? "step" : undefined}><span>{status === "done" ? <Check aria-hidden="true" /> : n}</span>{label}</li>;
      })}
    </ol>

    <div className="activation-grid">
      <div className="activation-form">
        {step === 1 && <form noValidate onSubmit={e => { e.preventDefault(); sendCode(); }}>
          <fieldset><legend>{t.companyTitle}</legend>
            <p className="form-note">{t.companyHint}</p>
            {!postal && <label className="check-label"><input type="checkbox" checked={form.companyExists} onChange={e => setForm({ ...form, companyExists: e.target.checked, ...(e.target.checked ? {} : { addressType: DEFAULT_ADDRESS_TYPE, termsAccepted: false }) })} /> <span>{t.companyExists}</span></label>}
            {!postal && form.companyExists && <AddressTypeField lang={lang} value={form.addressType} hourPrice={hourPrice} onChange={addressType => setForm(f => ({ ...f, addressType, termsAccepted: false }))} />}
            <label>{t.companyName}*<input id="field-companyName" value={form.companyName} onChange={e => setForm({ ...form, companyName: e.target.value })} onBlur={e => setFieldError("companyName", validateCompanyNameField(e.target.value))} required {...aria("companyName")} />{err("companyName")}</label>
            {(postal || form.companyExists) && <>
              <div className="form-grid">
                <label>{t.companyVat}<input value={form.companyVat} onChange={e => setForm({ ...form, companyVat: e.target.value })} /></label>
                <label>{t.companyTaxCode}{postal && "*"}<input id="field-companyTaxCode" value={form.companyTaxCode} onChange={e => setForm({ ...form, companyTaxCode: e.target.value.toUpperCase() })} onBlur={e => setFieldError("companyTaxCode", validateCompanyTaxCodeField(e.target.value))} required={postal} {...aria("companyTaxCode")} />{err("companyTaxCode")}</label>
              </div>
              <label>{t.companyAddress}<input value={form.companyAddress} onChange={e => setForm({ ...form, companyAddress: e.target.value })} autoComplete="street-address" /></label>
              <div className="form-grid">
                <label>{t.companyCap}<input value={form.companyCap} maxLength={10} onChange={e => setForm({ ...form, companyCap: e.target.value })} autoComplete="postal-code" /></label>
                <label>{t.companyCity}<input value={form.companyCity} maxLength={80} onChange={e => setForm({ ...form, companyCity: e.target.value })} autoComplete="address-level2" /></label>
              </div>
              <label>{t.companyCountry}<input value={form.companyCountry} maxLength={60} onChange={e => setForm({ ...form, companyCountry: e.target.value })} autoComplete="country-name" /></label>
              <label>{t.companyRegister}<input value={form.companyRegister} onChange={e => setForm({ ...form, companyRegister: e.target.value })} /></label>
              <p className="form-note">{postal ? t.pecOptionalHint : t.pecHint}</p>
              <div className="form-grid">
                <label>{t.companyPec}<input id="field-companyPec" type="email" value={form.companyPec} onChange={e => setForm({ ...form, companyPec: e.target.value })} onBlur={() => { const e2 = pecSdiErrors(form.companyPec, form.companySdi, !postal); setFieldError("companyPec", e2.companyPec ?? ""); setFieldError("companySdi", e2.companySdi ?? ""); }} {...aria("companyPec")} />{err("companyPec")}</label>
                <label>{t.companySdi}<input id="field-companySdi" value={form.companySdi} maxLength={7} onChange={e => setForm({ ...form, companySdi: e.target.value.toUpperCase() })} onBlur={() => { const e2 = pecSdiErrors(form.companyPec, form.companySdi, !postal); setFieldError("companyPec", e2.companyPec ?? ""); setFieldError("companySdi", e2.companySdi ?? ""); }} {...aria("companySdi")} />{err("companySdi")}</label>
              </div>
            </>}
          </fieldset>

          <fieldset><legend>{t.repTitle}</legend>
            <div className="form-grid">
              <label>{t.repFirstName}*<input id="field-representativeFirstName" value={form.representativeFirstName} maxLength={100} onChange={e => setForm({ ...form, representativeFirstName: e.target.value })} onBlur={e => setFieldError("representativeFirstName", validateNamePart(e.target.value))} autoComplete="given-name" {...aria("representativeFirstName")} />{err("representativeFirstName")}</label>
              <label>{t.repLastName}*<input id="field-representativeLastName" value={form.representativeLastName} maxLength={100} onChange={e => setForm({ ...form, representativeLastName: e.target.value })} onBlur={e => setFieldError("representativeLastName", validateNamePart(e.target.value))} autoComplete="family-name" {...aria("representativeLastName")} />{err("representativeLastName")}</label>
            </div>
            <div className="form-grid">
              <label>{t.repRole}<select value={form.representativeRole} onChange={e => setForm({ ...form, representativeRole: e.target.value })}>
                {[it ? "Legale rappresentante" : "Legal representative", it ? "Amministratore" : "Administrator", it ? "Titolare" : "Owner", it ? "Delegato" : "Delegate"].map(r => <option key={r} value={r}>{r}</option>)}
              </select></label>
              <label>{t.repTaxCode}*<input id="field-representativeTaxCode" value={form.representativeTaxCode} onChange={e => setForm({ ...form, representativeTaxCode: e.target.value.toUpperCase() })} onBlur={e => setFieldError("representativeTaxCode", validateTaxCodeField(e.target.value))} required {...aria("representativeTaxCode")} />{err("representativeTaxCode")}</label>
            </div>
            {askResidence && <>
              <label>{t.resAddress}*<input id="field-representativeResAddress" value={form.representativeResAddress} maxLength={240} autoComplete="street-address" onChange={e => setForm({ ...form, representativeResAddress: e.target.value })} onBlur={e => setFieldError("representativeResAddress", validateFilled(e.target.value))} {...aria("representativeResAddress")} />{err("representativeResAddress")}</label>
              <div className="form-grid">
                <label>{t.resCap}*<input id="field-representativeResCap" value={form.representativeResCap} maxLength={10} autoComplete="postal-code" onChange={e => setForm({ ...form, representativeResCap: e.target.value })} onBlur={e => setFieldError("representativeResCap", validateFilled(e.target.value))} {...aria("representativeResCap")} />{err("representativeResCap")}</label>
                <label>{t.resCity}*<input id="field-representativeResCity" value={form.representativeResCity} maxLength={80} autoComplete="address-level2" onChange={e => setForm({ ...form, representativeResCity: e.target.value })} onBlur={e => setFieldError("representativeResCity", validateFilled(e.target.value))} {...aria("representativeResCity")} />{err("representativeResCity")}</label>
              </div>
              <label>{t.resProv}*<input id="field-representativeResProv" value={form.representativeResProv} maxLength={2} autoComplete="address-level1" onChange={e => setForm({ ...form, representativeResProv: e.target.value.toUpperCase() })} onBlur={e => setFieldError("representativeResProv", validateProvField(e.target.value))} {...aria("representativeResProv")} />{err("representativeResProv")}
                <small className="form-note">{t.resHint}</small></label>
            </>}
            <div className="form-grid">
              <label>{t.email}*<input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} onBlur={e => setFieldError("email", validateEmailField(e.target.value))} autoComplete="email" {...aria("email")} />{err("email")}</label>
              <label>{t.phone}*<input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} onBlur={e => setFieldError("phone", validatePhoneField(e.target.value))} autoComplete="tel" placeholder="+39 …" {...aria("phone")} />{err("phone")}
                <small className="form-note">{t.phoneHint}</small></label>
            </div>
          </fieldset>

          <fieldset><legend>{copy.name}</legend>
            <label>{t.duration}*<select value={form.months} onChange={e => setForm({ ...form, months: Number(e.target.value) })}>
              {product.tiers.map(tier => <option key={tier.months} value={tier.months}>{copy.months(tier.months)} — {formatEur(offerActive(product) ? (tier.offerCents ?? tier.listCents) : tier.listCents, lang)} {it ? "+ IVA" : "+ VAT"}</option>)}
            </select></label>
            {!postal && (product.smart3x24Active || product.smart6x24Active) && <div className="smart-start-note form-note">{it ? "Cerchi il contratto Smart-Start (3+24 o 6+24)? Ha una struttura a due tranche non gestibile dal pagamento automatico: richiedilo qui o per telefono." : "Looking for the Smart-Start agreement (3+24 or 6+24)? It has a two-instalment structure the automatic checkout can't handle: request it here or by phone."} <ManualRequestModal product={product} lang={lang} linkStyle /></div>}
            <label>{t.startDate}*<input type="date" value={form.startDate} min={startDateMin(pastMonths)} onChange={e => setForm({ ...form, startDate: e.target.value })} onBlur={e => setFieldError("startDate", validateStartDateField(e.target.value))} {...aria("startDate")} {...(tooShort ? { "aria-invalid": true, "aria-describedby": "err-startDate" } : {})} />{pastMonths > 0 && <span className="form-note">{pastMonths === 48 ? t.pastStartHint : t.monthStartHint}</span>}{tooShort ? <span id="err-startDate" className="field-error" role="alert">{t.startDateExpired}</span> : errors.startDate !== t.startDateExpired && err("startDate")}</label>
            {!postal && product.newActivationDiscountEnabled && product.tiers.some(x => x.newActivation) && <label className="check-label"><input type="checkbox" checked={form.newActivation} onChange={e => setForm({ ...form, newActivation: e.target.checked })} /> <span>{t.newActivation}</span></label>}
            {!postal && product.additionalDiscountEnabled && product.tiers.some(x => x.additionalDomiciliation) && <label className="check-label"><input type="checkbox" checked={form.additionalDomiciliation} onChange={e => setForm({ ...form, additionalDomiciliation: e.target.checked })} /> <span>{t.additional}</span></label>}
            {!postal && product.additionalDiscountEnabled && form.additionalDomiciliation && <div className="parent-company-box">
              <p className="form-note"><b>{t.parentTitle}</b><br />{t.parentHint}</p>
              <label>{t.parentName}*<input id="field-parentCompanyName" value={form.parentCompanyName} maxLength={200} autoComplete="off" onChange={e => setForm({ ...form, parentCompanyName: e.target.value })} onBlur={e => setFieldError("parentCompanyName", e.target.value.trim().length < 2 ? t.required : "")} {...aria("parentCompanyName")} />{err("parentCompanyName")}</label>
              <label className="check-label"><input type="checkbox" checked={form.parentContactSame} onChange={e => setForm({ ...form, parentContactSame: e.target.checked })} /> <span>{t.parentSame}</span></label>
              {!form.parentContactSame && <div className="form-grid">
                <label>{t.parentFirstName}*<input id="field-parentContactFirstName" value={form.parentContactFirstName} maxLength={100} autoComplete="off" onChange={e => setForm({ ...form, parentContactFirstName: e.target.value })} onBlur={e => setFieldError("parentContactFirstName", validateNamePart(e.target.value))} {...aria("parentContactFirstName")} />{err("parentContactFirstName")}</label>
                <label>{t.parentLastName}*<input id="field-parentContactLastName" value={form.parentContactLastName} maxLength={100} autoComplete="off" onChange={e => setForm({ ...form, parentContactLastName: e.target.value })} onBlur={e => setFieldError("parentContactLastName", validateNamePart(e.target.value))} {...aria("parentContactLastName")} />{err("parentContactLastName")}</label>
              </div>}
            </div>}
            <div className="consent-box">
              <label className="check-label"><input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} {...aria("consent")} /> <span>{t.consent} <LegalLinkModal className="consent-link" label={it ? "Informativa privacy" : "Privacy notice"} title={it ? "Informativa Privacy" : "Privacy Notice"}><PrivacyNoticeContent lang={lang}/></LegalLinkModal>*</span></label>
              {err("consent")}
            </div>
          </fieldset>
          {product.addons.some(addon => addon.selectable) && <fieldset className="postal-addons"><legend>{it ? "Servizi opzionali — Allegato 1" : "Optional services — Annex 1"}</legend><p className="form-note">{it ? "I canoni selezionati si sommano al prezzo della domiciliazione. I servizi a consumo saranno addebitati solo se richiesti." : "Selected fees are added to the address-service price. Usage-based services are charged only when requested."}</p>{product.addons.filter(addon => addon.selectable).map(addon => {
            const selected = form.addons.find(a => a.code === addon.code);
            const unit = addon.billing === "per_hour" ? (it ? "/ora" : "/hour") : `/${it ? "mese" : "month"}`;
            return <div className="postal-addon" key={addon.code}><label className="check-label"><input type="checkbox" checked={!!selected} onChange={e => setForm(f => ({ ...f, addons: e.target.checked ? [...f.addons, { code: addon.code, quantity: 1 }] : f.addons.filter(a => a.code !== addon.code) }))} /><span><b>{it ? addon.titleIt : addon.titleEn}</b><small>{formatEur(addon.priceCents, lang)}{unit}{addon.code.endsWith("archive") ? (it ? " per faldone" : " per binder") : ""}{addon.annualCents > 0 ? ` + ${formatEur(addon.annualCents, lang)}/${it ? "anno numero VoIP" : "year for the VoIP number"}` : ""} {it ? "+ IVA" : "+ VAT"}</small></span></label>{selected && addon.maxQuantity > 1 && <label>{it ? (addon.billing === "per_hour" ? "Numero di ore" : "Numero di faldoni") : (addon.billing === "per_hour" ? "Number of hours" : "Number of binders")}<select value={selected.quantity} onChange={e => setForm(f => ({ ...f, addons: f.addons.map(a => a.code === addon.code ? { ...a, quantity: Number(e.target.value) } : a) }))}>{Array.from({length: addon.maxQuantity}, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>}</div>;
          })}<p className="form-note">{it ? "Il canone annuo del numero VoIP è dovuto anche per il contratto semestrale. Aperture extra, invii e spedizioni sono esclusi dal pagamento iniziale e applicati a consumo." : "The annual VoIP number fee is also due on a six-month contract. Extra openings, outgoing items and shipping are excluded from the initial payment and charged on use."}</p></fieldset>}
          <OfferTermsConsent product={product} lang={lang} addressType={form.addressType} accepted={form.termsAccepted} onAccept={() => setForm(f => ({ ...f, termsAccepted: true }))}/>{err("terms")}<p className="form-note">{it ? "La procedura online sostituisce la restituzione del modulo via email: i dati e l’accettazione vengono inviati al centro. Attivazione soggetta a verifica e contratto." : "The online process replaces returning the form by email: your details and acceptance are sent to the centre. Activation is subject to review and agreement."}</p>
<div className="honeypot" aria-hidden="true"><label>Website<input value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} tabIndex={-1} autoComplete="off" /></label></div>
          <button className="button primary" disabled={busy}>{busy && <LoaderCircle className="spin" />}{t.sendCode}</button>
          <p className="form-note">{it ? "* campi obbligatori" : "* required fields"}</p>
        </form>}

        {step === 2 && <div className="activation-block">
          <h3>{t.otpLabel}</h3>
          <p className="form-note">{it ? `Codice inviato a ${form.phone}.` : `Code sent to ${form.phone}.`}</p>
          <label>{it ? "Codice" : "Code"}<input inputMode="numeric" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} className="otp-input" /></label>
          <div className="inline-actions">
            <button className="button primary" onClick={verifyCode} disabled={busy || otp.length !== 6}>{busy && <LoaderCircle className="spin" />}{t.verify}</button>
            <button className="text-button" onClick={resendCode} disabled={busy || cooldown > 0}><RefreshCw /> {cooldown ? `${t.resend} (${cooldown}s)` : t.resend}</button>
            <button className="text-button" onClick={() => setStep(1)}>{t.back}</button>
          </div>
        </div>}

        {step === 3 && <div className="activation-block">
          <h3>{t.payTitle}</h3>
          <p className="form-note">{t.payHint}</p>
          <fieldset><legend>{it ? "Modalità di pagamento" : "Payment method"}</legend>
            <div className="option-grid payment-options">
              {paymentSettings.cardProcessor !== "none" && <label className={payment === paymentSettings.cardProcessor ? "selected" : ""}><input type="radio" name="payment" checked={payment === paymentSettings.cardProcessor} onChange={() => setPayment(paymentSettings.cardProcessor as "stripe" | "sumup")} />{it ? "Carta di credito" : "Credit card"}{paymentSettings.cardProcessorTestMode && <sup className="payment-test-badge">TEST</sup>}</label>}
              {paymentSettings.paypalEnabled && <label className={payment === "paypal" ? "selected" : ""}><input type="radio" name="payment" checked={payment === "paypal"} onChange={() => setPayment("paypal")} />PayPal{paymentSettings.paypalTestMode && <sup className="payment-test-badge">TEST</sup>}</label>}
              {paymentSettings.bankTransferEnabled && <label className={payment === "bank_transfer" ? "selected" : ""}><input type="radio" name="payment" checked={payment === "bank_transfer"} onChange={() => setPayment("bank_transfer")} />{it ? "Bonifico bancario" : "Bank transfer"}</label>}
              {postal && <label className={payment === "on_site" ? "selected" : ""}><input type="radio" name="payment" checked={payment === "on_site"} onChange={() => setPayment("on_site")} />{it ? "In sede: contanti / Bancomat / carta" : "On site: cash / debit card / credit card"}</label>}
            </div>
          </fieldset>
          {postal && <p className="form-note">{it ? "Pagamento anticipato. Nessun deposito cauzionale. Puoi pagare con carta da remoto." : "Payment in advance. No security deposit. You can pay remotely by card."}</p>}
          {payment === "bank_transfer" && <p className="form-note">{it ? "Invieremo alla tua email tutti i dati di pagamento con il modulo di richiesta allegato in PDF." : "We will email you all payment details with the request form attached as a PDF."}</p>}
          <div className="inline-actions">
            <button className="button primary" onClick={finalize} disabled={busy}>{busy && <LoaderCircle className="spin" />}{t.submit}</button>
            <button className="text-button" onClick={() => setStep(1)}>{t.back}</button>
          </div>
        </div>}

        {step === 4 && result && <div className="success-panel">
          <CheckCircle2 />
          <b>{result.paymentConfirmed ? (it ? "Pagamento confermato!" : "Payment confirmed!") : it ? "Richiesta registrata" : "Request recorded"}</b>
          <p>{it ? `Riferimento pratica: ${result.shortRef || result.orderRef}` : `Reference: ${result.shortRef || result.orderRef}`}</p>
          {result.paymentMethod === "bank_transfer" && result.bankTransferDetails && <div className="bank-details">
            <p>{it ? "Email inviata con i dati di pagamento: " : "Payment details email sent: "}<b>{result.emailSent ? (it ? "sì" : "yes") : it ? "non inviata (vedi PDF)" : "not sent (see PDF)"}</b></p>
            <p className="form-note"><b>{it ? "Se non hai ricevuto l’email, scarica qui il riepilogo con i dati di pagamento." : "If you did not receive the email, download the payment summary here."}</b></p>
            <dl className="bank-details-list">
              <div><dt>{it ? "Intestatario" : "Account holder"}</dt><dd><b>{result.bankTransferDetails.holder}</b></dd></div>
              <div><dt>IBAN</dt><dd><b>{result.bankTransferDetails.iban}</b></dd></div>
              <div><dt>BIC/SWIFT</dt><dd>{result.bankTransferDetails.bic}</dd></div>
              <div><dt>{it ? "Banca" : "Bank"}</dt><dd>{result.bankTransferDetails.bank}</dd></div>
              <div><dt>{it ? "Causale" : "Reason"}</dt><dd><b>{result.bankTransferDetails.causale}</b></dd></div>
              <div><dt>{it ? "Importo" : "Amount"}</dt><dd><b>{result.bankTransferDetails.amount}</b></dd></div>
            </dl>
          </div>}
          {result.pdfBase64 && <a className="button secondary" href={`data:application/pdf;base64,${result.pdfBase64}`} download={`richiesta-${result.shortRef || result.orderRef}.pdf`}>{it ? "SCARICA IL MODULO PDF" : "DOWNLOAD PDF FORM"}</a>}
          {result.message && <p className="form-note">{result.message}</p>}
          {!result.paymentUnavailable && <p className="form-note">{it ? "Riceverai anche un’email con il contratto, l’autorizzazione e tutte le informazioni per la compilazione." : "You will also receive an email with the agreement, the authorization and all the information needed to complete it."}</p>}
          {result.paymentUnavailable && <button className="button secondary" onClick={() => setStep(3)}>{it ? "Scegli un’altra modalità di pagamento" : "Choose another payment method"}</button>}
          <p className="form-note"><ShieldCheck /> {it ? "I tuoi dati sono trattati secondo l’informativa privacy." : "Your data is processed according to our privacy notice."}</p>
        </div>}

        <div aria-live="polite" className={`form-status ${status ? "" : "idle"}`}>{status}</div>
      </div>

      <aside className="activation-summary" aria-label={it ? "Riepilogo prezzi" : "Price summary"}>
        <h3>{copy.name}</h3>
        <p className="form-note">{copy.description}</p>
        {priced && <>
          <div className="price-box">
            <p><span>{it ? "Durata" : "Duration"}</span><b>{copy.months(priced.months)}</b></p>
            <p><span>{it ? "Tariffa di listino" : "Standard rate"}</span><b>{formatEur(priced.listCents, lang)} {it ? "+ IVA" : "+ VAT"}</b></p>
            {priced.offerApplied && <p className="offer-line"><span>{it ? "Offerta" : "Offer"}</span><b>{formatEur(priced.baseCents, lang)} {it ? "+ IVA" : "+ VAT"}</b></p>}
            {priced.newActivationDiscountCents > 0 && <p><span className="price-label-compact">{it ? "Sconto una-tantum nuove attivazioni (10%)" : "One-off new activation discount (10%)"}</span><b>-{formatEur(priced.newActivationDiscountCents, lang)}</b></p>}
            {priced.additionalDomiciliationDiscountCents > 0 && <p><span>{it ? "Sconto domiciliazioni aggiuntive (10%)" : "Additional address service discount (10%)"}</span><b>-{formatEur(priced.additionalDomiciliationDiscountCents, lang)}</b></p>}
            {priced.onlineDiscountCents > 0 && <p className="online-discount-line"><span className="price-label-compact"><BadgePercent/>{it ? `Sconto una-tantum attivazione online (${product.onlineDiscountBps / 100}%)` : `One-off online activation discount (${product.onlineDiscountBps / 100}%)`}</span><b>-{formatEur(priced.onlineDiscountCents, lang)}</b></p>}
            {priced.discountCodeCents > 0 && <p className="online-discount-line"><span className="price-label-compact"><Tag/>{it ? `Codice sconto ${priced.discountCode} (${priced.discountCodeBps / 100}%)` : `Discount code ${priced.discountCode} (${priced.discountCodeBps / 100}%)`}</span><b>-{formatEur(priced.discountCodeCents, lang)}</b></p>}
            {priced.addonLines.map(line => <p key={line.code}><span>{it ? line.titleIt : line.titleEn} × {line.quantity}</span><b>{formatEur(line.totalCents, lang)}</b></p>)}
            <div className="discount-code-box">
              {discount ? <><p className="discount-code-applied"><span><Tag/>{it ? `Codice ${discount.code} applicato` : `Code ${discount.code} applied`}</span><button type="button" className="link-button" onClick={() => { setDiscount(null); setCodeMsg(""); }}>{it ? "Rimuovi" : "Remove"}</button></p>
                {!codeFitsMonths(discount, form.months) && discount.months && <small className="field-error" role="status">{it ? `Il codice ${discount.code} vale solo per contratti di ${discount.months.join(" e ")} mesi: scegli una di queste durate per applicare lo sconto.` : `Code ${discount.code} is only valid for ${discount.months.join(" and ")}-month contracts: choose one of these durations to apply the discount.`}</small>}</>
                : codeOpen ? <div>
                  <label htmlFor="discount-code">{it ? "Codice sconto" : "Discount code"}</label>
                  <div className="discount-code-row">
                    <input id="discount-code" value={codeInput} maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={e => { setCodeInput(e.target.value.toUpperCase()); setCodeMsg(""); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); applyCode(codeInput); } }} />
                    <button type="button" className="button secondary" disabled={codeBusy || !codeInput.trim()} onClick={() => applyCode(codeInput)}>{codeBusy ? "…" : it ? "Applica" : "Apply"}</button>
                  </div>
                  {codeMsg && <small className="field-error" role="alert">{codeMsg}</small>}
                </div>
                : <button type="button" className="link-button discount-code-toggle" onClick={() => setCodeOpen(true)}><Tag/>{it ? "Hai un codice sconto?" : "Have a discount code?"}</button>}
              {discount && codeMsg && <small className="field-error" role="alert">{codeMsg}</small>}
            </div>
            <p><span>{it ? "Imponibile" : "Net amount"}</span><b>{formatEur(priced.netCents, lang)}</b></p>
            <p><span>{it ? "IVA" : "VAT"} {product.vatBps / 100}%</span><b>{formatEur(priced.vatCents, lang)}</b></p>
            <p className="total"><span>{it ? "Totale" : "Total"}</span><b>{formatEur(priced.totalCents, lang)}</b></p>
            <small>{it ? `Rinnovi successivi: ${formatEur(priced.renewalBaseCents, lang)} + IVA. ${validity(product, lang)}.` : `Subsequent renewals: ${formatEur(priced.renewalBaseCents, lang)} + VAT. ${validity(product, lang)}.`}</small>
          </div>
          {!offerActive(product) && <p className="form-note">{it ? "Le offerte promo sono scadute: vengono applicate le tariffe di listino." : "Promotional offers have expired: standard rates apply."}</p>}
        </>}
        {postal && <p className="no-deposit">{it ? "Nessun deposito cauzionale" : "No security deposit"}</p>}
        <ul className="check-list">
          <li><ShieldCheck />{it ? "Verifica del numero via SMS" : "Mobile verification by SMS"}</li>
          <li><ShieldCheck />{it ? `Pagamento sicuro: ${enabledPaymentMethodsList(paymentSettings, lang)}` : `Secure payment: ${enabledPaymentMethodsList(paymentSettings, lang)}`}</li>
          <li><ShieldCheck />{it ? "Modulo di richiesta in PDF via email" : "Request form PDF sent by email"}</li>
        </ul>
      </aside>
    </div>
  </div>;
}

