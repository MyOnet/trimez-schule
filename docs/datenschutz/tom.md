# Technische und organisatorische Massnahmen (Anhang 2)

> **Entwurf.** Stand: Dezember 2026. Punkte mit [ ] sind organisatorisch und vor Vertragsabschluss umzusetzen bzw. zu bestätigen.

## Vertraulichkeit

**Zutritt (Rechenzentrum):** Server und Speicher bei einem Schweizer Anbieter mit zertifizierten Rechenzentren (ISO 27001). RESCOOL betreibt keine eigenen Server in Büroräumen.

**Zugang (Systeme):**
- Anmeldung nur über das Schulkonto (Microsoft 365, Edulog, edu-ID) oder über ein eigenes Konto mit Passwort (mind. 12 Zeichen, Argon2-Hash) und Zwei-Faktor-Code (TOTP). Für Lehrpersonen und Admins mit eigenem Konto ist der zweite Faktor Pflicht.
- Sperre nach wiederholten Fehlversuchen, Begrenzung der Anmeldeversuche pro Adresse.
- Sitzungen laufen nach 12 Stunden ab; im Browser nur ein zufälliges Token (Cookie `HttpOnly`, `Secure`, `SameSite=Lax`), auf dem Server nur dessen Hash.
- [ ] Zugang von RESCOOL-Mitarbeitenden zu Servern nur mit persönlichem SSH-Schlüssel und Zwei-Faktor beim Anbieter; Liste der Berechtigten wird geführt.

**Zugriff (Berechtigungen):**
- Rollen (Admin, Schulleitung, Lehrperson, Schüler/in, Eltern) mit fein abgestuften Rechten; jede Anfrage wird auf dem Server geprüft.
- Lehrpersonen sehen nur ihre Klassen und ihren Unterricht, Eltern nur ihre Kinder, Schülerinnen und Schüler nur sich selbst.
- **Mandantentrennung in der Datenbank** (Row Level Security): Jede Abfrage sieht nur die Daten der eigenen Schule, auch bei einem Programmfehler.

**Trennung:** Getrennte Umgebungen für Test (nur erfundene Daten) und Betrieb. Echte Daten werden nie für Tests verwendet.

**Pseudonymisierung:** Im Protokoll wird die IP-Adresse nur als Hash gespeichert.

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

- Automatische Tests (über 280) bei jeder Änderung, darunter Tests der Berechtigungen und der Mandantentrennung.
- Abhängigkeiten werden laufend aktualisiert, Sicherheitsmeldungen ausgewertet.
- [ ] Jährliche Überprüfung dieser Massnahmen; bei grösseren Änderungen externe Sicherheitsprüfung (Penetrationstest).

## Datensparsamkeit und Löschung

- Löschfristen pro Schule einstellbar, täglich automatisch angewendet (siehe [loeschkonzept.md](loeschkonzept.md)).
- Keine Werbung, keine Weitergabe, keine Auswertung für eigene Zwecke, kein Training von KI-Modellen mit Daten der Schule.
- KI-Funktion (Umwandeln von Prüfungen) schickt nur den Text der Prüfung, keine Daten von Schülerinnen und Schülern, und kann pro Schule ausgeschaltet werden.

## Organisation

- [ ] Verschwiegenheitserklärung aller Mitarbeitenden und Beauftragten.
- [ ] Ansprechperson Datenschutz bei RESCOOL: [Name, E-Mail].
- [ ] Ablauf bei Datenpannen (siehe [auskunft.md](auskunft.md)): Meldung an die Schule innert 48 Stunden.
