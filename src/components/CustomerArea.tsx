"use client";

import { LegalLinkModal } from "./LegalLinkModal";
import { PrivacyNoticeContent } from "./LegalContent";
import { ArrowRight, ArrowLeft, Check, Download, Eye, EyeOff, FileCheck2, FileText, KeyRound, LayoutDashboard, LoaderCircle, LockKeyhole, LogOut, Mail, Phone, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Lang } from "@/lib/site";
import { passwordMeetsPolicy } from "@/lib/password-policy";
import { PasswordRequirementsList } from "./PasswordRequirementsList";
import { ContractWizard } from "./ContractWizard";

const messages = {
  it: {
    credentials: "Email o password non valide. Riprova.", invalid: "Controlla i dati inseriti.", code: "Il codice non è corretto. Riprova.",
    expired: "Il codice è scaduto. Accedi nuovamente per riceverne uno nuovo.", attempts: "Troppi codici errati. Accedi nuovamente.",
    limited: "Troppi tentativi. Attendi 15 minuti prima di riprovare.", wait: "Attendi almeno 60 secondi prima di richiedere un altro codice.",
    smsUnavailable: "Al momento non possiamo inviare l’SMS. Riprova più tardi o contatta la reception.", unavailable: "Il servizio non è disponibile. Riprova tra poco.",
    session: "La sessione è scaduta. Accedi nuovamente.", notFound: "Il documento non è disponibile.", forbidden: "Richiesta non consentita. Ricarica la pagina.",
    password: "La password non soddisfa tutti i requisiti richiesti.",
    phoneInvalid: "Il cellulare registrato non è in un formato valido. Contatta la reception per aggiornarlo.",
  },
  en: {
    credentials: "Incorrect email or password. Please try again.", invalid: "Please check the details you entered.", code: "That code is incorrect. Please try again.",
    expired: "The code has expired. Sign in again to receive a new one.", attempts: "Too many incorrect codes. Please sign in again.",
    limited: "Too many attempts. Please wait 15 minutes before trying again.", wait: "Wait at least 60 seconds before requesting another code.",
    smsUnavailable: "We cannot send the SMS right now. Try again later or contact reception.", unavailable: "The service is unavailable. Please try again shortly.",
    session: "Your session has expired. Please sign in again.", notFound: "This document is unavailable.", forbidden: "This request is not permitted. Please reload the page.",
    password: "Your password doesn't meet all the requirements.",
    phoneInvalid: "Your registered mobile number isn't in a valid format. Please contact reception to update it.",
  },
};
type Client = { ragioneSociale: string; email: string; phone: string; mustChangePassword: boolean };
type DocKey = "con" | "all" | "mod" | "doc";
type Profile = { client: Client; hasContract: boolean; docs: Record<DocKey, boolean> };
type View = "loading" | "login" | "choose" | "sms" | "dashboard";
type Company = { id: number; name: string };

