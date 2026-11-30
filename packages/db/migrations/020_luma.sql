-- LUMA: Lernkarten, Lernpläne, Fortschritt und Prüfungsvorbereitung.
-- Stapel gehören einer Person (privat) oder sind von einer Lehrperson für einen Unterricht geteilt.
-- Der Lernstand (welche Karte wann wieder dran ist) ist immer persönlich; Lehrpersonen sehen ihn nicht.

CREATE TABLE lern_stapel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  besitzer_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  unterricht_id uuid REFERENCES unterricht(id) ON DELETE CASCADE,          -- gesetzt: für die Klasse dieses Unterrichts geteilt
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 120),
  beschreibung text NOT NULL DEFAULT '' CHECK (length(beschreibung) <= 600),
  kopie_von uuid REFERENCES lern_stapel(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lern_stapel_besitzer ON lern_stapel (besitzer_id);
CREATE INDEX lern_stapel_unterricht ON lern_stapel (unterricht_id) WHERE unterricht_id IS NOT NULL;

CREATE TABLE lern_karte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  stapel_id uuid NOT NULL REFERENCES lern_stapel(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  vorne text NOT NULL CHECK (length(vorne) BETWEEN 1 AND 1000),
  hinten text NOT NULL CHECK (length(hinten) BETWEEN 1 AND 2000),
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lern_karte_stapel ON lern_karte (stapel_id, position);

-- Persönlicher Stand pro Karte (Lernkartei mit Fächern 0–5: je höher, desto länger bis zur nächsten Wiederholung)
CREATE TABLE lern_stand (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  karte_id uuid NOT NULL REFERENCES lern_karte(id) ON DELETE CASCADE,
  fach smallint NOT NULL DEFAULT 0 CHECK (fach BETWEEN 0 AND 5),
  faellig date NOT NULL DEFAULT current_date,
  richtig integer NOT NULL DEFAULT 0,
  falsch integer NOT NULL DEFAULT 0,
  zuletzt timestamptz,
  PRIMARY KEY (person_id, karte_id)
);
CREATE INDEX lern_stand_faellig ON lern_stand (person_id, faellig);

-- Wie viel pro Tag gelernt wurde (für Serie und Wochenansicht)
CREATE TABLE lern_tag (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  datum date NOT NULL,
  karten integer NOT NULL DEFAULT 0,
  richtig integer NOT NULL DEFAULT 0,
  schritte integer NOT NULL DEFAULT 0,
  PRIMARY KEY (person_id, datum)
);

-- Lernplan, z. B. für eine Prüfung: Schritte mit Datum zum Abhaken
CREATE TABLE lern_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  titel text NOT NULL CHECK (length(titel) BETWEEN 1 AND 120),
  ziel_datum date NOT NULL,
  unterricht_id uuid REFERENCES unterricht(id) ON DELETE SET NULL,
  stapel_id uuid REFERENCES lern_stapel(id) ON DELETE SET NULL,
  termin_id uuid REFERENCES termin(id) ON DELETE SET NULL,
  pruefung_id uuid REFERENCES pruefung(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lern_plan_person ON lern_plan (person_id, ziel_datum);

CREATE TABLE lern_schritt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  plan_id uuid NOT NULL REFERENCES lern_plan(id) ON DELETE CASCADE,
  datum date NOT NULL,
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
  position integer NOT NULL DEFAULT 0,
  erledigt_am timestamptz
);
CREATE INDEX lern_schritt_plan ON lern_schritt (plan_id, datum, position);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['lern_stapel','lern_karte','lern_stand','lern_tag','lern_plan','lern_schritt'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
