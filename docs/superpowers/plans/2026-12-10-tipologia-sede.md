# Tipologia di sede (sede legale / unità locale / sede secondaria) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il cliente sceglie la tipologia di sede nel modulo di richiesta e nell'acquisto online; per l'unità locale entrano nel totale 5 ore di ufficio (25 € + IVA/ora) con gli avvisi richiesti; l'assistente del sito distingue le tre tipologie.

**Architecture:** Un campo `addressType` (default `registered_office`) sul servizio esistente `legal_unit`, salvato in `orders.form_data`/`quote_data` (nessuna colonna nuova, nessun SQL). Un modulo puro `src/lib/address-type.ts` contiene tipi, etichette e avvisi (IT/EN) usati da prezzi, condizioni, schemi, email, PDF, UI e assistente. Il prezzo delle ore viene dal catalogo (voce `legal_office_hours`), mai scritto a mano.

**Tech Stack:** Next.js 16 / React 19, Zod, Drizzle (solo lettura qui), node:test via `npx tsx --test`, Playwright (Chrome installato, config temporanea come in memoria `local-testing-setup`).

**Spec:** `docs/superpowers/specs/2026-12-10-tipologia-sede-design.md`

## Global Constraints

- Valori `addressType`: `"registered_office"` (default), `"local_unit"`, `"secondary_office"`. Un ordine o un link senza campo = sede legale: stesso totale e stesso testo condizioni di oggi.
- Ore: `LOCAL_UNIT_HOURS = 5`, voce catalogo `legal_office_hours` (oggi 2500 cent/ora, billing `per_hour`), una tantum per contratto, **non scontate** (sconti nuove attivazioni/aggiuntiva/online/codice non le toccano), IVA applicata, `renewalBaseCents` invariato, non rimovibili dal cliente.
- Avviso INPS, testo esatto IT: «Attenzione: la nostra sede non può essere indicata all’INPS come luogo di lavoro stabile di dipendenti o collaboratori.» (EN: «Warning: our address cannot be given to INPS (the Italian social security institute) as the stable workplace of employees or collaborators.»).
- Avviso ore (IT): il centro uffici non è responsabile dell’eventuale indisponibilità delle sale da affittare; l’importo delle ore non è rimborsabile a fine contratto se non si è usufruito delle ore previste.
- Unità locale e sede secondaria solo con società già costituita e solo per `legal_unit`; il servizio postale resta invariato.
- Non toccare le aree `*-x9k2m7` (la tipologia si vede nelle email e nel PDF), OTP, pagamenti, `drizzle/`, `.env*`. Nessuna pagina di autorizzazione all'uso dell'indirizzo per unità locale e sede secondaria (resta solo per la sede legale). Nessun testo di contratto.
- Nessun commit né push senza conferma esplicita dell'utente: questo piano non ha passi di commit.
- Comandi test: `DATABASE_URL=postgres://x:x@127.0.0.1:1/x npx tsx --test tests/<file>.test.ts`; typecheck `npx tsc --noEmit`.

## Review Focus

- Richiesta vecchia (senza `addressType`): totale e `termsText` identici a prima. → Task 2, 3.
- `addressType` falsificato: `local_unit` con `companyExists=false`, o con `service="postal"` → rifiutato. → Task 3, 4.
- Sconti e codice sconto non riducono le ore; l'IVA le include. → Task 1.
- Cambiare tipologia o togliere «società già costituita» nel modulo riporta a sede legale e toglie le ore dal riepilogo. → Task 6.
- Ordine unità locale: il totale ricalcolato in `readyOrder` (stesso `quote(..., ...data)`) coincide con `amountCents` salvato. → Task 3.
- Parità IT/EN degli avvisi. → Task 1.

---

### Task 1: Modulo `address-type` e prezzo delle ore

**Files:**
- Create: `src/lib/address-type.ts`, `tests/address-type.test.ts`
- Modify: `src/lib/pricing.ts` (tipo `Quote`, `quote()`, `shortServiceLabel`, `bankTransfer`)

