-- PULSE: Nachrichten, Klassenchats, Gruppen und Zusammenarbeit.
-- Gespräche: direkt (zwei Personen), gruppe (selbst zusammengestellt) oder klasse (eine pro Klasse:
-- Schüler/innen der Klasse und ihre Lehrpersonen; Lehrpersonen moderieren).
-- Wer wem schreiben darf, prüft der Server (Kontakte: eigene Klasse und eigene Lehrpersonen bzw. eigene Schüler/innen und Kollegium).

CREATE TABLE gespraech (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  art text NOT NULL CHECK (art IN ('direkt','gruppe','klasse')),
  titel text CHECK (length(titel) <= 80),
  klasse_id uuid REFERENCES klasse(id) ON DELETE CASCADE,
  direkt_schluessel text,                                   -- «kleinere-id:grössere-id», damit es pro Paar nur ein Gespräch gibt
  nur_leitung boolean NOT NULL DEFAULT false,               -- nur Lehrpersonen bzw. Gruppenleitung schreiben (z. B. Ankündigungen)
  angeheftet_id uuid,
  erstellt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  letzte_am timestamptz NOT NULL DEFAULT now(),
  CHECK ((art = 'klasse') = (klasse_id IS NOT NULL)),
  CHECK ((art = 'direkt') = (direkt_schluessel IS NOT NULL)),
  CHECK (art = 'direkt' OR titel IS NOT NULL)
);
CREATE UNIQUE INDEX gespraech_klasse ON gespraech (klasse_id) WHERE art = 'klasse';
CREATE UNIQUE INDEX gespraech_direkt ON gespraech (schule_id, direkt_schluessel) WHERE art = 'direkt';
CREATE INDEX gespraech_letzte ON gespraech (letzte_am DESC);

CREATE TABLE gespraech_mitglied (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  gespraech_id uuid NOT NULL REFERENCES gespraech(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  leitung boolean NOT NULL DEFAULT false,
  gelesen_bis timestamptz NOT NULL DEFAULT now(),
  stumm boolean NOT NULL DEFAULT false,
  beigetreten_am timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gespraech_id, person_id)
);
CREATE INDEX gespraech_mitglied_person ON gespraech_mitglied (person_id);

CREATE TABLE nachricht (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  gespraech_id uuid NOT NULL REFERENCES gespraech(id) ON DELETE CASCADE,
  autor_id uuid REFERENCES person(id) ON DELETE SET NULL,
  text text NOT NULL CHECK (length(text) <= 4000),
  antwort_auf uuid REFERENCES nachricht(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT clock_timestamp(),
  bearbeitet_am timestamptz,
  geloescht_am timestamptz,
  geloescht_von uuid REFERENCES person(id) ON DELETE SET NULL
);
CREATE INDEX nachricht_gespraech ON nachricht (gespraech_id, erstellt_am);
ALTER TABLE gespraech ADD CONSTRAINT gespraech_angeheftet FOREIGN KEY (angeheftet_id) REFERENCES nachricht(id) ON DELETE SET NULL;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['gespraech','gespraech_mitglied','nachricht'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY mandant ON %I USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO schule_app', t);
  END LOOP;
END $$;
