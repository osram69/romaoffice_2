"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { InferSelectModel } from "drizzle-orm";
import type { domClients } from "@/db/schema";
import { cleanText, docStatus, DOC_LABELS, isPostale, PRESENZA_FILE_BITS, scadenzaRowClass } from "@/lib/dom-status";
import type { DocType } from "@/lib/dom-archive";
import { DomForm, type CapofilaOption } from "./DomForm";
import { DeleteIconButton } from "./DeleteIconButton";
import { ActionFormButton } from "./ActionFormButton";
import { ScadenzaEmailPanel } from "./ScadenzaEmailPanel";
import { SospensionePanel } from "./SospensionePanel";
import { sospensioneEligibility } from "@/lib/dom-sospensione-email";
import { RitiroCorrispondenzaPanel } from "./RitiroCorrispondenzaPanel";
import { DomMailScanPanel } from "./DomMailScanPanel";
import type { MailScanChannel } from "@/app/gestione-domiciliazioni-x9k2m7/actions";
import {
  updateDomiciliazioneAction, deleteDomiciliazioneAction,
  decadiDomiciliazioneAction, ripristinaDomiciliazioneAction, attivaDomiciliazioneAction,
  sendMailScanAction,
} from "@/app/gestione-domiciliazioni-x9k2m7/actions";

type DomClient = InferSelectModel<typeof domClients>;

const STATI: Record<number, string> = { [-1]: "Vuota", 0: "In Attivazione", 1: "Attiva", 2: "Decaduta", 3: "Sospesa" };
const TIPOLOGIE: Record<number, string> = { 0: "Legale", 1: "Postale", 2: "Professionale", 3: "Avvocato" };

// Exact order/labels/link text from the legacy Decadute table (domiciliazioni.php, stato==2 branch).
const DECADUTE_DOC_COLUMNS: { key: DocType; header: string; linkText: string }[] = [
  { key: "con", header: "Contratto", linkText: "Apri Contr." },
  { key: "mod", header: "Libri Contabili", linkText: "Apri Modulo" },
  { key: "doc", header: "Doc. Ammin", linkText: "Apri Doc." },
  { key: "all", header: "Allegato 1", linkText: "Apri Allegato" },
  { key: "rev", header: "Revoca/Disdetta", linkText: "Apri Revoca" },
];

function fmtDate(value: string | null) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}
function letterOf(name: string) {
  const ch = name.trim().charAt(0).toUpperCase();
  return /[0-9]/.test(ch) ? "#" : ch || "#";
}

// Mirrors the legacy Decadute-specific scadenza coloring (domiciliazioni.php, stato==2 branch):
// yellow if due within 10 days (or today), red (light) if already past due, otherwise plain.
function decaduteScadClass(scadenzaDom: string | null): string {
  if (!scadenzaDom) return "";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const plus10 = new Date(today); plus10.setDate(plus10.getDate() + 10);
  const date = new Date(scadenzaDom); date.setHours(0, 0, 0, 0);
  if ((date < plus10 && date > today) || date.getTime() === today.getTime()) return "gestione-scad-yellow";
  if (date > plus10) return "";
  return "gestione-scad-red";
}

// Mirrors the legacy scroll offset (domiciliazioni.php keydown handler): -55 to clear the fixed toggle.
function scrollToLetter(letter: string) {
  const el = document.getElementById(`letter_${letter}`);
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.pageYOffset - 55 });
}

type Field = [string, string | number | null | undefined];
function cell(value: Field[1]) {
  return value === null || value === undefined || value === "" ? "—" : value;
}
function pairedRows(fields: Field[]) {
  const out = [];
  for (let i = 0; i < fields.length; i += 2) {
    const [label1, value1] = fields[i];
    const second = fields[i + 1];
    out.push(
      <tr key={label1}>
        <th>{label1}</th><td>{cell(value1)}</td>
        {second ? <><th>{second[0]}</th><td>{cell(second[1])}</td></> : <><th /><td /></>}
      </tr>
    );
  }
  return out;
}

