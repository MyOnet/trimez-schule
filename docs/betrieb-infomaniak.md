# RESCOOL bei Infomaniak betreiben

> Stand: Dezember 2026. Für die ersten Pilotschulen reicht ein einzelner Server. Preise und Produktnamen von Infomaniak ändern sich; vor der Bestellung auf infomaniak.com prüfen. Das Skript `deploy/server-einrichten.sh` ist auf Syntax geprüft, aber noch nicht auf einem echten Infomaniak-Server gelaufen: beim ersten Mal Schritt für Schritt mitlesen.

## Was du bestellst

| Was | Wofür | Hinweis |
|---|---|---|
| **VPS Cloud** (oder VPS Lite für den Anfang), Debian 12, mindestens 2 vCPU, 4 GB RAM | Server mit RESCOOL und der Datenbank | Rechenzentren in der Schweiz, ISO 27001 |
| **Object Storage** (Public Cloud, S3) | hochgeladene Dateien (Abgaben, Material) | nutzungsbasiert; Versionierung einschalten |
| **Swiss Backup**, 1 Gerät vom Typ Cloud (S3) | zweiter Standort für die verschlüsselten Sicherungen | Daten liegen in zwei Rechenzentren |
| Subdomain **app.rescool.ch** | Adresse der Plattform | A-Eintrag auf die IP des Servers |

Dazu den **Auftragsbearbeitungsvertrag (DPA) von Infomaniak** herunterladen, lesen und ablegen. Er gehört zu den Unterlagen für die Schulen (Unterauftragsbearbeiter, Anhang 3 unseres Vertrags).

## Schritt für Schritt

1. **Server bestellen**, Debian 12, beim Bestellen deinen öffentlichen SSH-Schlüssel hinterlegen. Kein Passwort-Login.
2. **DNS:** im Infomaniak Manager für rescool.ch einen A-Eintrag `app` auf die IP des Servers.
3. **Einrichten:** per SSH auf den Server, dann
   ```
   curl -fsSL https://raw.githubusercontent.com/MyOnet/trimez-schule/main/deploy/server-einrichten.sh -o einrichten.sh
   less einrichten.sh            # lesen, bevor du es ausführst
   DOMAIN=app.rescool.ch REPO=https://github.com/MyOnet/trimez-schule.git bash einrichten.sh
   ```
   Ist das Repository privat, vorher einen Deploy-Key (nur Lesen) bei GitHub hinterlegen und `REPO=git@github.com:MyOnet/trimez-schule.git` verwenden.
   Am Ende steht «Fertig. RESCOOL läuft». Passwörter und Schlüssel liegen nur in `/etc/rescool/rescool.env`.
4. **Dateien in den Objektspeicher:** im Manager einen Bucket `rescool-dateien` anlegen, Versionierung ein, einen Zugangsschlüssel erzeugen. In `/etc/rescool/rescool.env` `SPEICHER=s3` setzen und die fünf `S3_…`-Zeilen ausfüllen, dann `systemctl restart rescool`.
5. **Anmeldung über die Schulkonten:** für Microsoft 365 eine App-Registrierung (Redirect-Adresse `https://app.rescool.ch/api/oidc/rueckruf`), für Edulog und edu-ID die Anträge bei den Betreibern stellen. Die Werte kommen in `rescool.env`.
6. **Sicherung:** Schlüssel auf deinem PC erzeugen, nicht auf dem Server (`age-keygen -o rescool-sicherung.key`), an zwei Orten aufbewahren. Swiss Backup als rclone-Ziel einrichten (`rclone config`, Typ S3, Werte aus dem Manager). Dann `/etc/rescool/sicherung.env` anlegen:
   ```
   SICHERUNG_EMPFAENGER=age1…      # öffentlicher Schlüssel aus rescool-sicherung.key
   SICHERUNG_ZIEL=swissbackup:rescool
   SICHERUNG_TAGE=30
   ```
   Der Eintrag in `/etc/cron.d/rescool-sicherung` läuft ab dann jede Nacht um 02:30. Einmal von Hand starten und **zurückspielen üben** (docs/datenschutz/sicherung.md). Datum festhalten.
7. **Überwachung:** einen Dienst einrichten, der alle 5 Minuten `https://app.rescool.ch/api/gesund` aufruft und dir bei einem Fehler eine Mitteilung schickt. Die Adresse gibt keine Daten heraus, nur `{"ok":true}`.
8. **Erste Schule anlegen:**
   ```
   cd /opt/rescool && set -a && . /etc/rescool/rescool.env && set +a
   sudo -u rescool -E node packages/db/schule-anlegen.mjs --kurz ksx --name "Kantonsschule X" --kanton ZH --admin "Vorname Nachname" --email admin@ksx.ch
   ```
   Das Startpasswort wird einmal angezeigt. Getrennt von der Adresse weitergeben, z. B. am Telefon.

## Aktualisieren

```
cd /opt/rescool && sudo -u rescool git pull && sudo -u rescool pnpm install --frozen-lockfile && sudo -u rescool pnpm build
set -a && . /etc/rescool/rescool.env && set +a && sudo -u rescool -E node packages/db/migrate.mjs
systemctl restart rescool
```

Vorher eine Sicherung von Hand auslösen. Grosse Änderungen ausserhalb der Unterrichtszeit einspielen.

## Zugriff auf Daten einer Schule

Musst du für den Betrieb oder auf Anfrage einer Schule Daten ansehen, **vorher** festhalten:

```
sudo -u rescool -E node scripts/zugriff.mjs --schule ksx --person "Tim Gallati" --grund "Fehler beim Notenexport, Anfrage vom 3.12." --umfang "Notenexport 4a" --anfrage "Schulleitung"
```

Die Schule sieht den Eintrag in CORE › Verwaltung › Datenschutz, ihre Admins bekommen eine Mitteilung.
