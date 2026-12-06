# Offene Punkte vor dem ersten Vertrag mit echten Daten

> Stand: 6. Dezember 2026. Was hier steht, versprechen die Vorlagen bereits. Erst wenn es erledigt ist, darf RESCOOL echte Daten einer Schule bearbeiten. Reihenfolge = Priorität.

## Rechtliches

1. **Vertragspartner schaffen.** Schulen schliessen Verträge mit einer Firma, nicht mit einer Privatperson ohne Rechtsform. Einzelunternehmen (einfach, aber persönliche Haftung) oder GmbH (Haftung beschränkt, 20 000 Franken Stammkapital). Mit Treuhand oder Gründungsberatung klären.
2. **Versicherung:** Betriebshaftpflicht und Cyberversicherung, die Datenschutzverletzungen abdeckt. Schulen fragen danach.
3. **Juristische Prüfung** von Vertrag, Massnahmen und Datenschutzhinweisen durch eine Anwältin oder einen Anwalt mit Erfahrung im Datenschutz, besonders für öffentliche Organe.
4. **Früh mit der Datenschutzstelle reden.** Für eine öffentliche Schule im Kanton Zürich: zusammen mit der Schule bei der Datenschutzbeauftragten des Kantons Zürich nachfragen, ob eine Vorabkontrolle nötig ist (§ 10 IDG). Für Mittelschulen zusätzlich das Digital Service Center Sek II des Mittelschul- und Berufsbildungsamts einbeziehen; dort laufen die Anwendungen der Schulen.

## Betrieb

5. **Hosting bei Infomaniak einrichten** (Rechenzentren in der Schweiz) und den Auftragsbearbeitungsvertrag von Infomaniak abschliessen. Der heutige Testserver (Render, Frankfurt) ist nur für erfundene Daten und muss es bleiben.
6. **Sicherung einrichten** nach [sicherung.md](sicherung.md), Schlüssel an zwei sicheren Orten, ein Mal zurückspielen und das Datum festhalten. Danach zweimal pro Jahr.
7. **Zugang zu den Servern:** nur persönliche SSH-Schlüssel, Zwei-Faktor beim Anbieter, Liste der Berechtigten.
8. **Zugriffe von RESCOOL festhalten** (Vertrag Ziff. 3.1a): jeder Zugriff auf Daten einer Schule mit Datum, Person und Grund in einer Liste, die der Schule offengelegt werden kann.
9. **Überwachung** der Erreichbarkeit mit Alarm.
10. **Dateien gelöschter Personen** im Speicher wirklich freigeben (Aufräumlauf für Dateien, siehe [loeschkonzept.md](loeschkonzept.md)).

## Organisation

11. **Verschwiegenheitserklärung** für alle, die je Zugang bekommen, auch Helferinnen und Helfer.
12. **Ablauf bei Datenpannen** einmal durchspielen: Wer merkt es, wer sperrt, wer meldet der Schule innert 48 Stunden, mit welchem Text.
13. **Datenschutz-Adresse** datenschutz@rescool.ch einrichten und in den Vorlagen eintragen.
14. **Sicherheitsprüfung von aussen** (Penetrationstest) vor dem Einsatz an mehreren Schulen oder sobald es das Budget erlaubt.
