-- Area Clienti: la stessa email di accesso può essere usata da più società dello stesso cliente.
-- Il login cerca tutte le schede con quell'email, tiene quelle in cui la password coincide e, se sono più d'una,
-- fa scegliere la società. L'indice univoco non serve più: lo sostituiamo con uno normale (per la ricerca veloce).
-- Esegui questo script su Supabase PRIMA di pubblicare la versione del sito che lo usa.
DROP INDEX IF EXISTS "dom_clients_area_clienti_email_unique";
CREATE INDEX IF NOT EXISTS "dom_clients_area_clienti_email_idx" ON "dom_clients" USING btree ("area_clienti_email") WHERE "dom_clients"."area_clienti_email" is not null;
