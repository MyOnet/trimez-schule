// Eine echte Schule anlegen, mit der ersten Administratorin oder dem ersten Administrator.
//   DATABASE_OWNER_URL=… node packages/db/schule-anlegen.mjs --kurz ksx --name "Kantonsschule X" --kanton ZH \
//       --admin "Vorname Nachname" --email admin@ksx.ch [--typ gymnasium] [--sprache de]
// Das Startpasswort wird einmal angezeigt und nirgends gespeichert. Beim ersten Anmelden richtet die Person den zweiten Faktor ein;
// danach führt der Einrichtungs-Assistent in CORE durch Schuljahr, Fächer, Klassen und den Import aus der Schulverwaltung.
import pg from "pg";
import crypto from "node:crypto";
import { hash } from "@node-rs/argon2";

const arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : undefined; };
const kurz = arg("kurz"), name = arg("name"), kanton = (arg("kanton") || "").toUpperCase(), admin = arg("admin"), email = arg("email");
const typ = arg("typ") || "gymnasium", sprache = arg("sprache") || "de";
const fehler = [];
if (!/^[a-z][a-z0-9-]{1,30}$/.test(kurz || "")) fehler.push("--kurz: Kurzname in Kleinbuchstaben, z. B. ksx (erscheint in der Adresse /s/ksx)");
if (!name || name.length < 3) fehler.push("--name: Name der Schule");
if (!/^[A-Z]{2}$/.test(kanton)) fehler.push("--kanton: Kantonskürzel, z. B. ZH");
if (!admin || admin.trim().split(/\s+/).length < 2) fehler.push('--admin: "Vorname Nachname"');
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || "")) fehler.push("--email: E-Mail der Person");
if (!["gymnasium", "volksschule", "berufsschule"].includes(typ)) fehler.push("--typ: gymnasium, volksschule oder berufsschule");
if (!["de", "fr", "it"].includes(sprache)) fehler.push("--sprache: de, fr oder it");
if (fehler.length) { console.error("Fehlt oder ungültig:\n  " + fehler.join("\n  ")); process.exit(1); }

const c = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL || "postgres://schule_owner:dev-owner@localhost/schule" });
await c.connect();
const q = async (t, p) => (await c.query(t, p)).rows;
try {
  if ((await q("SELECT 1 FROM schule WHERE kurzname = $1", [kurz])).length) throw new Error(`Den Kurznamen «${kurz}» gibt es schon.`);
  // gut lesbar, ohne verwechselbare Zeichen, 20 Zeichen
  const ZEICHEN = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pw = Array.from(crypto.randomBytes(20), (b) => ZEICHEN[b % ZEICHEN.length]).join("").replace(/(.{5})(?!$)/g, "$1-");
  const pwHash = await hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const [vorname, ...rest] = admin.trim().split(/\s+/);
  await q("BEGIN");
  const [s] = await q(`INSERT INTO schule (kurzname, name, kanton, typ, sprache, einstellungen) VALUES ($1,$2,$3,$4,$5,'{"rundung_zeugnis": 0.5, "notenskala": [1, 6]}') RETURNING id`,
    [kurz, name, kanton, typ, sprache]);
  await q("SELECT set_config('app.schule_id', $1, true)", [s.id]);
  const [p] = await q("INSERT INTO person (vorname, nachname, email) VALUES ($1,$2,$3) RETURNING id", [vorname, rest.join(" "), email]);
  await q("INSERT INTO rolle (person_id, art) VALUES ($1,'admin')", [p.id]);
  await q("INSERT INTO konto (person_id, art, passwort_hash) VALUES ($1,'lokal',$2)", [p.id, pwHash]);
  await q("INSERT INTO protokoll (schule_id, aktion, objekt_typ, nachher) VALUES ($1,'schule.angelegt','schule',$2)", [s.id, { kurz, name, admin: email }]);
  await q("COMMIT");
  const basis = process.env.PUBLIC_URL || "https://app.rescool.ch";
  console.log(`Schule angelegt: ${name}

Anmeldung:  ${basis}/s/${kurz}/anmelden
E-Mail:     ${email}
Passwort:   ${pw}

Das Passwort wird nur jetzt angezeigt. Auf sicherem Weg weitergeben (nicht im selben Mail wie die Adresse),
nach der ersten Anmeldung unter «Mein Konto» ändern. Der zweite Faktor wird beim ersten Anmelden eingerichtet.`);
} catch (e) { await q("ROLLBACK").catch(() => {}); console.error(e.message); process.exitCode = 1; }
finally { await c.end(); }
