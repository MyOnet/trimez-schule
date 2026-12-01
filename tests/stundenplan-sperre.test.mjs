// Sperre nach Stundenplan: während einer Lektion im Stundenplan muss RESCOOL gesperrt sein (wenn die Schule das einschaltet),
// ausser in den Ferien, bei Ausfall oder wenn die Lehrperson selbst eine Lektion gestartet hat. Die Lehrperson sieht,
// wer gesperrt ist, wer nicht und wer keine Verbindung hat.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { uhrSetzen } from "../apps/api/src/routes/lektionen.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, admin, keller, lea, elias, db, zeit, u;
const sql = async (t, p) => (await db.query(t, p)).rows;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  keller = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  elias = await w.anmelden("elias.luthi.26002@schueler.seeufer.test", false);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  // eine Lektion von Keller in der 3a (Woche «alle»), an einem Schultag ausserhalb der Ferien
  const [s] = await sql(`SELECT s.unterricht_id, s.wochentag, s.lektion FROM stundenplan s JOIN unterricht_lp ul ON ul.unterricht_id = s.unterricht_id
    JOIN person p ON p.id = ul.person_id JOIN unterricht un ON un.id = s.unterricht_id JOIN klasse k ON k.id = un.klasse_id
    WHERE p.email = 'martin.keller@seeufer.test' AND k.name = '3a' AND s.woche = 'alle' ORDER BY s.wochentag, s.lektion LIMIT 1`);
  u = s.unterricht_id;
  const ferien = await sql("SELECT (von AT TIME ZONE 'Europe/Zurich')::date::text AS von, (bis AT TIME ZONE 'Europe/Zurich')::date::text AS bis FROM termin WHERE art = 'ferien'");
  const zeiten = { 1: "07:50", 2: "08:40", 3: "09:35", 4: "10:40", 5: "11:30", 6: "12:20", 7: "13:15", 8: "14:05", 9: "15:00", 10: "15:50", 11: "16:40", 12: "17:30" };
  for (let i = 1; i < 60; i++) {
    const d = new Date(Date.now() + i * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
    const wt = new Date(d + "T12:00:00Z").getUTCDay() || 7;
    if (wt === s.wochentag && !ferien.some((f) => d >= f.von && d <= f.bis)) { zeit = new Date(`${d}T${zeiten[s.lektion]}:00+01:00`); break; }
  }
  uhrSetzen(() => zeit);
});
afterAll(async () => { uhrSetzen(null); await db?.end(); await app?.close(); });

describe("Sperre nach Stundenplan", () => {
  it("aus: keine Pflicht; nur Admins schalten sie ein", async () => {
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    expect((await w.send("PUT", "/api/verwaltung/lernumgebung", keller, { stundenplan_sperre: true })).statusCode).toBe(403);
    expect((await w.send("PUT", "/api/verwaltung/lernumgebung", admin, { stundenplan_sperre: true })).json()).toEqual({ stundenplan_sperre: true });
  });

  it("an: während der Lektion im Stundenplan Pflicht, Lehrperson sieht den Stand", async () => {
    const p = (await w.get("/api/lernumgebung/pflicht", lea)).json();
    expect(p).toMatchObject({ pflicht: true, grund: "stundenplan", ziel: "/" });
    expect(p.schluessel).toBeTruthy();
    const j = (await w.get("/api/stundenplan-sperre/jetzt", keller)).json();
    const l = j.lektionen.find((x) => x.unterricht_id === u);
    expect(l.klasse).toBe("3a");
    expect(l.schueler.find((x) => x.vorname === "Lea").stand).toBe("nicht_gesperrt"); // meldet sich, aber nicht aus der gesperrten App
    expect(l.schueler.find((x) => x.vorname === "Elias").stand).toBe("keine_verbindung");
  });

  it("ausserhalb der Lektionszeit, bei Ausfall oder wenn die Lehrperson eine Lektion gestartet hat: keine Pflicht", async () => {
    const vorher = zeit;
    zeit = new Date(zeit.getTime() - 12 * 3600e3); // mitten in der Nacht
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    zeit = vorher;
    const d = zeit.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
    const [s] = await sql("SELECT lektion FROM stundenplan WHERE unterricht_id = $1 AND wochentag = $2 ORDER BY lektion LIMIT 1", [u, new Date(d + "T12:00:00Z").getUTCDay() || 7]);
    await sql("INSERT INTO stundenplan_aenderung (schule_id, unterricht_id, datum, lektion, art) SELECT schule_id, id, $2, $3, 'ausfall' FROM unterricht WHERE id = $1", [u, d, s.lektion]);
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    await sql("DELETE FROM stundenplan_aenderung WHERE unterricht_id = $1 AND datum = $2", [u, d]);
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(true);
    await sql("INSERT INTO lektion (schule_id, unterricht_id, gestartet_am, gestartet_von) SELECT u.schule_id, u.id, $2, p.id FROM unterricht u, person p WHERE u.id = $1 AND p.email = 'martin.keller@seeufer.test'", [u, zeit.toISOString()]);
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
  });
});
