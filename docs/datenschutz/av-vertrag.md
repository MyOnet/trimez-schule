# Vertrag über die Auftragsbearbeitung (Vorlage)

> **Entwurf, juristisch prüfen lassen.** Für öffentliche Schulen die kantonalen Vorgaben (z. B. Musterklauseln der kantonalen Datenschutzstelle) übernehmen, wo sie strenger sind.

zwischen

**[Name der Schule]**, [Adresse], vertreten durch [Name, Funktion]
(«Schule», Verantwortliche)

und

**RESCOOL**, [Firma, Rechtsform, Adresse, UID], vertreten durch [Name]
(«RESCOOL», Auftragsbearbeiterin)

## 1. Gegenstand

1.1 RESCOOL stellt der Schule die Plattform RESCOOL (Unterricht, Prüfungen, Noten, Absenzen, Kommunikation, Schulorganisation) als Dienst zur Verfügung und bearbeitet dabei Personendaten im Auftrag der Schule.

1.2 Art, Zweck und Umfang der Bearbeitung, die Kategorien der Daten und der betroffenen Personen sind in **Anhang 1** beschrieben.

1.3 Dieser Vertrag gilt für die Dauer des Hauptvertrags (Nutzungsvertrag vom [Datum]) und darüber hinaus, solange RESCOOL Daten der Schule bearbeitet.

## 2. Weisungen

2.1 RESCOOL bearbeitet die Daten nur so, wie es die Schule selbst tun dürfte, und nur nach den Weisungen der Schule. Die Weisungen ergeben sich aus diesem Vertrag, dem Hauptvertrag und den Einstellungen, welche die Schule in RESCOOL vornimmt (z. B. Löschfristen, Anmeldewege, KI-Funktionen ein/aus).

2.2 Hält RESCOOL eine Weisung für rechtswidrig, teilt sie das der Schule unverzüglich mit.

2.3 RESCOOL verwendet die Daten nicht für eigene Zwecke, insbesondere nicht für Werbung, Profilbildung oder das Training von KI-Modellen.

## 3. Pflichten von RESCOOL

3.1 **Vertraulichkeit:** Alle Personen, die bei RESCOOL Zugang zu Daten haben, sind schriftlich zur Verschwiegenheit verpflichtet. Zugang erhalten nur Personen, die ihn für den Betrieb und den Support brauchen.

3.2 **Datensicherheit:** RESCOOL trifft die technischen und organisatorischen Massnahmen nach **Anhang 2** (tom.md) und passt sie dem Stand der Technik an, ohne das Schutzniveau zu senken.

3.3 **Ort der Bearbeitung:** Die Daten werden in der Schweiz gespeichert und gesichert. Eine Bekanntgabe ins Ausland erfolgt nur nach Anhang 3 und nur, wenn die Voraussetzungen von Art. 16 f. DSG (bzw. des kantonalen Rechts) erfüllt sind.

3.4 **Unterstützung:** RESCOOL unterstützt die Schule bei Auskunftsbegehren, Berichtigung und Löschung (RESCOOL stellt dafür Funktionen in der Plattform bereit), bei Datenschutz-Folgenabschätzungen und bei der Meldung von Verletzungen der Datensicherheit.

3.5 **Verletzungen der Datensicherheit:** RESCOOL meldet der Schule jede Verletzung der Datensicherheit, die Daten der Schule betrifft, so rasch als möglich, spätestens innert **48 Stunden** nach Kenntnis, mit den bekannten Angaben zu Art, Umfang, Folgen und getroffenen Massnahmen (Art. 24 DSG).

3.6 **Kontrolle:** Die Schule darf die Einhaltung dieses Vertrags prüfen oder durch eine zur Verschwiegenheit verpflichtete Fachperson prüfen lassen, nach Voranmeldung von 30 Tagen. RESCOOL stellt die nötigen Auskünfte und Unterlagen bereit.

## 4. Unterauftragsbearbeiter

4.1 RESCOOL zieht die Unterauftragsbearbeiter nach **Anhang 3** bei. Die Schule stimmt dem zu.

