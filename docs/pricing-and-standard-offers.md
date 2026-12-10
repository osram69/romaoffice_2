# Tariffe: due servizi, quattro modi per attivarli

## Comportamento richiesto

1. **Domiciliazione Sede Legale / Unità Locale**: tabella 3, 6, 12, 24, 36, 48 mesi; pulsanti **Attiva subito**, **Compila il modulo online**, **Ricevi offerta standard** e **Scarica il modulo**.
2. **Domiciliazione Postale / Commerciale**, immediatamente sotto: tabella 6 e 12 mesi; stessi quattro pulsanti (con etichetta **Richiedi preventivo standard** al posto di "Ricevi offerta standard").
3. Altri servizi: solo Uffici arredati, Sale corsi e riunioni, Segreteria virtuale.

Tutto è disponibile anche in inglese. I collegamenti di attivazione usano `/attiva.html?service=legal_unit` e `/attiva.html?service=postal` (oppure `/en/activate.html`). Il selettore IT/EN conserva il servizio.

## Quattro percorsi di attivazione per offerta

Ogni scheda tariffa (`PricingOffer` in `src/components/PricingOffers.tsx`) espone quattro CTA indipendenti, sul modello di siti concorrenti come businesscenterroma.it:

1. **Attiva subito** → flusso completo online descritto nel README (`ActivationFlow.tsx`): dati, OTP SMS, pagamento Stripe/PayPal/SumUp/bonifico. Nessuna modifica in questa iterazione.
2. **Compila il modulo online** (`ManualRequestModal.tsx`, endpoint `POST /api/manual-request`) → form leggero (denominazione, P.IVA, Codice Fiscale, rappresentante, email, durata/tariffa scelta dal catalogo, note facoltative, consenso). Nessun OTP, nessun pagamento: invia una sola email al cliente con copia nascosta (bcc) all'amministrazione, che poi prepara manualmente contratto e fattura. Nessun record viene salvato su database: la richiesta esiste solo come email, protetta da rate limiting IP/email (stesso meccanismo di `standard-offer`).
3. **Ricevi offerta standard / Richiedi preventivo standard** (`StandardOfferModal.tsx`, invariato) → invia via email listino, condizioni e il modulo PDF originale in allegato.
4. **Scarica il modulo** → link di download diretto verso `public/Modulo_Richiesta_Domiciliazione_ns.pdf` (sede legale / unità locale) oppure `public/Modulo_Richiesta_DomiciliazionePostale.pdf` (postale), secondo il servizio — vedi `src/lib/request-module.ts`; se il file postale manca, il pulsante "Scarica il modulo" non compare e l'invio dell'offerta postale risponde con l'errore "attachment" (stesso file usato come allegato dal percorso 3), da stampare/compilare/firmare e inviare via email a `info@romaofficesharing.it`. **Il file non è presente in `public/` in questo repository** (stesso limite di asset già segnalato più sotto): il bottone genererà un 404 finché il PDF autentico non viene caricato in quel percorso.

## Prezzi solo dal database

- `service_catalog`: IVA (basis point: 2200 = 22%), sconti, scadenza delle offerte e revisione delle condizioni.
- `service_prices`: servizio, durata, prezzo di listino, prezzo in offerta, idoneità allo sconto nuova attivazione.
- `service_addons`: prezzi dei servizi opzionali, canone mensile, eventuale canone annuo, quantità massima.
- `scripts/seed-catalog.ts`: inizializzazione idempotente. Usa `onConflictDoNothing`, quindi NON sovrascrive prezzi modificati successivamente.

Eseguire dopo il bootstrap dell'ambiente:

```bash
npx drizzle-kit push
npx tsx scripts/seed-catalog.ts
```

