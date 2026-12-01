-- Stellvertretungen: Abwesenheiten von Lehrpersonen (ganze Tage oder einzelne Lektionen).
-- Die Vertretung selbst ist eine stundenplan_aenderung (art «vertretung» oder «ausfall»).
-- Grund nur grob (keine Gesundheitsangaben), Notiz kurz.
CREATE TABLE lp_abwesenheit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schule_id uuid NOT NULL REFERENCES schule(id) ON DELETE CASCADE DEFAULT aktuelle_schule(),
  person_id uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  von date NOT NULL, bis date NOT NULL CHECK (bis >= von),
  von_lektion smallint CHECK (von_lektion BETWEEN 1 AND 16),
  bis_lektion smallint CHECK (bis_lektion BETWEEN 1 AND 16),
  grund text NOT NULL DEFAULT 'andere' CHECK (grund IN ('krank','weiterbildung','urlaub','anlass','andere')),
  notiz text NOT NULL DEFAULT '' CHECK (length(notiz) <= 200),
  erstellt_von uuid REFERENCES person(id) ON DELETE SET NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  CHECK ((von_lektion IS NULL) = (bis_lektion IS NULL) AND (bis_lektion IS NULL OR bis_lektion >= von_lektion))
);
CREATE INDEX lp_abwesenheit_zeit ON lp_abwesenheit (schule_id, von, bis);
ALTER TABLE lp_abwesenheit ENABLE ROW LEVEL SECURITY;
ALTER TABLE lp_abwesenheit FORCE ROW LEVEL SECURITY;
CREATE POLICY mandant ON lp_abwesenheit USING (schule_id = aktuelle_schule()) WITH CHECK (schule_id = aktuelle_schule());
GRANT SELECT, INSERT, UPDATE, DELETE ON lp_abwesenheit TO schule_app;
