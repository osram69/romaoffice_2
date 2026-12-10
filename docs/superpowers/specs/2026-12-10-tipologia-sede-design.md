# Tipologia di sede: sede legale, unità locale, sede secondaria (design)

Data: 10/12/2026. Stato: **approvato dall'utente il 10/12/2026**. Contratti fuori ambito (fase successiva).

## Intento
Chi chiede la domiciliazione «sede legale / unità locale» deve poter dichiarare cosa vuole davvero: una **sede legale**, una
**unità locale** o una **sede secondaria**. Per l'unità locale, che presuppone un'attività reale sul posto, si aggiungono in
automatico 5 ore di ufficio temporaneo (25 € + IVA/ora) per giustificarne l'uso. L'assistente del sito deve saper distinguere le tre.

## Obiettivi
- Menu «Tipologia» nel modulo di richiesta online (senza pagamento) e nell'acquisto online.
- Unità locale: riga «Affitto ufficio temporaneo attrezzato × 5 ore» nel totale (prezzo letto dal catalogo, voce `legal_office_hours`).
- Avvisi chiari, anche nel testo di condizioni che il cliente accetta: (a) il centro uffici non risponde dell'eventuale
  indisponibilità delle sale; (b) l'importo delle ore non è rimborsabile a fine contratto se non usufruito; (c) avviso con questo testo esatto (voluto dall'utente): «Attenzione: la nostra sede non può essere indicata
  all'INPS come luogo di lavoro stabile di dipendenti o collaboratori.» (EN da tradurre in modo equivalente).
- La tipologia compare in email, PDF della richiesta e causale del bonifico (le schede ordine in area gestione `*-x9k2m7` non si toccano in questa fase).
- Assistente: descrive le tre tipologie, la regola delle 5 ore e l'avviso sui dipendenti, senza consulenza legale.

## Non obiettivi
- Nessun contratto nuovo o modificato (fase successiva). Nessuna modifica al servizio postale.
- Nessun prezzo o durata diversi per tipologia. Nessun campo in più per la sede secondaria (rappresentante stabile: se ne riparla con i contratti).
- Nessuna modifica alla pagina di autorizzazione all'uso dell'indirizzo: resta solo per la sede legale finché non ci sono i contratti.

## Anti-obiettivi
- Promettere che la Camera di Commercio accetti l'indirizzo come unità locale o sede secondaria.
- Che il cliente possa togliere le 5 ore dall'unità locale, o che un prezzo scritto a mano nei testi diventi diverso dal catalogo.

## Vincoli
- Non si toccano le aree `*-x9k2m7` né i flussi OTP/pagamento oltre al necessario (il prezzo resta ricalcolato dal server).
- Nessuna colonna nuova: la tipologia sta nei dati d'ordine già esistenti (`form_data`/`quote_data`); nessun SQL su Supabase.
- Unità locale e sede secondaria solo per società già costituite (devono avere una sede legale altrove); il menu non compare per il servizio postale.
- Le 5 ore non sono scontate (sconti e codici si applicano solo al servizio, come per gli altri extra) e valgono una tantum per contratto.

## Approcci considerati
1. **Campo «tipologia» sul servizio esistente (scelto):** un solo prodotto e un solo listino; la tipologia aggiunge l'extra e i testi. Nessuna migrazione.
2. Tre prodotti nel catalogo: prezzi e durate sono uguali, triplicherebbe listino, Tariffe e Offerte e test senza benefici. Scartato.
3. Solo un testo libero nelle note: non cambia il totale né le condizioni accettate. Scartato.

## Scelte già prese (dall'utente)
- Tre voci nel menu; 5 ore a 25 € + IVA per l'unità locale; avviso su sale non disponibili e importo non rimborsabile;
  avviso sull'impossibilità di registrare dipendenti; contratti dopo.

## Mie scelte (da confermare)
- Avviso sui dipendenti mostrato per unità locale e sede secondaria; nell'assistente vale per tutte e tre.
- Sede secondaria: solo etichetta e avviso «serve un rappresentante stabile, l'iscrizione al Registro imprese è a carico del cliente».
- L'estensione dello schema di richiesta accetta `addressType` (predefinito sede legale: ordini e link esistenti restano validi).

## Da fare in costruzione
- `request.ts` e `manual-request.ts`: campo `addressType`; regole (solo società esistente per UL/secondaria; ore automatiche solo per UL).
- `pricing.ts`: riga automatica delle ore (quantità 5) nel preventivo; `offer-terms.ts`: testo condizioni per tipologia (cambia l'hash dei termini).
- `ActivationFlow.tsx`, `ManualRequestForm.tsx`: menu, avvisi, riga nel riepilogo.
- Email, PDF, causale, schede ordine; `concierge-knowledge.ts`; test unitari e Playwright.
