-- Semesterplanung: pro Unterricht und Woche ein Thema, Ziele und eine private Notiz.
-- Aufträge, Prüfungen, Termine und freigegebenes Material erscheinen automatisch in ihrer Woche.
CREATE TABLE semesterplan_woche (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  unterricht_id uuid NOT NULL REFERENCES unterricht(id) ON DELETE CASCADE,
  woche date NOT NULL CHECK (extract(isodow FROM woche) = 1),   -- Montag
  thema text NOT NULL DEFAULT '' CHECK (length(thema) <= 160),
  ziele text NOT NULL DEFAULT '' CHECK (length(ziele) <= 2000),
  notiz text NOT NULL DEFAULT '' CHECK (length(notiz) <= 2000),   -- nur für die Lehrperson
  geaendert_von uuid REFERENCES person(id) ON DELETE SET NULL,
  geaendert_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (unterricht_id, woche)
);
-- Darf die Klasse den Plan (Thema und Ziele, ohne Notizen) sehen?
CREATE TABLE semesterplan_einstellung (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  unterricht_id uuid PRIMARY KEY REFERENCES unterricht(id) ON DELETE CASCADE,
  fuer_klasse boolean NOT NULL DEFAULT false
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['semesterplan_woche','semesterplan_einstellung'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