**Interfaces:**
- Produces (`address-type.ts`): `ADDRESS_TYPES`, `type AddressType`, `DEFAULT_ADDRESS_TYPE`, `LOCAL_UNIT_HOURS`, `OFFICE_HOURS_ADDON = "legal_office_hours"`, `addressTypeLabel(type: AddressType, lang: Lang): string` («Sede legale»/«Unità locale»/«Sede secondaria»; «Registered office»/«Local unit»/«Secondary office»), `addressTypeNotices(type: AddressType, lang: Lang, hourPrice: string): string[]` (vuoto per `registered_office`; `local_unit`: avviso ore con `hourPrice` + «+ IVA/ora» e `LOCAL_UNIT_HOURS`, avviso non responsabilità/non rimborsabile, INPS; `secondary_office`: «serve un rappresentante stabile e l’iscrizione al Registro delle imprese, a cura e a carico del cliente», INPS). `import type { Lang }` da `./pricing`.
- Produces (`pricing.ts`): `quote(product, input & { addressType?: AddressType | string })` e `Quote.addressType: AddressType`; `shortServiceLabel(service, lang, addressType?)` (per `legal_unit` con tipologia non sede legale: «Domiciliazione Unità Locale» / «Domiciliazione Sede Secondaria», EN «Local Unit Address» / «Secondary Office Address»); `bankTransfer(lang, service?, companyName?, orderRef?, addressType?)` passa il tipo a `shortServiceLabel`.

- [ ] **Step 1: Test** in `tests/address-type.test.ts` (fixture `product` come in `tests/renewal-price.test.ts` ma con `addons: [{ code: "legal_office_hours", titleIt: "Affitto ufficio temporaneo attrezzato", titleEn: "Temporary equipped office rental", priceCents: 2500, annualCents: 0, billing: "per_hour", maxQuantity: 1, selectable: false }]`): (a) `quote(product,{months:12})` e `{months:12,addressType:"registered_office"}` danno gli stessi `totalCents`, `addonLines` vuoto; (b) `addressType:"local_unit"`: una riga `{code:"legal_office_hours", quantity:5, totalCents:12500}`, `netCents = serviceNetCents + 12500`, `vatCents = round(netCents*0.22)`, `renewalBaseCents` uguale a sede legale; (c) con `newActivation, additionalDomiciliation, onlineActivation` e un `discountCode` 10% le righe ore restano 12500 e solo `serviceNetCents` cala; (d) `secondary_office` = sede legale (nessuna riga); (e) `local_unit` con catalogo senza la voce → `null`; (f) per `code:"postal"` `local_unit` è ignorato; (g) `addressTypeNotices("local_unit","it","25€")` contiene la frase INPS esatta e «5 ore», e IT/EN hanno lo stesso numero di avvisi per ogni tipo; (h) `shortServiceLabel("legal_unit","it","local_unit")` = «Domiciliazione Unità Locale», senza terzo argomento = «Domiciliazione Sede Legale».
- [ ] **Step 2:** Eseguire il test: deve fallire (modulo mancante).
- [ ] **Step 3:** Creare `address-type.ts`; in `quote()` aggiungere, dopo le righe addon scelte dal cliente, la riga automatica solo se `product.code === "legal_unit" && input.addressType === "local_unit"` (voce cercata per codice senza il filtro `selectable`; se manca → `return null`). Per `billing === "per_hour"` il totale riga è `quantity * priceCents` (le altre fatturazioni restano come ora). Aggiungere `addressType` al risultato.
- [ ] **Step 4:** Eseguire il test e `tests/renewal-price.test.ts tests/discount-code.test.ts tests/bank-transfer-reason.test.ts`: tutti verdi.

### Task 2: Testo delle condizioni per tipologia

**Files:** Modify `src/lib/offer-terms.ts`; Test `tests/address-type.test.ts`