export function CustomerArea({ lang }: { lang: Lang }) {
  const it = lang === "it";
  const [view, setView] = useState<View>("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState(""); const [phone, setPhone] = useState(""); const [companies, setCompanies] = useState<Company[]>([]);
  const [newPassword, setNewPassword] = useState(""); const [changingPassword, setChangingPassword] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [cooldown, setCooldown] = useState(0);
  const [downloading, setDownloading] = useState<DocKey | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const textError = (code: string) => messages[lang][code as keyof typeof messages.it] || messages[lang].unavailable;
  async function loadProfile() {
    try {
      const r = await fetch("/api/customer/me", { cache: "no-store" });
      if (!r.ok) { setProfile(null); setView("login"); return; }
      const data: Profile = await r.json();
      setProfile(data); setView("dashboard");
    } catch { setView("login"); }
  }
  useEffect(() => { void loadProfile(); }, []);
  useEffect(() => { if (view !== "loading") titleRef.current?.focus(); }, [view]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(s => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  async function api(action: string, body: object) {
    const r = await fetch(`/api/customer/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, lang }) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "unavailable");
    return data;
  }
  function validateEmailField(value: string) { return /^\S+@\S+\.\S+$/.test(value.trim()) ? "" : (it ? "Inserisci un indirizzo email valido." : "Enter a valid email address."); }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setNotice("");
    if (view === "login") { const emailErr = validateEmailField(email); if (emailErr) { setError(emailErr); return; } }
    if (view === "login" && !password) { setError(it ? "Inserisci la password." : "Enter your password."); return; }
    if (view === "sms" && !/^\d{6}$/.test(otp)) { setError(it ? "Inserisci il codice SMS a 6 cifre." : "Enter the 6-digit SMS code."); return; }
    setBusy(true);
    try {
      if (view === "login") {
        const data = await api("login", { email, password });
        setPassword(""); setOtp("");
        // Several companies share this email and password: choose which one to enter, then the SMS code follows.
        if (data.step === "choose") { setCompanies(data.companies as Company[]); setView("choose"); }
        else { setPhone(data.phone); setCooldown(60); setView("sms"); }
      } else if (view === "sms") {
        await api("verify", { code: otp }); setOtp(""); await loadProfile();
      }
    } catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); }
    finally { setBusy(false); }
  }
  async function chooseCompany(id: number) {
    setBusy(true); setError(""); setNotice("");
    try { const data = await api("choose", { clientId: id }); setPhone(data.phone); setCooldown(60); setOtp(""); setView("sms"); }
    catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); }
    finally { setBusy(false); }
  }
  async function resend() {
    setBusy(true); setError("");
    try { await api("resend", {}); setCooldown(60); setOtp(""); setNotice(it ? "Un nuovo codice è stato inviato al cellulare registrato." : "A new code was sent to your registered mobile."); }
    catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setError("");
    try { await api("logout", {}); setProfile(null); setPassword(""); setOtp(""); setView("login"); setNotice(""); }
    catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); } finally { setBusy(false); }
  }
  async function downloadDoc(type: DocKey) {
    setDownloading(type); setError("");
    try {
      const r = await fetch(`/api/customer/dom-contract?type=${type}`, { cache: "no-store" });
      if (r.status === 401) { setProfile(null); setView("login"); throw new Error("session"); }
      if (!r.ok) throw new Error("notFound");
      const blob = await r.blob(); const url = URL.createObjectURL(blob); const a = document.createElement("a");
      const names: Record<DocKey, string> = { con: "contratto-domiciliazione-firmato", all: "allegato-1", mod: "modulo-tenuta-libri-contabili", doc: "documento-amministratore" };
      a.href = url; a.download = `${names[type]}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(it ? "Download avviato." : "Your download has started.");
    } catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); } finally { setDownloading(null); }
  }
  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setNotice("");
    if (!passwordMeetsPolicy(newPassword)) { setError(textError("password")); return; }
    setChangingPassword(true);
    try {
      await api("set-password", { password: newPassword });
      setNewPassword(""); setNotice(it ? "Password aggiornata." : "Password updated.");
      setProfile(p => p ? { ...p, client: { ...p.client, mustChangePassword: false } } : p);
    } catch (e) { setError(textError(e instanceof Error ? e.message : "unavailable")); } finally { setChangingPassword(false); }
  }
  const status = <><div className="customer-error" role="alert">{error}</div><div className="customer-notice" role="status">{notice}</div></>;
  if (view === "loading") return <div className="customer-loading" role="status"><LoaderCircle className="spin" />{it ? "Caricamento area riservata…" : "Loading your customer area…"}</div>;
  if (view === "dashboard" && profile) return <div className="customer-dashboard">
    <aside className="dashboard-side">
      <div className="member-avatar">{profile.client.ragioneSociale.split(" ").filter(Boolean).slice(0, 2).map(n => n[0]).join("")}</div>
      <b>{profile.client.ragioneSociale}</b><span>{it ? "Cliente Roma Office Sharing" : "Roma Office Sharing customer"}</span>
      <div className="dashboard-nav"><a href="#customer-overview"><LayoutDashboard />{it ? "Panoramica" : "Overview"}</a>{!profile.hasContract && <a href="#customer-fill"><FileText />{it ? "Compila il contratto" : "Fill in your contract"}</a>}<a href="#customer-contracts"><FileCheck2 />{it ? "Il mio contratto" : "My contract"}</a><a href="#customer-password"><KeyRound />{it ? "Cambia password" : "Change password"}</a></div>
      <div className="session-badge"><ShieldCheck />{it ? "Accesso verificato via SMS" : "SMS-verified sign-in"}</div>
      <button className="dashboard-logout" disabled={busy} onClick={logout}><LogOut />{it ? "Esci dall’area clienti" : "Sign out"}</button>
    </aside>
    <div className="dashboard-content" id="customer-overview">
      <span className="eyebrow">{it ? "IL TUO SPAZIO PERSONALE" : "YOUR PERSONAL SPACE"}</span>
      <h2 ref={titleRef} tabIndex={-1}>{it ? "Bentornato," : "Welcome back,"} {profile.client.ragioneSociale}</h2>
      <p className="dashboard-lead">{it ? "Il tuo contratto, al sicuro e sempre a portata di mano." : "Your contract, secure and always within reach."}</p>
      <div className="dashboard-stats"><div><FileCheck2 /><span>{it ? "Contratto disponibile" : "Contract available"}<b>{profile.hasContract ? (it ? "Sì" : "Yes") : (it ? "No" : "No")}</b></span></div><div><Smartphone /><span>{it ? "Cellulare verificato" : "Verified mobile"}<b>{profile.client.phone}</b></span></div><div><ShieldCheck /><span>{it ? "Protezione account" : "Account protection"}<b>{it ? "Password + SMS" : "Password + SMS"}</b></span></div></div>
      {status}
      {profile.client.mustChangePassword && <div className="customer-notice" role="alert" style={{ borderColor: "#e0a800" }}>{it ? "La tua password è stata impostata dalla reception: ti consigliamo di cambiarla al più presto." : "Your password was set by reception: we recommend changing it as soon as possible."}</div>}
      <section className="dashboard-contracts" id="customer-contracts"><div className="dashboard-section-heading"><div><span className="eyebrow">{it ? "DOCUMENTI" : "DOCUMENTS"}</span><h3>{it ? "Il mio contratto" : "My contract"}</h3></div><span className="file-type-badge">PDF</span></div>
        <div className="contract-list">
          {([
            ["con", it ? "Contratto di domiciliazione" : "Registered office agreement", it ? "Il contratto firmato (clausole e firme)" : "The signed agreement (clauses and signatures)"],
            ["all", it ? "Allegato 1" : "Annex 1", it ? "Persone delegate al ritiro e servizi accessori" : "Authorised persons and additional services"],
            ["mod", it ? "Modulo tenuta libri contabili" : "Accounting records declaration", it ? "Dichiarazione sulla tenuta delle scritture contabili (Allegato 2)" : "Declaration on where the accounting records are kept (Annex 2)"],
            ["doc", it ? "Documento dell’amministratore" : "Administrator’s ID document", it ? "Il documento che ci hai inviato, per verificarlo" : "The document you sent us, so you can check it"],
          ] as [DocKey, string, string][]).map(([key, title, hint]) => {
            const ready = profile.docs[key];
            return <article className={`contract-row${ready ? "" : " is-pending"}`} key={key}><span className="contract-icon"><FileText /></span><div><h4>{title}</h4><p>{ready ? hint : (it ? "Non ancora disponibile: si attiva appena la reception lo carica." : "Not available yet: it becomes available as soon as reception loads it.")}</p></div><button className="button primary" disabled={!ready || downloading !== null} onClick={() => downloadDoc(key)}>{downloading === key ? <LoaderCircle className="spin" /> : <Download />}{it ? "Scarica" : "Download"}</button></article>;
          })}
        </div>
      </section>
      {!profile.hasContract && <section className="dashboard-contracts" id="customer-fill">
        <div className="dashboard-section-heading"><div><span className="eyebrow">{it ? "CONTRATTO ONLINE" : "ONLINE CONTRACT"}</span><h3>{it ? "Compila il contratto" : "Fill in your contract"}</h3></div><span className="file-type-badge">PDF</span></div>
        <ContractWizard onSessionExpired={() => { setProfile(null); setView("login"); }} />
      </section>}
      <section className="dashboard-contracts" id="customer-password">
        <div className="dashboard-section-heading"><div><span className="eyebrow">{it ? "SICUREZZA" : "SECURITY"}</span><h3>{it ? "Cambia password" : "Change password"}</h3></div></div>
        <form onSubmit={changePassword} className="password-change-form">
          <label htmlFor="new-password">{it ? "Nuova password" : "New password"}<input required id="new-password" type="text" maxLength={128} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
          <PasswordRequirementsList password={newPassword} lang={lang} />
          <button className="button primary" type="submit" disabled={changingPassword || !passwordMeetsPolicy(newPassword)}>{changingPassword ? <LoaderCircle className="spin" /> : <KeyRound />}{it ? "Salva nuova password" : "Save new password"}</button>
        </form>
      </section>
      <div className="dashboard-help"><Mail /><div><b>{it ? "Hai bisogno di assistenza?" : "Need assistance?"}</b><p>{it ? "Per il contratto o per aggiornare il cellulare registrato, contatta la reception." : "For help with your contract or to update your registered mobile, contact reception."}</p></div><a href="mailto:info@romaofficesharing.it">{it ? "Contattaci" : "Contact us"}<ArrowRight /></a></div>
    </div>
  </div>;

  return <div className="customer-login-layout">
    <aside className="customer-welcome"><span className="eyebrow">{it ? "UN ACCESSO, TUTTO A PORTATA DI MANO" : "ONE SIGN-IN. EVERYTHING WITHIN REACH."}</span><h2>{it ? "Il tuo business.\nIl tuo spazio riservato." : "Your business.\nYour private space."}</h2><p>{it ? "Accedi al tuo contratto in ogni momento, con la tranquillità di un’area dedicata e protetta." : "Access your contract whenever you need it, with the reassurance of a dedicated, protected space."}</p><ul><li><FileCheck2 /><div><b>{it ? "Contratto sempre disponibile" : "Contract always available"}</b><span>{it ? "Scarica la copia PDF pubblicata dalla reception." : "Download the PDF copy published by reception."}</span></div></li><li><Smartphone /><div><b>{it ? "Un livello di protezione in più" : "An extra layer of protection"}</b><span>{it ? "Dopo la password, un codice al tuo cellulare." : "After your password, a code to your mobile."}</span></div></li><li><ShieldCheck /><div><b>{it ? "I tuoi documenti restano privati" : "Your documents stay private"}</b><span>{it ? "Accesso riservato soltanto al tuo account." : "Access is restricted to your account."}</span></div></li></ul><div className="customer-welcome-bottom"><LockKeyhole />{it ? "Area riservata ai clienti Roma Office Sharing" : "Exclusively for Roma Office Sharing customers"}</div></aside>
    <div className="customer-login-card">
      <span className="login-icon">{view === "sms" ? <Smartphone /> : <UserRound />}</span>
      <div className="login-progress"><span className={view === "sms" ? "complete" : ""}>{view === "sms" ? <Check /> : "01"}{it ? "Credenziali" : "Credentials"}</span><span className={view === "sms" ? "complete" : ""}>02 {it ? "Codice SMS" : "SMS code"}</span></div>
      <h2 ref={titleRef} tabIndex={-1}>{view === "sms" ? (it ? "Verifica il tuo accesso" : "Verify your sign-in") : view === "choose" ? (it ? "Scegli la società" : "Choose your company") : (it ? "Accedi all’Area Clienti" : "Sign in to your Customer Area")}</h2>
      <p className="login-description">{view === "choose" ? (it ? "Con questa email e questa password risultano più società: scegli quella a cui accedere. Il codice SMS arriverà al cellulare registrato per la società scelta." : "This email and password match more than one company: choose the one to open. The SMS code goes to the mobile registered for that company.") : view === "sms" ? (it ? `Abbiamo inviato un codice a ${phone}, il cellulare registrato sul tuo account. Il codice scade dopo 5 minuti.` : `We sent a code to ${phone}, the mobile registered to your account. The code expires after 5 minutes.`) : (it ? "Inserisci l’email e la password associate al tuo account." : "Enter the email and password associated with your account.")}</p>
      <form noValidate onSubmit={submit}>
        {view === "login" && <label htmlFor="customer-email">Email<input required id="customer-email" type="email" autoComplete="username" value={email} maxLength={254} onChange={e => setEmail(e.target.value)} onBlur={e => { const msg = validateEmailField(e.target.value); const invalidEmailMsg = it ? "Inserisci un indirizzo email valido." : "Enter a valid email address."; setError(prev => msg || (prev === invalidEmailMsg ? "" : prev)); }} placeholder={it ? "nome@azienda.it" : "name@company.com"} /></label>}
        {view === "login" && <label htmlFor="customer-password">{it ? "Password" : "Password"}<span className="password-input"><input required id="customer-password" type={showPassword ? "text" : "password"} maxLength={128} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /><button type="button" aria-label={it ? (showPassword ? "Nascondi password" : "Mostra password") : (showPassword ? "Hide password" : "Show password")} onClick={() => setShowPassword(s => !s)}>{showPassword ? <EyeOff /> : <Eye />}</button></span></label>}
        {view === "sms" && <label htmlFor="customer-code">{it ? "Codice SMS a 6 cifre" : "6-digit SMS code"}<input id="customer-code" required className="customer-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="000000" /></label>}
        {view === "choose" && <div className="customer-company-list" role="group" aria-label={it ? "Società" : "Companies"} style={{ display: "grid", gap: 8, margin: "4px 0 12px" }}>{companies.map(c => <button key={c.id} type="button" className="button secondary" style={{ justifyContent: "space-between", textAlign: "left" }} disabled={busy} onClick={() => chooseCompany(c.id)}><span>{c.name}</span><ArrowRight /></button>)}</div>}
        {status}
        {view !== "choose" && <button className="button primary login-submit" disabled={busy || (view === "sms" && otp.length !== 6)}>{busy ? <LoaderCircle className="spin" /> : view === "sms" ? <ShieldCheck /> : <ArrowRight />}{view === "sms" ? (it ? "Verifica e accedi" : "Verify & sign in") : (it ? "Continua con SMS" : "Continue with SMS")}</button>}
      </form>
      {view === "sms" && <div className="login-resend"><span>{it ? "Non hai ricevuto il codice?" : "Didn’t receive your code?"}</span><button className="text-button" disabled={busy || cooldown > 0} onClick={resend}>{cooldown ? (it ? `Invia di nuovo tra ${cooldown}s` : `Resend in ${cooldown}s`) : (it ? "Invia un nuovo codice" : "Send a new code")}</button></div>}
      {view !== "login" && <button className="login-back text-button" onClick={() => { setView("login"); setError(""); setNotice(""); setPassword(""); setOtp(""); setCompanies([]); }}><ArrowLeft />{it ? "Torna all’accesso" : "Back to sign-in"}</button>}
      <div className="login-note"><LockKeyhole /><p>{it ? "L’accesso è riservato ai clienti registrati dalla reception. Password dimenticata o non ricevuta?" : "Access is for customers registered by reception. Forgot your password or never received one?"} <a href="mailto:info@romaofficesharing.it">{it ? "Contattaci" : "Contact us"}</a>.</p></div>
      <p className="login-privacy"><LegalLinkModal label={it ? "Informativa privacy" : "Privacy notice"} title={it ? "Informativa Privacy" : "Privacy Notice"}><PrivacyNoticeContent lang={lang}/></LegalLinkModal><span>·</span><a href="tel:+390621116268"><Phone />+39 06 21.11.6268</a></p>
    </div>
  </div>;
}
