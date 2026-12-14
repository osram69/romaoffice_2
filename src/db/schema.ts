import { type AnyPgColumn, bigint, boolean, date, integer, jsonb, pgEnum, pgTable, serial, text, timestamp, varchar, uuid, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const orderStatus = pgEnum("order_status", ["pending", "paid", "filled", "signed", "cancelled"]);
export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(), lang: varchar("lang", { length: 2 }).notNull().default("it"),
  name: text("name").notNull(), email: text("email").notNull(), phone: text("phone"),
  subject: text("subject").notNull(), message: text("message").notNull(), consent: boolean("consent").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(), publicId: varchar("public_id", { length: 64 }).notNull().unique(),
  email: text("email").notNull(), phone: text("phone"), service: text("service").notNull(),
  durationMonths: integer("duration_months").notNull(), amountCents: integer("amount_cents").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("eur"),
  provider: varchar("provider", { length: 16 }), providerReference: text("provider_reference"),
  paymentMethod: varchar("payment_method", { length: 20 }),
  accessTokenHash: text("access_token_hash"), quoteData: jsonb("quote_data"),
  termsVersion: text("terms_version"), termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsText: text("terms_text"), requestEmailSentAt: timestamp("request_email_sent_at", { withTimezone: true }),
  adminEmailSentAt: timestamp("admin_email_sent_at", { withTimezone: true }), checkoutUrl: text("checkout_url"),
  status: orderStatus("status").notNull().default("pending"), formData: jsonb("form_data"), signaturePath: text("signature_path"),
  // Set once, at checkout-session creation, from the site's payments-test-mode toggle at that
  // moment — never re-read live, so flipping the toggle later can't make verification/webhooks
  // look up a sandbox session with live credentials (or vice versa).
  testMode: boolean("test_mode").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const otpVerifications = pgTable("otp_verifications", {
  id: serial("id").primaryKey(), orderPublicId: varchar("order_public_id", { length: 64 }).notNull(),
  phone: text("phone").notNull(), codeHash: text("code_hash").notNull(), sends: integer("sends").notNull().default(1), sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(), attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Online domiciliation requests (popup / request page): the SMS code verified on the mobile number acts as the signature.
export const domiciliationRequests = pgTable("domiciliation_requests", {
  id: serial("id").primaryKey(), publicId: varchar("public_id", { length: 64 }).notNull().unique(), tokenHash: text("token_hash").notNull(),
  service: text("service").notNull(), lang: varchar("lang", { length: 2 }).notNull().default("it"),
  email: text("email").notNull(), phone: text("phone").notNull(), formData: jsonb("form_data").notNull(),
  status: text("status").notNull().default("draft"), codeHash: text("code_hash"),
  sends: integer("sends").notNull().default(0), attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }), expiresAt: timestamp("expires_at", { withTimezone: true }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }), submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Customer accounts are provisioned by staff, never inferred from a public email address.
export const customers = pgTable("customers", {
  id: uuid("id").defaultRandom().primaryKey(), email: text("email").notNull().unique(),
  name: text("name").notNull(), companyName: text("company_name"), phone: text("phone").notNull(),
  passwordHash: text("password_hash"), locale: varchar("locale", { length: 2 }).notNull().default("it"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});
export const customerChallenges = pgTable("customer_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(), codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0), sends: integer("sends").notNull().default(1),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});
export const customerSessions = pgTable("customer_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const customerPasswordTokens = pgTable("customer_password_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});
export const customerContracts = pgTable("customer_contracts", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  title: text("title").notNull(), titleEn: text("title_en").notNull(),
  reference: text("reference").notNull(), storageKey: text("storage_key").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const customerAudit = pgTable("customer_audit", {
  id: serial("id").primaryKey(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  event: varchar("event", { length: 60 }).notNull(), documentId: uuid("document_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const authLimits = pgTable("auth_limits", {
  key: varchar("key", { length: 64 }).primaryKey(), count: integer("count").default(1).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// All published and charged prices are read from these tables, never from UI constants.
export const serviceCatalog = pgTable("service_catalog", {
  code: varchar("code", { length: 30 }).primaryKey(),
  vatBps: integer("vat_bps").notNull().default(2200),
  additionalDiscountBps: integer("additional_discount_bps").notNull().default(1000),
  newActivationDiscountBps: integer("new_activation_discount_bps").notNull().default(0),
  // Admin on/off switch for the two legal_unit discounts below, configurable in Configurazione
  // Web — when off, every trace (price calculation, site wording, PDF fields, emails) disappears,
  // not just the discount amount. Postal never offers either discount at all (pricing.ts hardcodes
  // that regardless of these columns), so these only have an effect on the legal_unit row.
  additionalDiscountEnabled: boolean("additional_discount_enabled").notNull().default(true),
  newActivationDiscountEnabled: boolean("new_activation_discount_enabled").notNull().default(true),
  offerValidUntil: timestamp("offer_valid_until", { withTimezone: true }),
  includedOpenings: integer("included_openings").notNull().default(5),
  termsRevision: text("terms_revision").notNull(), active: boolean("active").notNull().default(true),
  // Smart-Start (3+24 / 6+24 two-tranche legal_unit agreements) has a fixed structure that
  // bypasses the normal per-tier pricing, so it's just an on/off flag rather than a servicePrices row.
  smart3x24Active: boolean("smart_3x24_active").notNull().default(true),
  smart6x24Active: boolean("smart_6x24_active").notNull().default(true),
});
// Single-row site-wide toggles (id is always 1) for site behavior that isn't tied to a
// specific service's pricing — e.g. which payment methods appear at checkout.
export const siteConfig = pgTable("site_config", {
  id: integer("id").primaryKey().default(1),
  // Stripe and SumUp are both just "pay by card" to a customer, so the site only ever shows one
  // under a single "Carta di credito" label — they're mutually exclusive by construction (one
  // column, not two booleans that could both end up true) rather than relying on admin discipline.
  // "none" turns the card option off entirely without touching paypalEnabled/bankTransferEnabled.
  cardProcessor: varchar("card_processor", { length: 10 }).notNull().default("stripe"),
  paypalEnabled: boolean("paypal_enabled").notNull().default(true),
  bankTransferEnabled: boolean("bank_transfer_enabled").notNull().default(true),
  // Extra discount granted only when the customer completes the self-service online activation
  // flow (ActivationFlow) — not when staff quote or process a request manually.
  onlineDiscountEnabled: boolean("online_discount_enabled").notNull().default(false),
  onlineDiscountBps: integer("online_discount_bps").notNull().default(1000),
  // Sandbox switches (Configurazione Web): when on, checkout/verification uses the *_TEST
  // credentials (see src/lib/payments.ts) instead of the live ones. Deliberately NOT hidden from
  // the public checkout while sandboxed — staff's explicit choice, flagged instead by a "TEST"
  // badge next to the method's name — so treat it as "this is in a testing window" when flipping
  // it on. One flag for cardProcessor (applies to whichever of Stripe/SumUp is selected, since only
  // one can ever be active) plus one for PayPal.
  cardProcessorTestMode: boolean("card_processor_test_mode").notNull().default(false),
  paypalTestMode: boolean("paypal_test_mode").notNull().default(false),
  smsBypassEnabled: boolean("sms_bypass_enabled").notNull().default(true),
  // "Affitto mensile sala": while on, the rooms page (title, text, FAQ, structured data) also advertises the monthly
  // rental; turn it off when no room is left to rent so the site stops attracting those searches.
  roomsMonthlyEnabled: boolean("rooms_monthly_enabled").notNull().default(false),
  // Network scanner (eSCL) reached by the "Allega" mail-scan panel on the domiciliazioni
  // dashboard — one shared physical scanner for the whole office, so its address/defaults are
  // configured once here rather than per-operator/browser. Per-scan choices (color/source/dpi)
  // still start from these but can be overridden in the panel for a single scan.
  scannerHost: text("scanner_host"),
  scannerPort: integer("scanner_port"),
  scannerHttps: boolean("scanner_https").notNull().default(false),
  scannerColorDefault: varchar("scanner_color_default", { length: 10 }).notNull().default("gray"),
  scannerSourceDefault: varchar("scanner_source_default", { length: 20 }).notNull().default("platen"),
  scannerResolutionDefault: integer("scanner_resolution_default").notNull().default(200),
  // Admin-editable base template for the "richiesta ritiro corrispondenza" email (see
  // src/lib/dom-ritiro-email.ts) — null until an admin customizes it in Configurazione Web, in
  // which case DEFAULT_RITIRO_EMAIL_HTML there is used instead.
  ritiroTestoTemplate: text("ritiro_testo_template"),
  // Subject template for the same email; "{ragioneSociale}" is replaced per company. Null = default.
  ritiroOggettoTemplate: text("ritiro_oggetto_template"),
  // AES-256-CTR encrypted (dom-archive.ts encryptBytes/decryptBytes) PNG of the domiciliatario's
  // signature stamp, used by the contract-processing tool to sign the "Timbro e firma
  // DOMICILIATARIO" page. Lives in the database, not a file: this repo's git history is public, so
  // it must never be committed, and a DB row (unlike a file under public_html/hbuilds) survives
  // every redeploy without needing its own persistent-storage arrangement.
  firmaDomiciliatarioPng: text("firma_domiciliatario_png"),
});
export const servicePrices = pgTable("service_prices", {
  id: serial("id").primaryKey(), service: varchar("service", { length: 30 }).notNull().references(() => serviceCatalog.code),
  months: integer("months").notNull(), listCents: integer("list_cents").notNull(), offerCents: integer("offer_cents"),
  newActivation: boolean("new_activation").notNull().default(false),
  // Defaults true (unlike newActivation) because the additional-domiciliation discount used to
  // apply unconditionally to every tier; this preserves that behavior for existing rows until an
  // admin opts a tier out, rather than silently disabling the discount everywhere on migration.
  additionalDomiciliation: boolean("additional_domiciliation").notNull().default(true),
  active: boolean("active").notNull().default(true),
}, table => [uniqueIndex("service_duration_unique").on(table.service, table.months)]);
export const serviceAddons = pgTable("service_addons", {
  code: varchar("code", { length: 50 }).primaryKey(), service: varchar("service", { length: 30 }).notNull().references(() => serviceCatalog.code),
  titleIt: text("title_it").notNull(), titleEn: text("title_en").notNull(),
  priceCents: integer("price_cents").notNull(), annualCents: integer("annual_cents").notNull().default(0),
  billing: varchar("billing", { length: 20 }).notNull(), maxQuantity: integer("max_quantity").notNull().default(1),
  selectable: boolean("selectable").notNull().default(false), sortOrder: integer("sort_order").notNull().default(0),
});
export const standardOfferRequests = pgTable("standard_offer_requests", {
  id: uuid("id").primaryKey(), service: varchar("service", { length: 30 }).notNull(),
  title: varchar("title", { length: 4 }).notNull(), firstName: text("first_name").notNull(), lastName: text("last_name").notNull(),
  email: text("email").notNull(), lang: varchar("lang", { length: 2 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("sending"), payloadHash: text("payload_hash").notNull(),
  attachmentHash: text("attachment_hash"), catalogSnapshot: jsonb("catalog_snapshot"), messageId: text("message_id"), errorCode: text("error_code"),
  consentAt: timestamp("consent_at", { withTimezone: true }).defaultNow().notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Staff accounts for the internal management dashboards (pricing, domiciliazioni).
// "admin" can reach every dashboard; "operatore" is restricted to domiciliazioni + chat;
// "commercialista" (accountant) only sees the encrypted accounting area.
export const staffRole = pgEnum("staff_role", ["admin", "operatore", "commercialista"]);
export const staffUsers = pgTable("staff_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: varchar("username", { length: 60 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: staffRole("role").notNull().default("operatore"),
  active: boolean("active").notNull().default(true),
  // Set when an admin creates the account or resets the password: the user must pick a new one before doing anything else.
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  // Where the login code (two-factor step) is sent. Null: the user still logs in with the password alone.
  email: text("email"),
});
export const staffSessions = pgTable("staff_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
// Password accepted, code emailed, session not created yet. The cookie holds the raw token; only its hash is stored.
export const staffLoginChallenges = pgTable("staff_login_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(), codeHash: text("code_hash").notNull(),
  nextPath: text("next_path").notNull().default(""),
  attempts: integer("attempts").notNull().default(0), sends: integer("sends").notNull().default(1),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Encrypted accounting area ("Contabilità"): sections hold files that are stored AES-256-GCM encrypted on disk.
export const contabSections = pgTable("contab_sections", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const contabFiles = pgTable("contab_files", {
  id: serial("id").primaryKey(),
  sectionId: integer("section_id").notNull().references(() => contabSections.id),
  originalName: text("original_name").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  storedName: varchar("stored_name", { length: 36 }).notNull().unique(),
  uploadedBy: varchar("uploaded_by", { length: 60 }).notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
});
// Download log; fileId is nulled (fileName kept) when the file is deleted.
export const contabDownloads = pgTable("contab_downloads", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id").references(() => contabFiles.id, { onDelete: "set null" }),
  fileName: text("file_name").notNull(),
  username: varchar("username", { length: 60 }).notNull(),
  downloadedAt: timestamp("downloaded_at", { withTimezone: true }).defaultNow().notNull(),
});
// Single-row table (id = 1, enforced by a CHECK in the SQL migration): the second password that unlocks the area.
export const contabAccess = pgTable("contab_access", {
  id: integer("id").primaryKey(),
  passwordHash: text("password_hash").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
// Active unlocks: bound to the staff session they were created in, expire after inactivity.
export const contabUnlocks = pgTable("contab_unlocks", {
  id: uuid("id").defaultRandom().primaryKey(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  userId: uuid("user_id").notNull().references(() => staffUsers.id, { onDelete: "cascade" }),
  sessionTokenHash: varchar("session_token_hash", { length: 64 }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// Domiciliazioni manager, ported from the legacy PHP/MySQL tool (u136588113_domiciliazioni).
export const domClients = pgTable("dom_clients", {
  id: serial("id").primaryKey(),
  legacyId: integer("legacy_id").unique(),
  ragioneSociale: text("ragione_sociale").notNull(),
  sede: integer("sede").default(1),
  emailPosta: text("email_posta").notNull().default(""),
  emailPec: text("email_pec"),
  // Invoicing data shown in the scheda (VAT number and SDI recipient code, when known): copied from online orders and
  // from the contract the customer fills in, editable by staff.
  partitaIva: text("partita_iva"),
  codiceSdi: text("codice_sdi"),
  testoScadenza: text("testo_scadenza"),
  testoProforma: text("testo_proforma"),
  testoSospensione: text("testo_sospensione"),
  testoRitiro: text("testo_ritiro"),
  ritiroInviatoAt: timestamp("ritiro_inviato_at", { withTimezone: true }),
  // When the customer uploaded the printed-and-signed contract from the Area Clienti (the file itself is
  // kept encrypted next to the other archive documents, see saveClientSignedEncrypted).
  contrattoClienteAt: timestamp("contratto_cliente_at", { withTimezone: true }),
  // Same for the administrator's identity document the customer uploads from the Area Clienti.
  docAmmClienteAt: timestamp("doc_amm_cliente_at", { withTimezone: true }),
  // "Domiciliazione aggiuntiva": an additional company of the same owner, covered by the contract variant with the
  // additional-domiciliation discount. capofilaId points to the (active) company it depends on; if that one stops
  // being active the dependants are flagged in the "Attive" list.
  aggiuntiva: boolean("aggiuntiva").notNull().default(false),
  capofilaId: integer("capofila_id").references((): AnyPgColumn => domClients.id, { onDelete: "set null" }),
  amministratore: text("amministratore"),
  telefonoAmm: text("telefono_amm"),
  personaRif: text("persona_rif"),
  telefono: text("telefono"),
  telefonoUrg: text("telefono_urg"),
  inizioDom: date("inizio_dom"),
  scadenzaDom: date("scadenza_dom"),
  scadenzaPagamento: date("scadenza_pagamento"),
  contrFirmato: boolean("contr_firmato"),
  controfirmatoInviato: boolean("controfirmato_inviato"),
  moduloCont: boolean("modulo_cont"),
  docAmmPres: boolean("doc_amm_pres"),
  allegato1Pres: boolean("allegato1_pres"),
  visuraPres: boolean("visura_pres"),
  stato: integer("stato"),
  note: text("note"),
  indSpedPosta: text("ind_sped_posta"),
  presenzaFile: integer("presenza_file").notNull().default(0),
  tipologia: integer("tipologia").notNull().default(0),
  raccoglitore: integer("raccoglitore").notNull().default(0),
  prezzoRinnovo: integer("prezzo_rinnovo"),
  // Online orders on a 6/12-month term with the offer active: what the customer paid for the first period (ex VAT, in
  // cents, after the one-off discounts). The contract prints it next to the renewal fee; null = single fee wording.
  prezzoPrimoPeriodoCents: integer("prezzo_primo_periodo_cents"),
  scadenzaInviata: boolean("scadenza_inviata"),
  // When the expiry notice and the suspension PEC went out (null: never, or sent before the date was recorded). Both
  // are cleared when the expiry date changes, i.e. when the customer has paid and a new cycle starts.
  scadenzaInviataAt: timestamp("scadenza_inviata_at", { withTimezone: true }),
  sospensioneInviataAt: timestamp("sospensione_inviata_at", { withTimezone: true }),
  // Whether the one-time "sconto attivazioni" still needs to be disclaimed away in the next
  // scadenza email. Defaults true for every client (a fresh activation is always due its first
  // renewal); staff untick it once that first renewal has actually gone through.
  primoRinnovo: boolean("primo_rinnovo").notNull().default(true),
  // Area Clienti login, set directly here by staff instead of through a separate customer
  // record: staff picks the login email during setup and sets the first password themselves
  // (or resets it later if the customer loses it) — mustChangePassword forces a change on the
  // next login either way, since the password briefly passed through staff's hands.
  areaClientiEmail: text("area_clienti_email"),
  areaClientiPasswordHash: text("area_clienti_password_hash"),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  // Several companies of the same customer can share one login email: the login lists every record with that email
  // whose password matches and, if there is more than one, asks which company to enter (see api/customer login/choose).
  // A plain index (no longer unique) keeps that lookup fast.
  index("dom_clients_area_clienti_email_idx").on(table.areaClientiEmail).where(sql`${table.areaClientiEmail} is not null`),
]);

// Area Clienti sessions/SMS-challenges, keyed directly to the domiciliazione record — replaces
// the earlier separate customers/customerSessions/customerChallenges design (kept below, unused,
// rather than dropped, to avoid a destructive migration for tables nothing reads anymore).
export const domCustomerSessions = pgTable("dom_customer_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  domClientId: integer("dom_client_id").notNull().references(() => domClients.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const domCustomerChallenges = pgTable("dom_customer_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  domClientId: integer("dom_client_id").notNull().references(() => domClients.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sends: integer("sends").notNull().default(1),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

// Draft of the contract the customer fills in online from the Area Clienti (one per domiciliazione).
// The answers contain identity-document data, so the whole JSON is kept encrypted (dom-archive's AES).
export const domContractDrafts = pgTable("dom_contract_drafts", {
  domClientId: integer("dom_client_id").primaryKey().references(() => domClients.id, { onDelete: "cascade" }),
  dataEnc: text("data_enc").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Incoming-mail scans attached via the "Allega" button (eSCL network-scanner bridge) on each
// active domiciliazione. Unlike the fixed con/mod/all/doc/avc/rev document slots on domClients
// (one file each, overwritable), a client can receive mail repeatedly, so each scan is its own
// row/encrypted file (see dom-archive.ts's saveMailScanEncrypted, keyed by this row's id).
export const domMailScans = pgTable("dom_mail_scans", {
  id: serial("id").primaryKey(),
  domClientId: integer("dom_client_id").notNull().references(() => domClients.id, { onDelete: "cascade" }),
  scannedByUsername: text("scanned_by_username"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Renewal-specific pricing shown as upsell offers in scadenza emails — deliberately separate
// from servicePrices (the public "new activation" tariffe), since renewal list prices differ.
export const domRinnovoPrezzi = pgTable("dom_rinnovo_prezzi", {
  mesi: integer("mesi").primaryKey(),
  prezzoPieno: integer("prezzo_pieno"),
  prezzoOfferta: integer("prezzo_offerta"),
  notaMensile: text("nota_mensile"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Discount codes typed by the customer in the online activation flow (Configurazione Web > Codici sconto). A percentage
// (basis points) taken off after the other discounts, first period only. services: all | legal_unit | postal. Dates are
// inclusive Rome calendar days; NULL = no limit. promoBanner: advertise the code with a banner on the public site.
export const discountCodes = pgTable("discount_codes", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull(),
  label: text("label").notNull().default(""),
  percentBps: integer("percent_bps").notNull(),
  services: varchar("services", { length: 12 }).notNull().default("all"),
  validFrom: date("valid_from", { mode: "string" }),
  validTo: date("valid_to", { mode: "string" }),
  enabled: boolean("enabled").notNull().default(true),
  promoBanner: boolean("promo_banner").notNull().default(false),
  bannerIt: text("banner_it"),
  bannerEn: text("banner_en"),
  // Contract durations the code works on, comma separated ("6,12"); NULL = every duration (migration 0030).
  months: varchar("months", { length: 40 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("discount_codes_code_uq").on(t.code)]);

/** Questions put to the site's virtual assistant and its replies (no IP, no visitor id), kept 12 months. See lib/chat-log.ts. */
export const chatRequests = pgTable("chat_requests", {
  id: serial("id").primaryKey(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  conversationId: varchar("conversation_id", { length: 64 }), lang: varchar("lang", { length: 2 }).notNull().default("it"),
  page: varchar("page", { length: 200 }), question: text("question").notNull(), answer: text("answer").notNull(),
}, t => [index("chat_requests_created_idx").on(t.createdAt), index("chat_requests_conversation_idx").on(t.conversationId)]);
