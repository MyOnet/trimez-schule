-- Einstieg einer Schule und Prüfungen für alle:
--   Einrichtungs-Assistent (erledigte Schritte), Übungsklasse für Lehrpersonen,
--   Nachteilsausgleich, Aufgabenpools, Bewertungsraster, Frühwarnung (Schwellen), Herkunft von Material (Moodle, OneDrive).

-- Einrichtungs-Assistent: Schritte, die die Administration als erledigt oder «später» markiert hat
ALTER TABLE schule ADD COLUMN einrichtung jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Frühwarnung: Schwellen der Schule (leer = Standard)
ALTER TABLE schule ADD COLUMN fruehwarnung jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Übungsklasse: gehört einer Lehrperson, zählt in keiner Auswertung, Übungsschüler/innen haben keine echte E-Mail
ALTER TABLE klasse ADD COLUMN uebung_von uuid REFERENCES person(id) ON DELETE CASCADE;
ALTER TABLE person ADD COLUMN uebung_von uuid REFERENCES person(id) ON DELETE CASCADE;
CREATE INDEX person_uebung ON person (uebung_von) WHERE uebung_von IS NOT NULL;

-- Nachteilsausgleich: was in Prüfungen gilt. Keine Diagnosen, nur die Massnahmen.
CREATE TABLE nachteilsausgleich (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid PRIMARY KEY REFERENCES person(id) ON DELETE CASCADE,
  zeit_prozent smallint NOT NULL DEFAULT 0 CHECK (zeit_prozent BETWEEN 0 AND 100),
  rechner boolean NOT NULL DEFAULT false,          -- Taschenrechner auch, wenn er sonst nicht erlaubt ist
  gross boolean NOT NULL DEFAULT false,            -- grössere Schrift
  vorlesen boolean NOT NULL DEFAULT false,         -- Text vorlesen lassen (Sprachausgabe des Geräts)
  pausen boolean NOT NULL DEFAULT false,           -- Pausen erlaubt (Lehrperson sieht den Hinweis)
  ruhig boolean NOT NULL DEFAULT false,            -- separater Raum
  bemerkung text NOT NULL DEFAULT '' CHECK (length(bemerkung) <= 500),
  gueltig_bis date,
  erfasst_von uuid REFERENCES person(id) ON DELETE SET NULL,
  geaendert_am timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE versuch ADD COLUMN ausgleich jsonb;   -- beim Beginn angewendete Massnahmen

-- Aufgabenpool: Teile mit gleichem Pool-Namen sind Varianten; jede Person bekommt «ziehen» davon (Einstellung der Prüfung)
ALTER TABLE pruefung_teil ADD COLUMN pool text NOT NULL DEFAULT '' CHECK (length(pool) <= 40);

-- Bewertungsraster: gewählte Stufe pro Kriterium (Index → Index)
ALTER TABLE korrektur ADD COLUMN raster jsonb;

-- Herkunft von Material: Moodle-Kurs oder OneDrive
ALTER TABLE material ADD COLUMN herkunft jsonb;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['nachteilsausgleich'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
