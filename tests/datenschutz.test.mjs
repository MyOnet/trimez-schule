// Datenschutz: Auskunft (eigene Daten, Admin für andere), Löschfristen, Aufräumen ausgetretener Personen und alter Protokolle
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, admin, lp, lea, db, schule;
const sql = async (t, p) => (await db.query(t, p)).rows;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  lp = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  [schule] = await sql("SELECT id FROM schule WHERE kurzname = 'seeufer'");
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Auskunft", () => {
  it("Lea lädt ihre eigenen Daten herunter, ohne Passwörter und Schlüssel", async () => {
    const r = await w.get("/api/konto/meine-daten", lea);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-disposition"]).toMatch(/attachment; filename="daten-lea-ammann-/);
    const d = r.json();
    expect(d.person.vorname).toBe("Lea");
    expect(Object.keys(d.daten)).toEqual(expect.arrayContaining(["rolle", "konto"]));
    expect(JSON.stringify(d)).not.toMatch(/passwort_hash|totp_geheimnis|token_hash|\$argon2/);
  });
  it("nur Admins sehen Daten anderer Personen", async () => {
    const [p] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
    expect((await w.get(`/api/verwaltung/datenschutz/personen/${p.id}/daten`, lp)).statusCode).toBe(403);
    const r = await w.get(`/api/verwaltung/datenschutz/personen/${p.id}/daten`, admin);
    expect(r.statusCode).toBe(200); expect(r.json().person.id).toBe(p.id);
    const such = (await w.get("/api/verwaltung/datenschutz/personen?q=ammann", admin)).json();
    expect(such.some((x) => x.id === p.id)).toBe(true);
    const [prot] = await sql("SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'datenschutz.auskunft' AND objekt_id = $1", [p.id]);
    expect(prot.n).toBeGreaterThan(0);
  });
});

describe("Löschfristen", () => {
  it("Fristen prüfen und speichern", async () => {
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", lp, { protokoll_monate: 12 })).statusCode).toBe(403);
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { protokoll_monate: -1 })).statusCode).toBe(400);
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { ausgetretene_monate: 1 })).statusCode).toBe(400);
    const r = (await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { protokoll_monate: 12, ausgetretene_monate: 6 })).json();
    expect(r.fristen).toMatchObject({ protokoll_monate: 12, ausgetretene_monate: 6, pruefungsprotokoll_monate: 24 });
  });
  it("Austritt setzt das Datum; nach der Frist wird gelöscht oder anonymisiert, alte Protokolle verschwinden", async () => {
    const [elias] = await sql("SELECT id FROM person WHERE email = 'elias.luthi.26002@schueler.seeufer.test'");
    const [keller] = await sql("SELECT id FROM person WHERE email = 'martin.keller@seeufer.test'");
    await sql("UPDATE person SET status = 'ausgetreten' WHERE id = ANY($1)", [[elias.id, keller.id]]);
    const [a] = await sql("SELECT ausgetreten_am FROM person WHERE id = $1", [elias.id]);
    expect(a.ausgetreten_am).toBeTruthy();
    // vor der Frist: nichts
    let v = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(v.vorschau.personen_geloescht).toBe(0);
    await sql("UPDATE person SET ausgetreten_am = now() - interval '7 months' WHERE id = ANY($1)", [[elias.id, keller.id]]);
    await sql("INSERT INTO protokoll (schule_id, zeit, aktion) VALUES ($1, now() - interval '13 months', 'test.alt'), ($1, now(), 'test.neu')", [schule.id]);
    v = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(v.vorschau.personen_geloescht).toBe(2); expect(v.vorschau.protokoll).toBeGreaterThanOrEqual(1);
    const r = (await w.send("POST", "/api/verwaltung/datenschutz/aufraeumen", admin, {})).json();
    expect(r.personen_geloescht + r.personen_anonymisiert).toBe(2);
    // Elias (Schüler) ist weg, Keller (besitzt Material und Prüfungen) bleibt anonym
    expect(await sql("SELECT 1 FROM person WHERE id = $1", [elias.id])).toHaveLength(0);
    const [k] = await sql("SELECT vorname, nachname, email FROM person WHERE id = $1", [keller.id]);
    expect(k).toEqual({ vorname: "Gelöschte", nachname: "Person", email: null });
    expect(await sql("SELECT 1 FROM konto WHERE person_id = $1", [keller.id])).toHaveLength(0);
    expect(await sql("SELECT 1 FROM protokoll WHERE aktion = 'test.alt'")).toHaveLength(0);
    expect(await sql("SELECT 1 FROM protokoll WHERE aktion = 'test.neu'")).toHaveLength(1);
    const z = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(z.zuletzt).toBeTruthy(); expect(z.vorschau.personen_geloescht).toBe(0);
  });
  it("die App selbst kann Protokolle weiterhin nicht löschen", async () => {
    const pg = (await import("pg")).default;
    const c = new pg.Client({ connectionString: "postgres://schule_app:dev-app@localhost/schule" }); await c.connect();
    await expect(c.query("DELETE FROM protokoll")).rejects.toThrow(/permission denied/);
    await c.end();
  });
});
