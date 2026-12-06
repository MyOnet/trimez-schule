# Technische und organisatorische Massnahmen (Anhang 2)

> **Entwurf.** Stand: 6. Dezember 2026. Punkte mit [ ] sind noch nicht umgesetzt und **vor dem ersten Vertrag mit echten Daten** zu erledigen (siehe [offene-punkte.md](offene-punkte.md)). Alles ohne [ ] ist in RESCOOL umgesetzt und durch automatische Tests abgedeckt.

## Vertraulichkeit

**Zutritt (Rechenzentrum):** [ ] Server und Speicher bei Infomaniak (Schweizer Anbieter, Rechenzentren in der Schweiz, ISO 27001). RESCOOL betreibt keine eigenen Server in Büroräumen. Heute läuft nur ein Testserver mit erfundenen Daten.

**Zugang (Systeme):**
- Anmeldung nur über das Schulkonto (Microsoft 365, Edulog, edu-ID) oder über ein eigenes Konto mit Passwort (mind. 12 Zeichen, Argon2-Hash) und Zwei-Faktor-Code (TOTP). Für Lehrpersonen und Admins mit eigenem Konto ist der zweite Faktor Pflicht.
- Sperre nach wiederholten Fehlversuchen, Begrenzung der Anmeldeversuche pro Adresse.
- Sitzungen laufen nach 12 Stunden ab; im Browser nur ein zufälliges Token (Cookie `HttpOnly`, `Secure`, `SameSite=Lax`), auf dem Server nur dessen Hash.
- [ ] Zugang von RESCOOL-Mitarbeitenden zu Servern nur mit persönlichem SSH-Schlüssel und Zwei-Faktor beim Anbieter; Liste der Berechtigten wird geführt.

**Zugriff (Berechtigungen):**
- Rollen (Admin, Schulleitung, Lehrperson, Schüler/in, Eltern) mit fein abgestuften Rechten; jede Anfrage wird auf dem Server geprüft.
- Lehrpersonen sehen nur ihre Klassen und ihren Unterricht, Eltern nur ihre Kinder, Schülerinnen und Schüler nur sich selbst.
- Heikle Angaben enger: die Bemerkung zum Nachteilsausgleich nur Klassenlehrperson und Leitung; Frühwarnung nur Klassenlehrperson (eigene Klassen) und Leitung; Notfallangaben zu Lagern nur die verantwortliche Person, die Klassenlehrpersonen der beteiligten Klassen und die Leitung; Ergebnisse des Unterrichtsfeedbacks nur die Lehrperson des Kurses.
- **Mandantentrennung in der Datenbank** (Row Level Security): Jede Abfrage sieht nur die Daten der eigenen Schule, auch bei einem Programmfehler.

**Trennung:** Getrennte Umgebungen für Test (nur erfundene Daten) und Betrieb. Echte Daten werden nie für Tests verwendet.

**Pseudonymisierung und Anonymisierung:**
- Im Protokoll wird die IP-Adresse nur als Hash gespeichert.
- Unterrichtsfeedback: Antworten werden ohne Bezug zur Person gespeichert, nur mit dem Tag. Ergebnisse erscheinen erst ab fünf Antworten, Freitexte in zufälliger Reihenfolge. Wer teilgenommen hat, wird nach Schluss der Umfrage gelöscht, damit sich Antworten auch über die Datenbank nicht mehr zuordnen lassen.
- Push-Mitteilungen zeigen in der Voreinstellung keinen Inhalt auf dem Sperrbildschirm.

## Integrität

- **Übertragung:** nur verschlüsselt (HTTPS, TLS 1.2 oder neuer).
- **Protokoll:** Änderungen an Noten, Absenzen, Prüfungen, Personen und Einstellungen werden mit Person und Zeit protokolliert. Das Protokoll ist für die Anwendung nur anhängbar (Datenbankrechte); gelöscht wird nur nach der Frist der Schule.
- **Prüfungen:** Jede Eingabe wird einzeln mit Gerätezeit und Serverzeit gespeichert; die Abgabe erhält eine Prüfsumme (SHA-256), die Schülerinnen und Schüler als Quittung sehen.
- **Prüfungsapp:** Die RESCOOL-App ist signiert; der Server prüft bei jeder Anfrage, dass sie von einer gültigen App stammt.

## Verfügbarkeit und Belastbarkeit

- Tägliche Sicherung der Datenbank und der Dateien, mit `age` verschlüsselt, Aufbewahrung 30 Tage, Kopie an einem **zweiten Standort in der Schweiz**. Der Schlüssel zum Entschlüsseln liegt nicht auf dem Server.
- Prüfungen überstehen kurze Ausfälle des Internets: Antworten werden auf dem Gerät vorgemerkt und nachgeliefert.
- [ ] Wiederherstellung wird mindestens zweimal pro Jahr geübt (Protokoll).
- [ ] Überwachung der Erreichbarkeit mit Alarm.

## Verfahren zur regelmässigen Überprüfung

- Automatische Tests (über 340) bei jeder Änderung, darunter Tests der Berechtigungen, der Mandantentrennung und der Löschfristen.
- Abhängigkeiten werden laufend aktualisiert, Sicherheitsmeldungen ausgewertet.
- [ ] Jährliche Überprüfung dieser Massnahmen; bei grösseren Änderungen externe Sicherheitsprüfung (Penetrationstest).

## Datensparsamkeit und Löschung

- Löschfristen pro Schule einstellbar, täglich automatisch angewendet (siehe [loeschkonzept.md](loeschkonzept.md)).
- Keine Werbung, keine Weitergabe, keine Auswertung für eigene Zwecke, kein Training von KI-Modellen mit Daten der Schule.
- Kurze Fristen für heikle Angaben: Notfallkontakte und Hinweise zu Lagern (Voreinstellung 1 Monat nach dem Anlass), abgelaufener Nachteilsausgleich (6 Monate nach Ablauf), Beobachtungen für die mündliche Note (12 Monate).
- KI-Funktion (Umwandeln von Prüfungen) schickt nur den Text der Prüfung, keine Daten von Schülerinnen und Schülern, und kann pro Schule gesperrt werden (CORE › Verwaltung › Datenschutz).
- Prüfungsaufsicht ohne Bild: RESCOOL hält fest, wenn jemand das Prüfungsfenster verlässt oder offline ist, macht aber keine Bildschirm- oder Kameraaufnahmen.

## Organisation

- [ ] Verschwiegenheitserklärung aller Mitarbeitenden und Beauftragten.
- [ ] Ansprechperson Datenschutz bei RESCOOL: Tim Gallati, hallo@rescool.ch (später eigene Adresse datenschutz@rescool.ch).
- [ ] Ablauf bei Datenpannen (siehe [auskunft.md](auskunft.md)): Meldung an die Schule innert 48 Stunden.
