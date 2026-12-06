-- 1. Zugriffe durch RESCOOL: Jeder Zugriff des Betriebs auf Daten einer Schule wird festgehalten.
--    Eintragen kann nur der Betrieb (Eigentümerrolle, Skript scripts/zugriff.mjs); die Schule sieht die Liste, kann sie aber nicht ändern.
CREATE TABLE betriebszugriff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE,
  zeit timestamptz NOT NULL DEFAULT now(),
  person text NOT NULL CHECK (length(person) BETWEEN 2 AND 120),       -- wer bei RESCOOL
  grund text NOT NULL CHECK (length(grund) BETWEEN 5 AND 1000),        -- warum (z. B. Anfrage der Schule vom …)
  umfang text NOT NULL DEFAULT '' CHECK (length(umfang) <= 1000),      -- welche Daten
  anfrage_von text NOT NULL DEFAULT '' CHECK (length(anfrage_von) <= 200)
);
CREATE INDEX ON betriebszugriff (schule_id, zeit DESC);
ALTER TABLE betriebszugriff ENABLE ROW LEVEL SECURITY;
ALTER TABLE betriebszugriff FORCE ROW LEVEL SECURITY;
CREATE POLICY mandant ON betriebszugriff USING (schule_id = aktuelle_schule());
GRANT SELECT ON betriebszugriff TO schule_app;

-- 2. Dateien im Speicher wirklich löschen: Wird eine Datei in der Datenbank gelöscht (auch mit einer gelöschten Person),
--    kommt ihr Schlüssel auf eine Liste. Der stündliche Lauf löscht die Datei im Speicher und dann den Eintrag.
CREATE TABLE speicher_loeschliste (
  speicher_key text PRIMARY KEY,
  schule_id uuid NOT NULL,
  zeit timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE speicher_loeschliste ENABLE ROW LEVEL SECURITY;
ALTER TABLE speicher_loeschliste FORCE ROW LEVEL SECURITY;
CREATE POLICY mandant ON speicher_loeschliste USING (schule_id = aktuelle_schule());
GRANT SELECT, DELETE ON speicher_loeschliste TO schule_app;

CREATE FUNCTION speicher_vormerken() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Dieselbe Datei kann von mehreren Zeilen benutzt werden (z. B. kopiertes Material): nur löschen, wenn keine mehr darauf zeigt
  IF NOT EXISTS (SELECT 1 FROM datei WHERE speicher_key = OLD.speicher_key)
     AND NOT EXISTS (SELECT 1 FROM notiz_datei WHERE speicher_key = OLD.speicher_key) THEN
    INSERT INTO speicher_loeschliste (speicher_key, schule_id) VALUES (OLD.speicher_key, OLD.schule_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER speicher_vormerken AFTER DELETE ON datei FOR EACH ROW EXECUTE FUNCTION speicher_vormerken();
CREATE TRIGGER speicher_vormerken AFTER DELETE ON notiz_datei FOR EACH ROW EXECUTE FUNCTION speicher_vormerken();
