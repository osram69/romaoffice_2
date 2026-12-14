"use client";
import { useEffect, useRef, useState } from "react";
import { getScadenzaDraftAction, inviaScadenzaAction } from "@/app/gestione-domiciliazioni-x9k2m7/actions";
import { renewalFeeFor } from "@/lib/dom-scadenza-email";

export type TinyEditor = { getContent: () => string; setContent: (html: string) => void; remove: () => void; on: (event: string, cb: () => void) => void };
declare global {
  interface Window { tinymce?: { init: (opts: Record<string, unknown>) => void; get: (id: string) => TinyEditor | null }; }
}

const TINYMCE_SRC = "https://cdnjs.cloudflare.com/ajax/libs/tinymce/6.8.3/tinymce.min.js";
let tinymceLoadPromise: Promise<void> | null = null;

export function loadTinymce(): Promise<void> {
  if (window.tinymce) return Promise.resolve();
  if (tinymceLoadPromise) return tinymceLoadPromise;
  tinymceLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TINYMCE_SRC;
    script.referrerPolicy = "origin";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Impossibile caricare l'editor"));
    document.head.appendChild(script);
  });
  return tinymceLoadPromise;
}

const PREZZO_SPAN = /(<span\b[^>]*\bdata-prezzo\b[^>]*>)[\s\S]*?(<\/span>)/g;
const PREZZO_SPAN_UNWRAP = /<span\b[^>]*\bdata-prezzo\b[^>]*>([\s\S]*?)<\/span>/g;

