# Datenschutz-Folgenabschätzung: Vorarbeit für die Schule

> **Entwurf.** Die Datenschutz-Folgenabschätzung (DSFA) macht die **Schule**, nicht RESCOOL. Öffentliche Schulen im Kanton Zürich: § 10 IDG (Risikoanalyse, bei besonderen Risiken Vorabkontrolle durch die Datenschutzbeauftragte), Formular und Merkblatt «Datenschutz-Folgenabschätzung» auf datenschutz.ch. Privatschulen: Art. 22 DSG. Dieses Dokument liefert die Angaben, die die Schule dafür von RESCOOL braucht.

## 1. Vorhaben

Die Schule nutzt RESCOOL als Plattform für Unterricht, Prüfungen, Noten, Absenzen, Kommunikation und Schulorganisation. RESCOOL bearbeitet die Daten im Auftrag der Schule (Vertrag: [av-vertrag.md](av-vertrag.md)). Daten, Betroffene und Empfänger: [verzeichnis.md](verzeichnis.md).

## 2. Warum eine DSFA angezeigt ist

- Es werden Daten von vielen Minderjährigen bearbeitet.
- **Besonders schützenswerte Personendaten** kommen vor: Nachteilsausgleich (lässt auf Beeinträchtigung schliessen), Hinweise zu Lagern (Allergien, Medikamente), allenfalls Absenzgründe.
- **Profiling:** Frühwarnung und Notenauswertungen fassen Leistung und Absenzen zusammen.
- **Überwachung in Prüfungen:** Die Lernumgebung sperrt das Gerät und hält fest, wenn jemand das Prüfungsfenster verlässt.
- **Auslagerung in eine Cloud** (Bearbeiten im Auftrag).

## 3. Rechtsgrundlage und Zweck

Grundlage sind die Aufgaben der Schule nach Schul- bzw. Mittelschulgesetz (Unterricht, Leistungsbeurteilung, Promotion, Absenzenwesen, Schulorganisation). Die Schule prüft für ihren Kanton, ob für Frühwarnung und Nachteilsausgleich eine ausreichende gesetzliche Grundlage besteht, und kann beide Funktionen sonst ungenutzt lassen. Daten werden nur für diese Zwecke bearbeitet; RESCOOL verwendet sie nicht für eigene Zwecke, nicht für Werbung und nicht zum Trainieren von KI-Modellen.

## 4. Risiken und Massnahmen

| Risiko | Was passieren könnte | Massnahmen in RESCOOL | Restrisiko |
|---|---|---|---|
| Unbefugter Zugriff von aussen | Konto wird übernommen, Noten werden gelesen oder geändert | Anmeldung über das Schulkonto (Microsoft 365, Edulog, edu-ID) oder Passwort mit Zwei-Faktor-Pflicht für Lehrpersonen und Admins; Sperre nach Fehlversuchen; Sitzungen laufen ab; nur verschlüsselte Übertragung | gering, abhängig von der Sicherheit der Schulkonten |
| Zu viel sehen innerhalb der Schule | Lehrperson sieht Daten fremder Klassen | Rollen und Rechte auf dem Server geprüft; Lehrpersonen nur eigene Klassen, Eltern nur eigene Kinder; heikle Angaben enger (siehe Anhang 1 des Vertrags); automatisch getestet | gering |
| Vermischung von Schulen | Schule A sieht Daten von Schule B | Mandantentrennung in der Datenbank (Row Level Security), wirkt auch bei Programmfehlern; automatisch getestet | sehr gering |
| Zugriff durch RESCOOL selbst | Mitarbeitende von RESCOOL lesen Daten ohne Anlass | Verschwiegenheit, Zugriff nur bei Anlass, Zugriffe werden festgehalten; wenige Berechtigte mit persönlichem Schlüssel und Zwei-Faktor | gering, organisatorisch abzusichern ([offene-punkte.md](offene-punkte.md)) |
| Behördenzugriff aus dem Ausland | Zugriff nach US CLOUD Act | Hosting bei einem Schweizer Anbieter ohne US-Mutter; keine Unterauftragsbearbeiter mit Personendaten im Ausland | sehr gering |
| KI-Dienst in den USA | Daten von Schülerinnen und Schülern gelangen in die USA | Es geht nur der Text einer Prüfung, nie Personendaten; Schule kann die Funktion sperren | sehr gering; gesperrt: keines |
| Besonders schützenswerte Angaben | Gesundheitsangaben werden bekannt oder bleiben zu lange | Nachteilsausgleich ohne Diagnosen, Bemerkung nur für Klassenlehrperson und Leitung; Notfallangaben zu Lagern nur für Verantwortliche, nach 1 Monat gelöscht; abgelaufener Nachteilsausgleich nach 6 Monaten gelöscht | gering |
| Profiling (Frühwarnung) | Etikettierung, falsche Schlüsse, Entscheide ohne Mensch | wird nicht gespeichert; nur Klassenlehrperson und Leitung; Regeln sichtbar und von der Schule einstellbar; nur freigegebene Noten; Hinweise, keine Entscheide | gering |
| Überwachung in Prüfungen | unverhältnismässige Kontrolle | nur während der Prüfung; festgehalten wird nur, dass das Fenster verlassen wurde oder das Gerät offline war; keine Bildschirm- oder Kameraaufnahmen; Eingabeprotokolle nach 24 Monaten gelöscht | gering |
| Anonymität beim Feedback | Antworten lassen sich einer Person zuordnen | Antworten ohne Personenbezug; Ergebnis erst ab 5 Antworten und nur für die Lehrperson; Teilnahme nach Schluss gelöscht | sehr gering |
| Datenverlust | Noten oder Prüfungen gehen verloren | tägliche verschlüsselte Sicherung an zweitem Schweizer Standort; Prüfungen überstehen Netzausfälle; Abgabe mit Prüfsumme | gering, sobald Wiederherstellung geübt ist |
| Zu lange Aufbewahrung | Daten bleiben nach dem Austritt | Löschfristen pro Schule, täglich automatisch, protokolliert | gering |
| Rechte der Betroffenen | Auskunft nicht oder nur langsam möglich | Selbstauskunft unter «Mein Konto»; Admins für alle Personen | gering |

## 5. Ergebnis (von der Schule auszufüllen)

- Restrisiko insgesamt: [ ] tragbar [ ] nicht tragbar
- Vorabkontrolle bei der kantonalen Datenschutzstelle nötig: [ ] ja [ ] nein, Begründung: […]
- Funktionen, welche die Schule nicht nutzt: […]
- Datum, verantwortliche Person: […]
