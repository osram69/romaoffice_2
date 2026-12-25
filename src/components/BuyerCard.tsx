"use client";
import { useState } from "react";
import type { BuyerCardData } from "@/lib/residence";

/** The buyer's name in "Ordini Online": a click opens the data needed to invoice them. */
export function BuyerCard({ buyer }: { buyer: BuyerCardData }) {
  const [open, setOpen] = useState(false);
  const rows: [string, string][] = [
    ...(buyer.firstName || buyer.lastName
      ? [["Nome", buyer.firstName], ["Cognome", buyer.lastName]] as [string, string][]
      : [["Nome e cognome", buyer.fullName]] as [string, string][]),
    ["Codice fiscale", buyer.taxCode],
    ["Residenza", buyer.residence ? `${buyer.residence}${buyer.residenceFromContract ? " — dal contratto compilato dal cliente" : ""}` : "non indicata"],
    ["Email", buyer.email],
    ["Cellulare", buyer.phone],
  ];
  return (
    <>
      <button type="button" className="ordini-buyer" onClick={() => setOpen(true)}>{buyer.fullName}</button>
      {open && (
        <div className="gestione-modal-overlay" onClick={() => setOpen(false)}>
          <div className="gestione-modal-box ordini-buyer-box" role="dialog" aria-modal="true" aria-label={`Dati di ${buyer.fullName}`} onClick={e => e.stopPropagation()}>
            <div className="gestione-modal-header">
              <h2>{buyer.fullName}</h2>
              <button type="button" className="gestione-modal-close" aria-label="Chiudi" onClick={() => setOpen(false)}>×</button>
            </div>
            <div className="gestione-modal-body">
              <dl className="ordini-buyer-data">
                {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
              </dl>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
