import { copyFor, offerActive, renewalNote, validity, type Lang, type ProductOffer } from "./pricing";
import { additionalNote, offerTerms } from "./offer-terms";
import { adminEmail, type MailPayload } from "./mailer";
import { BASE_URL } from "./site";
import { escapeHtml, requestFormUrl, type StandardOfferInput } from "./standard-offer";

// The "standard offer" email sent when someone asks for prices from the website. Same table-based, inline-styled
// layout as the order confirmation (the only thing every mail client renders alike); the same pieces also build the
// plain-text part. It carries no PDF: the customer fills in the request form online, and the company signature
// (image) is added at the end by the mailer.
const INK = "#183229", ACCENT = "#F97300", CREAM = "#F5F1E9", LINE = "#E7E2D8", MUTED = "#5d6b66";
const FONT = "Arial,'Helvetica Neue',Helvetica,sans-serif";
const e = escapeHtml;
/** Prices in this email always show the thousands separator (1.420,00 €): the shared formatter leaves it out for four digits in Italian. */
const formatEur = (cents: number, lang: Lang) => new Intl.NumberFormat(lang === "it" ? "it-IT" : "en-GB", { style: "currency", currency: "EUR", useGrouping: "always" }).format(cents / 100);

type Step = [lead: string, body: string];

/** The "how to proceed" steps and the documents asked for afterwards, written for the online request form. */
function procedure(code: ProductOffer["code"], lang: Lang): { steps: Step[]; documents: string[] } {
  const it = lang === "it";
  const form: Step = it
    ? ["Modulo di richiesta online", "compili il modulo con i dati della società o associazione (o solo il nome, se da costituire) e dell’amministratore designato, telefono incluso: senza, non possiamo dare seguito alla richiesta. La conferma del cellulare con il codice SMS vale come firma: non c’è nulla da stampare né da restituire."]
    : ["Online request form", "fill in the details of the company or association (or just its name, if it is yet to be incorporated) and of the appointed administrator, phone number included: without it we cannot process the request. Confirming your mobile number with the SMS code acts as your signature: there is nothing to print or send back."];
  if (code === "postal") return {
    steps: [form,
      it ? ["Contratto e pagamento", "ricevuta la richiesta, Le inviamo il contratto e i dati per il pagamento."] : ["Agreement and payment", "once we receive your request, we send you the agreement and the payment details."],
      it ? ["Firma e attivazione", "firmi il contratto e ce lo restituisca via email o a mano: il servizio parte dalla data di inizio indicata."] : ["Signature and activation", "sign the agreement and return it by email or by hand: the service starts on the start date indicated."],
    ],
    documents: [],
  };
  return {
    steps: [form,
      it ? ["Autorizzazione e contratto", "ricevuta la richiesta, Le inviamo l’autorizzazione all’uso del nostro indirizzo e il contratto. Contiene il modulo di tenuta libri contabili (da timbrare a cura del commercialista) e quello di adeguata verifica (dati dei soci e delle società partecipate). Nella stessa email Le indicheremo anche l’account per accedere all’Area Clienti, dove potrà caricare in autonomia il contratto firmato e il documento dell’amministratore."]
        : ["Authorisation and agreement", "once we receive your request, we send you the authorisation to use our address and the agreement. It includes the accounting-books form (to be stamped by your accountant) and the customer due diligence form (details of the shareholders and of any investee companies). The same email will also give you the account to access the Customer Area (Area Clienti), where you can upload the signed agreement and the administrator’s ID document on your own."],
      it ? ["Firma", "compili e firmi il contratto su ogni pagina e nel campo “Firma Domiciliataria”, indicando chi può ritirare la posta; lo carichi in autonomia dall’Area Clienti (insieme al documento dell’amministratore), oppure lo invii via email o lo consegni a mano. Le restituiamo la copia controfirmata. Per le società da costituire, si firma dopo la costituzione."]
        : ["Signature", "complete and sign the agreement on every page and in the “Firma Domiciliataria” field, stating who may collect the mail; upload it yourself from the Customer Area (together with the administrator’s document), or send it by email or hand it in. We return the countersigned copy. For companies yet to be incorporated, you sign after incorporation."],
      it ? ["Attivazione e pagamento", "il contratto è attivo dalla data di inizio domiciliazione indicata. Bonifico entro 10 giorni da quella data, pena la risoluzione (società da costituire: entro 15 giorni dall’autorizzazione all’uso dell’indirizzo)."]
        : ["Activation and payment", "the agreement is active from the start date indicated. Bank transfer within 10 days of that date, failing which the agreement is terminated (companies yet to be incorporated: within 15 days of the authorisation to use the address)."],
      it ? ["Servizi aggiuntivi (es. segreteria virtuale con numero dedicato)", "si possono richiedere anche successivamente all’attivazione; il canone aumenta del relativo costo e l’opzione si segna nell’Allegato 1 del contratto. La segreteria virtuale dura almeno 6 mesi, rinnovabile, anche se diversa dal contratto."]
        : ["Additional services (e.g. a virtual secretary with a dedicated number)", "they can also be requested after activation; the fee increases by the relevant cost and the option is marked in Annex 1 of the agreement. The virtual secretary lasts at least 6 months, renewable, even if different from the agreement."],
    ],
    documents: it
      ? ["Copia del documento d’identità del legale rappresentante ed eventualmente della/e persona/e abilitata/e al ritiro della corrispondenza (se non coincidente)", "Visura della società"]
      : ["Copy of the ID document of the legal representative and, if different, of the person(s) authorised to collect the mail", "Company registry extract (visura)"],
  };
}

