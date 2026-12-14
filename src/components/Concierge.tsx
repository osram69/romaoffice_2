"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { LoaderCircle, MessageCircle, Send, X } from "lucide-react";
import { track } from "@/lib/analytics";
import { parseChatText, type Inline } from "@/lib/concierge-format";
import { getRecaptchaToken } from "@/lib/recaptcha-browser";
import { contact, whatsAppHref, type Lang } from "@/lib/site";

// AI concierge: floating chat that answers from the site's own knowledge (POST /api/chat). The model's text is shown
// as React nodes (see concierge-format.ts), never as HTML, and only links to the site's own pages are clickable.
type Msg = { role: "user" | "assistant"; content: string };

const COPY = {
  it: {
    open: "Apri la chat con l’assistente virtuale", close: "Chiudi la chat", title: "Assistente virtuale", subtitle: "Roma Office Sharing",
    welcome: "Ciao! Sono l’assistente virtuale del Roma Office Sharing, un’intelligenza artificiale. Posso aiutarti su domiciliazione sede legale e postale, uffici, sale e tariffe. Per attivazioni, pagamenti o questioni personali ti metto in contatto con una persona.",
    suggestions: ["Quanto costa la sede legale?", "Come si attiva la domiciliazione?", "Dove siete?"],
    placeholder: "Scrivi la tua domanda…", send: "Invia", you: "Tu", assistant: "Assistente", thinking: "L’assistente sta scrivendo…",
    human: "Parla con una persona", call: "Chiama", whatsapp: "WhatsApp",
    privacy: "I messaggi sono elaborati da un servizio di intelligenza artificiale di terzi. Non inserire dati personali o sensibili.", privacyLink: "Informativa privacy", privacyHref: "/privacy.html",
    errors: {
      rate: "Hai inviato molti messaggi in poco tempo. Riprova tra qualche minuto, oppure parla direttamente con una persona.",
      unavailable: "L’assistente non è disponibile in questo momento. Puoi parlare subito con una persona.",
      recaptcha: "Non siamo riusciti a verificare la richiesta. Riprova, oppure parla con una persona.",
      network: "Connessione non riuscita. Controlla la rete e riprova, oppure parla con una persona.",
      invalid: "Non ho potuto elaborare il messaggio. Prova a riformularlo più brevemente.",
    },
  },
  en: {
    open: "Open the chat with the virtual assistant", close: "Close the chat", title: "Virtual assistant", subtitle: "Roma Office Sharing",
    welcome: "Hello! I’m the virtual assistant of Roma Office Sharing, an AI. I can help with registered office and mailing addresses, offices, rooms and pricing. For activations, payments or personal matters I’ll put you in touch with a person.",
    suggestions: ["How much is a registered office address?", "How do I activate the service?", "Where are you located?"],
    placeholder: "Type your question…", send: "Send", you: "You", assistant: "Assistant", thinking: "The assistant is typing…",
    human: "Talk to a person", call: "Call", whatsapp: "WhatsApp",
    privacy: "Messages are processed by a third-party artificial intelligence service. Please do not enter personal or sensitive data.", privacyLink: "Privacy notice", privacyHref: "/en/privacy.html",
    errors: {
      rate: "You have sent many messages in a short time. Please try again in a few minutes, or talk to a person directly.",
      unavailable: "The assistant is not available right now. You can talk to a person straight away.",
      recaptcha: "We could not verify the request. Please try again, or talk to a person.",
      network: "Connection failed. Check your network and try again, or talk to a person.",
      invalid: "I could not process that message. Try rephrasing it more briefly.",
    },
  },
} as const;

const MAX_INPUT = 1000;
const NARROW = "(max-width:599px)";

