import Link from "next/link";
import { requireAdminUser } from "@/lib/staff-guards";
import { GestioneShell } from "@/components/GestioneNav";
import { CHAT_PAGE_SIZE, parseChatFilters, searchChatRequests } from "@/lib/chat-log-admin";
import { purgeOldChatRequests } from "@/lib/chat-log";

const BASE = "/gestione-assistente-x9k2m7";
const when = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });

export default async function AssistentePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireAdminUser(BASE);
  const params = await searchParams;
  const f = parseChatFilters(params);

  // Before migration 0035 is run the table is missing: the page still opens, with a reminder instead of the list.
  let result: Awaited<ReturnType<typeof searchChatRequests>> | null = null; let tableMissing = false;
  try { await purgeOldChatRequests(new Date(), true); result = await searchChatRequests(f); } catch { tableMissing = true; }

  const query = (extra: Record<string, string | number | null>) => {
    const qs = new URLSearchParams();
    const base: Record<string, string | number | null> = { q: f.q || null, lang: f.lang, from: typeof params.from === "string" ? params.from : null, to: typeof params.to === "string" ? params.to : null, c: f.conversation, ...extra };
    for (const [key, value] of Object.entries(base)) if (value !== null && value !== "") qs.set(key, String(value));
    return qs.toString();
  };
  const pages = result ? Math.max(1, Math.ceil(result.requests / CHAT_PAGE_SIZE)) : 1;

  return (
    <GestioneShell role={user.role} active="assistente" username={user.username}>
      <h1 className="gestione-h1" style={{ marginBottom: 8 }}>Richieste all&apos;assistente</h1>
      <p style={{ fontSize: 12, color: "#666", marginTop: -4, marginBottom: 20 }}>
        Che cosa chiedono i visitatori all&apos;assistente virtuale del sito, con la risposta data. Sono anonime: non si salvano indirizzo IP né identificativi,
        solo un codice casuale che raggruppa le domande di una stessa conversazione. Le richieste più vecchie di 12 mesi
        vengono cancellate in automatico. Le domande in cui l&apos;assistente non sapeva rispondere si trovano cercando per esempio «persona» o «WhatsApp».
      </p>

      {tableMissing && (
        <p className="gestione-card" style={{ padding: 16, marginBottom: 20, fontSize: 13, borderLeft: "4px solid #ff7900" }}>
          La tabella delle richieste non esiste ancora: esegui su Supabase lo script <code>drizzle/0035_chat_requests.sql</code>. Finché non lo fai la chat funziona,
          ma non salva nulla.
        </p>
      )}

      <form method="get" className="gestione-card" style={{ padding: 16, marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end" }}>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Cerca nel testo<br /><input name="q" defaultValue={f.q} maxLength={100} style={{ width: 220 }} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Lingua<br />
          <select name="lang" defaultValue={f.lang ?? ""}><option value="">Tutte</option><option value="it">Italiano</option><option value="en">Inglese</option></select>
        </label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Dal<br /><input type="date" name="from" defaultValue={typeof params.from === "string" ? params.from : ""} /></label>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Al<br /><input type="date" name="to" defaultValue={typeof params.to === "string" ? params.to : ""} /></label>
        {f.conversation && <input type="hidden" name="c" value={f.conversation} />}
        <button type="submit" className="gestione-btn-primary" style={{ width: "auto" }}>Filtra</button>
        <Link href={BASE} style={{ fontSize: 12 }}>Azzera</Link>
        <a href={`/api/chat-requests-export?${query({ p: null })}`} style={{ fontSize: 12, marginLeft: "auto" }}>Scarica CSV</a>
      </form>

      {f.conversation && <p style={{ fontSize: 12, marginBottom: 12 }}>Conversazione <code>{f.conversation.slice(0, 8)}</code> — <Link href={`${BASE}?${query({ c: null, p: null })}`}>mostra tutte</Link></p>}

      {result && (
        <>
          <p style={{ fontSize: 13, marginBottom: 8 }}><b>{result.requests}</b> richieste in <b>{result.conversations}</b> conversazioni{f.q || f.lang || f.from || f.to || f.conversation ? " (con i filtri scelti)" : ""}.</p>
          <div className="gestione-card" style={{ overflowX: "auto" }}>
            <table className="gestione-table">
              <thead><tr><th>Data</th><th>Lingua</th><th>Pagina</th><th>Domanda</th><th>Risposta</th><th>Conv.</th></tr></thead>
              <tbody>
                {result.rows.length === 0 && <tr><td colSpan={6} style={{ padding: 20, textAlign: "center", color: "#666" }}>Nessuna richiesta.</td></tr>}
                {result.rows.map(row => (
                  <tr key={row.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{when.format(row.createdAt)}</td>
                    <td>{row.lang.toUpperCase()}</td>
                    <td style={{ maxWidth: 160, overflowWrap: "anywhere" }}>{row.page ?? "—"}</td>
                    <td style={{ maxWidth: 320, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{row.question}</td>
                    <td style={{ maxWidth: 420, overflowWrap: "anywhere" }}>
                      <details><summary>{row.answer.slice(0, 90)}{row.answer.length > 90 ? "…" : ""}</summary><div style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{row.answer}</div></details>
                    </td>
                    <td>{row.conversationId ? <Link href={`${BASE}?${query({ c: row.conversationId, p: null })}`}>{row.conversationId.slice(0, 6)}</Link> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <p style={{ fontSize: 12, marginTop: 12, display: "flex", gap: 16 }}>
              {f.page > 1 && <Link href={`${BASE}?${query({ p: f.page - 1 })}`}>← Più recenti</Link>}
              <span>Pagina {f.page} di {pages}</span>
              {f.page < pages && <Link href={`${BASE}?${query({ p: f.page + 1 })}`}>Meno recenti →</Link>}
            </p>
          )}
        </>
      )}
    </GestioneShell>
  );
}
