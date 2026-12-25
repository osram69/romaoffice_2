import { desc, ilike, like, or } from "drizzle-orm";
import { db } from "@/db";
import { domClients, orders } from "@/db/schema";
import { loadContractDraft } from "@/lib/contract-draft";
import { buyerCard, formatResidence, type ContractResidence } from "@/lib/residence";
import { BuyerCard } from "@/components/BuyerCard";
import { requireAdminUser } from "@/lib/staff-guards";
import { GestioneShell } from "@/components/GestioneNav";
import { formatEur } from "@/lib/pricing";
import { shortOrderRef } from "@/lib/order-ref";
import { orderCompany } from "@/lib/order-company";
import { deleteOrderAction, resendConfirmationAction } from "./actions";
import { DeleteIconButton } from "@/components/DeleteIconButton";
import { FeedbackForm } from "@/components/FeedbackForm";
import type { RequestData } from "@/lib/request";

const STATUS_LABELS: Record<string, string> = { pending: "In corso", filled: "Inviata", paid: "Pagato", signed: "Firmato", cancelled: "Annullato" };
const RESENDABLE = new Set(["filled", "paid", "signed"]);

export default async function OrdiniPage({ searchParams }: { searchParams: Promise<{ q?: string; resent?: string }> }) {
  const user = await requireAdminUser("/gestione-ordini-x9k2m7");

  const { q } = await searchParams;
  const rows = await db.select().from(orders)
    .where(q ? ilike(orders.email, `%${q.trim()}%`) : undefined)
    .orderBy(desc(orders.createdAt)).limit(50);

  // Orders without a residence (placed before the form asked for it, or by an incorporated company): take the one the
  // customer typed in the online contract of the scheda created from that order (its note carries the order id).
  const missing = rows.filter(order => order.formData && !formatResidence(order.formData as RequestData));
  const schede = missing.length
    ? await db.select().from(domClients).where(or(...missing.map(order => like(domClients.note, `%${order.publicId}%`))))
    : [];
  const contracts = new Map<string, ContractResidence>();
  for (const order of missing) {
    const scheda = schede.find(c => c.note?.includes(order.publicId));
    if (scheda) contracts.set(order.publicId, (await loadContractDraft(scheda)).data);
  }

  return (
    <GestioneShell role={user.role} active="ordini" username={user.username}>
      <h1 className="gestione-h1" style={{ marginBottom: 8 }}>Ordini Online</h1>
      <p style={{ fontSize: 12, color: "#666", marginTop: -4, marginBottom: 20 }}>
        Ultimi 50 ordini di attivazione online (sede legale / domiciliazione postale). &quot;Reinvia conferma&quot; è idempotente:
        se l&apos;email al cliente o all&apos;amministrazione è già stata inviata non viene rispedita — invia solo quella
        mancante, il caso tipico di un pagamento confermato dal provider prima che il cliente tornasse sul sito.
      </p>

      <form style={{ marginBottom: 16 }}>
        <input type="search" name="q" defaultValue={q ?? ""} placeholder="Cerca per email cliente…" className="gestione-field" style={{ maxWidth: 340, display: "inline-block" }} />
        <button type="submit" className="gestione-btn gestione-btn-outline" style={{ marginLeft: 8 }}>Cerca</button>
      </form>

      <div style={{ overflowX: "auto" }}>
        <table className="gestione-table ordini-table">
          <thead>
            <tr>
              <th>Pratica</th><th>Società</th><th>Cliente</th><th>Email</th><th>Servizio</th><th>Importo</th><th>Pagamento</th><th>Stato</th>
              <th>Email cliente</th><th>Email admin</th><th>Creato il</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(order => {
              const data = order.formData as RequestData | null;
              const ref = data?.representativeTaxCode ? shortOrderRef(data.representativeTaxCode, order.createdAt, order.service as "legal_unit" | "postal") : order.publicId.slice(0, 8);
              const company = orderCompany(data);
              const buyer = buyerCard(data, contracts.get(order.publicId));
              return (
                <tr key={order.publicId}>
                  <td>{ref}</td>
                  <td className="ordini-company ordini-wrap">{company.name || "—"}{company.toBeIncorporated && <span className="ordini-new-company">da costituire</span>}</td>
                  <td>{buyer ? <BuyerCard buyer={buyer} /> : "—"}</td>
                  <td className="ordini-wrap">{order.email}</td>
                  <td>{order.service === "postal" ? "Postale" : "Sede legale"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{formatEur(order.amountCents, "it")}</td>
                  <td>{order.paymentMethod || "—"}</td>
                  <td>{STATUS_LABELS[order.status] || order.status}</td>
                  <td>{order.requestEmailSentAt ? new Date(order.requestEmailSentAt).toLocaleString("it-IT") : "non inviata"}</td>
                  <td>{order.adminEmailSentAt ? new Date(order.adminEmailSentAt).toLocaleString("it-IT") : "non inviata"}</td>
                  <td>{new Date(order.createdAt).toLocaleString("it-IT")}</td>
                  <td>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {RESENDABLE.has(order.status) && (
                        <FeedbackForm action={resendConfirmationAction} successText="Conferma reinviata">
                          <input type="hidden" name="orderId" value={order.publicId} />
                          <button type="submit" className="gestione-btn gestione-btn-blue">Reinvia conferma</button>
                        </FeedbackForm>
                      )}
                      <DeleteIconButton id={order.publicId} field="orderId" action={deleteOrderAction} successText="Ordine eliminato" label={`ordine ${ref}`}
                        warning={order.status === "paid" || order.status === "signed" ? "ATTENZIONE: l'ordine risulta pagato/firmato. L'eliminazione cancella anche i dati della richiesta e non si può annullare." : "L'operazione non si può annullare."} />
                    </div>
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={12} style={{ textAlign: "center", color: "#666" }}>Nessun ordine trovato.</td></tr>}
          </tbody>
        </table>
      </div>
    </GestioneShell>
  );
}