**Interfaces:**
- Consumes: `addressTypeNotices`, `AddressType`, `OFFICE_HOURS_ADDON` (Task 1).
- Produces: `offerTerms(product, lang, addressType?: AddressType)` e `termsText(product, lang, addressType?: AddressType)`: per `legal_unit` con `local_unit`/`secondary_office` gli avvisi di `addressTypeNotices(...)` entrano come paragrafi prima del paragrafo «Prezzi IVA esclusa…»; il prezzo ora viene da `price("legal_office_hours")` formattato come `amount(...)` già usato nel file.

- [ ] **Step 1: Test:** `termsText(product,"it")` con e senza terzo argomento `"registered_office"` è identico a prima (copiare in costante il valore attuale ottenuto prima della modifica); con `"local_unit"` contiene «5 ore», «non è rimborsabile» e la frase INPS; con `"secondary_office"` contiene «rappresentante stabile» e INPS e non contiene «5 ore»; per `postal` il terzo argomento non cambia il testo.
- [ ] **Step 2:** Test rosso. **Step 3:** Implementare; il parametro è facoltativo e passa da `termsText` a `offerTerms`. **Step 4:** Test verde; `npx tsc --noEmit` pulito. Nota: `catalog.ts` continua a chiamare `termsText(offer, lang)` senza tipologia (l'hash `version` non cambia).

### Task 3: Schema e API dell'acquisto online

**Files:** Modify `src/lib/request.ts`, `src/app/api/domiciliation-request/route.ts`; Test `tests/address-type.test.ts`

**Interfaces:**
- Consumes: `ADDRESS_TYPES`, `DEFAULT_ADDRESS_TYPE` (Task 1); `termsText(..., addressType)` (Task 2).
- Produces: `requestSchema` accetta `addressType` (enum, default `registered_office`); `superRefine`: se `service === "postal"` e il tipo non è `registered_office` → issue `address-type-invalid` su `addressType`; se il tipo non è `registered_office` e `companyExists === false` → issue `address-type-needs-existing-company`. `RequestData` include `addressType`. La route salva `termsText: termsText(product, data.lang, data.addressType)`; il resto è già coperto perché `quote(product, { ...data, ... })` (route e `readyOrder` in `order-access.ts`) riceve `addressType` dallo spread.

- [ ] **Step 1: Test** (parse diretto di `requestSchema` con un payload valido costruito da un helper nel test): senza campo → `data.addressType === "registered_office"`; `local_unit` + `companyExists:true` valido; `local_unit` + `companyExists:false` → fallisce con `address-type-needs-existing-company`; `service:"postal"` + `local_unit` → `address-type-invalid`; valore sconosciuto → fallisce. Coerenza ordine: `quote(product,{...parsed, onlineActivation:true, discountCode:null})` eseguito due volte (creazione e `readyOrder`) dà lo stesso `totalCents` per `local_unit`.
- [ ] **Step 2:** Test rosso. **Step 3:** Implementare schema e route. **Step 4:** Test verde, `tests/commerce-api.test.ts` e `tests/manual-request.test.ts` ancora verdi.

### Task 4: Modulo di richiesta senza pagamento (server)

**Files:** Modify `src/lib/manual-request.ts`; Test `tests/manual-request.test.ts`

**Interfaces:**
- Consumes: `ADDRESS_TYPES`, `addressTypeLabel`, `addressTypeNotices`, `LOCAL_UNIT_HOURS`, `OFFICE_HOURS_ADDON` (Task 1).
- Produces: `manualRequestSchema` con `addressType` (stesse due regole del Task 3, stessi messaggi); `buildManualRequestEmail` aggiunge la riga «Tipologia» / «Type» e, per `local_unit`, la riga «Ore ufficio incluse» con `5 × <prezzo da catalogo> + IVA` e per i tipi diversi da sede legale gli avvisi di `addressTypeNotices` in coda alle righe. La riga «Contratto» (`rate`) resta calcolata senza ore. Se `product.addons` non ha la voce ore, la riga ore mostra solo «5 ore» senza cifra.

- [ ] **Step 1: Test** in `tests/manual-request.test.ts` (seguire i test esistenti): payload `local_unit` con società esistente → email con «Unità locale», «5 ore» e frase INPS; `secondary_office` → «rappresentante stabile» e INPS ma non «5 ore»; senza campo → email invariata (nessuna riga «Tipologia» aggiuntiva oltre a «Sede legale»: assert che contenga «Tipologia: Sede legale»); `local_unit` con `companyExists:false` → schema errore.
- [ ] **Step 2:** rosso. **Step 3:** implementare. **Step 4:** verde.

### Task 5: PDF, email di conferma, causale, descrizione pagamento

**Files:** Modify `src/lib/pdf.ts` (sezione 3, titolo, condizioni, autorizzazione), `src/lib/order-confirmation.ts`, `src/lib/order-email.ts` (riga «Tipologia» in email cliente e admin), `src/lib/order-checkout.ts` (descrizione e `bankTransfer`), `src/components/OfferTerms.tsx` (etichetta); Test `tests/order-email.test.ts`, `tests/authorization-page.test.ts` o nuovo `tests/address-type-documents.test.ts`

**Interfaces:**
- Consumes: `shortServiceLabel(service, lang, addressType?)`, `bankTransfer(..., addressType?)`, `termsText(..., addressType)`, `addressTypeLabel`.
- Produces: il PDF stampa `Tipologia: <etichetta>` nella sezione 3, usa `termsText(product, lang, data.addressType)`, e aggiunge `appendAuthorizationPage` **solo** se `data.addressType === "registered_office"` (oltre al controllo non-postale già presente); l'email d'ordine mostra «Tipologia» (la riga ore compare già tramite `addonLines`); la causale del bonifico e la descrizione di pagamento usano l'etichetta della tipologia.

- [ ] **Step 1: Test:** `buildRequestPdf` con `local_unit` produce un PDF con una pagina in meno della stessa richiesta come sede legale (nessuna pagina di autorizzazione) e testo non vuoto; `bankTransfer("it","legal_unit","Esempio S.r.l.","RIF","local_unit").reason` inizia con «Domiciliazione Unità Locale - Esempio S.r.l.»; `order-email` con tipologia mostra la riga «Tipologia: Unità locale».
- [ ] **Step 2:** rosso. **Step 3:** implementare (`OfferTermsBody/Consent` ricevono `addressType` nel Task 6; qui solo l'etichetta del titolo). **Step 4:** verde + `npx tsc --noEmit`.

### Task 6: Interfaccia (acquisto online e modulo di richiesta)

**Files:** Create `src/components/AddressTypeField.tsx`; Modify `src/components/ActivationFlow.tsx`, `src/components/ManualRequestForm.tsx`, `src/components/OfferTerms.tsx`; Test `tests/commerce.spec.ts` (Playwright, Chrome installato, server con `DATABASE_URL` finto come in memoria)

**Interfaces:**
- Consumes: tutto il Task 1–2.
- Produces: `AddressTypeField({ lang, value, onChange, hourPrice }: { lang: Lang; value: AddressType; onChange: (v: AddressType) => void; hourPrice: string })`: `<select name="addressType">` con le tre voci (`addressTypeLabel`) e sotto gli avvisi di `addressTypeNotices` in un riquadro `role="note"`. `OfferTermsBody/OfferTermsConsent` accettano `addressType?: AddressType` e lo passano a `offerTerms`.

- [ ] **Step 1: Test Playwright** (usare le intercettazioni di `/api/...` già presenti in `commerce.spec.ts` per catalogo con la voce `legal_office_hours`): nella pagina di attivazione sede legale il menu compare solo dopo aver spuntato «L'azienda è già costituita»; scegliendo «Unità locale» compaiono gli avvisi (frase INPS) e nel riepilogo la riga «Affitto ufficio temporaneo attrezzato × 5» e il totale sale di 125 € + IVA; tornando a «Sede legale» la riga sparisce; togliendo la spunta «già costituita» il menu sparisce e il valore torna a sede legale; il corpo inviato a `/api/domiciliation-request` contiene `addressType:"local_unit"`. Stesso controllo (senza prezzo) nel modulo `/richiesta-domiciliazione.html?service=legal_unit`, che invia `addressType` nel POST; per `?service=postal` il menu non esiste.
- [ ] **Step 2:** rosso. **Step 3:** `ActivationFlow`: stato `addressType` in `form` (default `registered_office`), azzerato quando `companyExists` torna `false` o il servizio è postale; `quote(product, { ..., addressType })` lato client; il menu solo se `!postal && form.companyExists`; passare `addressType` a `OfferTermsConsent`. `ManualRequestForm`: stato `addressType` con le stesse regole (azzerato in `setCompanyExists(false)`), `AddressTypeField` dentro il blocco dei dati società; `hourPrice` dal catalogo del prodotto (`formatEur(addon.priceCents, lang)`; se la voce manca, stringa vuota e la frase ore si scrive senza cifra). **Step 4:** Playwright verde (`commerce.spec.ts` e `concierge.spec.ts`), controllo visivo desktop e mobile nel browser.

### Task 7: Assistente del sito e documentazione

**Files:** Modify `src/lib/concierge-knowledge.ts`; Test `tests/concierge-api.test.ts`; Modify `docs/pricing-and-standard-offers.md`

**Interfaces:**
- Consumes: `LOCAL_UNIT_HOURS`, `OFFICE_HOURS_ADDON`, `addressTypeNotices`; catalogo letto in `getLiveFacts()`.
- Produces: in `ACTIVATION` (conoscenza fissa, senza cifre) un paragrafo «Tipologie di sede»: sede legale = unica sede dell'atto costitutivo; unità locale = luogo dove l'impresa svolge attività operativa o amministrativa, comunicata al Registro imprese/REA con modulo UL (di norma entro 30 giorni dall'apertura), senza rappresentante stabile; sede secondaria = con rappresentante stabile, iscritta al Registro imprese; nel modulo online si sceglie la tipologia (solo con società già costituita). In `getLiveFacts()` una riga con le 5 ore e il prezzo letto da `legal_office_hours` (se manca, nessuna riga) più le tre avvertenze di `addressTypeNotices("local_unit","it",...)`. In `INSTRUCTIONS`/LIMITI: non promettere che Camera di Commercio o INPS accettino l'indirizzo per una tipologia; rimandare a commercialista o Camera di Commercio.

- [ ] **Step 1: Test** in `tests/concierge-api.test.ts`: il prompt (system[0]) contiene «Tipologie di sede», «unità locale», «sede secondaria» e «Registro imprese»; con catalogo stub la parte live contiene «5 ore» e la frase INPS; con catalogo senza la voce ore la parte live non contiene «5 ore»; il prompt non contiene cifre scritte a mano per le ore (nessun «125»).
- [ ] **Step 2:** rosso. **Step 3:** implementare; `docs/pricing-and-standard-offers.md`: sezione breve «Tipologia di sede» (campo, ore automatiche, avvisi, cosa non c'è ancora: contratti e autorizzazione). **Step 4:** tutti i `tests/concierge-*.test.ts` verdi.

### Task 8: Verifica finale

- [ ] `npx tsc --noEmit` pulito; `npx eslint` sui file toccati senza nuovi errori (la base ha 15 problemi preesistenti); `DATABASE_URL=postgres://x:x@127.0.0.1:1/x npx tsx --test tests/*.test.ts` tutto verde.
- [ ] Controllo manuale nel browser (server `next dev` con `DATABASE_URL` finto, fermato a fine prova, `git checkout AGENTS.md`): le tre tipologie, EN, mobile.
- [ ] Riassumere all'utente cosa è cambiato, cosa non è stato testato (pagamento reale, email reali) e chiedere «Vuoi che committi e pushi?». Ricordare che il manuale delle procedure e la privacy non sono aggiornati da questo lavoro e che l'area ordini (`*-x9k2m7`) non mostra ancora la tipologia.
