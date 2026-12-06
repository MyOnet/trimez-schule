#!/bin/bash
# RESCOOL auf einem frischen Debian-12-Server einrichten (Infomaniak VPS Cloud oder VPS Lite).
# Anleitung: docs/betrieb-infomaniak.md. Als root ausführen:
#   DOMAIN=app.rescool.ch REPO=https://github.com/MyOnet/trimez-schule.git bash server-einrichten.sh
# Das Skript legt nichts Geheimes in den Quelltext: Passwörter und Schlüssel werden auf dem Server erzeugt
# und liegen nur in /etc/rescool/rescool.env (nur für root und den Dienst lesbar).
set -euo pipefail

: "${DOMAIN:?Bitte DOMAIN angeben, z. B. DOMAIN=app.rescool.ch}"
: "${REPO:?Bitte REPO angeben (Git-Adresse des Quelltexts)}"
APP=/opt/rescool
ENV=/etc/rescool/rescool.env

echo "1/7 Pakete"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git ufw unattended-upgrades age rclone debian-keyring debian-archive-keyring apt-transport-https >/dev/null
# PostgreSQL 16 (offizielles Paketarchiv), Node 22, Caddy (HTTPS mit Let's Encrypt)
install -d /usr/share/postgresql-common/pgdg
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
apt-get update -qq
apt-get install -y -qq postgresql-16 nodejs caddy >/dev/null
npm install -g pnpm@9 >/dev/null

echo "2/7 Sicherheitsupdates automatisch, Firewall"
dpkg-reconfigure -f noninteractive unattended-upgrades
ufw default deny incoming >/dev/null; ufw allow OpenSSH >/dev/null; ufw allow 80,443/tcp >/dev/null; ufw --force enable >/dev/null
# SSH nur mit Schlüssel
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config && systemctl reload ssh

echo "3/7 Benutzer und Quelltext"
id rescool >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/rescool --shell /usr/sbin/nologin rescool
if [ ! -d "$APP/.git" ]; then git clone -q "$REPO" "$APP"; fi
chown -R rescool:rescool "$APP"

echo "4/7 Datenbank"
mkdir -p /etc/rescool && chmod 750 /etc/rescool
if [ ! -f "$ENV" ]; then
  OWNER_PW=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9'); APP_PW=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
  sudo -u postgres psql -q -c "CREATE ROLE schule_owner LOGIN PASSWORD '$OWNER_PW' BYPASSRLS" -c "CREATE ROLE schule_app LOGIN PASSWORD '$APP_PW' NOBYPASSRLS" -c "CREATE DATABASE schule OWNER schule_owner"
  cat > "$ENV" <<EOV
NODE_ENV=production
PORT=5180
PUBLIC_URL=https://$DOMAIN
DATABASE_URL=postgres://schule_app:$APP_PW@127.0.0.1/schule
DATABASE_OWNER_URL=postgres://schule_owner:$OWNER_PW@127.0.0.1/schule
APP_SECRET=$(head -c 32 /dev/urandom | base64)
COOKIE_SECRET=$(head -c 32 /dev/urandom | base64)
# Dateien im Objektspeicher von Infomaniak (siehe Anleitung). Bis dahin: SPEICHER=lokal
SPEICHER=lokal
SPEICHER_ORDNER=/var/lib/rescool/dateien
# S3_ENDPOINT=
# S3_REGION=
# S3_BUCKET=
# S3_ZUGRIFF=
# S3_GEHEIM=
# Anmeldung über Microsoft 365, Edulog, edu-ID: Werte aus der jeweiligen Registrierung eintragen
# MS_CLIENT_ID=
# MS_CLIENT_SECRET=
EOV
  chmod 640 "$ENV"; chown root:rescool "$ENV"
fi
set -a; . "$ENV"; set +a

echo "5/7 Bauen und Datenbank vorbereiten"
cd "$APP"
sudo -u rescool -H pnpm install --frozen-lockfile >/dev/null
sudo -u rescool -H pnpm build >/dev/null
sudo -u rescool -H env DATABASE_OWNER_URL="$DATABASE_OWNER_URL" node packages/db/migrate.mjs

echo "6/7 Dienst und HTTPS"
cat > /etc/systemd/system/rescool.service <<EOS
[Unit]
Description=RESCOOL
After=network.target postgresql.service
[Service]
User=rescool
WorkingDirectory=$APP
EnvironmentFile=$ENV
ExecStart=/usr/bin/node apps/api/src/server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/rescool
PrivateTmp=true
[Install]
WantedBy=multi-user.target
EOS
mkdir -p /var/lib/rescool/dateien && chown -R rescool:rescool /var/lib/rescool
cat > /etc/caddy/Caddyfile <<EOC
$DOMAIN {
  encode zstd gzip
  reverse_proxy 127.0.0.1:5180
  header Strict-Transport-Security "max-age=31536000; includeSubDomains"
}
EOC
systemctl daemon-reload
systemctl enable --now rescool >/dev/null
systemctl reload caddy

echo "7/7 Sicherung (noch einzurichten, siehe Anleitung Schritt 6)"
cat > /etc/cron.d/rescool-sicherung <<'EOR'
# Täglich 02:30: verschlüsselte Sicherung. Wirkt erst, wenn /etc/rescool/sicherung.env existiert.
30 2 * * * root [ -f /etc/rescool/sicherung.env ] && (set -a; . /etc/rescool/rescool.env; . /etc/rescool/sicherung.env; set +a; /opt/rescool/deploy/sicherung.sh) >> /var/log/rescool-sicherung.log 2>&1
EOR

sleep 3
if curl -fsS http://127.0.0.1:5180/api/gesund >/dev/null; then echo "Fertig. RESCOOL läuft: https://$DOMAIN"; else echo "Der Dienst antwortet nicht. journalctl -u rescool -n 50"; exit 1; fi
