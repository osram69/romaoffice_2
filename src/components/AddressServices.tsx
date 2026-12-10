import Link from "next/link";
import { ArrowRight, Building2, Check, FileCheck2, FileDown, Mail, MapPin, ShieldCheck } from "lucide-react";
import { reverseRouteMap, type Lang } from "@/lib/site";
import { copyFor, formatEur, monthlyEquivalent, offerActive, validity, type Catalog, type ProductOffer } from "@/lib/pricing";
import { ManualRequestModal } from "./ManualRequestModal";
import { StandardOfferModal } from "./StandardOfferModal";
import { requestModuleAvailable, requestModuleFilename } from "@/lib/request-module";
import { BASE_URL } from "@/lib/site";
import { FaqJsonLd, JsonLd } from "./JsonLd";

import { detailCopy } from "@/lib/address-detail-copy";

export function PriceSnapshot({ product, lang, activateHref }: { product: ProductOffer; lang: Lang; activateHref: string }) {
  const it = lang === "it"; const copy = copyFor(product.code, lang); const active = offerActive(product);
  const rows = [...product.tiers].sort((a, b) => a.months - b.months).map(t => ({ months: t.months, cents: active && t.offerCents !== null ? t.offerCents : t.listCents }));
  if (!rows.length) return null;
  const cheapest = rows.reduce((a, b) => (b.cents / b.months < a.cents / a.months ? b : a));
  const year = rows.find(r => r.months === 12) ?? rows[Math.floor(rows.length / 2)];
  const monthly = rows.map(r => r.cents / r.months / 100);
  const serviceLd = {
    "@context": "https://schema.org", "@type": "Service", name: copy.name, serviceType: copy.name, areaServed: { "@type": "City", name: "Roma" },
    provider: { "@id": `${BASE_URL}/#business` },
    offers: { "@type": "AggregateOffer", priceCurrency: "EUR", lowPrice: Math.min(...monthly).toFixed(2), highPrice: Math.max(...monthly).toFixed(2), offerCount: rows.length, priceSpecification: { "@type": "UnitPriceSpecification", priceCurrency: "EUR", unitCode: "MON", valueAddedTaxIncluded: false } },
  };
  return <section className="section shell price-snapshot">
    <JsonLd data={serviceLd} />
    <div className="price-snapshot-copy"><span className="eyebrow">{it ? "TARIFFE" : "PRICING"}</span><h2>{it ? "Quanto costa" : "How much does it cost"}</h2>
      <p className="price-from"><b>{it ? "Da " : "From "}{monthlyEquivalent(year.cents, year.months, lang)}{it ? "/mese + IVA" : "/month + VAT"}</b> {it ? `con contratto di ${year.months} mesi` : `on a ${year.months}-month agreement`}.</p>
      <p>{it ? `Più lungo è il contratto, più scende il costo mensile: fino a ${monthlyEquivalent(cheapest.cents, cheapest.months, lang)} al mese + IVA con contratto di ${cheapest.months} mesi.` : `The longer the agreement, the lower the monthly cost: down to ${monthlyEquivalent(cheapest.cents, cheapest.months, lang)} a month + VAT on a ${cheapest.months}-month agreement.`}</p>
      <div className="offer-actions"><Link href={activateHref} className="button primary">{it ? "Attiva Online" : "Activate Online"}<ArrowRight /></Link><Link className="button secondary" href={it ? "/tariffe.html" : "/en/pricing.html"}>{it ? "Tutte le tariffe e offerte" : "All pricing & offers"}</Link></div></div>
    <div><table className="price-snapshot-table"><thead><tr><th scope="col">{it ? "Durata" : "Term"}</th><th scope="col">{it ? "Prezzo + IVA" : "Price + VAT"}</th><th scope="col">{it ? "Al mese" : "Per month"}</th></tr></thead><tbody>{rows.map(r => <tr key={r.months}><th scope="row">{copy.months(r.months)}</th><td>{formatEur(r.cents, lang)}</td><td>{monthlyEquivalent(r.cents, r.months, lang)}</td></tr>)}</tbody></table><p className="form-note">{validity(product, lang)}.</p></div>
  </section>;
}
export function hasAddressDetail(key: string) { return Boolean(detailCopy[reverseRouteMap[key] || key]); }
export function AddressServiceDetails({ pageKey, lang, catalog }: { pageKey: string; lang: Lang; catalog: Catalog }) {
  const it = lang === "it"; const key = reverseRouteMap[pageKey] || pageKey; const copy = detailCopy[key][lang];
  const postal = key === "domiciliazione-postale.html";
  const product = catalog[postal ? "postal" : "legal_unit"];
  const contact = it ? "/contatti.html" : "/en/contact.html";
  const legalUnit = key === "domiciliazione-sede-legale-roma.html";
  const faq = it ? [
    ["Posso utilizzare subito l’indirizzo?", "Attendi la conferma scritta di attivazione e verifica documentale prima di indicare l’indirizzo negli atti o nelle comunicazioni ufficiali."],
    ["Come ritiro la corrispondenza?", "Il ritiro avviene durante gli orari di reception, da parte del titolare, legale rappresentante o persona delegata. Per inoltri, dimensioni dei plichi e servizi aggiuntivi concorda prima modalità e costi con il centro."],
    ["Quali documenti devo preparare?", "Generalmente servono documento di identità e codice fiscale del rappresentante, visura camerale o dati di costituzione e le deleghe previste. Per una nuova impresa comunicherai i dati definitivi dopo la costituzione. La reception confermerà l’elenco per la tua pratica."],
    ["È incluso un ufficio fisico?", "No. L’indirizzo e la gestione postale sono distinti dall’affitto di un ufficio. Se ti serve uno spazio per lavorare o incontrare i clienti, puoi richiedere un ufficio giornaliero o una sala."],
    // Common misspelling people search for instead of "domiciliazione" — answering it directly
    // (rather than stuffing the word invisibly somewhere) is the legitimate way to rank for it too.
    ...(legalUnit ? [["Cos’è la “domicilizzazione” sede legale?", "È un refuso comune: il termine corretto è “domiciliazione sede legale”. Il servizio è lo stesso descritto in questa pagina — un indirizzo a Roma usato come sede legale della tua attività, con ricezione e custodia della corrispondenza."]] : []),
  ] : [
    ["Can I use the address straight away?", "Wait for written activation and document-check confirmation before using the address in incorporation documents or official communications."],
    ["How do I collect my mail?", "The owner, legal representative or an authorised person can collect mail during reception hours. Please agree forwarding arrangements, parcel limits and any additional charges with the centre in advance."],
    ["Which documents should I prepare?", "Typically, the representative’s ID and tax code, a company register extract or incorporation details, and the relevant authorisations. For a new business, final details follow incorporation. Reception will confirm the checklist for your application."],
    ["Is a physical office included?", "No. Address and mail-handling services are separate from office rental. If you need space to work or meet clients, ask about a day office or meeting room."],
  ];
  return <>
    <FaqJsonLd items={faq as [string, string][]} />
    <section className="section shell address-intro"><div className="address-main"><span className="eyebrow">{copy.eyebrow}</span><h1>{copy.title}</h1><p className="lead">{copy.intro}</p><p>{it ? "Il centro si trova al primo piano di Palazzo Gentiloni, su Via Venti Settembre, a pochi minuti a piedi dalla Stazione Termini e dalla fermata Repubblica della Metro A — nel cuore del quartiere direzionale di Roma. Ambienti curati e una reception dedicata danno alla tua attività un indirizzo rappresentativo fin dal primo giorno." : "The centre is on the first floor of Palazzo Gentiloni, on Via Venti Settembre, a few minutes' walk from Roma Termini station and the Repubblica stop on Metro Line A — in the heart of Rome's business district. Well-kept spaces and a dedicated reception give your business a prestigious address from day one."}</p><h3>{it ? "A chi è rivolto" : "Who it is for"}</h3><p>{copy.audience}</p><div className="address-includes"><h3>{it ? "Cosa comprende il servizio" : "What the service includes"}</h3><ul className="check-list">{copy.includes.map(item => <li key={item}><Check />{item}</li>)}</ul></div></div><aside className="address-card"><MapPin /><span className="eyebrow">{it ? "IL TUO INDIRIZZO A ROMA" : "YOUR ROME ADDRESS"}</span><h3>Via Venti Settembre, 118</h3><p>Palazzo Gentiloni · int. 1<br />00187 Roma</p><div className="address-card-note"><ShieldCheck />{it ? "Un recapito professionale. Un team a cui affidarti." : "A professional address. A team you can rely on."}</div><div className="offer-actions"><Link href={postal ? (it ? "/attiva.html?service=postal" : "/en/activate.html?service=postal") : (it ? "/attiva.html?service=legal_unit" : "/en/activate.html?service=legal_unit")} className="button primary">{it ? "Attiva Online" : "Activate Online"}<ArrowRight /></Link><ManualRequestModal product={product} lang={lang} /><StandardOfferModal service={product.code} lang={lang} />{product.code === "postal" && requestModuleAvailable(product.code) && <a className="button secondary" href={`/${requestModuleFilename(product.code)}`} download>{it ? "Scarica il modulo" : "Download the form"}<FileDown /></a>}</div><Link className="arrow-link" href={it ? "/tariffe.html" : "/en/pricing.html"}>{it ? "Consulta tariffe e offerte" : "View pricing & offers"}<ArrowRight /></Link><Link className="arrow-link" href={it ? "/dove-siamo.html" : "/en/where-we-are.html"}>{it ? "Come raggiungerci" : "How to reach us"}<ArrowRight /></Link></aside></section>
    <PriceSnapshot product={product} lang={lang} activateHref={postal ? (it ? "/attiva.html?service=postal" : "/en/activate.html?service=postal") : (it ? "/attiva.html?service=legal_unit" : "/en/activate.html?service=legal_unit")} />
    <section className="address-process"><div className="shell"><div className="section-heading"><div><span className="eyebrow">{it ? "SEMPLICE, DALL’INIZIO" : "STRAIGHTFORWARD FROM THE START"}</span><h2>{it ? "Dalla richiesta alla tua nuova sede." : "From your enquiry to your new address."}</h2></div><p>{it ? "Ti accompagniamo nella scelta del servizio e nella raccolta dei dati, senza confondere l’attivazione del contratto con le pratiche societarie." : "We help you choose the service and provide the necessary information, keeping contract activation distinct from statutory company filings."}</p></div><div className="address-steps">{[{ Icon: FileCheck2, title: it ? "Prepara la richiesta" : "Prepare your application", text: it ? "Inserisci dati aziendali e del rappresentante, durata e decorrenza. Verifica il cellulare con il codice SMS." : "Enter company and representative details, duration and start date. Verify your mobile with an SMS code." }, { Icon: Building2, title: it ? "Conferma il servizio" : "Confirm your service", text: it ? "Completa pagamento e documentazione. L’utilizzo dell’indirizzo decorre dalla conferma del centro e dalla data concordata." : "Complete payment and provide the required documents. Address use begins after the centre’s confirmation and on the agreed date." }, { Icon: Mail, title: it ? "Gestisci la tua posta" : "Manage your mail", text: it ? "La reception riceve la corrispondenza. Organizza il ritiro o l’eventuale inoltro secondo gli accordi." : "Reception receives your correspondence. Arrange collection or optional forwarding under your agreement." }].map(({ Icon, title, text }, i) => <article key={title}><span className="step-number">0{i + 1}</span><Icon /><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>
    <section className="section shell address-faq"><div><span className="eyebrow">FAQ</span><h2>{it ? "Le risposte, prima di scegliere." : "Answers before you decide."}</h2><p>{copy.note}</p><Link className="arrow-link" href={postal ? (it ? "/domiciliazione-sede-legale-roma.html" : "/en/legal-headquarters-domiliation.html") : (it ? "/domiciliazione-postale.html" : "/en/postal-domiliation.html")}>{postal ? (it ? "Scopri la sede legale" : "Explore registered office addresses") : (it ? "Ti serve solo un recapito postale?" : "Only need a mailing address?")}<ArrowRight /></Link></div><div>{faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>
  </>;
}
