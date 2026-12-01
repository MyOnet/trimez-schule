// Stellvertretungen: Lehrperson meldet sich ab, Schulleitung sieht betroffene Lektionen, Vorschläge, Vertretung oder Ausfall
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, sl, keller, frei, db, kellerId, tag, slId;
const sql = async (t, p) => (await db.query(t, p)).rows;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  sl = await w.anmelden("admin@seeufer.test");
  keller = await w.anmelden("martin.keller@seeufer.test");
  frei = await w.anmelden("sandra.frei@seeufer.test");
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  [{ id: kellerId }] = await sql("SELECT id FROM person WHERE email = 'martin.keller@seeufer.test'");
  [{ id: slId }] = await sql("SELECT id FROM person WHERE email = 'admin@seeufer.test'");
  // nächster Schultag (nicht in den Ferien), an dem Keller mindestens zwei Lektionen hat
  const plan = await sql(`SELECT s.wochentag, count(*)::int AS n FROM stundenplan s JOIN unterricht_lp ul ON ul.unterricht_id = s.unterricht_id
    WHERE ul.person_id = $1 AND s.woche = 'alle' GROUP BY 1 HAVING count(*) >= 2 ORDER BY 2 DESC`, [kellerId]);
  const ferien = await sql("SELECT (von AT TIME ZONE 'Europe/Zurich')::date::text AS von, (bis AT TIME ZONE 'Europe/Zurich')::date::text AS bis FROM termin WHERE art = 'ferien'");
  for (let i = 1; i < 60 && !tag; i++) {
    const d = new Date(Date.now() + i * 86400000); const s = d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
    const wt = ((d.getUTCDay() + 6) % 7) + 1;
    if (plan.some((p) => p.wochentag === wt) && !ferien.some((f) => s >= f.von && s <= f.bis)) tag = s;
  }
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Stellvertretungen", () => {
  it("Keller meldet sich krank; die Schulleitung wird benachrichtigt", async () => {
    expect(tag).toBeTruthy();
    const r = await w.send("POST", "/api/core/abwesenheiten", keller, { von: tag, grund: "krank", notiz: "" });
    expect(r.statusCode).toBe(200); expect(r.json().lektionen).toBeGreaterThanOrEqual(2);
    const m = await sql("SELECT titel, link FROM mitteilung WHERE person_id = $1 AND art = 'vertretung'", [slId]);
    expect(m[0].titel).toMatch(/abwesend/); expect(m[0].link).toBe("/core/vertretungen");
    // Lehrpersonen dürfen nicht für andere melden
    expect((await w.send("POST", "/api/core/abwesenheiten", frei, { person_id: kellerId, von: tag })).statusCode).toBe(403);
    expect((await w.get("/api/core/vertretungen", keller)).statusCode).toBe(403);
    const meine = (await w.get("/api/core/abwesenheiten/meine", keller)).json();
    expect(meine.abwesenheiten).toHaveLength(1);
  });

  it("betroffene Lektionen, Vorschläge ohne besetzte Lehrpersonen, Vertretung festlegen", async () => {
    let v = (await w.get(`/api/core/vertretungen?von=${tag}&bis=${tag}`, sl)).json();
    const offen = v.lektionen.filter((x) => x.stand === "offen");
    expect(offen.length).toBeGreaterThanOrEqual(2); expect(v.offen).toBe(offen.length);
    const l = offen[0];
    const vor = (await w.get(`/api/core/vertretungen/vorschlaege?datum=${tag}&lektion=${l.lektion}&unterricht_id=${l.unterricht_id}`, sl)).json();
    expect(vor.length).toBeGreaterThan(0);
    expect(vor.some((p) => p.id === kellerId)).toBe(false);
    // niemand in der Liste unterrichtet in dieser Lektion selbst
    const wt = ((new Date(tag + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
    const besetzt = (await sql(`SELECT DISTINCT ul.person_id FROM stundenplan s JOIN unterricht_lp ul ON ul.unterricht_id = s.unterricht_id WHERE s.wochentag = $1 AND s.lektion = $2`, [wt, l.lektion])).map((r) => r.person_id);
    expect(vor.some((p) => besetzt.includes(p.id))).toBe(false);
    if (besetzt.length > 1) {
      const anderer = besetzt.find((x) => x !== kellerId);
      expect((await w.send("POST", "/api/core/vertretungen", sl, { art: "vertretung", datum: tag, lektion: l.lektion, unterricht_id: l.unterricht_id, vertretung_id: anderer })).statusCode).toBe(409);
    }
    const r = await w.send("POST", "/api/core/vertretungen", sl, { art: "vertretung", datum: tag, lektion: l.lektion, unterricht_id: l.unterricht_id, vertretung_id: vor[0].id, raum: l.raum, text: "Lesen im Buch, S. 40–52" });
    expect(r.statusCode).toBe(200);
    const m = await sql("SELECT titel FROM mitteilung WHERE person_id = $1 AND art = 'stundenplan'", [vor[0].id]);
    expect(m.length).toBe(1);
    v = (await w.get(`/api/core/vertretungen?von=${tag}&bis=${tag}`, sl)).json();
    const jetzt = v.lektionen.find((x) => x.lektion === l.lektion && x.unterricht_id === l.unterricht_id);
    expect(jetzt.stand).toBe("vertreten"); expect(jetzt.vertretung.id).toBe(vor[0].id);
    // die Vertretung ist in dieser Lektion nun besetzt
    const vor2 = (await w.get(`/api/core/vertretungen/vorschlaege?datum=${tag}&lektion=${l.lektion}&unterricht_id=${l.unterricht_id}`, sl)).json();
    expect(vor2.some((p) => p.id === vor[0].id)).toBe(false);
  });

  it("den Rest als Ausfall markieren, Vertretung wieder aufheben", async () => {
    const r = (await w.send("POST", "/api/core/vertretungen/rest-ausfall", sl, { von: tag, bis: tag, person_id: kellerId })).json();
    expect(r.ausfall).toBeGreaterThanOrEqual(1);
    const v = (await w.get(`/api/core/vertretungen?von=${tag}&bis=${tag}`, sl)).json();
    expect(v.offen).toBe(0);
    const vt = v.lektionen.find((x) => x.stand === "vertreten");
    expect((await w.send("DELETE", `/api/core/vertretungen/${vt.aenderung_id}`, sl)).statusCode).toBe(200);
    const v2 = (await w.get(`/api/core/vertretungen?von=${tag}&bis=${tag}`, sl)).json();
    expect(v2.offen).toBe(1);
  });

  it("Abwesenheit löschen: nur die Person selbst oder die Schulleitung", async () => {
    const [a] = await sql("SELECT id FROM lp_abwesenheit WHERE person_id = $1", [kellerId]);
    expect((await w.send("DELETE", `/api/core/abwesenheiten/${a.id}`, frei)).statusCode).toBe(403);
    expect((await w.send("DELETE", `/api/core/abwesenheiten/${a.id}`, keller)).statusCode).toBe(200);
  });
});
