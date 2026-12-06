# Löschkonzept

> **Entwurf.** Die Fristen legt die Schule fest (CORE › Verwaltung › Datenschutz). Die Werte unten sind die Voreinstellung von RESCOOL. Kantonale Vorgaben zur Aufbewahrung (Archivgesetz, Schulgesetz) gehen vor.

## Grundsatz

RESCOOL ist eine Plattform für Unterricht und Schulalltag, kein Archiv. Was rechtlich aufbewahrt werden muss (Zeugnisse, Promotionsentscheide), gehört in die Schulverwaltung (schulNetz, Evento …). Dafür gibt es den Export in CORE › Verwaltung. In RESCOOL bleibt so wenig wie nötig, so kurz wie nötig.

## Fristen

| Daten | Voreinstellung | Wie gelöscht wird |
|---|---|---|
| Ausgetretene Personen (Schüler/innen, Lehrpersonen, Eltern) | 12 Monate nach Austritt | Person und alles, was nur ihr gehört (Noten, Abgaben, Absenzen, Antworten), wird gelöscht. Besitzt sie noch Material oder Prüfungen, die andere weiter brauchen (typisch: Lehrperson), werden Name, E-Mail, Kürzel, Nummer und Konten entfernt («Gelöschte Person»). |
| Eingabeprotokolle von Prüfungen (jede Eingabe, Warnungen) | 24 Monate | gelöscht; die abgegebenen Antworten und die Bewertung bleiben bis zum Austritt |
| Änderungsprotokoll | 24 Monate | gelöscht |
| Nachrichten in PULSE | nie (0) | Schule kann eine Frist setzen |
| Mitteilungen (Glocke) | 6 Monate | gelöscht |
| Notfallkontakte und Hinweise zu Lagern | 1 Monat nach Ende des Anlasses | geleert; Teilnahme, Einwilligung und Bezahlung bleiben |
| Nachteilsausgleich | 6 Monate nach Ablauf der Gültigkeit | gelöscht (ohne Ablaufdatum: bis zum Austritt) |
| Beobachtungen für die mündliche Note | 12 Monate | gelöscht; die Noten bleiben |
| Teilnahme am Unterrichtsfeedback | am Tag nach Schluss der Umfrage, fest | gelöscht; die anonymen Antworten bleiben, bis die Lehrperson die Umfrage löscht |
| Push-Abos | sobald der Push-Dienst das Gerät als ungültig meldet oder die Person Push ausschaltet | gelöscht |
| Abgelaufene Sitzungen | 1 Tag | gelöscht |
| Sicherungen | 30 Tage | ältere Sicherungen werden überschrieben bzw. gelöscht |
| Ganze Schule bei Vertragsende | 60 Tage nach Ende | vollständig, danach Bestätigung |

## Ablauf

- Der Server prüft stündlich, ob für eine Schule der tägliche Lauf fällig ist, und löscht dann, was die Fristen überschritten hat.
- Jeder Lauf wird im Protokoll festgehalten (Anzahl pro Art, keine Inhalte).
- Admins sehen in CORE vorher, was beim nächsten Lauf gelöscht würde, und können sofort aufräumen.
- Löschen einzelner Personen auf Verlangen: Person auf «ausgetreten» setzen; ist die Frist kürzer zu halten, Frist vorübergehend senken oder RESCOOL kontaktieren.

## Noch offen

- [ ] Dateien (Abgaben, Material) gelöschter Personen werden in der Datenbank entfernt; der zugehörige Speicherplatz wird von einem separaten Aufräumlauf freigegeben (geplant).