4.2 Neue oder ersetzte Unterauftragsbearbeiter kündigt RESCOOL mindestens **30 Tage** vorher an. Die Schule kann aus wichtigem Grund widersprechen; kommt keine Einigung zustande, kann sie den Hauptvertrag auf diesen Zeitpunkt kündigen.

4.3 RESCOOL überbindet ihre Pflichten aus diesem Vertrag den Unterauftragsbearbeitern vertraglich und haftet für sie.

## 5. Ende der Bearbeitung

5.1 Bei Vertragsende kann die Schule ihre Daten während **60 Tagen** exportieren (Export für die Schulverwaltung, Auskunftsdateien, auf Wunsch eine vollständige Datenbankkopie ihrer Schule).

5.2 Danach löscht RESCOOL alle Daten der Schule. In den verschlüsselten Sicherungen verschwinden sie spätestens nach Ablauf der Aufbewahrungsdauer der Sicherungen (30 Tage). RESCOOL bestätigt die Löschung schriftlich.

## 6. Haftung, Schlussbestimmungen

6.1 Die Haftung richtet sich nach dem Hauptvertrag.

6.2 Bei Widersprüchen geht dieser Vertrag dem Hauptvertrag in Fragen des Datenschutzes vor.

6.3 Es gilt Schweizer Recht. Gerichtsstand ist [Ort].

[Ort, Datum, Unterschriften]

---

## Anhang 1: Bearbeitung

**Betroffene Personen:** Schülerinnen und Schüler, Lehrpersonen, weitere Mitarbeitende der Schule, Eltern und Erziehungsberechtigte.

**Daten:**

| Kategorie | Beispiele |
|---|---|
| Stammdaten | Name, Vorname, Kürzel, E-Mail, Nummer aus der Schulverwaltung, Klasse, Rolle, Geburtsdatum (falls importiert) |
| Anmeldung | Kennung bei Microsoft 365, Edulog oder edu-ID; bei eigenem Konto Passwort-Hash und verschlüsselter Zwei-Faktor-Schlüssel; Sitzungen |
| Unterricht | Material, Aufträge und Abgaben, Notizbücher, Lernkarten, Lektionen und Teilnahme |
| Prüfungen | Antworten, jede einzelne Eingabe mit Zeit, Warnungen (Fokus verlassen, offline), Gerät, Korrektur, Punkte |
| Leistungsbeurteilung | Noten, Zeugnisnoten, Promotionsentscheide, Maturaarbeiten |
| Absenzen | Absenzen, Entschuldigungen, Verspätungen |
| Kommunikation | Nachrichten (PULSE), Mitteilungen, Schulmitteilungen, Formulare |
| Organisation | Stundenpläne, Räume, Reservationen, Termine |
| Protokoll | wer wann was geändert hat (ohne IP-Adresse im Klartext) |

**Besonders schützenswerte Daten:** In der Regel keine. Absenzgründe und Bemerkungen können Gesundheitsangaben enthalten; die Schule weist die Lehrpersonen an, solche Angaben knapp zu halten.

**Zweck:** Durchführung von Unterricht, Prüfungen und Leistungsbeurteilung, Schulorganisation und Kommunikation innerhalb der Schule.

## Anhang 2: Technische und organisatorische Massnahmen

Siehe [tom.md](tom.md).

## Anhang 3: Unterauftragsbearbeiter

| Anbieter | Leistung | Ort | Daten |
|---|---|---|---|
| Infomaniak Network SA, Genf | Server, Datenbank, Dateispeicher, Sicherung | Schweiz | alle |
| [nur falls eingeschaltet] Anthropic PBC, USA | Umwandeln einer bestehenden Prüfung (Word/PDF) in Aufgaben | USA | nur der Text der Prüfung, **keine** Daten von Schülerinnen und Schülern; Schule kann die Funktion ausschalten |

Keine Unterauftragsbearbeiter sind Microsoft, Edulog und SWITCH: Sie sind Anmeldedienste, mit denen die Schule selbst einen Vertrag hat; RESCOOL erhält von ihnen nur die Bestätigung der Anmeldung (Kennung, Name, E-Mail).