export function ScadenzaEmailPanel({ id, initialPrezzoRinnovo, initialInviata }: { id: number; initialPrezzoRinnovo: number | null; initialInviata: boolean }) {
  const editorId = useRef(`scadenza-editor-${id}`);
  const pendingHtml = useRef<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("");
  const [prezzo, setPrezzo] = useState(initialPrezzoRinnovo !== null ? String(initialPrezzoRinnovo) : "");
  const [discountBps, setDiscountBps] = useState(0);
  const [discountReason, setDiscountReason] = useState("");
  const [staleDraft, setStaleDraft] = useState(false);
  const [includeSconto, setIncludeSconto] = useState(false);
  // Legal-address companies with a PEC on file: staff can choose ordinary mail instead (off by default).
  const [canChooseMail, setCanChooseMail] = useState(false);
  const [ordinaria, setOrdinaria] = useState(false);
  const [availableMonths, setAvailableMonths] = useState<number[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]);
  const [status, setStatus] = useState<{ text: string; color: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [alreadySent, setAlreadySent] = useState(initialInviata);

  function setEditorContent(html: string) {
    const editor = window.tinymce?.get(editorId.current);
    if (editor) editor.setContent(html);
    else pendingHtml.current = html;
  }
  function getEditorContent(): string {
    return window.tinymce?.get(editorId.current)?.getContent() ?? pendingHtml.current ?? "";
  }

  // The price lives in a <span data-prezzo> that the server template puts in the email (see
  // buildScadenzaEmailHtml), so only that span's text is rewritten — never a text search, which
  // would also hit the same digits elsewhere (e.g. "1" inside the scadenza date).
  // The field holds the contract's standard renewal price; the email quotes the discounted fee when the
  // company is an "aggiuntiva" with its capofila still domiciled (discountBps from the server).
  function emailFeeText(value: string): string {
    const base = Number(value);
    if (!value.trim() || !Number.isFinite(base)) return value.trim() || "[PREZZO]";
    return String(renewalFeeFor(Math.round(base), discountBps));
  }
  function syncPrezzoIntoEditor(newValue: string) {
    const text = emailFeeText(newValue).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = getEditorContent();
    if (!html) return;
    const updated = html.replace(PREZZO_SPAN, (_match, open: string, close: string) => open + text + close);
    if (updated !== html) setEditorContent(updated);
  }

  function updatePrezzo(value: string) {
    setPrezzo(value);
    syncPrezzoIntoEditor(value);
  }

  // Initial mount / explicit "Rigenera dal modello": resets everything, including prezzo and the
  // month checkboxes, to the server's defaults.
  async function load(regenerate = false) {
    setLoading(true);
    setStatus(null);
    const draft = await getScadenzaDraftAction(id, regenerate);
    setLoading(false);
    if (!draft.success) { setStatus({ text: draft.message || "Errore", color: "red" }); return; }
    setSubject(draft.subject || "");
    const prezzoText = draft.prezzoRinnovo !== null && draft.prezzoRinnovo !== undefined ? String(draft.prezzoRinnovo) : "";
    setPrezzo(prezzoText);
    setDiscountBps(draft.additionalDiscountBps ?? 0);
    setDiscountReason(draft.discountReason ?? "");
    setStaleDraft(Boolean(draft.staleDraft));
    if (draft.scontoDefault !== undefined) setIncludeSconto(draft.scontoDefault);
    setCanChooseMail(!draft.postale && Boolean(draft.hasPec));
    setOrdinaria(false);
    setAvailableMonths(draft.availableMonths ?? []);
    setSelectedMonths(draft.defaultMonths ?? []);
    setEditorContent(draft.html || "");
  }

  // Sconto/month checkbox toggles: regenerate the template server-side with the new setting, but
  // keep whatever prezzo is currently in the field instead of reverting to the saved DB value.
  async function regenerate(overrides: { sconto?: boolean; months?: number[] }) {
    setLoading(true);
    setStatus(null);
    const sconto = overrides.sconto ?? includeSconto;
    const months = overrides.months ?? selectedMonths;
    const draft = await getScadenzaDraftAction(id, true, sconto, months);
    setLoading(false);
    if (!draft.success) { setStatus({ text: draft.message || "Errore", color: "red" }); return; }
    setEditorContent(draft.html || "");
    syncPrezzoIntoEditor(prezzo);
  }

  useEffect(() => {
    let cancelled = false;
    loadTinymce().then(() => {
      if (cancelled) return;
      window.tinymce?.init({
        selector: `#${editorId.current}`, height: 300, menubar: false, plugins: "lists link",
        toolbar: "undo redo | bold italic underline | bullist numlist | link",
        setup: (editor: TinyEditor) => {
          editor.on("init", () => {
            setEditorReady(true);
            if (pendingHtml.current !== null) { editor.setContent(pendingHtml.current); pendingHtml.current = null; }
          });
        },
      });
    }).catch(() => setStatus({ text: "Impossibile caricare l'editor di testo", color: "red" }));
    load();
    return () => { cancelled = true; window.tinymce?.get(editorId.current)?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function toggleSconto(checked: boolean) {
    setIncludeSconto(checked);
    await regenerate({ sconto: checked });
  }

  async function toggleMonth(month: number, checked: boolean) {
    const next = checked ? [...selectedMonths, month].sort((a, b) => a - b) : selectedMonths.filter(m => m !== month);
    setSelectedMonths(next);
    await regenerate({ months: next });
  }

  async function send() {
    const html = getEditorContent().replace(PREZZO_SPAN_UNWRAP, "$1");
    if (!html.trim()) { setStatus({ text: "Testo email vuoto", color: "red" }); return; }
    if (html.includes("[PREZZO]")) { setStatus({ text: "Inserisci il prezzo di rinnovo prima di inviare", color: "red" }); return; }
    if (!confirm(`Inviare questa email di scadenza? ${canChooseMail && ordinaria ? "Verrà inviata per posta ordinaria, non via PEC." : "Verrà inviata via PEC se presente, altrimenti via email ordinaria."}`)) return;
    setSending(true);
    setStatus({ text: "Invio in corso...", color: "#555" });
    const formData = new FormData();
    formData.set("id", String(id));
    formData.set("html", html);
    formData.set("prezzoRinnovo", prezzo);
    if (canChooseMail && ordinaria) formData.set("ordinaria", "1");
    const result = await inviaScadenzaAction(formData);
    setSending(false);
    if (result.success) setAlreadySent(true);
    setStatus(result.success ? { text: "Inviata con successo", color: "green" } : { text: result.message || "Errore", color: "red" });
  }

  const busy = loading || !editorReady;

  return (
    <div>
      {alreadySent && <p role="alert" style={{ margin: "0 0 8px", color: "#c00", fontSize: 13, fontWeight: 700 }}>Attenzione: la mail di scadenza è già stata inviata a questa società.</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 8 }}>
        <div className="gestione-field" style={{ flex: "2 1 260px", minWidth: 0 }}>
          <label>Oggetto</label>
          <input value={subject} readOnly />
        </div>
        <div className="gestione-field" style={{ width: 140 }}>
          <label>Prezzo rinnovo (€)</label>
          <input type="number" value={prezzo} disabled={busy} onChange={e => updatePrezzo(e.target.value)} />
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#232f3e", height: 34 }}>
          <input type="checkbox" checked={includeSconto} disabled={busy} onChange={e => toggleSconto(e.target.checked)} />
          Sconto non più applicabile
        </label>
        {canChooseMail && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#232f3e", height: 34 }} title="Normalmente la email di scadenza parte via PEC: spunta per inviarla all'indirizzo di posta ordinaria">
            <input type="checkbox" checked={ordinaria} disabled={busy || sending} onChange={e => setOrdinaria(e.target.checked)} />
            Invia per posta ordinaria (non via PEC)
          </label>
        )}
      </div>

      {discountReason && (
        <p style={{ margin: "0 0 8px", fontSize: 12, color: discountBps > 0 ? "#1a7f37" : "#9a6700", fontWeight: 600 }}>
          {discountReason}{discountBps > 0 && prezzo.trim() !== "" && Number.isFinite(Number(prezzo)) ? ` In email: ${emailFeeText(prezzo)} €.` : ""}
          {staleDraft && <span style={{ color: "#c00" }}> Il testo mostrato è una bozza salvata PRIMA dello sconto e riporta il canone intero: premi «Rigenera dal modello».</span>}
        </p>
      )}

      {availableMonths.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 8, fontSize: 12 }}>
          <span style={{ fontWeight: 700, color: "#232f3e" }}>Offerte in email:</span>
          {availableMonths.map(m => (
            <label key={m} style={{ display: "flex", alignItems: "center", gap: 4, flex: "0 0 auto", whiteSpace: "nowrap", fontWeight: 600, color: "#232f3e" }}>
              <input type="checkbox" checked={selectedMonths.includes(m)} disabled={busy} onChange={e => toggleMonth(m, e.target.checked)} />
              {m} mesi
            </label>
          ))}
        </div>
      )}

      <div className="gestione-field" style={{ marginBottom: 8 }}>
        <label>Testo email — verificalo prima di inviare</label>
        <textarea id={editorId.current} defaultValue="" />
        {loading && <p style={{ fontSize: 12, color: "#666", margin: "4px 0 0" }}>Caricamento...</p>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button type="button" className="gestione-btn gestione-btn-blue" disabled={busy || sending} onClick={send}>Invia</button>
        <button type="button" className="gestione-btn gestione-btn-outline" disabled={busy || sending} onClick={() => load(true)}>Rigenera dal modello</button>
        {status && <span style={{ fontSize: 12, color: status.color }}>{status.text}</span>}
      </div>
    </div>
  );
}
