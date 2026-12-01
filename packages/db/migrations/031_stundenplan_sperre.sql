-- Sperre nach Stundenplan: Ist sie für die Schule eingeschaltet, wechselt RESCOOL auf den Geräten der Schülerinnen und Schüler
-- während jeder Lektion im Stundenplan von selbst in den gesperrten Modus (ausser die Lehrperson hat selbst eine Lektion
-- gestartet: dann gilt deren Einstellung, mit Entlassen). Die App meldet sich dabei regelmässig; so sieht die Lehrperson,
-- wer gesperrt ist, wer nicht und wer keine Verbindung hat (z. B. RESCOOL beendet).
ALTER TABLE schule ADD COLUMN stundenplan_sperre boolean NOT NULL DEFAULT false;

CREATE TABLE lu_stand (
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid PRIMARY KEY REFERENCES person(id) ON DELETE CASCADE,
  zuletzt timestamptz NOT NULL DEFAULT now(),
  gesperrt boolean NOT NULL DEFAULT false,
  gesperrt_seit timestamptz,
  plattform text NOT NULL DEFAULT '' CHECK (length(plattform) <= 20)
);
ALTER TABLE lu_stand ENABLE ROW LEVEL SECURITY;
ALTER TABLE lu_stand FORCE ROW LEVEL SECURITY;
CREATE POLICY mandant ON lu_stand USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule());
GRANT SELECT, INSERT, UPDATE, DELETE ON lu_stand TO schule_app;