export function buildStandardOfferEmail(input: StandardOfferInput, product: ProductOffer): MailPayload {
  const { lang } = input; const it = lang === "it"; const legal = product.code === "legal_unit";
  const formUrl = requestFormUrl(product.code, lang); const copy = copyFor(product.code, lang); const active = offerActive(product);
  const terms = offerTerms(product, lang);
  const plusIva = it ? "+ IVA" : "+ VAT";
  const markNew = legal && product.newActivationDiscountEnabled;
  const showOffers = active && product.tiers.some(t => t.offerCents !== null);
  const greeting = it ? `Gentile ${input.title === "Ms" ? "Sig.ra" : "Sig."} ${input.firstName} ${input.lastName},` : `Dear ${input.title} ${input.firstName} ${input.lastName},`;
  const intro = it
    ? "Grazie per averci contattato. Di seguito trova il prospetto del servizio e le relative offerte. Come richiesto, l’offerta è senza impegno di acquisto."
    : "Thank you for contacting us. Below you will find the details of the service and the related offers. As requested, there is no obligation to purchase.";
  const preheader = it ? "Offerta standard senza impegno: per procedere compili il modulo di richiesta online." : "Standard offer with no obligation: to go ahead, fill in the online request form.";

  // Prices -----------------------------------------------------------------------------------------------------------
  const marked = product.tiers.filter(t => markNew && showOffers && t.newActivation && t.offerCents !== null);
  const priceRows = product.tiers.map(t => ({ label: copy.months(t.months), list: formatEur(t.listCents, lang), offer: showOffers && t.offerCents !== null ? formatEur(t.offerCents, lang) : null, star: marked.includes(t) }));
  const example = (() => {
    const tier = marked.find(t => t.months === 12) ?? marked[0]; if (!tier || tier.offerCents === null) return null;
    const first = Math.round(tier.offerCents * (10000 - product.newActivationDiscountBps) / 10000);
    return it ? `Esempio: contratto di ${tier.months} mesi, attivazione al costo di ${formatEur(first, lang)} + IVA e rinnovi successivi al costo di ${formatEur(tier.offerCents, lang)} + IVA.` : `Example: ${tier.months}-month agreement, activation at ${formatEur(first, lang)} + VAT and later renewals at ${formatEur(tier.offerCents, lang)} + VAT.`;
  })();
  const newActivationNote = marked.length ? (it
    ? `(*) Sconto nuove attivazioni: sulle durate contrassegnate (${marked.map(t => t.months).join(" e ")} mesi) è previsto, per i nuovi clienti/società, un ulteriore sconto una tantum del ${product.newActivationDiscountBps / 100}% entro la validità dell’offerta.`
    : `(*) New-activation discount: on the marked durations (${marked.map(t => t.months).join(" and ")} months) new customers/companies get a further one-off ${product.newActivationDiscountBps / 100}% discount within the offer period.`) : null;
  const priceNotes = [
    ...(legal && product.additionalDiscountEnabled ? [additionalNote(product, lang)] : []),
    renewalNote(product, lang),
    ...(legal
      ? [it ? `Ove non indicato, i costi si intendono IVA ${product.vatBps / 100}% esclusa. L’utilizzo dell’indirizzo è soggetto al contratto e alla verifica della documentazione.` : `Unless stated otherwise, prices exclude ${product.vatBps / 100}% VAT. Address use is subject to the agreement and document checks.`]
      : terms.paragraphs.filter(p => !/^(Le condizioni di pagamento|- Pagamento|Payment terms|- Payment)/.test(p) && p !== renewalNote(product, lang))),
  ];
  const smart = legal && (product.smart3x24Active || product.smart6x24Active) ? {
    heading: it ? "Contratti Smart-Start (solo nuove partite IVA o società da costituire)" : "Smart-Start agreements (new VAT numbers or companies yet to be incorporated only)",
    intro: it ? "Prevedono una prima tranche a tariffa ridotta e un contratto standard successivo alla fase di avvio. Si scelgono direttamente nel modulo di richiesta online." : "They provide a first instalment at a reduced rate and a standard agreement after the start-up phase. You can choose them directly in the online request form.",
    lines: [
      ...(product.smart3x24Active ? [it ? "Smart-Start 3+24: prima tranche di 3 mesi a 20 €/mese (60 € + IVA), poi contratto di 24 mesi" : "Smart-Start 3+24: first instalment of 3 months at €20/month (€60 + VAT), then a 24-month agreement"] : []),
      ...(product.smart6x24Active ? [it ? "Smart-Start 6+24: prima tranche di 6 mesi a 20 €/mese (120 € + IVA), poi contratto di 24 mesi" : "Smart-Start 6+24: first instalment of 6 months at €20/month (€120 + VAT), then a 24-month agreement"] : []),
    ],
    note: it ? "La seconda tranche da 24 mesi ha un costo maggiorato rispetto al contratto standard di 24 mesi." : "The second, 24-month instalment costs more than the standard 24-month agreement.",
  } : null;
  const { steps, documents } = procedure(product.code, lang);
  const payTitle = it ? "Condizioni e modalità di pagamento" : "Payment terms and methods";
  const payItems = [legal ? terms.paymentHeading : (it ? "Pagamento anticipato" : "Payment in advance"), ...terms.payment];
  const L = {
    includes: terms.heading.replace(/:$/, ""), extras: terms.extrasHeading.replace(/\s*:$/, ""), steps: it ? "Come procedere" : "How to proceed", docs: it ? "Documentazione richiesta" : "Documents required",
    docsIntro: it ? "A seguito della formalizzazione del contratto Le chiederemo di fornirci:" : "Once the agreement is formalised we will ask you for:",
    quick: it ? "Se desidera procedere subito:" : "If you wish to go ahead right away:",
    notes: it ? "La sua richiesta" : "Your request", button: it ? "Compila il modulo online" : "Fill in the online form",
    duration: copy.duration, rate: it ? "Tariffa" : "Standard rate", offer: copy.offer, vatNote: it ? "IVA esclusa" : "excl. VAT",
    cta: it ? "Per richiedere il servizio compili il modulo online, senza stampare né restituire alcun PDF:" : "To request the service, please fill in the online form; there is nothing to print or send back:",
    help: it ? "Per qualsiasi dubbio può rispondere a questa email o chiamarci al +39 06 21.11.6268." : "If you have any question, just reply to this email or call us on +39 06 21.11.6268.",
    regards: it ? "Cordiali saluti" : "Kind regards", team: it ? "Roma Office Sharing — Cube Engineering s.r.l." : "Roma Office Sharing — Cube Engineering s.r.l.",
    privacy: it ? "Privacy e revoca del consenso: cubeng@pec.it — +39 06 21116268" : "Privacy and consent withdrawal: cubeng@pec.it — +39 06 21116268",
  };

  // Plain text ---------------------------------------------------------------------------------------------------------
  const bar = (s: string) => `${s.toUpperCase()}\n${"-".repeat(Math.min(s.length, 60))}`;
  const textRows = priceRows.map(r => `${r.label}: ${it ? "tariffa" : "standard rate"} ${r.list} ${plusIva}${r.offer ? ` — ${it ? "offerta" : "offer"} ${r.offer} ${plusIva}${r.star ? " (*)" : ""}` : ""}`);
  const text = [
    greeting, "", intro, `${L.quick} ${formUrl}`, "",
    ...(input.notes ? [`${L.notes}:`, input.notes, ""] : []),
    bar(copy.name), copy.description, "", ...textRows, "", validity(product, lang), ...(newActivationNote ? [newActivationNote] : []), ...(example ? [example] : []), "", ...priceNotes, "",
    ...(smart ? [bar(smart.heading), smart.intro, ...smart.lines.map(l => `• ${l}`), smart.note, ""] : []),
    bar(L.includes), ...terms.included.map(v => `• ${v}`), "",
    bar(L.extras), ...terms.extras.map(v => `• ${v}`), "",
    bar(L.steps), ...steps.map(([lead, body], n) => `${n + 1}. ${lead}: ${body}`), "", `${L.cta} ${formUrl}`, "",
    ...(documents.length ? [bar(L.docs), L.docsIntro, ...documents.map(v => `- ${v}`), ""] : []),
    bar(payTitle), ...payItems.map(v => `- ${v}`), terms.deposit, "",
    L.help, "", L.regards, L.team, "", L.privacy,
  ].join("\n");

  // HTML ---------------------------------------------------------------------------------------------------------------
  const h2 = (s: string) => `<div style="font-family:${FONT};font-size:12px;letter-spacing:1.6px;font-weight:bold;color:${ACCENT};text-transform:uppercase;margin:26px 0 8px">${e(s)}</div>`;
  const p = (s: string, style = "") => `<p style="margin:0 0 10px;font-family:${FONT};font-size:14px;line-height:1.6;color:${INK};${style}">${s}</p>`;
  const list = (items: string[]) => `<ul style="margin:0 0 6px;padding:0 0 0 20px;font-family:${FONT};font-size:14px;line-height:1.55;color:${INK}">${items.map(v => `<li style="margin:0 0 6px">${e(v)}</li>`).join("")}</ul>`;
  const th = (s: string, align = "left") => `<td style="background:${CREAM};padding:9px 12px;font-family:${FONT};font-size:12px;font-weight:bold;color:${MUTED};text-align:${align};border-bottom:1px solid ${LINE}">${e(s)}</td>`;
  const td = (s: string, extra = "") => `<td style="padding:10px 12px;font-family:${FONT};font-size:14px;color:${INK};border-bottom:1px solid ${LINE};${extra}">${s}</td>`;
  const priceTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:8px;border-collapse:separate;border-spacing:0;overflow:hidden">
    <tr>${th(L.duration)}${th(`${L.rate} (${L.vatNote})`, "right")}${showOffers ? th(`${L.offer} (${L.vatNote})`, "right") : ""}</tr>
    ${priceRows.map(r => `<tr>${td(`<b>${e(r.label)}</b>`)}${td(r.offer ? `<span style="color:${MUTED};text-decoration:line-through">${e(r.list)}</span>` : e(r.list), "text-align:right")}${showOffers ? td(r.offer ? `<b style="color:${ACCENT}">${e(r.offer)}</b>${r.star ? " <b>(*)</b>" : ""}` : "&mdash;", "text-align:right") : ""}</tr>`).join("\n    ")}
  </table>`;
  const stepsHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${steps.map(([lead, body], n) => `<tr>
    <td width="34" valign="top" style="padding:0 0 12px"><div style="width:24px;height:24px;line-height:24px;border-radius:12px;background:${ACCENT};color:#ffffff;font-family:${FONT};font-size:13px;font-weight:bold;text-align:center">${n + 1}</div></td>
    <td valign="top" style="padding:1px 0 12px;font-family:${FONT};font-size:14px;line-height:1.55;color:${INK}"><b>${e(lead)}</b>: ${e(body)}</td></tr>`).join("")}</table>`;
  const button = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 8px"><tr><td style="background:${ACCENT};border-radius:6px"><a href="${e(formUrl)}" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${e(L.button)} &rarr;</a></td></tr></table>
    <p style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:1.5;color:${MUTED}">${e(it ? "Se il pulsante non funziona, copi questo indirizzo nel browser:" : "If the button does not work, copy this address into your browser:")} <a href="${e(formUrl)}" style="color:${ACCENT}">${e(formUrl)}</a></p>`;
  const card = (inner: string, accent = ACCENT) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 4px"><tr><td style="background:#ffffff;border:1px solid ${LINE};border-left:4px solid ${accent};border-radius:8px;padding:14px 18px">${inner}</td></tr></table>`;

  const body = [
    p(e(greeting), "font-size:15px;margin:0 0 8px"), p(e(intro), "font-size:15px;margin:0 0 6px"), p(`${e(L.quick)} <a href="${e(formUrl)}" style="color:${ACCENT};font-weight:bold">${e(L.button)}</a>`, "margin:0 0 6px"),
    input.notes ? `${h2(L.notes)}${card(p(e(input.notes).replace(/\n/g, "<br>"), "margin:0"), MUTED)}` : "",
    `<h2 style="margin:26px 0 8px;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:21px;line-height:1.25;color:${INK}">${e(copy.name)}</h2>`,
    p(e(copy.description)), priceTable,
    p(`<b>${e(validity(product, lang))}</b>`, "margin:12px 0 6px"),
    ...(newActivationNote ? [p(e(newActivationNote), `font-size:13px;color:${MUTED};margin:0 0 6px`)] : []),
    ...(example ? [p(e(example), `font-size:13px;color:${MUTED};margin:0 0 6px`)] : []),
    ...priceNotes.map(n => p(e(n), `font-size:13px;color:${MUTED};margin:0 0 6px`)),
    smart ? `${h2(smart.heading)}${card(`${p(e(smart.intro), "margin:0 0 8px")}${list(smart.lines)}${p(e(smart.note), `font-size:13px;color:${MUTED};margin:6px 0 0`)}`)}` : "",
    `${h2(L.includes)}${list(terms.included)}`,
    `${h2(L.extras)}${list(terms.extras)}`,
    `${h2(L.steps)}${stepsHtml}${button}`,
    documents.length ? `${h2(L.docs)}${p(e(L.docsIntro), "margin:0 0 6px")}${list(documents)}` : "",
    `${h2(payTitle)}${list(payItems)}${p(`<b>${e(terms.deposit)}</b>`, "margin:8px 0 0")}`,
    p(e(L.help), "margin:26px 0 12px"),
    p(`${e(L.regards)}<br><b>${e(L.team)}</b>`, "margin:0 0 14px"),
    p(e(L.privacy), `font-size:12px;color:${MUTED};margin:0 0 8px`),
  ].join("\n");

  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${e(copy.name)}</title></head>
<body style="margin:0;padding:0;background:${CREAM}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${CREAM}">${e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px">
    <tr><td style="background:#ffffff;border-radius:10px 10px 0 0;border-bottom:3px solid ${ACCENT};padding:22px 28px">
      <img src="${e(BASE_URL)}/images/logo-pdf.png" width="170" alt="Roma Office Sharing" style="display:block;border:0;height:auto;max-width:170px;font-family:${FONT};font-size:16px;font-weight:bold;color:${INK}">
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:0 0 10px 10px;padding:26px 28px 14px">
${body}
    </td></tr>
  </table>
</td></tr></table></body></html>`;

  return { to: input.email, bcc: adminEmail(), subject: `${it ? "Offerta standard" : "Standard offer"} — ${copy.name} | Roma Office Sharing`, text, html };
}
