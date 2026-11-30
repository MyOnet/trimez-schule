-- Gesperrte Lektion: Die Lehrperson kann einzelne Schülerinnen und Schüler vorzeitig entlassen.
-- Wer nicht entlassen ist, bleibt in der Lernumgebung, bis die Lektion endet (die App fragt den Server regelmässig).
ALTER TABLE lektion_teilnahme ADD COLUMN entlassen_am timestamptz;
