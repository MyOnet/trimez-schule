-- RESCOOL – CORE: Stundenpläne, Räume, Personal, Absenzen und Verwaltung an einem Ort.
-- Der Stundenplan selbst steht schon in «stundenplan» (Raum als Kurzname, z. B. «A12»). Neu:
--   * raum_ort: die Räume der Schule (Name = Kurzname im Stundenplan), mit Art, Plätzen und Ausstattung
--   * raum_reservation: freie Räume für einzelne Lektionen reservieren (Sitzung, Nachprüfung, Projekt)
--   * personal: Angaben zum Personal (Funktion, Pensum, Telefon, Büro, Eintritt)

CREATE TABLE raum_ort (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  gebaeude text NOT NULL DEFAULT '' CHECK (length(gebaeude) <= 40),
  art text NOT NULL DEFAULT 'zimmer' CHECK (art IN ('zimmer','labor','informatik','turnhalle','aula','musik','gestalten','andere')),
  plaetze smallint CHECK (plaetze IS NULL OR plaetze BETWEEN 0 AND 2000),
  ausstattung text NOT NULL DEFAULT '' CHECK (length(ausstattung) <= 300),
  reservierbar boolean NOT NULL DEFAULT true,
  aktiv boolean NOT NULL DEFAULT true,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (schule_id, name)
);

CREATE TABLE raum_reservation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  raum_id uuid NOT NULL REFERENCES raum_ort(id) ON DELETE CASCADE,
  datum date NOT NULL,
  von smallint NOT NULL CHECK (von BETWEEN 1 AND 16),
  bis smallint NOT NULL CHECK (bis BETWEEN 1 AND 16),
  zweck text NOT NULL CHECK (length(zweck) BETWEEN 1 AND 120),
  person_id uuid REFERENCES person(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  CHECK (bis >= von)
);
CREATE INDEX raum_reservation_tag ON raum_reservation (raum_id, datum);

CREATE TABLE personal (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid PRIMARY KEY REFERENCES person(id) ON DELETE CASCADE,
  funktion text NOT NULL DEFAULT '' CHECK (length(funktion) <= 80),
  pensum smallint CHECK (pensum IS NULL OR pensum BETWEEN 0 AND 100),     -- Prozent
  telefon text NOT NULL DEFAULT '' CHECK (length(telefon) <= 30),
  buero text NOT NULL DEFAULT '' CHECK (length(buero) <= 40),
  eintritt date,
  geaendert_am timestamptz NOT NULL DEFAULT now()
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['raum_ort','raum_reservation','personal'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
