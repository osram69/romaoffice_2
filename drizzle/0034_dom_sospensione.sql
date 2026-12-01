-- Avviso di scadenza e PEC di sospensione: il sito ricorda QUANDO sono stati inviati (prima c'era solo un sì/no
-- per l'avviso e nessuna traccia per la sospensione). Entrambe le date si azzerano quando cambia la scadenza
-- della domiciliazione (cliente che ha pagato). Il testo inviato della sospensione resta in testo_sospensione (già presente).
-- Esegui questo script su Supabase PRIMA di pubblicare la versione del sito che usa le colonne.
ALTER TABLE "dom_clients" ADD COLUMN IF NOT EXISTS "scadenza_inviata_at" timestamp with time zone;
ALTER TABLE "dom_clients" ADD COLUMN IF NOT EXISTS "sospensione_inviata_at" timestamp with time zone;
