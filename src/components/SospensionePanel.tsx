"use client";
import { useEffect, useRef, useState } from "react";
import { getSospensioneDraftAction, inviaSospensioneAction } from "@/app/gestione-domiciliazioni-x9k2m7/actions";
import { loadTinymce, type TinyEditor } from "./ScadenzaEmailPanel";
import { isPlausibleNoticeDate, romeDay } from "@/lib/dom-sospensione-email";

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** "Invio Sospensione" tab: draft of the PEC that suspends the domiciliation for non-payment, editable before sending. */
export function SospensionePanel({ id, lastSentAt, hasPec }: { id: number; lastSentAt: string | null; hasPec: boolean }) {
  const [editorId] = useState(() => `sospensione-editor-${id}`);
  const pendingHtml = useRef<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState("");
  const [sentAt, setSentAt] = useState<string | null>(lastSentAt);
  // Day the expiry notice was sent: recorded by the site for notices sent from now on; for older ones staff type it here.
  const [noticeDate, setNoticeDate] = useState("");
  const [noticeRecorded, setNoticeRecorded] = useState(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<{ text: string; color: string } | null>(null);
  const [sending, setSending] = useState(false);

  function setEditorContent(html: string) {
    const editor = window.tinymce?.get(editorId);
    if (editor) editor.setContent(html);
    else pendingHtml.current = html;
  }
  function getEditorContent(): string {
    return window.tinymce?.get(editorId)?.getContent() ?? pendingHtml.current ?? "";
  }

  async function load(regenerate = false, date?: string) {
    setLoading(true);
    setStatus(null);
    const draft = await getSospensioneDraftAction(id, regenerate, date);
    setLoading(false);
    if (!draft.success) { setStatus({ text: draft.message || "Errore", color: "red" }); return; }
    setSubject(draft.subject || "");
    if (draft.noticeDate) { setNoticeDate(draft.noticeDate); setNoticeRecorded(true); }
    setEditorContent(draft.html || "");
  }
  // Changing the day rewrites the text from the model (manual edits to it are lost), like the options of the expiry email.
  // The field keeps the focus while the date is typed (a year such as "2" is "0002" in a date field, not a date yet): the text is
  // rewritten only once the value has been still for a moment and is a plausible date.
  function changeNoticeDate(value: string) {
    setNoticeDate(value);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (isPlausibleNoticeDate(value, romeDay(new Date()))) noticeTimer.current = setTimeout(() => { void load(true, value); }, 700);
  }

  useEffect(() => {
    let cancelled = false;
    loadTinymce().then(() => {
      if (cancelled) return;
      window.tinymce?.init({
        selector: `#${editorId}`, height: 260, menubar: false, plugins: "lists link",
        toolbar: "undo redo | bold italic underline | bullist numlist | link",
        setup: (editor: TinyEditor) => {
          editor.on("init", () => {
            setEditorReady(true);
            if (pendingHtml.current !== null) { editor.setContent(pendingHtml.current); pendingHtml.current = null; }
          });
        },
      });
    }).catch(() => setStatus({ text: "Impossibile caricare l'editor di testo", color: "red" }));
    const start = setTimeout(() => { void load(); }, 0);
    return () => { cancelled = true; clearTimeout(start); if (noticeTimer.current) clearTimeout(noticeTimer.current); window.tinymce?.get(editorId)?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function send() {
    const html = getEditorContent();
    if (!html.trim()) { setStatus({ text: "Testo email vuoto", color: "red" }); return; }
    const where = hasPec ? "Verrà inviata alla PEC della società, con le email ordinarie in copia." : "La società non ha una PEC: verrà inviata alla email ordinaria.";
    if (!confirm(`Inviare la sospensione per mancato pagamento? ${where}`)) return;
    setSending(true);
    setStatus({ text: "Invio in corso...", color: "#555" });
    const formData = new FormData();
    formData.set("id", String(id));
    formData.set("html", html);
    if (!noticeRecorded && isPlausibleNoticeDate(noticeDate, romeDay(new Date()))) formData.set("noticeDate", noticeDate);
    const result = await inviaSospensioneAction(formData);
    setSending(false);
    if (result.success && result.sentAt) setSentAt(result.sentAt);
    setStatus(result.success ? { text: "Inviata con successo", color: "green" } : { text: result.message || "Errore", color: "red" });
  }

  const busy = loading || !editorReady;

  return (
    <div>
      {sentAt && <p role="alert" style={{ margin: "0 0 8px", color: "#c00", fontSize: 13, fontWeight: 700 }}>Attenzione: la sospensione è già stata inviata a questa società il {fmtDateTime(sentAt)}.</p>}
      <p style={{ margin: "0 0 8px", fontSize: 12, color: "#555" }}>
        {hasPec ? "Destinatario: PEC della società, con le email ordinarie e l’indirizzo dell’amministrazione in copia." : "La società non ha una PEC: destinatario la prima email ordinaria (le altre e l’amministrazione in copia)."} Le risposte arrivano all’amministrazione. La data limite di pagamento è tra una settimana (se cade di sabato o domenica, il lunedì dopo): modificala nel testo se serve.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 8 }}>
        <div className="gestione-field" style={{ flex: "2 1 260px", minWidth: 0 }}>
          <label>Oggetto</label>
          <input value={subject} readOnly />
        </div>
        <div className="gestione-field" style={{ width: 190 }}>
          <label>Avviso di scadenza inviato il</label>
          <input type="date" value={noticeDate} max={new Date().toLocaleDateString("en-CA")} readOnly={noticeRecorded} onChange={e => changeNoticeDate(e.target.value)} />
        </div>
      </div>
      {!noticeRecorded && !noticeDate && <p style={{ margin: "0 0 8px", fontSize: 12, color: "#9a6700", fontWeight: 600 }}>La data dell’avviso di scadenza non è registrata (inviato prima che il sito la memorizzasse): indicala per inserirla nel testo.</p>}
      <div className="gestione-field" style={{ marginBottom: 8 }}>
        <label>Testo email — verificalo prima di inviare</label>
        <textarea id={editorId} defaultValue="" />
        {loading && <p style={{ fontSize: 12, color: "#666", margin: "4px 0 0" }}>Caricamento...</p>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button type="button" className="gestione-btn gestione-btn-blue" disabled={busy || sending} onClick={send}>Invia Sospensione</button>
        <button type="button" className="gestione-btn gestione-btn-outline" disabled={busy || sending} onClick={() => load(true)}>Rigenera dal modello</button>
        {status && <span style={{ fontSize: 12, color: status.color }}>{status.text}</span>}
      </div>
    </div>
  );
}
