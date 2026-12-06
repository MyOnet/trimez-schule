# Offene Punkte vor dem ersten Vertrag mit echten Daten

> Stand: 6. Dezember 2026. Was hier steht, versprechen die Vorlagen und die Website bereits. Erst wenn alles abgehakt ist, darf RESCOOL echte Daten einer Schule bearbeiten. [x] = in RESCOOL erledigt, [ ] = braucht dich.

## Rechtliches

- [ ] **Vertragspartner schaffen.** Entscheidungshilfe: [rechtsform.md](rechtsform.md). Mit Treuhand oder Gründungsberatung besprechen.
- [ ] **Versicherung:** Betriebshaftpflicht und Cyberversicherung, die Datenschutzverletzungen abdeckt.
- [ ] **Juristische Prüfung** von Vertrag, Massnahmen, Datenschutzhinweisen und Verschwiegenheitserklärung durch eine Anwältin oder einen Anwalt mit Erfahrung im Datenschutz.
- [ ] **Mit der ersten Schule zur Datenschutzstelle.** Im Kanton Zürich die Datenschutzbeauftragte (Vorabkontrolle nach § 10 IDG?), für Mittelschulen zusätzlich das Digital Service Center Sek II des Mittelschul- und Berufsbildungsamts.

## Betrieb

- [ ] **Hosting bei Infomaniak** bestellen und einrichten: Anleitung [../betrieb-infomaniak.md](../betrieb-infomaniak.md), Skript `deploy/server-einrichten.sh`. DPA von Infomaniak ablegen.
- [x] Erste Schule anlegen: `packages/db/schule-anlegen.mjs` (Startpasswort nur einmal sichtbar, zweiter Faktor Pflicht).
- [ ] **Sicherung einrichten** (Schlüssel auf deinem PC erzeugen, Swiss Backup als Ziel) und einmal zurückspielen. Datum hier eintragen: …………
- [ ] **Zugang zu den Servern:** nur persönliche SSH-Schlüssel (das Skript schaltet Passwort-Login ab), Zwei-Faktor beim Infomaniak-Konto, Liste der Berechtigten.
- [x] Zugriffe von RESCOOL festhalten: `scripts/zugriff.mjs`, die Schule sieht die Liste in CORE › Verwaltung › Datenschutz.
- [ ] **Überwachung** von `https://app.rescool.ch/api/gesund` mit Alarm einrichten.
- [x] Überwachungsadresse `/api/gesund` (prüft auch die Datenbank).
- [x] Dateien gelöschter Personen werden auch im Speicher gelöscht (stündlicher Lauf).

## Organisation

- [ ] **Verschwiegenheitserklärung** ([verschwiegenheit.md](verschwiegenheit.md)) von allen unterschreiben lassen, die Zugang bekommen.
- [ ] **Ablauf bei Datenpannen** einmal durchspielen: Wer merkt es, wer sperrt, wer meldet der Schule innert 48 Stunden, mit welchem Text.
- [ ] **Adresse datenschutz@rescool.ch** bei Infomaniak einrichten (oder als Weiterleitung auf hallo@rescool.ch) und in den Vorlagen eintragen.
- [ ] **Sicherheitsprüfung von aussen** (Penetrationstest), spätestens vor dem Einsatz an mehreren Schulen.
