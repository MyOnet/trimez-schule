-- Geräteschlüssel der Lernumgebung: Jede Installation bekommt pro angemeldeter Person einen eigenen Schlüssel vom Server.
-- Prüfungsanfragen tragen zusätzlich zur Signatur der Version eine Signatur mit diesem Schlüssel. Ein aus der App
-- herausgelöster Versionsschlüssel genügt damit nicht mehr, um als Gerät einer anderen Person aufzutreten, und ein
-- auffälliges Gerät lässt sich einzeln sperren.
CREATE TABLE lu_geraet (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL DEFAULT aktuelle_schule() REFERENCES schule(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  geraet text NOT NULL CHECK (geraet ~ '^[A-Za-z0-9_-]{8,64}$'),
  geheim text NOT NULL,                -- verschlüsselt mit APP_SECRET
  plattform text NOT NULL,
  version text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  zuletzt_am timestamptz NOT NULL DEFAULT now(),
  gesperrt_am timestamptz,
  gesperrt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  gesperrt_grund text,
  UNIQUE (schule_id, geraet, person_id)
);
CREATE INDEX ON lu_geraet (schule_id, person_id);
ALTER TABLE lu_geraet ENABLE ROW LEVEL SECURITY;
ALTER TABLE lu_geraet FORCE ROW LEVEL SECURITY;
CREATE POLICY mandant ON lu_geraet USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule());
GRANT SELECT, INSERT, UPDATE, DELETE ON lu_geraet TO schule_app;

-- Neue Meldungen: Gerät meldet sich während der Prüfung neu an; verbotenes Programm mit Administratorrechten; Task-Manager
ALTER TABLE versuch_warnung DROP CONSTRAINT versuch_warnung_art_check;
ALTER TABLE versuch_warnung ADD CONSTRAINT versuch_warnung_art_check CHECK (art IN (
  'fokus','vollbild','offline','neu_geladen','zeit',
  'prozess','prozess_admin','vm','debugger','aufnahme','bildschirm','sperre','geraet','fremder_code','taskmanager',
  'ohne_lernumgebung','geraet_neu'));
