-- Richieste rivolte all'assistente virtuale del sito (domanda del visitatore + risposta), per capire le esigenze dei clienti
-- di passaggio. Nessun indirizzo IP e nessun identificativo del visitatore: conversation_id è un codice casuale generato dal
-- browser per la sola conversazione in corso. Le righe più vecchie di 12 mesi vengono cancellate dal sito.
-- Esegui questo script su Supabase PRIMA di pubblicare la versione del sito che usa la tabella (senza, la chat funziona ugualmente
-- ma non salva nulla e la pagina "Richieste assistente" mostra un promemoria).
CREATE TABLE IF NOT EXISTS "chat_requests" (
  "id" serial PRIMARY KEY,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "conversation_id" varchar(64),
  "lang" varchar(2) NOT NULL DEFAULT 'it',
  "page" varchar(200),
  "question" text NOT NULL,
  "answer" text NOT NULL
);
CREATE INDEX IF NOT EXISTS "chat_requests_created_idx" ON "chat_requests" ("created_at");
CREATE INDEX IF NOT EXISTS "chat_requests_conversation_idx" ON "chat_requests" ("conversation_id");
