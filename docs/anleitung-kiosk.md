# RESCOOL sicher machen: Kiosk und Sperre nach Stundenplan

Kein Programm lässt sich auf einem Computer, den die Schülerin oder der Schüler selbst verwaltet, wirklich unschliessbar machen: Task-Manager, Abmelden oder der Einschaltknopf gehen immer, auch bei Safe Exam Browser. RESCOOL macht deshalb drei Dinge:

1. **Von innen nicht zu schliessen.** Im gesperrten Modus (Prüfung, Lektion) eigener Desktop, Tastenkombinationen blockiert, kein Knopf zum Verlassen.
2. **Kommt zurück.** Wird RESCOOL beendet, startet es innert einer Minute wieder (Aufgabe «RESCOOL Wache» in der Aufgabenplanung). Im Kiosk sofort.
3. **Die Lehrperson sieht es.** In der Übersicht steht während der Lektion, wer gesperrt ist, wer nicht und bei wem RESCOOL nicht läuft.

## Sperre nach Stundenplan (alle Geräte)

CORE › Verwaltung › Lernumgebung › **Während des Stundenplans sperren** einschalten.

- In jeder Lektion des Stundenplans wechselt RESCOOL von selbst in den gesperrten Modus und gibt das Gerät nach der Lektion wieder frei.
- Nicht in den Ferien und nicht bei Ausfall.
- Startet die Lehrperson selbst eine Lektion, gilt deren Einstellung (mit oder ohne Sperre), und sie kann einzelne entlassen.
- RESCOOL muss auf dem Gerät installiert sein und läuft ab der Anmeldung im Hintergrund.

## Kiosk (Geräte der Schule)

Für das Schülerkonto ersetzt RESCOOL den ganzen Windows-Desktop. Es gibt kein Startmenü, keine Taskleiste, keinen Explorer und keinen Task-Manager. RESCOOL läuft im Vollbild ohne Schliessen-Knopf. Andere Konten (IT, Lehrpersonen) behalten den normalen Desktop.

Am besten mit **Windows Education oder Enterprise** (dort startet Windows RESCOOL über den «Shell Launcher» sofort neu, wenn es endet). Windows Pro geht auch, dort über die Registrierung und die Aufgabenplanung.

### Einrichten

1. Mit einem Administratorkonto anmelden und RESCOOL installieren.
2. Schülerkonto anlegen (falls es keines gibt). Das Skript kann das: `.\rescool-kiosk.ps1 -Benutzer Schueler -Anlegen`. Das Konto darf **kein** Administrator sein.
3. Einmal als `Schueler` anmelden und wieder abmelden (damit es das Profil gibt).
4. Wieder als Administrator, PowerShell **als Administrator** öffnen, in den Ordner `deploy\kiosk` wechseln:
   ```
   Set-ExecutionPolicy -Scope Process Bypass
   .\rescool-kiosk.ps1 -Benutzer Schueler
   ```
   Bei Education/Enterprise verlangt das Skript beim ersten Mal einen Neustart; danach nochmals ausführen.
5. Als `Schueler` anmelden: Es erscheint nur RESCOOL.

### Wieder entfernen

```
.\rescool-kiosk.ps1 -Benutzer Schueler -Entfernen
```

### Was im Kiosk gesperrt ist

| | |
|---|---|
| Desktop, Startmenü, Taskleiste, Explorer | gibt es nicht (RESCOOL ist die Shell) |
| Schliessen, Alt+F4 | wirkungslos |
| Task-Manager, Sperren, Kennwort ändern, Abmelden | ausgeschaltet (Richtlinien des Kontos) |
| Windows-Taste, Win+R | ausgeschaltet |
| Ausschalten über den Knopf | geht (lässt sich nicht verhindern); danach startet wieder RESCOOL, und die Lehrperson sieht «RESCOOL nicht offen» |

Für mehrere Geräte: Das Skript lässt sich auch über Intune oder eine Gruppenrichtlinie verteilen. Bei Intune ist für Education-Geräte das Profil «Kiosk» mit «Shell Launcher» die saubere Alternative.
