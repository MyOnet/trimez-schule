-- Elterngespräche und Sprechstunden: Lehrpersonen geben Zeitfenster frei (in Abschnitte geteilt),
-- Eltern (für ihre Kinder) oder Schülerinnen und Schüler buchen einen Abschnitt.
CREATE TABLE sprechstunde (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  lehrperson_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  beginn timestamptz NOT NULL,
  ende timestamptz NOT NULL CHECK (ende > beginn AND ende <= beginn + interval '10 hours'),
  dauer_min smallint NOT NULL CHECK (dauer_min BETWEEN 5 AND 120),
  ort text NOT NULL DEFAULT '' CHECK (length(ort) <= 80),
  arten text[] NOT NULL DEFAULT '{vor_ort}' CHECK (arten <@ ARRAY['vor_ort','online','telefon']::text[] AND cardinality(arten) > 0),
  fuer text NOT NULL DEFAULT 'eltern' CHECK (fuer IN ('eltern','schueler','beide')),
  hinweis text NOT NULL DEFAULT '' CHECK (length(hinweis) <= 300),
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sprechstunde_lp ON sprechstunde (lehrperson_id, beginn);
CREATE TABLE sprechtermin (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  sprechstunde_id uuid NOT NULL REFERENCES sprechstunde(id) ON DELETE CASCADE,
  beginn timestamptz NOT NULL,
  gebucht_von uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  kind_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  art text NOT NULL DEFAULT 'vor_ort' CHECK (art IN ('vor_ort','online','telefon')),
  anliegen text NOT NULL DEFAULT '' CHECK (length(anliegen) <= 500),
  storniert_am timestamptz,
  storniert_von uuid REFERENCES person(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sprechtermin_frei ON sprechtermin (sprechstunde_id, beginn) WHERE storniert_am IS NULL;
CREATE INDEX sprechtermin_person ON sprechtermin (gebucht_von);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['sprechstunde','sprechtermin'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
