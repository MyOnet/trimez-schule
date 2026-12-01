// Gesperrte Lernumgebung: Nur der Server entscheidet, ob die App gesperrt bleibt (Prüfung, Lektion mit Sperre, Entlassen)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { authenticator } from "../apps/api/node_modules/otplib/index.js";
import { bauen } from "../apps/api/src/server.mjs";

let app, lp, lea, elias, uid3a;
const PW = "Seeufer-Test-2026!", H = { "x-schule": "1" };
async function anmelden(email, mit2fa = true) {
  const r = await app.inject({ method: "POST", url: "/api/s/seeufer/anmelden", headers: H, payload: { email, passwort: PW } });
  const cookie = r.headers["set-cookie"].split(";")[0];
  if (mit2fa) { const s = (await app.inject({ method: "POST", url: "/api/konto/2fa/start", headers: { ...H, cookie } })).json(); await app.inject({ method: "POST", url: "/api/konto/2fa/bestaetigen", headers: { ...H, cookie }, payload: { code: authenticator.generate(s.geheim) } }); }
  return cookie;
}
const call = (method, url, cookie, payload) => app.inject({ method, url, headers: { ...H, cookie }, payload });

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen();
  lp = await anmelden("martin.keller@seeufer.test");
  lea = await anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  elias = await anmelden("elias.luthi.26002@schueler.seeufer.test", false);
  uid3a = (await call("GET", "/api/uebersicht", lp)).json().meinUnterricht.find((u) => u.klasse === "3a").id;
});
afterAll(() => app.close());

describe("Wache der Lernumgebung", () => {
  let lid, leaId;
  it("ohne Prüfung und ohne gesperrte Lektion: keine Pflicht; Lehrpersonen nie", async () => {
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json()).toEqual({ pflicht: false });
    expect((await call("GET", "/api/lernumgebung/pflicht", lp)).json()).toEqual({ pflicht: false });
  });
  it("Lektion ohne Sperre: keine Pflicht. Mit Sperre: Pflicht bis zum Ende", async () => {
    lid = (await call("POST", `/api/unterricht/${uid3a}/lektion`, lp, {})).json().lektion_id;
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    expect((await call("PUT", `/api/lektionen/${lid}`, lp, { lernumgebung: true })).statusCode).toBe(200);
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json()).toMatchObject({ pflicht: true, grund: "lektion", ziel: `/lektion/${lid}` });
  });
  it("Entlassen: nur diese Person darf gehen; zurückholen geht auch", async () => {
    const u = (await call("GET", `/api/lektionen/${lid}/uebersicht`, lp)).json();
    leaId = u.schueler.find((s) => s.vorname === "Lea").id;
    expect((await call("POST", `/api/lektionen/${lid}/entlassen`, lea, { schueler_id: leaId })).statusCode).toBe(404);
    expect((await call("POST", `/api/lektionen/${lid}/entlassen`, lp, { schueler_id: leaId })).statusCode).toBe(200);
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    expect((await call("GET", "/api/lernumgebung/pflicht", elias)).json().pflicht).toBe(true);
    const ue = (await call("GET", `/api/lektionen/${lid}/uebersicht`, lp)).json();
    expect(ue.schueler.find((s) => s.id === leaId).teilnahme.entlassen).toBe(true);
    await call("POST", `/api/lektionen/${lid}/entlassen`, lp, { schueler_id: leaId, zurueck: true });
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(true);
  });
  it("Lektion beendet: keine Pflicht mehr", async () => {
    await call("POST", `/api/lektionen/${lid}/beenden`, lp);
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    expect((await call("GET", "/api/lernumgebung/pflicht", elias)).json().pflicht).toBe(false);
  });
  it("Prüfung mit Lernumgebung läuft, noch nicht begonnen: gesperrt bleiben, bis begonnen und abgegeben", async () => {
    const pg = (await import("pg")).default;
    const c = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await c.connect();
    const [{ id: pid }] = (await c.query("SELECT id FROM pruefung WHERE titel = 'Kleider machen Leute'")).rows;
    await c.query("UPDATE pruefung SET einstellungen = einstellungen || '{\"modus\": \"lernumgebung\"}' WHERE id = $1", [pid]);
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false); // noch nicht gestartet
    const code = (await call("POST", `/api/pruefungen/${pid}/starten`, lp)).json().startcode;
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json()).toMatchObject({ pflicht: true, grund: "pruefung_beginnen", ziel: "/" });
    // im normalen Browser (oder der App im normalen Modus) lässt sich nicht beitreten
    expect((await call("POST", "/api/pruefungen/beitreten", lea, { code })).json().feld).toBe("lernumgebung");
    await call("POST", `/api/pruefungen/${pid}/beenden`, lp);
    expect((await call("GET", "/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    await c.end();
  });
});
