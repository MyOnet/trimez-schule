-- Push-Benachrichtigungen (Web Push, auch für die als App installierte Seite auf Handy und Computer).
-- Pro Gerät ein Abo; pro Person, welche Arten sie nicht will und ob der Text einer Nachricht auf dem Sperrbildschirm erscheinen darf.
CREATE TABLE push_abo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  endpoint text NOT NULL CHECK (length(endpoint) <= 1000),
  p256dh text NOT NULL CHECK (length(p256dh) <= 200),
  auth text NOT NULL CHECK (length(auth) <= 100),
  geraet text NOT NULL DEFAULT '' CHECK (length(geraet) <= 80),
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  zuletzt_ok timestamptz,
  fehler smallint NOT NULL DEFAULT 0,
  UNIQUE (schule_id, endpoint)
);
CREATE INDEX push_abo_person ON push_abo (person_id);
CREATE TABLE push_wahl (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid PRIMARY KEY REFERENCES person(id) ON DELETE CASCADE,
  aus text[] NOT NULL DEFAULT '{}',
  vorschau boolean NOT NULL DEFAULT true
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['push_abo','push_wahl'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
