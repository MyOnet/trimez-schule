# Datenschutz-Paket RESCOOL

> **Entwurf.** Diese Vorlagen sind eine sorgfältige Grundlage, aber keine Rechtsberatung. Vor dem ersten Vertrag mit einer Schule von einer Anwältin oder einem Anwalt mit Erfahrung im Datenschutzrecht prüfen lassen, und für öffentliche Schulen mit der kantonalen Datenschutzstelle abklären.

## Welches Recht gilt?

- **Öffentliche Schulen** (Volksschule, Mittelschulen, Berufsfachschulen) sind kantonale Organe. Für sie gilt das **kantonale Datenschutzgesetz** (im Kanton Zürich das IDG), nicht das DSG des Bundes. Viele Kantone verlangen für Cloud-Dienste eine Risikoabschätzung oder Vorabkontrolle und einen Vertrag nach kantonalen Vorgaben. Die Datenschutzbeauftragten der Kantone (privatim) und educa.ch stellen dafür Merkblätter und Musterklauseln bereit.
- **Privatschulen** unterstehen dem revidierten **DSG** des Bundes (in Kraft seit 1. September 2023).
- **RESCOOL** bearbeitet die Daten im Auftrag der Schule (Auftragsbearbeiterin, Art. 9 DSG). Die Schule bleibt verantwortlich und entscheidet, wofür die Daten verwendet werden.

## Inhalt

| Datei | Wofür |
|---|---|
| [av-vertrag.md](av-vertrag.md) | Vertrag über die Auftragsbearbeitung zwischen Schule und RESCOOL |
| [tom.md](tom.md) | Technische und organisatorische Massnahmen (Anhang zum Vertrag) |
| [verzeichnis.md](verzeichnis.md) | Verzeichnis der Bearbeitungstätigkeiten (Art. 12 DSG), als Vorlage für die Schule |
| [loeschkonzept.md](loeschkonzept.md) | Welche Daten wie lange bleiben, wie RESCOOL löscht |
| [sicherung.md](sicherung.md) | Hosting in der Schweiz, verschlüsselte Sicherung, Wiederherstellung |
| [auskunft.md](auskunft.md) | Auskunft, Berichtigung, Löschung, Datenpanne: wer macht was |
| [dsfa.md](dsfa.md) | Vorarbeit zur Datenschutz-Folgenabschätzung bzw. Vorabkontrolle: Risiken und Massnahmen |
| [datenschutzhinweise.md](datenschutzhinweise.md) | Information für Schülerinnen, Schüler und Eltern (Vorlage, die Schule veröffentlicht sie) |
| [fragen-der-schulen.md](fragen-der-schulen.md) | Die Fragen, die Schulen und Datenschutzstellen stellen, mit Antworten |
| [offene-punkte.md](offene-punkte.md) | Was vor dem ersten Vertrag mit echten Daten noch erledigt werden muss |
| [verschwiegenheit.md](verschwiegenheit.md) | Verschwiegenheitserklärung für alle mit Zugang |
| [rechtsform.md](rechtsform.md) | Entscheidungshilfe: Einzelunternehmen oder GmbH |
| [../betrieb-infomaniak.md](../betrieb-infomaniak.md) | Betrieb bei Infomaniak: Server, Objektspeicher, Sicherung, Überwachung |

## In RESCOOL eingebaut

- **Auskunft:** Jede Person lädt unter «Mein Konto» ihre Daten herunter. Admins können das für jede Person (auch ausgetretene) in CORE › Verwaltung › Datenschutz.
- **Löschfristen:** pro Schule einstellbar in CORE › Verwaltung › Datenschutz, täglich automatisch angewendet, auch für heikle Angaben (Notfallangaben zu Lagern, Nachteilsausgleich, Beobachtungen). Jeder Lauf wird protokolliert.
- **KI-Schalter:** Die Schule sperrt die KI-Funktion in CORE › Verwaltung › Datenschutz.
- **Datenschutzfreundliche Voreinstellungen:** Push ohne Inhalt auf dem Sperrbildschirm; Feedback anonym und erst ab fünf Antworten sichtbar; Bemerkung zum Nachteilsausgleich nur für Klassenlehrperson und Leitung.
- **Protokoll:** Änderungen werden nur angehängt; die App selbst kann sie nicht löschen (Datenbankrechte). Gelöscht wird nur nach Frist.
- **Mandantentrennung:** Jede Schule sieht nur ihre eigenen Daten (Zeilen-Sicherheit in der Datenbank).
- **Sicherung:** `deploy/sicherung.sh`, verschlüsselt, zweiter Standort in der Schweiz.