Valori postali iniziali: 6 mesi 300,00 € / offerta 280,00 €; 12 mesi 540,00 € / offerta 500,00 €. IVA 22% esclusa. Il servizio postale non prevede né lo sconto domiciliazioni aggiuntive né lo sconto nuove attivazioni — esclusione fissa in `quote()` (`src/lib/pricing.ts`), non legata ai due interruttori sotto, che riguardano solo la sede legale — e nessuna scadenza promozionale inventata. Le offerte della sede legale hanno una scadenza (`service_catalog.offer_valid_until`), modificabile in qualsiasi momento in **Tariffe e Offerte** (`/gestione-tariffe-x9k2m7`) senza toccare il codice — non riportarla qui come valore fisso, perché va sempre disallineata rispetto a quella davvero configurata.

Lo sconto domiciliazioni aggiuntive e lo sconto nuove attivazioni della sede legale si possono disattivare singolarmente in **Configurazione Web** (`service_catalog.additional_discount_enabled` / `new_activation_discount_enabled`): quando spenti, ogni traccia sparisce — calcolo prezzi, sito, PDF del preventivo, email di richiesta manuale e di offerta standard.

Il sito legge le tabelle ad ogni richiesta delle pagine interessate, senza listini numerici di fallback nel frontend. Non serve ricompilare per modificare i prezzi. Il server controlla la versione dell'intero catalogo/condizioni e rifiuta preventivi d'acquisto non più aggiornati. Gli importi accettati sono salvati in `orders.quote_data`: PDF, email e provider di pagamento usano lo stesso snapshot.

## Tipologia di sede (solo sede legale / unità locale)

Nel modulo di richiesta e nell'acquisto online, se la società è già costituita, un menu permette di scegliere **Sede legale** (predefinita), **Unità locale** o **Sede secondaria**. Non esiste per il servizio postale. Il valore (`addressType`) è salvato in `form_data`/`quote_data` dell'ordine: nessuna colonna, nessun SQL. Gli ordini precedenti non hanno il valore e valgono come sede legale.

