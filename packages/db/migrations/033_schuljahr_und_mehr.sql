-- Notenexport, Schuljahreswechsel, Sprache, Unterrichtsfeedback, Wahl- und Freifächer, Sonderwochen und Lager

-- Notenexport: Kürzel des Fachs in der Schulverwaltung (schulNetz, Evento), falls es anders heisst als in RESCOOL
ALTER TABLE fach ADD COLUMN extern_kuerzel text CHECK (length(extern_kuerzel) <= 40);

-- Sprache der Oberfläche pro Person (leer = Sprache der Schule)
ALTER TABLE person ADD COLUMN sprache text CHECK (sprache IN ('de', 'fr', 'it'));
ALTER TABLE schule ADD COLUMN sprache text NOT NULL DEFAULT 'de' CHECK (sprache IN ('de', 'fr', 'it'));

-- Schuljahreswechsel: woher eine Klasse stammt (für die Nachverfolgung)
ALTER TABLE klasse ADD COLUMN vorher_id uuid REFERENCES klasse(id) ON DELETE SET NULL;

-- Unterrichtsfeedback: Antworten ohne Personenbezug; wer schon geantwortet hat, steht getrennt davon
CREATE TABLE umfrage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  unterricht_id uuid NOT NULL REFERENCES unterricht(id) ON DELETE CASCADE,
  erstellt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 160),
  fragen jsonb NOT NULL,
  offen_bis date NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE umfrage_antwort (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  umfrage_id uuid NOT NULL REFERENCES umfrage(id) ON DELETE CASCADE,
  antworten jsonb NOT NULL,
  tag date NOT NULL DEFAULT current_date           -- nur der Tag, keine Uhrzeit (Rückschlüsse vermeiden)
);
CREATE TABLE umfrage_teilnahme (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  umfrage_id uuid NOT NULL REFERENCES umfrage(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  PRIMARY KEY (umfrage_id, person_id)
);

-- Wahl- und Freifächer: Angebote einer Wahlrunde, Wahlen mit Priorität, Zuteilung
CREATE TABLE wahlrunde (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  schuljahr_id uuid NOT NULL REFERENCES schuljahr(id) ON DELETE CASCADE,   -- für welches Schuljahr die Kurse gelten
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 160),
  art text NOT NULL DEFAULT 'wahl' CHECK (art IN ('wahl', 'frei')),        -- Wahlfach (Pflicht, eins) oder Freifach (freiwillig, mehrere)
  stufen smallint[] NOT NULL DEFAULT '{}',                                    -- wer wählen darf (leer = alle)
  anzahl smallint NOT NULL DEFAULT 1 CHECK (anzahl BETWEEN 1 AND 6),          -- wie viele Kurse eine Person bekommt
  prioritaeten smallint NOT NULL DEFAULT 3 CHECK (prioritaeten BETWEEN 1 AND 6), -- wie viele Wünsche angegeben werden
  offen_von date, offen_bis date,
  status text NOT NULL DEFAULT 'entwurf' CHECK (status IN ('entwurf', 'offen', 'zugeteilt', 'abgeschlossen')),
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE wahlangebot (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  runde_id uuid NOT NULL REFERENCES wahlrunde(id) ON DELETE CASCADE,
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 120),
  beschreibung text NOT NULL DEFAULT '' CHECK (length(beschreibung) <= 2000),
  fach_id uuid REFERENCES fach(id) ON DELETE SET NULL,
  lehrperson_id uuid REFERENCES person(id) ON DELETE SET NULL,
  min smallint NOT NULL DEFAULT 8 CHECK (min >= 0),
  max smallint NOT NULL DEFAULT 24 CHECK (max >= 1),
  zeiten jsonb NOT NULL DEFAULT '[]'::jsonb,                                 -- [{ tag: 1..6, lektion: 1..16 }] für den Stundenplan
  raum text NOT NULL DEFAULT '' CHECK (length(raum) <= 30),
  unterricht_id uuid REFERENCES unterricht(id) ON DELETE SET NULL           -- nach dem Bilden der Kurse
);
CREATE TABLE wahl (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  runde_id uuid NOT NULL REFERENCES wahlrunde(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  angebot_id uuid NOT NULL REFERENCES wahlangebot(id) ON DELETE CASCADE,
  prioritaet smallint NOT NULL CHECK (prioritaet BETWEEN 1 AND 6),
  zugeteilt boolean NOT NULL DEFAULT false,
  geaendert_am timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (runde_id, person_id, angebot_id),
  UNIQUE (runde_id, person_id, prioritaet)
);

-- Sonderwochen, Lager, Exkursionen: Programm, Kosten, Einwilligung der Eltern, Notfallkontakt
CREATE TABLE anlass (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  art text NOT NULL CHECK (art IN ('sonderwoche', 'lager', 'exkursion')),
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 160),
  ort text NOT NULL DEFAULT '' CHECK (length(ort) <= 160),
  von date NOT NULL, bis date NOT NULL CHECK (bis >= von),
  programm text NOT NULL DEFAULT '' CHECK (length(programm) <= 20000),
  kosten numeric(8,2) CHECK (kosten >= 0),
  zahlbar_bis date,
  einwilligung boolean NOT NULL DEFAULT true,          -- Einwilligung der Eltern nötig (bei Minderjährigen)
  antwort_bis date,
  verantwortlich_id uuid REFERENCES person(id) ON DELETE SET NULL,
  begleitung text NOT NULL DEFAULT '' CHECK (length(begleitung) <= 500),
  notfallnummer text NOT NULL DEFAULT '' CHECK (length(notfallnummer) <= 40),  -- Nummer der Leitung vor Ort
  klassen uuid[] NOT NULL DEFAULT '{}',
  erstellt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE anlass_teilnahme (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  anlass_id uuid NOT NULL REFERENCES anlass(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  einwilligung text NOT NULL DEFAULT 'offen' CHECK (einwilligung IN ('offen', 'ja', 'nein')),
  bestaetigt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  bestaetigt_am timestamptz,
  notfallkontakt text NOT NULL DEFAULT '' CHECK (length(notfallkontakt) <= 200),
  hinweis text NOT NULL DEFAULT '' CHECK (length(hinweis) <= 500),            -- für die Leitung vor Ort
  bezahlt boolean NOT NULL DEFAULT false,
  PRIMARY KEY (anlass_id, person_id)
);

-- Termine eines Anlasses im Kalender der Klassen
ALTER TABLE termin ADD COLUMN anlass_id uuid REFERENCES anlass(id) ON DELETE CASCADE;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['umfrage', 'umfrage_antwort', 'umfrage_teilnahme', 'wahlrunde', 'wahlangebot', 'wahl', 'anlass', 'anlass_teilnahme'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;

-- Sprache der Schule schon vor der Anmeldung (Anmeldeseite)
DROP FUNCTION schule_oeffentlich(text);
CREATE FUNCTION schule_oeffentlich(p_kurzname text)
RETURNS TABLE (id uuid, kurzname text, name text, ms boolean, eduid boolean, lokal boolean, edulog boolean, sprache text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id, kurzname, name, ms_tenant IS NOT NULL, eduid_an, lokale_konten_an, edulog_an, sprache FROM schule WHERE kurzname = p_kurzname $$;
REVOKE ALL ON FUNCTION schule_oeffentlich(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schule_oeffentlich(text) TO schule_app;