export function DomiciliazioniTable({ rows, stato, pendingScanIds, capofile = [], aggiuntiveCount = {} }: { rows: DomClient[]; stato: number; pendingScanIds: number[]; capofile?: CapofilaOption[]; aggiuntiveCount?: Record<number, number> }) {
  // An "aggiuntiva" company whose capofila is no longer active (or was never chosen) loses the reason for its contract
  // variant: checked every time the list is opened, and highlighted in yellow until reception sorts it out.
  const activeIds = useMemo(() => new Set(capofile.map(c => c.id)), [capofile]);
  const capofilaName = (id: number | null) => (id ? capofile.find(c => c.id === id)?.ragioneSociale : undefined);
  const isOrfana = (row: DomClient) => stato === 1 && row.aggiuntiva && (!row.capofilaId || !activeIds.has(row.capofilaId));
  // Hover text on the company name: which capofila an "aggiuntiva" depends on, or whether the company is a capofila / has no aggiuntive.
  function nameTitle(row: DomClient) {
    if (row.aggiuntiva) {
      const name = capofilaName(row.capofilaId);
      return name ? `Domiciliazione aggiuntiva — società capofila: ${name}` : row.capofilaId ? "Domiciliazione aggiuntiva — la società capofila non è più attiva" : "Domiciliazione aggiuntiva — società capofila non indicata";
    }
    const n = aggiuntiveCount[row.id] ?? 0;
    return n > 0 ? `Società capofila (${n} ${n === 1 ? "aggiuntiva" : "aggiuntive"})` : "Nessuna aggiuntiva";
  }
  const orfane = useMemo(() => rows.filter(isOrfana), [rows, activeIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const [viewing, setViewing] = useState<DomClient | null>(null);
  const [editing, setEditing] = useState<DomClient | null>(null);
  const [scanning, setScanning] = useState<DomClient | null>(null);
  // Sends immediately (no preview — see sendMailScanAction), just tracks which row is mid-send so
  // its three buttons can show a busy state instead of allowing a double-click double-send.
  const [sendingId, setSendingId] = useState<number | null>(null);
  // Invia/PEC/Aperta are enabled only for a client with a pending scan (Allega used, not yet sent
  // or discarded) — mirrors pendingScanIds from the server, then updated optimistically as scans
  // are attached/sent/removed in this tab without waiting for a full reload.
  const [pending, setPending] = useState<Set<number>>(() => new Set(pendingScanIds));
  function setPendingFor(clientId: number, hasPending: boolean) {
    setPending(prev => {
      const next = new Set(prev);
      if (hasPending) next.add(clientId); else next.delete(clientId);
      return next;
    });
  }

  // Shown in a row right under the company's own, exactly like the legacy tool's per-row
  // statusMsg — "Invio..." while in flight, then the result (green on success, red on error).
  const [rowStatus, setRowStatus] = useState<Record<number, { text: string; color: string }>>({});

  // "Allega" starts a fresh scan for this client — the previous row status ("Mail inviata a ...",
  // an error, or a stale "Invio...") belongs to whatever was last sent and would otherwise linger
  // under the row looking like it's still about the scan being attached now.
  //
  // It's also easy to Allega a client, get distracted, and Allega a *different* client without
  // noticing the first one was never actually sent (Invia/PEC/Aperta) — `pending` still has it, so
  // warn before starting a new scan and leaving that one stranded.
  function openScanning(row: DomClient) {
    const strandedIds = [...pending].filter(id => id !== row.id);
    if (strandedIds.length) {
      const label = strandedIds.map(id => rows.find(r => r.id === id)?.ragioneSociale).filter((n): n is string => Boolean(n)).join(", ");
      if (!confirm(`La scansione di ${label} è ancora in sospeso (non inviata con Invia/PEC/Aperta). Procedere comunque con una nuova scansione per "${row.ragioneSociale}"?`)) return;
      // Confirmed abandoning it: Invia/PEC/Aperta go back to dimmed for that row so it doesn't
      // keep looking sendable — the scan itself is untouched, still reachable from its own panel.
      strandedIds.forEach(id => setPendingFor(id, false));
    }
    // Clears every row's leftover status, not just this one — otherwise a "Mail inviata a ..."
    // from an earlier send on a *different* company kept sitting there indefinitely, looking like
    // it was still about something currently happening.
    setRowStatus(prev => (Object.keys(prev).length ? {} : prev));
    setScanning(row);
  }

  async function handleSendMailScan(row: DomClient, channel: MailScanChannel) {
    setSendingId(row.id);
    setRowStatus(prev => ({ ...prev, [row.id]: { text: "Invio...", color: "#555" } }));
    const result = await sendMailScanAction(row.id, channel);
    setSendingId(null);
    setRowStatus(prev => ({ ...prev, [row.id]: result.success ? { text: result.message || "Inviato.", color: "#006a43" } : { text: result.message || "Errore durante l'invio", color: "#c00" } }));
    if (!result.success) return;
    setPendingFor(row.id, false);
  }
  const [schedaTab, setSchedaTab] = useState<"dati" | "scadenza" | "sospensione" | "proforma" | "ritiro">("dati");
  function openScheda(row: DomClient) { setViewing(row); setSchedaTab("dati"); }
  let lastLetter = "";
  const decadute = stato === 2;
  const colCount = decadute ? 11 : 10;
  const letters = useMemo(() => Array.from(new Set(rows.map(r => letterOf(r.ragioneSociale)))).sort(), [rows]);

  // Mirrors the legacy keydown handler: press a letter key to jump to that section
  // (skipped while a modal is open, a modifier key is held, or a field has focus).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (viewing || editing) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (["INPUT", "TEXTAREA"].includes(active.tagName) || active.isContentEditable)) return;
      const key = e.key.toLocaleUpperCase();
      if (key.length === 1 && letters.includes(key)) scrollToLetter(key);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [letters, viewing, editing]);

  return (
    <>
      {orfane.length > 0 && (
        <div className="gestione-orfane-banner" role="alert">
          <b>Attenzione:</b> {orfane.length === 1 ? "1 domiciliazione aggiuntiva ha" : `${orfane.length} domiciliazioni aggiuntive hanno`} la società capofila non più attiva (o non indicata) e {orfane.length === 1 ? "è evidenziata" : "sono evidenziate"} in giallo: {orfane.map(r => r.ragioneSociale).join(", ")}.
          Modifica {orfane.length === 1 ? "la domiciliazione" : "le domiciliazioni"} per indicare una nuova capofila o togliere la spunta “aggiuntiva”.
        </div>
      )}
      <div className="gestione-card" style={{ overflowX: "auto" }}>
        <table className="gestione-table dom-list-table">
          <thead>
            {decadute ? (
              <tr>
                <th>ID</th><th>Ragione Sociale</th>
                {DECADUTE_DOC_COLUMNS.map(c => <th key={c.key}>{c.header}</th>)}
                <th>Riferimento</th><th>Telefono</th><th style={{ width: 100 }}>Scadenza</th><th style={{ width: 110 }}>Ripristina</th>
              </tr>
            ) : (
              <tr>
                <th>N°</th><th>Doc</th><th>Racc.</th><th>Ragione Sociale</th>
                <th>Email</th><th>Email PEC</th>
                <th>Telefono</th><th>Persona Rif.</th><th>Scadenza</th><th>Azioni</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const letter = letterOf(row.ragioneSociale);
              const showDivider = letter !== lastLetter;
              lastLetter = letter;
              return (
                <Fragment key={row.id}>
                  {showDivider && <tr id={`letter_${letter}`} className="gestione-letter-row"><td colSpan={colCount}>{letter}</td></tr>}
                  {decadute ? (
                    <tr className={index % 2 === 0 ? "row-even" : "row-odd"}>
                      <td style={{ color: "#999" }}>{index + 1}</td>
                      <td style={{ maxWidth: 220 }}>
                        <button type="button" className="gestione-ragione-link gestione-ragione-name" title={nameTitle(row)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit", textAlign: "left" }} onClick={() => openScheda(row)}>
                          {row.ragioneSociale}
                        </button>
                      </td>
                      {DECADUTE_DOC_COLUMNS.map(c => (
                        <td key={c.key}>
                          {(row.presenzaFile & PRESENZA_FILE_BITS[c.key]) === PRESENZA_FILE_BITS[c.key]
                            ? <a className="gestione-file-link" href={`/api/dom-documents?id=${row.id}&type=${c.key}`} target="_blank" rel="noopener noreferrer">{c.linkText}</a>
                            : <span style={{ color: "#999" }}>Non Disponibile</span>}
                        </td>
                      ))}
                      <td>{cleanText(row.personaRif)}</td>
                      <td>{cleanText(row.telefono)}</td>
                      <td className={decaduteScadClass(row.scadenzaDom)}>{fmtDate(row.scadenzaDom)}</td>
                      <td>
                        <div className="gestione-row-actions">
                          <ActionFormButton id={row.id} action={ripristinaDomiciliazioneAction} successText="Domiciliazione ripristinata tra le attive" className="gestione-btn gestione-btn-outline" label="Ripristina" confirmText={`Ripristinare "${row.ragioneSociale}" tra le attive?`}>
                            <RotateCcw size={13} /> Ripristina
                          </ActionFormButton>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr className={index % 2 === 0 ? "row-even" : "row-odd"}>
                      <td style={{ color: "#999" }}>{index + 1}</td>
                      <td>{!isPostale(row) && <span className={`gestione-doc-dot ${docStatus(row)}`} title="Stato documenti" />}</td>
                      <td>{row.raccoglitore}</td>
                      <td style={{ maxWidth: 220 }}>
                        <button type="button" className={`gestione-ragione-link gestione-ragione-name${(row.presenzaFile & PRESENZA_FILE_BITS.rev) === PRESENZA_FILE_BITS.rev ? " revoca" : ""}${isOrfana(row) ? " orfana" : ""}`} title={isOrfana(row) ? `${nameTitle(row)} — da sistemare: evidenziata in giallo` : nameTitle(row)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit", textAlign: "left" }} onClick={() => openScheda(row)}>
                          {row.ragioneSociale}
                        </button>
                      </td>
                      <td className="gestione-email-cell">{row.emailPosta}</td>
                      <td className="gestione-email-cell">{row.emailPec}</td>
                      <td>{cleanText(row.telefono)}</td>
                      <td>{cleanText(row.personaRif)}</td>
                      <td className={scadenzaRowClass(row)}>{fmtDate(row.scadenzaDom)}</td>
                      <td>
                        {stato === 0 ? (
                          // In Attivazione: activate, edit, or delete outright (never truly activated).
                          <div className="gestione-row-actions">
                            <ActionFormButton id={row.id} action={attivaDomiciliazioneAction} successText="Domiciliazione attivata" className="gestione-icon-btn edit" label="Attiva" confirmText={`Attivare "${row.ragioneSociale}"?`}>
                              <Check size={14} color="#28a745" />
                            </ActionFormButton>
                            <button type="button" className="gestione-icon-btn edit" aria-label={`Modifica ${row.ragioneSociale}`} title="Modifica" onClick={() => setEditing(row)}>
                              <Pencil size={14} />
                            </button>
                            <DeleteIconButton id={row.id} action={deleteDomiciliazioneAction} label={row.ragioneSociale} successText="Domiciliazione eliminata" />
                          </div>
                        ) : (
                          // Attive: full action row. The trash icon here "decade" the record
                          // (moves it to Decadute) — it never permanently deletes.
                          <div className="gestione-row-actions">
                            <button type="button" className="gestione-action-btn gestione-action-allega" onClick={() => openScanning(row)}>Allega</button>
                            <button type="button" className="gestione-action-btn gestione-action-invia" disabled={!pending.has(row.id) || sendingId === row.id} onClick={() => handleSendMailScan(row, "ordinaria")}>Invia</button>
                            <button type="button" className="gestione-action-btn gestione-action-pec" disabled={!pending.has(row.id) || sendingId === row.id} onClick={() => handleSendMailScan(row, "pec")}>PEC</button>
                            <button type="button" className="gestione-action-btn gestione-action-aperta" disabled={!pending.has(row.id) || sendingId === row.id} onClick={() => handleSendMailScan(row, "aperta")}>Aperta</button>
                            <button type="button" className="gestione-icon-btn edit" aria-label={`Modifica ${row.ragioneSociale}`} title="Modifica" onClick={() => setEditing(row)}>
                              <Pencil size={14} />
                            </button>
                            <ActionFormButton id={row.id} action={decadiDomiciliazioneAction} successText="Domiciliazione spostata tra le decadute" className="gestione-icon-btn delete" label="Sposta tra le decadute" confirmText={`Spostare "${row.ragioneSociale}" tra le domiciliazioni decadute? Il record non viene eliminato.`}>
                              <Trash2 size={14} />
                            </ActionFormButton>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  {!decadute && rowStatus[row.id] && (
                    <tr className="gestione-row-status-row">
                      <td colSpan={colCount} style={{ color: rowStatus[row.id].color, fontWeight: 700 }}>{rowStatus[row.id].text}</td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={colCount} style={{ textAlign: "center", color: "#999", padding: 24 }}>Nessuna domiciliazione in questo stato.</td></tr>}
          </tbody>
        </table>
      </div>

      {viewing && (
        <div className="gestione-modal-overlay" onClick={() => setViewing(null)}>
          <div className="gestione-modal-box" onClick={e => e.stopPropagation()}>
            <div className="gestione-modal-header">
              <h2>Scheda Società {viewing.ragioneSociale}</h2>
              <button type="button" className="gestione-modal-close" aria-label="Chiudi" onClick={() => setViewing(null)}>×</button>
            </div>
            <div className="gestione-modal-body">
              {(() => {
                const inScadenza = ["scad-yellow", "scad-yellow-dark"].includes(scadenzaRowClass(viewing));
                // "Invio Sospensione": shown for a legal-address domiciliation that is about to expire or has expired, and
                // usable only once the expiry notice went out and the expiry date has passed (shown on red).
                const sospensione = sospensioneEligibility(viewing);
                const showSospensione = !isPostale(viewing) && (inScadenza || ["scad-red", "scad-red-dark"].includes(scadenzaRowClass(viewing)));
                return (
                  <div className="gestione-tabs" style={{ marginBottom: 14 }}>
                    <button type="button" className={`gestione-tab${schedaTab === "dati" ? " active" : ""}`} onClick={() => setSchedaTab("dati")}>Dati Società</button>
                    {inScadenza && <button type="button" className={`gestione-tab${schedaTab === "scadenza" ? " active" : ""}`} onClick={() => setSchedaTab("scadenza")}>Gestione Scadenza</button>}
                    {showSospensione && <button type="button" className={`gestione-tab${schedaTab === "sospensione" ? " active" : ""}`} disabled={!sospensione.ok} title={sospensione.ok ? "Invia la PEC di sospensione per mancato pagamento" : sospensione.reason} style={sospensione.ok ? undefined : { opacity: 0.5, cursor: "not-allowed" }} onClick={() => setSchedaTab("sospensione")}>Invio Sospensione</button>}
                    {inScadenza && <button type="button" className={`gestione-tab${schedaTab === "proforma" ? " active" : ""}`} onClick={() => setSchedaTab("proforma")}>Invio Proforma</button>}
                    <button type="button" className={`gestione-tab${schedaTab === "ritiro" ? " active" : ""}`} onClick={() => setSchedaTab("ritiro")}>Ritiro Corrispondenza</button>
                  </div>
                );
              })()}

              {schedaTab === "dati" && (
                <table className="gestione-scheda-table gestione-scheda-table-paired">
                  <tbody>
                    {pairedRows([
                      ["Stato", STATI[viewing.stato ?? -1]],
                      ["Tipologia", TIPOLOGIE[viewing.tipologia]],
                      ["Email", viewing.emailPosta],
                      ["Email PEC", viewing.emailPec],
                      ["Partita IVA", viewing.partitaIva],
                      ["Codice SDI", viewing.codiceSdi],
                      ["Amministratore", cleanText(viewing.amministratore)],
                      ["Telefono amministratore", cleanText(viewing.telefonoAmm)],
                      ["Persona di riferimento", cleanText(viewing.personaRif)],
                      ["Telefono", cleanText(viewing.telefono)],
                      ["Telefono urgenze", cleanText(viewing.telefonoUrg)],
                      ["Raccoglitore", viewing.raccoglitore],
                      ["Domiciliazione aggiuntiva", viewing.aggiuntiva ? `Sì — capofila: ${capofilaName(viewing.capofilaId) ?? (viewing.capofilaId ? "non più attiva" : "non indicata")}` : "No"],
                      ["Inizio domiciliazione", fmtDate(viewing.inizioDom)],
                      ["Scadenza domiciliazione", fmtDate(viewing.scadenzaDom)],
                      ["Scadenza pagamento", fmtDate(viewing.scadenzaPagamento)],
                      ["Prezzo rinnovo", viewing.prezzoRinnovo !== null ? `${viewing.prezzoRinnovo} €` : null],
                      ["Indirizzo spedizione posta", cleanText(viewing.indSpedPosta)],
                      ["Note", cleanText(viewing.note)],
                    ])}
                    <tr>
                      <th>Allegati PDF</th>
                      <td colSpan={3}>
                        {(() => {
                          const present = DOC_LABELS.filter(d => (viewing.presenzaFile & PRESENZA_FILE_BITS[d.key]) === PRESENZA_FILE_BITS[d.key]);
                          const clientSigned = viewing.contrattoClienteAt
                            ? <a className="gestione-file-link" style={{ marginRight: 8, fontWeight: 700 }} href={`/api/dom-documents?id=${viewing.id}&type=cli`} target="_blank" rel="noopener noreferrer" title="Stampato e firmato dal cliente: aggiungi la firma del domiciliatario con Carica e processa">Contratto firmato dal cliente ({fmtDate(new Date(viewing.contrattoClienteAt).toISOString().slice(0, 10))})</a>
                            : null;
                          const clientDoc = viewing.docAmmClienteAt
                            ? <a className="gestione-file-link" style={{ marginRight: 8, fontWeight: 700 }} href={`/api/dom-documents?id=${viewing.id}&type=clidoc`} target="_blank" rel="noopener noreferrer" title="Caricato dal cliente: aggiungilo al contratto con “Aggiungi PDF in coda”">Documento amministratore dal cliente ({fmtDate(new Date(viewing.docAmmClienteAt).toISOString().slice(0, 10))})</a>
                            : null;
                          if (present.length === 0 && !clientSigned && !clientDoc) return <span style={{ color: "#aaa" }}>Nessun allegato presente</span>;
                          // First line: the documents of the file (contract, annexes, form...); below, the ones the customer uploaded.
                          return <>
                            {present.length > 0 && <div>{present.map(d => (
                              <a key={d.key} className="gestione-file-link" style={{ marginRight: 8 }} href={`/api/dom-documents?id=${viewing.id}&type=${d.key}`} target="_blank" rel="noopener noreferrer">{d.label}</a>
                            ))}</div>}
                            {(clientSigned || clientDoc) && <div style={present.length > 0 ? { marginTop: 4 } : undefined}>{clientSigned}{clientDoc}</div>}
                          </>;
                        })()}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              {schedaTab === "scadenza" && (
                <ScadenzaEmailPanel key={viewing.id} id={viewing.id} initialPrezzoRinnovo={viewing.prezzoRinnovo} initialInviata={!!viewing.scadenzaInviata} />
              )}

              {schedaTab === "sospensione" && sospensioneEligibility(viewing).ok && (
                <SospensionePanel key={viewing.id} id={viewing.id} lastSentAt={viewing.sospensioneInviataAt ? new Date(viewing.sospensioneInviataAt).toISOString() : null} hasPec={!!viewing.emailPec?.trim()} />
              )}

              {schedaTab === "ritiro" && (
                <RitiroCorrispondenzaPanel key={viewing.id} id={viewing.id} lastSentAt={viewing.ritiroInviatoAt ? new Date(viewing.ritiroInviatoAt).toISOString() : null} previouslySent={!!viewing.testoRitiro?.trim()} hasPec={!!viewing.emailPec?.trim()} />
              )}

              {schedaTab === "proforma" && (
                <p style={{ fontSize: 13, color: "#666" }}>Funzione non ancora disponibile.</p>
              )}
            </div>
            <div className="gestione-modal-footer">
              <button type="button" className="gestione-btn gestione-btn-blue" onClick={() => { setEditing(viewing); setViewing(null); }} style={{ marginRight: 10 }}>
                <Pencil size={14} /> Modifica
              </button>
              <button type="button" className="gestione-btn gestione-btn-outline" onClick={() => setViewing(null)}>Chiudi</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div className="gestione-modal-overlay" onClick={() => setEditing(null)}>
          <div className="gestione-modal-box" onClick={e => e.stopPropagation()}>
            <div className="gestione-modal-header">
              <h2>Modifica dati Società {editing.ragioneSociale}</h2>
              <button type="button" className="gestione-modal-close" aria-label="Chiudi" onClick={() => setEditing(null)}>×</button>
            </div>
            <div className="gestione-modal-body">
              <DomForm client={editing} capofile={capofile} action={updateDomiciliazioneAction} deleteAction={editing.stato === 0 ? deleteDomiciliazioneAction : undefined} onClose={() => setEditing(null)} />
            </div>
          </div>
        </div>
      )}

      {scanning && (
        <DomMailScanPanel clientId={scanning.id} ragioneSociale={scanning.ragioneSociale} onClose={() => setScanning(null)} onPendingChange={hasPending => setPendingFor(scanning.id, hasPending)} />
      )}
    </>
  );
}
