-- Prüfung bei Internetausfall: wann sich das Gerät zuletzt gemeldet hat (für «offline seit …» in der Aufsicht)
ALTER TABLE versuch ADD COLUMN gesehen_am timestamptz;
