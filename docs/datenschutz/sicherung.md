# Hosting und Sicherung

## Hosting in der Schweiz

- Betrieb: Container mit RESCOOL und PostgreSQL bei einem Schweizer Anbieter (geplant: Infomaniak Public Cloud, Rechenzentren in der Schweiz). Dateien im Objektspeicher desselben Anbieters (S3-kompatibel, Versionierung eingeschaltet).
- Der Testserver (test.rescool.ch) enthält nur erfundene Daten und wird bei jedem Start neu angelegt. Er ist nicht für echte Schulen gedacht.
- Umgebungsvariablen und Schlüssel liegen nur auf dem Server, nie im Quelltext.

## Tägliche Sicherung

Skript: `deploy/sicherung.sh`. Es sichert die Datenbank (`pg_dump`) und, bei lokaler Speicherung, die Dateien. Alles wird **vor dem Schreiben** mit [age](https://age-encryption.org) verschlüsselt; unverschlüsselte Sicherungen bricht das Skript ab.

### Einrichten (einmal)

1. Auf einem **anderen Gerät** (nicht dem Server) einen Schlüssel erzeugen: `age-keygen -o rescool-sicherung.key`. Die Datei an zwei sicheren Orten aufbewahren (z. B. Passwortmanager und ausgedruckt im Tresor). Ohne sie lassen sich Sicherungen nicht mehr öffnen.
2. Den öffentlichen Schlüssel (Zeile `# public key: age1…`) auf dem Server in `/etc/rescool/sicherung.env` eintragen:
   ```
   DATABASE_OWNER_URL=postgres://schule_owner:…@127.0.0.1/schule
   SICHERUNG_EMPFAENGER=age1…
   SICHERUNG_ZIEL=swissbackup:rescool
   SICHERUNG_TAGE=30
   ```
3. Zweiter Standort: z. B. Infomaniak **Swiss Backup** (anderes Rechenzentrum) als rclone-Ziel einrichten: `rclone config` → S3 oder Swift.
4. Täglich um 02:30 ausführen (`crontab -e`):
   ```
   30 2 * * * set -a; . /etc/rescool/sicherung.env; set +a; /app/deploy/sicherung.sh >> /var/log/rescool-sicherung.log 2>&1
   ```

### Wiederherstellen

```bash
age -d -i rescool-sicherung.key rescool-2026-12-01_0230.dump.age > db.dump
pg_restore --clean --if-exists --no-owner -d "$DATABASE_OWNER_URL" db.dump
```

Danach `node packages/db/migrate.mjs` (falls die Sicherung älter als die laufende Version ist) und Server neu starten.

### Üben

Mindestens zweimal pro Jahr eine Sicherung in eine leere Testdatenbank zurückspielen, kurz prüfen (Anmelden, Noten einer Klasse ansehen) und das Datum festhalten. Eine Sicherung, die nie zurückgespielt wurde, ist keine Sicherung.
