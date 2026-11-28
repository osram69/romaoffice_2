-- Accesso al backend con verifica in due passaggi: dopo la password parte un codice di 6 cifre
-- all'email registrata dell'utente (staff_users.email). Chi non ha ancora un'email entra come prima.
-- Le email si impostano dalla pagina Utenti e password, oppure a mano, ad esempio:
--   UPDATE staff_users SET email = 'nome@esempio.it' WHERE username = 'patrickserra';
-- Esegui questo script su Supabase PRIMA di pubblicare la versione del sito che usa la 2FA.
ALTER TABLE "staff_users" ADD COLUMN IF NOT EXISTS "email" text;

CREATE TABLE IF NOT EXISTS "staff_login_challenges" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "staff_users"("id") ON DELETE CASCADE,
  "token_hash" varchar(64) NOT NULL UNIQUE,
  "code_hash" text NOT NULL,
  "next_path" text NOT NULL DEFAULT '',
  "attempts" integer NOT NULL DEFAULT 0,
  "sends" integer NOT NULL DEFAULT 1,
  "sent_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "consumed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
