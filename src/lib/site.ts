export type Lang = "it" | "en";
export type PageKind = "home" | "contact" | "legal" | "pricing" | "privacy" | "cookies" | "location" | "about" | "testimonials" | "guide" | "service" | "rooms" | "secretary" | "activation" | "request" | "gallery" | "customer";

// Every caller appends its own leading "/" (or "#"), so a trailing slash left in the env var here
// — e.g. NEXT_PUBLIC_SITE_URL="https://example.com/" — would double up into "https://example.com//path",
// exactly the "URL non consentito" errors Search Console reported for the sitemap. Stripped here
// once so it can't happen regardless of how the env var ends up configured.
export const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.romaofficesharing.it").replace(/\/+$/, "");
export const contact = {
  address: "Via Venti Settembre, 118 int.1 - 00187 - Roma",
  phone: "+39 06 21.11.6268",
  phoneHref: "+390621116268",
  fax: "+39 06 56.56.6783",
  email: "info@romaofficesharing.it",
  pec: "cubeng@pec.it",
};

// WhatsApp click-to-chat deep link: no API or app id needed, just the number (digits only, country code first, no "+")
// and an optional prefilled message. Reuses the office's phone number. Shown on the Contact page and inside the chat.
export function whatsAppHref(lang: Lang): string {
  const number = contact.phoneHref.replace(/\D/g, "");
  const text = lang === "it" ? "Ciao! Vorrei informazioni su Roma Office Sharing." : "Hi! I'd like some information about Roma Office Sharing.";
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export const routeMap: Record<string, string> = {
  "index.html": "en/index.html",
  "uffici-arredati.html": "en/offices-furnished.html",
  "ufficio-giornaliero.html": "en/day-office.html",
  "ufficio-temporaneo.html": "en/temporary-office.html",
  "sale-corsi.html": "en/course-rooms.html",
  "servizi-domiciliazione-sede-roma.html": "en/domiliation-services.html",
  "domiciliazione-postale.html": "en/postal-domiliation.html",
  "domiciliazione-sede-legale-roma.html": "en/legal-headquarters-domiliation.html",
  "domiciliazione-professionale.html": "en/professional-domiliation.html",
  "domiciliazione-ditta-individuale.html": "en/sole-proprietorship-domiliation.html",
  "domiciliazione-unita-locale.html": "en/local-unit-domiliation.html",
  "cambio-sede-legale-roma.html": "en/change-registered-office-rome.html",
  "sede-legale-startup-srls-roma.html": "en/startup-registered-office-rome.html",
  "domiciliazione-societa-estere-roma.html": "en/foreign-company-registered-office-rome.html",
  "sede-legale-virtuale-roma.html": "en/virtual-registered-office-rome.html",
  "segreteria-virtuale.html": "en/virtual-secretary.html",
  "tariffe.html": "en/pricing.html",
  "attiva.html": "en/activate.html",
  "richiesta-domiciliazione.html": "en/domiciliation-request.html",
  "gallery.html": "en/gallery.html",
  "area-clienti.html": "en/customer-area.html",
  "contatti.html": "en/contact.html",
  "dove-siamo.html": "en/where-we-are.html",
  "chi-siamo.html": "en/about.html",
  "privacy.html": "en/privacy.html",
  "cookie-policy.html": "en/cookie-policy.html",
  "dicono-di-noi.html": "en/testimonials.html",
  "404.html": "en/404.html",
};
export const reverseRouteMap = Object.fromEntries(Object.entries(routeMap).map(([a, b]) => [b, a]));

export const ui = {
  it: {
    skip: "Vai al contenuto", nav: "Navigazione principale", menu: "Menu", close: "Chiudi", language: "Cambia lingua",
    home: "Home", offices: "Uffici", domiciliation: "Domiciliazione", pricing: "Tariffe", about: "Chi siamo", contact: "Contatti", gallery: "Gallery", customer: "Area Clienti",
    activate: "ATTIVA ORA", activateNow: "ATTIVA ONLINE", call: "Chiama ora: 06 2111 6268", discover: "Scopri il servizio", details: "Dettagli",
    hours: "Orari", hoursCenter: "ORARI CENTRO", hoursSecretary: "ORARI SEGRETERIA", weekdays: "Lun–Ven 8:30–19:00", saturday: "Sabato 8:30–13:00 (su richiesta)", saturdaySecretary: "Sabato: chiusa",
    rights: "Tutti i diritti riservati", trademark: "ROMA OFFICE SHARING è un marchio registrato di Cube Engineering s.r.l.",
    regInfo: "N. ISCR. REG. IMPR. ROMA / C.F. / P. IVA: 12870461006 - REA: RM-1406493",
    revoke: "Puoi revocare il consenso scrivendo a cubeng@pec.it o chiamando +39 06 21116268.",
    cookieTitle: "La tua privacy, la tua scelta", cookieText: "Usiamo cookie necessari per far funzionare il sito. Con il tuo consenso usiamo anche cookie analitici, per capire quali pagine ti sono utili e migliorarle, e di marketing, per misurare le nostre campagne. Puoi cambiare scelta in ogni momento da «Impostazioni» nel piè di pagina.",
    accept: "Accetta tutti", reject: "Solo necessari", settings: "Impostazioni", save: "Salva preferenze", necessary: "Cookie necessari", analytics: "Cookie analitici", marketing: "Cookie marketing", always: "Sempre attivi",
  },
  en: {
    skip: "Skip to content", nav: "Main navigation", menu: "Menu", close: "Close", language: "Change language",
    home: "Home", offices: "Offices", domiciliation: "Business addresses", pricing: "Pricing", about: "About", contact: "Contact", gallery: "Gallery", customer: "Customer Area",
    activate: "ACTIVATE NOW", activateNow: "ACTIVATE ONLINE", call: "Call now: +39 06 21.11.6268", discover: "Discover the service", details: "Details",
    hours: "Opening hours", hoursCenter: "CENTRE HOURS", hoursSecretary: "RECEPTION HOURS", weekdays: "Mon–Fri 8:30–19:00", saturday: "Saturday 8:30–13:00 (on request)", saturdaySecretary: "Saturday: closed",
    rights: "All rights reserved", trademark: "ROMA OFFICE SHARING is a registered trademark of Cube Engineering s.r.l.",
    regInfo: "Rome Company Register No. / Tax Code / VAT No.: 12870461006 - REA: RM-1406493",
    revoke: "You can withdraw consent by emailing cubeng@pec.it or calling +39 06 21116268.",
    cookieTitle: "Your privacy, your choice", cookieText: "We use necessary cookies to make the site work. With your consent we also use analytics cookies, to understand which pages are useful and improve them, and marketing cookies, to measure our campaigns. You can change your choice at any time from “Settings” in the footer.",
    accept: "Accept all", reject: "Necessary only", settings: "Settings", save: "Save preferences", necessary: "Necessary cookies", analytics: "Analytics cookies", marketing: "Marketing cookies", always: "Always active",
  },
};

export const services = {
  it: [
    { icon: "desk", title: "Uffici arredati", text: "Uffici pronti all’uso, eleganti e funzionali, disponibili anche per un solo giorno.", href: "/uffici-arredati.html" },
    { icon: "building", title: "Domiciliazione Sede Legale", text: "Eleggi o trasferisci la sede della tua attività a Roma, con ricezione della corrispondenza e ritiro tramite il rappresentante o un delegato.", href: "/domiciliazione-sede-legale-roma.html" },
    { icon: "mail", title: "Domiciliazione Postale", text: "Un indirizzo professionale per ricevere e custodire la tua posta, separato da quello di casa. Ritiro o inoltro da concordare con la reception.", href: "/domiciliazione-postale.html" },
    { icon: "monitor", title: "Uffici Virtuali", text: "Presenza professionale, segreteria e servizi d’ufficio senza costi fissi.", href: "/segreteria-virtuale.html" },
  ],
  en: [
    { icon: "desk", title: "Furnished Offices", text: "Elegant, functional and ready-to-use offices, available even for a single day.", href: "/en/offices-furnished.html" },
    { icon: "building", title: "Registered Office Address", text: "Establish or relocate your company’s registered office in Rome, with business mail received and held for collection by you or your representative.", href: "/en/legal-headquarters-domiliation.html" },
    { icon: "mail", title: "Business Mailing Address", text: "A professional address for receiving and safely holding business mail, separate from your home. Arrange collection or forwarding with reception.", href: "/en/postal-domiliation.html" },
    { icon: "monitor", title: "Virtual Offices", text: "A professional presence, secretarial support and office services without fixed overheads.", href: "/en/virtual-secretary.html" },
  ],
};

export type PageDef = { title: string; eyebrow: string; description: string; kind: PageKind; intro?: string; bullets?: string[]; noIndex?: boolean };
const itPages: Record<string, PageDef> = {
  "gallery.html": { title: "Dentro il Roma Office Sharing", eyebrow: "GALLERY", description: "Esplora i nostri uffici e le sale corsi e riunioni. Spazi per lavorare, incontrarsi e far crescere la tua attività a Roma.", kind: "gallery" },
  "area-clienti.html": { title: "Area Clienti", eyebrow: "IL TUO SPAZIO RISERVATO", description: "Accedi con email, password e codice SMS per scaricare i tuoi contratti in modo sicuro.", kind: "customer", noIndex: true },
  "index.html": { title: "Sede legale e uffici arredati a Roma", eyebrow: "ROMA OFFICE SHARING", description: "Business Center a due passi dalla Stazione Roma Termini. Ubicato al primo piano del palazzo Gentiloni, dotato di ampi uffici e tecnologie all’avanguardia, sale riunioni, sale corsi e aree relax.", kind: "home" },
  "uffici-arredati.html": { title: "Affitto uffici arredati a Roma Termini", eyebrow: "SPAZI DI LAVORO", description: "Uffici arredati a Roma, a due passi da Termini: postazioni e uffici privati pronti all’uso, con connessione veloce, reception e utenze incluse.", kind: "service", intro: "Postazioni e uffici privati completamente arredati, con connessione veloce, reception e utenze incluse.", bullets: ["Soluzioni flessibili da una postazione a un intero ufficio", "Wi‑Fi, climatizzazione e pulizia inclusi", "Reception e gestione ospiti"] },
  "ufficio-giornaliero.html": { title: "Affitto ufficio giornaliero a Roma Termini", eyebrow: "FLESSIBILITÀ", description: "Ufficio giornaliero (day office) a Roma Termini: uno spazio professionale quando serve, anche per un solo giorno, con servizi e connettività inclusi.", kind: "service", bullets: ["Prenotazione rapida", "Ambiente riservato", "Servizi e connettività inclusi"] },
  "ufficio-temporaneo.html": { title: "Affitto ufficio temporaneo a Roma", eyebrow: "SOLUZIONI SU MISURA", description: "Ufficio temporaneo a Roma per settimane o mesi: contratti flessibili, costi certi e nessun investimento iniziale, in Palazzo Gentiloni vicino a Termini.", kind: "service", bullets: ["Contratti flessibili", "Costi certi", "Immagine professionale"] },
  "sale-corsi.html": { title: "Affitto sala corsi e riunioni a Roma", eyebrow: "INCONTRARSI A ROMA", description: "Affitto sala corsi e riunioni a Roma Termini: da 25 € l’ora, mezza giornata 70 €, giornata 100 € + IVA. Schermo, videoconferenza e assistenza reception.", kind: "rooms", bullets: ["Schermo e videoconferenza", "Layout configurabile", "Assistenza reception"] },
  "servizi-domiciliazione-sede-roma.html": { title: "Servizi di domiciliazione sede a Roma", eyebrow: "LA TUA SEDE A ROMA", description: "Servizi di domiciliazione a Roma: sede legale, recapito postale e soluzioni per professionisti, con ricezione della posta e reception, vicino a Termini.", kind: "service", bullets: ["Domiciliazione postale", "Sede legale", "Domiciliazione professionale e unità locale"] },
  "domiciliazione-postale.html": { title: "Domiciliazione Postale Roma", eyebrow: "CORRISPONDENZA", description: "Domiciliazione postale a Roma: ricevi e fai custodire la posta aziendale presso un indirizzo professionale, separato da quello di casa. Attivazione online.", kind: "service", bullets: ["Notifica della nuova corrispondenza", "Custodia riservata", "Ritiro o inoltro su richiesta"] },
  "domiciliazione-sede-legale-roma.html": { title: "Domiciliazione Sede Legale Roma", eyebrow: "SEDE LEGALE", description: "Domiciliazione sede legale a Roma, in Via Venti Settembre vicino a Termini: indirizzo per società e ditte individuali, gestione posta e attivazione online.", kind: "legal" },
  "domiciliazione-professionale.html": { title: "Domiciliazione professionale a Roma", eyebrow: "PER PROFESSIONISTI", description: "Domiciliazione professionale a Roma: un recapito professionale separato dalla residenza, con ricezione della posta, in Palazzo Gentiloni vicino a Termini.", kind: "service", bullets: ["Uso dell’indirizzo professionale", "Gestione posta", "Immagine autorevole"] },
  "domiciliazione-ditta-individuale.html": { title: "Domiciliazione ditta individuale a Roma", eyebrow: "PER IMPRENDITORI", description: "Domiciliazione per ditta individuale a Roma: un indirizzo professionale per la tua impresa e la gestione della corrispondenza, con contratti da 3 a 48 mesi.", kind: "service", bullets: ["Indirizzo commerciale", "Gestione corrispondenza", "Servizi attivabili su misura"] },
  "domiciliazione-unita-locale.html": { title: "Domiciliazione unità locale a Roma", eyebrow: "PRESENZA A ROMA", description: "Domiciliazione unità locale a Roma: apri una presenza nel centro della città con indirizzo professionale, ricezione della posta e assistenza documentale.", kind: "service", bullets: ["Indirizzo nel centro di Roma", "Assistenza documentale", "Spazi disponibili su richiesta"] },
  "cambio-sede-legale-roma.html": { title: "Cambio sede legale a Roma: come fare", eyebrow: "GUIDA PRATICA", description: "Cambio sede legale a Roma: delibera, pratica al Registro Imprese entro 30 giorni, documenti, costi ed errori da evitare. Domiciliazione attivabile online.", kind: "guide" },
  "sede-legale-startup-srls-roma.html": { title: "Sede legale per startup e S.r.l.s. Roma", eyebrow: "PER STARTUP E NUOVE SOCIETÀ", description: "Sede legale per startup e S.r.l.s. a Roma senza affittare un ufficio: come indicarla nell’atto costitutivo, quando conviene, contratti da 3 a 48 mesi.", kind: "guide" },
  "domiciliazione-societa-estere-roma.html": { title: "Sede legale per società estere a Roma", eyebrow: "PER SOCIETÀ E SOCI STRANIERI", description: "Sede legale a Roma per società estere e soci stranieri: sede secondaria o società italiana, documenti richiesti, codice fiscale, gestione della posta.", kind: "guide" },
  "sede-legale-virtuale-roma.html": { title: "Sede legale virtuale Roma: costi e limiti", eyebrow: "SEDE LEGALE E PARTITA IVA", description: "Sede legale virtuale a Roma: cosa permette e cosa no, partita IVA e domicilio fiscale, prezzi pubblici e come riconoscere un’offerta affidabile.", kind: "guide" },
  "segreteria-virtuale.html": { title: "Segreteria virtuale a Roma", eyebrow: "SEMPRE PRESENTI", description: "Segreteria virtuale a Roma: numero dedicato, risposta a nome della tua società e inoltro dei messaggi. Servizio flessibile per imprese e professionisti.", kind: "secretary", bullets: ["Risposta personalizzata", "Inoltro messaggi", "Supporto flessibile"] },
  "tariffe.html": { title: "Tariffe domiciliazione sede legale a Roma", eyebrow: "TARIFFE", description: "Tutte le offerte: domiciliazione sede legale e unità locale, uffici e servizi. Attivazione online con pagamento PayPal, Stripe, SumUp o bonifico.", kind: "pricing" },
  "attiva.html": { title: "Attiva la domiciliazione", eyebrow: "ATTIVAZIONE ONLINE", description: "Compila il modulo di richiesta, verifica il tuo numero di telefono con il codice SMS e paga con PayPal, Stripe, SumUp o bonifico bancario.", kind: "activation" },
  "richiesta-domiciliazione.html": { title: "Richiesta di domiciliazione", eyebrow: "MODULO ONLINE", description: "Compila il modulo di richiesta di domiciliazione e conferma il tuo cellulare con il codice SMS.", kind: "request", noIndex: true },
  "contatti.html": { title: "Parliamo del tuo prossimo ufficio", eyebrow: "CONTATTI", description: "Contatta Roma Office Sharing: scrivici o chiamaci per uffici, sale e domiciliazione a Roma vicino a Termini. Via Venti Settembre 118, tel. 06 2111 6268.", kind: "contact" },
  "dove-siamo.html": { title: "Dove siamo: Via Venti Settembre 118, Roma", eyebrow: "DOVE SIAMO", description: "Roma Office Sharing si trova in Via Venti Settembre 118, 00187 Roma, al primo piano di Palazzo Gentiloni, a pochi minuti da Termini.", kind: "location" },
  "chi-siamo.html": { title: "Lo spazio dove le imprese crescono", eyebrow: "CHI SIAMO", description: "Roma Office Sharing è gestito da Cube Engineering s.r.l. dal 2014: uffici, domiciliazione e servizi per imprese e professionisti a Roma, vicino a Termini.", kind: "about" },
  "privacy.html": { title: "Informativa Privacy", eyebrow: "PRIVACY", description: "Informativa sul trattamento dei dati personali ai sensi del Regolamento UE 2016/679.", kind: "privacy" },
  "cookie-policy.html": { title: "Cookie Policy", eyebrow: "PRIVACY", description: "Informazioni sui cookie utilizzati da questo sito e sulle tue scelte.", kind: "cookies" },
  "dicono-di-noi.html": { title: "Dicono di noi", eyebrow: "TESTIMONIANZE", description: "Le opinioni dei clienti di Roma Office Sharing: testimonianze e risultati del sondaggio sulla qualità del servizio, con 213 risposte tra Eccellente e Buono.", kind: "testimonials" },
  "404.html": { title: "Pagina non trovata", eyebrow: "ERRORE 404", description: "La pagina che cerchi non è disponibile.", kind: "service" },
};
const translations: Record<string, PageDef> = {
  "en/gallery.html": { title: "Inside Roma Office Sharing", eyebrow: "GALLERY", description: "Explore our furnished offices and training and meeting rooms in Rome. Spaces to work, meet and grow your business near Termini station.", kind: "gallery" },
  "en/customer-area.html": { title: "Customer Area", eyebrow: "YOUR PRIVATE SPACE", description: "Sign in with your email, password and SMS code to securely download your contracts.", kind: "customer", noIndex: true },
  "en/index.html": { title: "Registered office and furnished offices in Rome", eyebrow: "ROMA OFFICE SHARING", description: "Registered office address, furnished offices and meeting rooms in Rome, steps from Termini station. Online activation, reception and mail handling.", kind: "home" },
  "en/offices-furnished.html": { title: "Furnished offices for rent in Rome", eyebrow: "WORKSPACES", description: "Furnished offices for rent in central Rome, minutes from Termini: private offices and desks with fast internet, reception and utilities included.", kind: "service", intro: "Fully furnished private offices and desks with fast internet, reception and utilities included.", bullets: ["Flexible solutions from one desk to a full office", "Wi‑Fi, air conditioning and cleaning included", "Reception and guest management"] },
  "en/day-office.html": { title: "Day office for rent in Rome", eyebrow: "FLEXIBILITY", description: "Rent a day office in Rome near Termini station: a professional private workspace for just one day, with internet, reception and services included.", kind: "service", bullets: ["Fast booking", "Private setting", "Services and connectivity included"] },
  "en/temporary-office.html": { title: "Temporary office for rent in Rome", eyebrow: "TAILORED SOLUTIONS", description: "Rent a temporary office in Rome for weeks or months: flexible agreements, predictable costs and no upfront investment, near Termini station.", kind: "service", bullets: ["Flexible agreements", "Predictable costs", "Professional image"] },
  "en/course-rooms.html": { title: "Meeting and training room hire in Rome", eyebrow: "MEET IN ROME", description: "Meeting and training rooms for hire in Rome near Termini: from €25 per hour, half day €70, full day €100 + VAT. Screen, video conferencing, reception.", kind: "rooms", bullets: ["Screen and video conferencing", "Flexible layouts", "Reception support"] },
  "en/domiliation-services.html": { title: "Registered office & mailing address services", eyebrow: "YOUR ADDRESS IN ROME", description: "Registered office, business mailing address and professional address in Rome: mail handling and a reception team, steps from Termini station.", kind: "service", bullets: ["Business mailing address", "Registered office", "Professional and local unit addresses"] },
  "en/postal-domiliation.html": { title: "Business mailing address in Rome", eyebrow: "BUSINESS MAIL", description: "Business mailing address in Rome: receive and safeguard company mail at a professional address, separate from your home. Online activation.", kind: "service", bullets: ["New-mail notifications", "Confidential safekeeping", "Collection or forwarding on request"] },
  "en/legal-headquarters-domiliation.html": { title: "Registered office address in Rome", eyebrow: "REGISTERED OFFICE", description: "Registered office address in Rome, Via Venti Settembre near Termini: for companies and sole proprietors, mail handling and online activation.", kind: "legal" },
  "en/professional-domiliation.html": { title: "Professional business address in Rome", eyebrow: "FOR PROFESSIONALS", description: "Professional business address in Rome, separate from your home: mail reception at Palazzo Gentiloni, a few minutes from Termini station.", kind: "service", bullets: ["Use of professional address", "Mail management", "Credible business image"] },
  "en/sole-proprietorship-domiliation.html": { title: "Sole proprietor business address in Rome", eyebrow: "FOR ENTREPRENEURS", description: "Business address in Rome for sole proprietors: a professional address for your business and mail management, with agreements from 3 to 48 months.", kind: "service", bullets: ["Business address", "Mail management", "Tailored add-on services"] },
  "en/local-unit-domiliation.html": { title: "Local unit address in Rome", eyebrow: "A PRESENCE IN ROME", description: "Local unit address in Rome: open a presence in the city centre with a professional address, mail reception and document support.", kind: "service", bullets: ["Central Rome address", "Document support", "Workspaces on request"] },
  "en/change-registered-office-rome.html": { title: "Change registered office in Rome: guide", eyebrow: "PRACTICAL GUIDE", description: "Changing your registered office to Rome: resolution, Business Register filing within 30 days, documents, costs and mistakes to avoid. Activate online.", kind: "guide" },
  "en/startup-registered-office-rome.html": { title: "Registered office for startups in Rome", eyebrow: "FOR STARTUPS AND NEW COMPANIES", description: "Registered office for startups and S.r.l.s. in Rome without renting an office: how to state it in the deed, when it fits, 3 to 48 month agreements.", kind: "guide" },
  "en/foreign-company-registered-office-rome.html": { title: "Foreign company registered office, Rome", eyebrow: "FOR FOREIGN COMPANIES AND SHAREHOLDERS", description: "Registered office in Rome for foreign companies and shareholders: branch or Italian company, documents required, Italian tax code and mail handling.", kind: "guide" },
  "en/virtual-registered-office-rome.html": { title: "Virtual registered office Rome: cost, limits", eyebrow: "REGISTERED OFFICE AND VAT NUMBER", description: "Virtual registered office in Rome: what it allows and what it does not, VAT number and tax domicile, public prices and how to spot a reliable offer.", kind: "guide" },
  "en/virtual-secretary.html": { title: "Virtual secretary in Rome", eyebrow: "ALWAYS AVAILABLE", description: "Virtual secretary in Rome: a dedicated number, calls answered in your company’s name and message forwarding, for businesses and professionals.", kind: "secretary", bullets: ["Personalised answering", "Message forwarding", "Flexible support"] },
  "en/pricing.html": { title: "Registered office Rome: pricing and offers", eyebrow: "PRICING", description: "All our offers: registered office and local unit addresses, offices and services. Online activation with PayPal, Stripe, SumUp or bank transfer.", kind: "pricing" },
  "en/activate.html": { title: "Activate your business address service", eyebrow: "ONLINE ACTIVATION", description: "Complete the request form, verify your phone number with an SMS code and pay by PayPal, Stripe, SumUp or bank transfer.", kind: "activation" },
  "en/domiciliation-request.html": { title: "Domiciliation request", eyebrow: "ONLINE FORM", description: "Complete the domiciliation request form and confirm your mobile number with the SMS code.", kind: "request", noIndex: true },
  "en/contact.html": { title: "Let’s discuss your next office", eyebrow: "CONTACT", description: "Contact Roma Office Sharing for offices, rooms and registered office services in Rome near Termini. Via Venti Settembre 118, tel. +39 06 2111 6268.", kind: "contact" },
  "en/where-we-are.html": { title: "Where we are: Via Venti Settembre 118, Rome", eyebrow: "FIND US", description: "Roma Office Sharing is at Via Venti Settembre 118, 00187 Rome, on the first floor of Palazzo Gentiloni, minutes from Termini.", kind: "location" },
  "en/about.html": { title: "The place where businesses grow", eyebrow: "ABOUT US", description: "Cube Engineering s.r.l., the company behind Roma Office Sharing's offices, registered addresses and services.", kind: "about" },
  "en/privacy.html": { title: "Privacy Notice", eyebrow: "PRIVACY", description: "Information on personal data processing under EU Regulation 2016/679.", kind: "privacy" },
  "en/cookie-policy.html": { title: "Cookie Policy", eyebrow: "PRIVACY", description: "Information about cookies used by this website and your choices.", kind: "cookies" },
  "en/testimonials.html": { title: "What clients say", eyebrow: "TESTIMONIALS", description: "Reviews and experiences of companies and professionals who use the offices and registered office services of Roma Office Sharing in Rome.", kind: "testimonials" },
  "en/404.html": { title: "Page not found", eyebrow: "ERROR 404", description: "The page you are looking for is unavailable.", kind: "service" },
};
export const pages: Record<string, PageDef> = { ...itPages, ...translations };

export function resolvePath(parts?: string[]) {
  if (parts?.join("/") === "en") return { key: "en/index.html", lang: "en" as Lang };
  if (!parts?.length) return { key: "index.html", lang: "it" as Lang };
  const key = parts.join("/");
  if (pages[key]) return { key, lang: key.startsWith("en/") ? "en" as Lang : "it" as Lang };
  return { key: parts[0] === "en" ? "en/404.html" : "404.html", lang: parts[0] === "en" ? "en" as Lang : "it" as Lang };
}
export function hrefFor(key: string) { return key === "index.html" ? "/" : `/${key}`; }
export function alternateFor(key: string) { return hrefFor((routeMap[key] || reverseRouteMap[key]) ?? "index.html"); }

export const privacySections = {
  it: [
    ["1. Titolare del trattamento", "Il Titolare del trattamento è Cube Engineering s.r.l., con sede legale in Via San Martino Della Battaglia, 31 - 00185 Roma, contattabile all’indirizzo cubeng@pec.it e al numero +39 06 21116268."],
    ["2. Tipologie di dati trattati", "Trattiamo dati identificativi e di contatto, dati contenuti nelle comunicazioni, dati contrattuali e di pagamento, dati tecnici di navigazione e, per la verifica telefonica degli ordini e l’accesso all’Area Clienti, numero di cellulare ed esito dei codici OTP inviati via SMS. Nel modulo Contatti utilizziamo inoltre Google reCAPTCHA, che riceve il tuo indirizzo IP e dati sul comportamento di navigazione per calcolare un punteggio antispam. L’assistente virtuale del sito (chat “Chiedi a noi”) tratta i messaggi che scrivi e le risposte precedenti della stessa conversazione; per proteggerlo da abusi, Google reCAPTCHA riceve il tuo indirizzo IP e dati sul comportamento di navigazione per calcolare un punteggio antispam. Ti chiediamo di non inserire dati personali o sensibili nei messaggi."],
    ["3. Finalità e basi giuridiche", "I dati sono trattati per rispondere alle richieste e adottare misure precontrattuali, anche tramite l’assistente virtuale del sito, che fornisce informazioni generali sui nostri servizi, e analizzare, in forma non identificativa, le domande ad esso rivolte per migliorare il servizio, in base al legittimo interesse; eseguire contratti e fornire i servizi; adempiere obblighi legali, fiscali e contabili; tutelare diritti e prevenire abusi, incluso l’uso di Google reCAPTCHA nel modulo Contatti e nell’assistente virtuale, in base al legittimo interesse; inviare comunicazioni promozionali e usare cookie non necessari esclusivamente previo consenso."],
    ["4. Modalità del trattamento e sicurezza", "Il trattamento avviene con strumenti cartacei e informatici, secondo principi di liceità, correttezza, trasparenza, minimizzazione e limitazione della conservazione. Sono adottate misure tecniche e organizzative adeguate, inclusi controllo degli accessi, cifratura ove appropriata, backup e registrazione degli eventi."],
    ["5. Destinatari e trasferimenti", "I dati possono essere comunicati a personale autorizzato, consulenti e ai fornitori che rendono possibile il servizio: hosting e database (Supabase), gestori dei pagamenti online (Stripe, PayPal, SumUp), invio SMS per la verifica telefonica (Twilio e/o Aruba), invio delle email, Google reCAPTCHA per la protezione dal traffico automatizzato, Anthropic, fornitore di servizi di intelligenza artificiale, per elaborare i messaggi inviati all’assistente virtuale e generare la risposta e, solo se autorizzato dal banner cookie, Google Tag Manager per le statistiche; tutti nominati responsabili del trattamento ove richiesto. I dati sono comunicati alle autorità competenti quando previsto dalla legge. Stripe, PayPal, Twilio, Google e Anthropic hanno sede anche fuori dallo Spazio Economico Europeo e possono trattare dati altrove: il trasferimento avviene sulla base delle garanzie adottate da ciascun fornitore, quali il quadro Data Privacy Framework UE-USA o le Clausole Contrattuali Standard della Commissione Europea."],
    ["6. Periodo di conservazione", "Le richieste di contatto sono conservate fino a 24 mesi; i dati contrattuali, fiscali e di pagamento per 10 anni; log OTP normalmente per 12 mesi; documenti firmati per la durata prevista dalla legge o necessaria alla tutela dei diritti; preferenze cookie per 6 mesi. Alla scadenza i dati sono cancellati o anonimizzati. Le domande rivolte all’assistente virtuale e le relative risposte sono conservate per 12 mesi, senza indirizzo IP né identificativi dell’utente (solo un codice casuale che raggruppa le domande di una stessa conversazione), al solo scopo di migliorare le risposte e comprendere le esigenze di chi visita il sito; poi sono cancellate automaticamente. Ti chiediamo di non scrivere dati personali nei messaggi. Il nostro server tiene inoltre in memoria, per i limiti di utilizzo, l’indirizzo IP e registra dati tecnici senza il testo (numero di token ed eventuali errori). Il fornitore di intelligenza artificiale conserva i dati secondo le proprie condizioni."],
    ["7. Natura del conferimento", "Il conferimento dei dati contrassegnati come obbligatori è necessario per rispondere o fornire il servizio. Il mancato conferimento impedisce di procedere. Il consenso marketing e cookie è facoltativo e revocabile senza pregiudicare i trattamenti precedenti."],
    ["8. Diritti dell’interessato", "Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opposizione, nonché revocare il consenso, scrivendo a cubeng@pec.it o chiamando +39 06 21116268. Hai diritto di proporre reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it)."],
    ["9. Aggiornamenti e processo decisionale", "Non utilizziamo processi decisionali esclusivamente automatizzati che producano effetti giuridici. L’assistente virtuale è un sistema di intelligenza artificiale: le sue risposte hanno solo valore informativo, possono contenere errori e non sono vincolanti; per attivazioni, pagamenti e questioni personali ti mettiamo in contatto con una persona. La presente informativa può essere aggiornata; la data dell’ultima revisione è 10 dicembre 2026."],
  ],
  en: [
    ["1. Data controller", "The controller is Cube Engineering s.r.l., registered office at Via San Martino Della Battaglia, 31 - 00185 Rome, available at cubeng@pec.it and +39 06 21116268."],
    ["2. Categories of data", "We process identification and contact details, correspondence, contract and payment data, technical browsing data and, for order phone verification and Customer Area sign-in, mobile number and SMS OTP outcomes. The Contact form also uses Google reCAPTCHA, which receives your IP address and browsing-behaviour data to compute an anti-spam score. The site’s virtual assistant (“Ask us” chat) processes the messages you write and the earlier messages of the same conversation; to protect it from abuse, Google reCAPTCHA receives your IP address and browsing-behaviour data to compute an anti-spam score. Please do not enter personal or sensitive data in your messages."],
    ["3. Purposes and legal bases", "Data is processed to respond to enquiries and take pre-contractual steps, including through the site’s virtual assistant, which provides general information about our services, and analyse, in non-identifying form, the questions put to it in order to improve the service, under legitimate interest; perform contracts and provide services; comply with legal, tax and accounting obligations; protect legal rights and prevent abuse, including the use of Google reCAPTCHA on the Contact form and in the virtual assistant, under legitimate interest; and send marketing or use non-essential cookies only with consent."],
    ["4. Processing and security", "Processing uses paper and electronic systems in accordance with lawfulness, fairness, transparency, minimisation and storage limitation. Appropriate safeguards include access controls, encryption where appropriate, backups and event logging."],
    ["5. Recipients and transfers", "Data may be disclosed to authorised staff, advisers and the suppliers that make the service possible: hosting and database (Supabase), online payment processors (Stripe, PayPal, SumUp), SMS delivery for phone verification (Twilio and/or Aruba), email delivery, Google reCAPTCHA for protection against automated traffic, Anthropic, an artificial-intelligence service provider, to process the messages sent to the virtual assistant and generate the reply and, only if authorised via the cookie banner, Google Tag Manager for analytics; all appointed as processors where required. Data is disclosed to competent authorities when legally required. Stripe, PayPal, Twilio, Google and Anthropic are also based outside the European Economic Area and may process data elsewhere: the transfer relies on the safeguards adopted by each supplier, such as the EU-U.S. Data Privacy Framework or the European Commission's Standard Contractual Clauses."],
    ["6. Retention", "Enquiries are retained for up to 24 months; contractual, tax and payment records for 10 years; OTP logs normally for 12 months; signed documents for the legally required period or as needed to protect rights; cookie preferences for 6 months. Data is then erased or anonymised. Questions put to the virtual assistant and the replies are kept for 12 months, without IP address or any user identifier (only a random code that groups the questions of one conversation), solely to improve the answers and understand what visitors need; they are then deleted automatically. Please do not write personal data in your messages. Our server also keeps your IP address in memory only, for usage limits, and logs technical data without the text (token counts and any errors). The artificial-intelligence provider retains data under its own terms."],
    ["7. Requirement to provide data", "Fields marked mandatory are needed to reply or provide a service. Without them we cannot proceed. Marketing and cookie consent is optional and may be withdrawn without affecting prior processing."],
    ["8. Your rights", "You may request access, correction, erasure, restriction, portability and object, or withdraw consent, by emailing cubeng@pec.it or calling +39 06 21116268. You may complain to the Italian Data Protection Authority (www.garanteprivacy.it)."],
    ["9. Updates and automated decisions", "We do not use solely automated decisions producing legal effects. The virtual assistant is an artificial-intelligence system: its answers are informational only, may contain errors and are not binding; for activations, payments and personal matters we put you in touch with a person. This notice may be updated; last revised 10 December 2026."],
  ],
};