function renderInline(parts: Inline[], onNavigate: () => void): ReactNode {
  return parts.map((p, i) => {
    if (p.kind === "bold") return <strong key={i}>{p.text}</strong>;
    if (p.kind === "text") return <Fragment key={i}>{p.text}</Fragment>;
    if (p.href.startsWith("/")) return <Link key={i} href={p.href} onClick={onNavigate}>{p.text}</Link>;
    const external = p.href.startsWith("https://");
    return <a key={i} href={p.href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{p.text}</a>;
  });
}

function ChatText({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  return <>{parseChatText(text).map((block, i) => block.kind === "ul"
    ? <ul key={i}>{block.items.map((item, j) => <li key={j}>{renderInline(item, onNavigate)}</li>)}</ul>
    : <p key={i}>{block.lines.map((line, j) => <Fragment key={j}>{j > 0 && <br />}{renderInline(line, onNavigate)}</Fragment>)}</p>)}</>;
}

export function Concierge({ lang }: { lang: Lang }) {
  const t = COPY[lang];
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const firstMessageSent = useRef(false);
  const conversationId = useRef(""); // random code for this conversation only, to group the questions in the staff's list

  useEffect(() => { const timer = setTimeout(() => setVisible(true), 400); return () => clearTimeout(timer); }, []);

  const close = useCallback(() => { setOpen(false); launcherRef.current?.focus(); }, []);
  const toggle = () => { if (open) close(); else { setOpen(true); track("concierge_open", { lang }); } };

  // Esc closes; on a phone the open chat is a full-screen sheet, so the page behind must not scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    const narrow = window.matchMedia(NARROW).matches;
    const previous = document.body.style.overflow;
    if (narrow) document.body.style.overflow = "hidden";
    // On a phone, focusing the field would pop the keyboard over the welcome message.
    if (narrow) panelRef.current?.focus(); else inputRef.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [open, close]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [messages, loading, error, open]);

  const closeIfNarrow = () => { if (window.matchMedia(NARROW).matches) setOpen(false); };

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || loading) return;
    const history = messages.slice(-10).map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));
    setMessages(m => [...m, { role: "user", content: text }]);
    setInput("");
    setError(null);
    setLoading(true);
    if (!firstMessageSent.current) { firstMessageSent.current = true; track("concierge_first_message", { lang }); }
    if (!conversationId.current) conversationId.current = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const restore = (message: string) => { setMessages(m => m.slice(0, -1)); setInput(text); setError(message); };
    try {
      const recaptchaToken = await getRecaptchaToken("chat");
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ message: text, history, lang, website: honeypotRef.current?.value ?? "", recaptchaToken, conversationId: conversationId.current, page: window.location.pathname }),
      });
      if (res.status === 429) return restore(t.errors.rate);
      if (res.status === 403) return restore(t.errors.recaptcha);
      if (res.status === 400 || res.status === 413) return restore(t.errors.invalid);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || typeof data.reply !== "string" || !data.reply.trim()) return restore(t.errors.unavailable);
      setMessages(m => [...m, { role: "assistant", content: data.reply }]);
    } catch {
      restore(t.errors.network);
    } finally {
      setLoading(false);
    }
  }, [lang, loading, messages, t]);

  const submit = (e: FormEvent) => { e.preventDefault(); void send(input); };
  const onInputKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } };
  const humanClick = (channel: "phone" | "whatsapp") => track("concierge_human_click", { channel, lang });

  const humanLinks = <>
    <a href={`tel:${contact.phoneHref}`} onClick={() => humanClick("phone")}>{t.call} {contact.phone}</a>
    <a href={whatsAppHref(lang)} target="_blank" rel="noopener noreferrer" onClick={() => humanClick("whatsapp")}>{t.whatsapp}</a>
  </>;

  return <>
    <button ref={launcherRef} type="button" className={`concierge-fab${visible ? " concierge-fab-visible" : ""}${open ? " concierge-fab-open" : ""}`}
      onClick={toggle} aria-label={open ? t.close : t.open} aria-expanded={open} aria-controls="concierge-panel">
      {open ? <X className="concierge-fab-glyph" aria-hidden="true" /> : <MessageCircle className="concierge-fab-glyph" aria-hidden="true" />}
      <span className="concierge-fab-label">{lang === "it" ? "Chiedi a noi" : "Ask us"}</span>
    </button>
    {open && <div id="concierge-panel" ref={panelRef} className="concierge-panel" role="dialog" aria-label={t.title} tabIndex={-1}>
      <header className="concierge-head">
        <span className="concierge-avatar" aria-hidden="true"><MessageCircle /></span>
        <div className="concierge-title"><strong>{t.title}</strong><span>{t.subtitle}</span></div>
        <button type="button" className="concierge-close" onClick={close} aria-label={t.close}><X aria-hidden="true" /></button>
      </header>
      <div className="concierge-log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions">
        <div className="concierge-msg concierge-msg-assistant"><span className="sr-only">{t.assistant}: </span><p>{t.welcome}</p></div>
        {messages.length === 0 && <div className="concierge-suggestions">{t.suggestions.map(s => <button key={s} type="button" onClick={() => void send(s)} disabled={loading}>{s}</button>)}</div>}
        {messages.map((m, i) => <div key={i} className={`concierge-msg concierge-msg-${m.role}`}>
          <span className="sr-only">{m.role === "user" ? t.you : t.assistant}: </span>
          {m.role === "user" ? <p>{m.content}</p> : <ChatText text={m.content} onNavigate={closeIfNarrow} />}
        </div>)}
        {loading && <div className="concierge-msg concierge-msg-assistant concierge-typing"><LoaderCircle className="spin" aria-hidden="true" /><span>{t.thinking}</span></div>}
        {error && <div className="concierge-error" role="alert"><p>{error}</p><p className="concierge-error-links">{humanLinks}</p></div>}
      </div>
      <form className="concierge-form" onSubmit={submit}>
        <input ref={honeypotRef} className="honeypot" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" />
        <textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={onInputKey} rows={1} maxLength={MAX_INPUT}
          placeholder={t.placeholder} aria-label={t.placeholder} />
        <button type="submit" disabled={loading || !input.trim()} aria-label={t.send}><Send aria-hidden="true" /></button>
      </form>
      <footer className="concierge-foot">
        <p className="concierge-human"><span>{t.human}:</span> {humanLinks}</p>
        <p className="concierge-privacy">{t.privacy} <Link href={t.privacyHref} onClick={closeIfNarrow}>{t.privacyLink}</Link></p>
      </footer>
    </div>}
  </>;
}
