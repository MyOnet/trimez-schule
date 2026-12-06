# Fragen, die Schulen stellen, und die Antworten

Kurz und ehrlich. Wo etwas noch nicht erledigt ist, steht es da.

**Welches Gesetz gilt?**
Für öffentliche Schulen das kantonale Datenschutzgesetz (im Kanton Zürich das IDG), für Privatschulen das DSG des Bundes. RESCOOL ist Auftragsbearbeiterin; verantwortlich bleibt die Schule. Den Vertrag dafür gibt es als Vorlage ([av-vertrag.md](av-vertrag.md)).

**Wo liegen die Daten?**
In der Schweiz, bei Infomaniak (Schweizer Anbieter, keine US-Muttergesellschaft, also kein Zugriff nach dem US CLOUD Act). Sicherungen verschlüsselt an einem zweiten Schweizer Standort. *Stand heute: Der Betrieb mit echten Daten wird dort eingerichtet, bevor die erste Schule startet.*

**Geht etwas ins Ausland?**
Personendaten nicht. Zwei Ausnahmen ohne Personendaten bzw. verschlüsselt: Wenn die Schule es erlaubt, kann eine Lehrperson den Text einer bestehenden Prüfung von einer KI in Aufgaben umwandeln lassen (Dienst in den USA, abschaltbar). Push-Mitteilungen laufen verschlüsselt über den Dienst des Browsers und enthalten in der Voreinstellung keinen Inhalt.

**Wer bei RESCOOL kann unsere Daten sehen?**
Nur wer den Betrieb macht, nur mit Anlass, mit Verschwiegenheitspflicht. Jeder Zugriff wird festgehalten und Ihnen auf Verlangen offengelegt. *Stand heute: Diese Zugriffsliste wird vor dem Start eingerichtet.*

**Wie sind die Schulen voneinander getrennt?**
In der Datenbank selbst (Row Level Security): Jede Abfrage sieht nur die Daten der eigenen Schule, auch wenn im Programm ein Fehler wäre. Das wird bei jeder Änderung automatisch getestet.

**Wie meldet man sich an?**
Über Ihr bestehendes Schulkonto (Microsoft 365, Edulog, edu-ID) oder mit eigenem Passwort. Lehrpersonen und Admins mit eigenem Passwort brauchen einen zweiten Faktor.

**Gibt es besonders schützenswerte Daten?**
Ja, an zwei Stellen: beim Nachteilsausgleich (nur Massnahmen, keine Diagnosen; die Bemerkung sehen nur Klassenlehrperson und Leitung) und bei Hinweisen zu Lagern wie Allergien (nur die Verantwortlichen, nach einem Monat gelöscht). Darum empfehlen wir eine Datenschutz-Folgenabschätzung; die Vorarbeit liefern wir mit ([dsfa.md](dsfa.md)).

**Überwacht RESCOOL die Schülerinnen und Schüler in Prüfungen?**
Während der Prüfung ist das Gerät gesperrt. Festgehalten wird, ob jemand das Prüfungsfenster verlässt oder offline ist. Es gibt keine Bildschirm- oder Kameraaufnahmen.

**Was ist mit der Frühwarnung?**
Sie zeigt der Klassenlehrperson und der Leitung, wer nach den Regeln der Schule gefährdet ist (Noten, Absenzen). Sie wird bei jedem Aufruf berechnet und nicht gespeichert, die Regeln sind sichtbar und einstellbar, und entscheiden tut immer ein Mensch.

**Ist das Unterrichtsfeedback wirklich anonym?**
Ja. Antworten werden ohne Person gespeichert, das Ergebnis erscheint erst ab fünf Antworten und nur für die Lehrperson. Wer teilgenommen hat, wird nach Schluss der Umfrage gelöscht, damit sich nichts mehr zuordnen lässt, auch nicht direkt in der Datenbank.

**Wie lange bleiben die Daten?**
Nach Fristen, die Sie einstellen, täglich automatisch gelöscht ([loeschkonzept.md](loeschkonzept.md)). RESCOOL ist kein Archiv; Zeugnisnoten exportieren Sie in Ihre Schulverwaltung.

**Wie beantworten wir ein Auskunftsgesuch?**
Jede Person lädt ihre Daten selbst unter «Mein Konto» herunter. Für alle anderen (z. B. Eltern jüngerer Kinder, Ausgetretene) gibt es die Auskunft in CORE › Verwaltung › Datenschutz.

**Was passiert bei einer Datenpanne?**
RESCOOL meldet sie Ihnen innert 48 Stunden mit allen bekannten Angaben; Sie entscheiden über die Meldung an die Datenschutzstelle ([auskunft.md](auskunft.md)).

**Was passiert, wenn wir aufhören?**
60 Tage Zeit für den Export, danach löscht RESCOOL alles und bestätigt es schriftlich. In den Sicherungen verschwinden die Daten nach spätestens 30 Tagen.

**Wird mit unseren Daten KI trainiert oder Werbung gemacht?**
Nein. Das steht so im Vertrag.
