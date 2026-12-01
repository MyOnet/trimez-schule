#!/bin/bash
# Tägliche Sicherung von RESCOOL: Datenbank (pg_dump) und hochgeladene Dateien, verschlüsselt, an einen zweiten Schweizer Standort.
# Anleitung: docs/datenschutz/sicherung.md
#
# Einstellungen (Umgebungsvariablen, z. B. in /etc/rescool/sicherung.env):
#   DATABASE_OWNER_URL   Verbindung zur Datenbank (Eigentümer-Rolle, liest alle Schulen)
#   SICHERUNG_ORDNER     lokaler Ordner für die Sicherungen (Standard /var/backups/rescool)
#   SICHERUNG_TAGE       wie viele Tage lokal und am Zielort behalten (Standard 30)
#   SICHERUNG_EMPFAENGER öffentlicher age-Schlüssel (age1…), mit dem verschlüsselt wird. Der private Schlüssel liegt NICHT auf dem Server.
#   SICHERUNG_ZIEL       rclone-Ziel, z. B. swissbackup:rescool (Infomaniak Swiss Backup, anderer Standort). Leer = nur lokal.
#   SPEICHER_ORDNER      Ordner der hochgeladenen Dateien, falls lokal gespeichert (bei S3: Versionierung im Bucket einschalten)
#
# Wiederherstellen: age -d -i schluessel.txt rescool-DATUM.dump.age > db.dump && pg_restore --clean --if-exists -d "$DATABASE_OWNER_URL" db.dump
set -euo pipefail

ORDNER="${SICHERUNG_ORDNER:-/var/backups/rescool}"
TAGE="${SICHERUNG_TAGE:-30}"
STEMPEL="$(date +%Y-%m-%d_%H%M)"
: "${DATABASE_OWNER_URL:?DATABASE_OWNER_URL fehlt}"
: "${SICHERUNG_EMPFAENGER:?SICHERUNG_EMPFAENGER fehlt (öffentlicher age-Schlüssel). Unverschlüsselte Sicherungen sind nicht erlaubt.}"
command -v age >/dev/null || { echo "age fehlt: apt install age" >&2; exit 1; }

mkdir -p "$ORDNER"; chmod 700 "$ORDNER"
umask 077

# 1. Datenbank: Format «custom» (komprimiert, einzelne Tabellen wiederherstellbar), direkt verschlüsselt, nie unverschlüsselt auf der Platte
DB="$ORDNER/rescool-$STEMPEL.dump.age"
pg_dump --format=custom --no-owner "$DATABASE_OWNER_URL" | age -r "$SICHERUNG_EMPFAENGER" -o "$DB.teil"
mv "$DB.teil" "$DB"

# 2. Dateien (nur bei lokaler Speicherung)
if [ -n "${SPEICHER_ORDNER:-}" ] && [ -d "$SPEICHER_ORDNER" ]; then
  DATEIEN="$ORDNER/rescool-dateien-$STEMPEL.tar.age"
  tar -C "$SPEICHER_ORDNER" -cf - . | age -r "$SICHERUNG_EMPFAENGER" -o "$DATEIEN.teil"
  mv "$DATEIEN.teil" "$DATEIEN"
fi

# 3. Prüfen: lässt sich die Sicherung lesen? (Inhaltsverzeichnis braucht den privaten Schlüssel, darum nur Grösse prüfen)
[ "$(stat -c %s "$DB")" -gt 1000 ] || { echo "Sicherung verdächtig klein: $DB" >&2; exit 1; }

# 4. Alte lokale Sicherungen entfernen
find "$ORDNER" -name 'rescool-*.age' -mtime "+$TAGE" -delete

# 5. An den zweiten Standort
if [ -n "${SICHERUNG_ZIEL:-}" ]; then
  rclone copy "$ORDNER" "$SICHERUNG_ZIEL" --include 'rescool-*.age' --immutable
  rclone delete "$SICHERUNG_ZIEL" --min-age "${TAGE}d" --include 'rescool-*.age'
fi

echo "Sicherung fertig: $DB"