- Durata e tariffe sono identiche per le tre tipologie.
- **Unità locale**: si aggiungono in automatico 5 ore di utilizzo ufficio (voce di catalogo `legal_office_hours`, prezzo letto dal database, oggi 25 € + IVA/ora), una tantum, non scontate e non rimovibili, con IVA. Il canone di rinnovo non cambia.
- Condizioni accettate (testo dell'offerta, PDF, email): il centro uffici non risponde dell'indisponibilità delle sale e l'importo delle ore non è rimborsabile se non usate.
- **Sede secondaria**: avviso che l'iscrizione al Registro imprese e il rappresentante stabile sono a cura del cliente.
- In tutti i testi dell'unità locale e della sede secondaria: la sede non può essere indicata all'INPS come luogo di lavoro stabile di dipendenti o collaboratori.
- La pagina di autorizzazione all'uso dell'indirizzo (allegata al PDF) è prevista solo per la sede legale; i contratti per unità locale e sede secondaria sono ancora da definire.
- L'assistente virtuale spiega le tre tipologie (testo in `src/lib/concierge-knowledge.ts`) senza promettere accettazione da Camera di Commercio o INPS.
- Le schede ordine dell'area admin non mostrano ancora la tipologia (visibile nelle email, nel PDF e nella causale del bonifico).

## Popup offerta standard

`POST /api/standard-offer` riceve titolo (Mr/Ms), nome, cognome, email, servizio, lingua, consenso e ID univoco della richiesta. Include honeypot, rate limiting, validazione lato server, escape HTML e prevenzione degli invii doppi.

L'email contiene il listino attuale e le condizioni del servizio, con copia nascosta all'amministrazione. Il messaggio di successo appare solo quando SMTP accetta il destinatario. Non viene effettuato alcun acquisto.

### Allegato originale: requisito non sostituibile

Il server legge esclusivamente:

`public/Modulo_Richiesta_Domiciliazione_ns.pdf`

Il buffer è allegato **as is**, con il nome originale, senza PDF-lib, timbri, campi compilati, traduzioni o ricostruzioni. Lo SHA-256 dell'allegato viene registrato in `standard_offer_requests.attachment_hash` per consentire la verifica. Il medesimo modulo richiesto è usato per entrambe le offerte, non essendo stato fornito un secondo file postale.

**Stato degli asset nel progetto ricevuto:** questo PDF non era presente in `public` e i tentativi di recuperarlo dal sito originale hanno restituito HTTP 403. Non è stato fabbricato un modulo sostitutivo. Collocare il documento autentico in quel percorso durante la pubblicazione. In sua assenza il popup comunica un errore e non dichiara l'offerta inviata.

Configurare `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` e `ADMIN_EMAIL` tramite hPanel/ambiente server. Nel sandbox corrente SMTP non è configurato. Nessun invio email reale è stato dichiarato o simulato nel codice di produzione.

## Acquisto postale

- Modulo dati, durata limitata a 6 o 12 mesi, decorrenza e cellulare internazionale.
- Condizioni integrali in una finestra accessibile, scorrimento fino al termine, checkbox di lettura/accettazione e conferma. La UI agevola la lettura; non può dimostrare che il testo sia stato cognitivamente letto. Il server registra dichiarazione, versione, testo e data dell'accettazione.
- Rifiuto lato server senza consenso o senza accettazione delle condizioni postali aggiornate.
- SMS legato alla pratica e al cellulare registrato. Richieste protette da cookie HttpOnly/SameSite=Lax (necessario per il ritorno dai provider), codice monouso di 10 minuti, limiti su tentativi e reinvii. Nessun codice fisso o accesso fittizio quando il provider SMS manca.
- Pagamento con Stripe, PayPal, SumUp, bonifico o, per il postale, contanti/Bancomat/carta in sede. Nessun deposito cauzionale. Un bonifico scelto non viene marcato come pagato automaticamente.
- La conferma genera il riepilogo PDF personalizzato e l'Allegato 1 con extra e condizioni accettate. **Questo è il PDF della procedura di acquisto; è separato dal PDF originale allegato all'offerta standard.**

Extra acquistabili in anticipo: segreteria virtuale 40 €/mese + 50 €/anno per il numero VoIP; archivio 6 €/mese/faldone (massimo 5); fax personale 15 €/mese. Il canone annuo VoIP è interamente dovuto anche su 6 mesi. Gli altri servizi sono presentati con le tariffe fornite ma restano a consumo: non sono addebitati preventivamente senza richiesta/quantità effettiva. Spedizione e costo della raccomandata restano esclusi. Gli sconti di domiciliazione si applicano al servizio base, non agli extra.

Gli importi degli extra sono presi dalle tabelle anche nel testo delle condizioni: una variazione nel database cambia la versione da accettare. L'accettazione online sostituisce la restituzione per email del modulo; l'effettiva attivazione resta soggetta a verifica e contratto.

## Logo e footer

L'header desktop e il menu mobile richiamano `/LogoFull_trasp.svg` come immagine, senza testo HTML sostitutivo. Il footer contiene solo `ROMA` (`#7f7f7f`) e `OFFICESHARING` (`#f97300`) affiancati, senza icone.

**Limite asset:** l'SVG originale citato non era presente nel progetto. Per evitare un'immagine rotta è stato creato un contenitore SVG trasparente che incorpora il logo PNG già disponibile, senza testo vettoriale ricostruito. Non è spacciato per l'SVG sorgente originale. Sostituire `public/LogoFull_trasp.svg` con l'asset autentico per usare esattamente quel file; non occorrono modifiche al codice.

## Verifiche prima della pubblicazione

- Inserire il vero SVG e il modulo PDF originale; confrontare hash PDF locale e allegato ricevuto.
- Configurare SMTP e Twilio; provare un invio e un SMS reali con destinatari autorizzati.
- Modificare temporaneamente un prezzo nel database di staging e verificare aggiornamento della tabella e blocco di una richiesta con versione precedente.
- Provare entrambe le durate postali e la somma degli extra/IVA (nessuno sconto aggiuntivo o nuova attivazione previsto per il postale, vedi sopra).
- Verificare che senza accettazione postale o senza OTP gli endpoint di pagamento restituiscano errore.
- Verificare i ritorni da PayPal/Stripe/SumUp con servizio postale e importo/valuta corretti.
- Verificare bonifico e pagamento in sede come **in attesa**, non pagati.
