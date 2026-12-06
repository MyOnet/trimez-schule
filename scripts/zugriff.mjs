// Zugriff des RESCOOL-Betriebs auf Daten einer Schule festhalten (Vertrag Ziff. 3.1a).
// Vor jedem Zugriff ausführen; die Schule sieht den Eintrag in CORE › Verwaltung › Datenschutz, die Admins bekommen eine Mitteilung.
//   DATABASE_OWNER_URL=… node scripts/zugriff.mjs --schule seeufer --person "Tim Gallati" --grund "Fehler beim Notenexport, Anfrage vom 3.12." \
//       [--umfang "Notenexport 2. Semester, Klasse 4a"] [--anfrage "R. Bachmann, Schulleitung"]
// Ohne Angaben: Liste der letzten Zugriffe dieser Schule.
import pg from "pg";

const arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : undefined; };
const kurz = arg("schule");
if (!kurz) { console.error('Bitte die Schule angeben: --schule <kurzname>'); process.exit(1); }
const db = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL || "postgres://schule_owner:dev-owner@localhost/schule" });
await db.connect();
try {
  const { rows: [s] } = await db.query("SELECT id, name FROM schule WHERE kurzname = $1", [kurz]);
  if (!s) throw new Error(`Keine Schule mit dem Kurznamen «${kurz}».`);
  const person = arg("person"), grund = arg("grund");
  if (!person && !grund) {
    const { rows } = await db.query("SELECT zeit, person, grund, umfang FROM betriebszugriff WHERE schule_id = $1 ORDER BY zeit DESC LIMIT 30", [s.id]);
    console.log(`${s.name}: ${rows.length ? "" : "keine Zugriffe"}`);
    for (const r of rows) console.log(`- ${r.zeit.toISOString().slice(0, 16).replace("T", " ")}  ${r.person}: ${r.grund}${r.umfang ? ` (${r.umfang})` : ""}`);
  } else {
    if (!person || !grund || grund.length < 5) throw new Error("Bitte --person und --grund angeben (Grund mindestens 5 Zeichen).");
    await db.query("BEGIN");
    await db.query("INSERT INTO betriebszugriff (schule_id, person, grund, umfang, anfrage_von) VALUES ($1,$2,$3,$4,$5)",
      [s.id, person, grund, arg("umfang") || "", arg("anfrage") || ""]);
    await db.query(`INSERT INTO mitteilung (schule_id, person_id, art, titel, text, link)
      SELECT $1, r.person_id, 'datenschutz', 'Zugriff durch RESCOOL', $2, '/core/verwaltung'
      FROM rolle r JOIN person p ON p.id = r.person_id WHERE p.schule_id = $1 AND r.art = 'admin' AND p.status = 'aktiv'`,
      [s.id, `${person}: ${grund}`.slice(0, 300)]);
    await db.query("COMMIT");
    console.log(`Festgehalten für ${s.name}. Die Admins der Schule wurden benachrichtigt.`);
  }
} catch (e) { await db.query("ROLLBACK").catch(() => {}); console.error(e.message); process.exitCode = 1; }
finally { await db.end(); }
