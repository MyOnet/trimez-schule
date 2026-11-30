// CORE: Stundenplan (Sichten, Konflikte, verschieben), Räume (Belegung, Reservation), Personal, Absenzen-Übersicht
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { authenticator } from "../apps/api/node_modules/otplib/index.js";
import { bauen } from "../apps/api/src/server.mjs";
import { konflikte } from "../apps/api/src/routes/core.mjs";

let app;
const PW = "Seeufer-Test-2026!";
const H = { "x-schule": "1" };
beforeAll(async () => { execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname }); app = await bauen(); });
afterAll(async () => { await app.close(); });

async function anmelden(email, mit2fa = true) {
  const r = await app.inject({ method: "POST", url: "/api/s/seeufer/anmelden", headers: H, payload: { email, passwort: PW } });
  const cookie = r.headers["set-cookie"].split(";")[0];
  if (mit2fa) {
    const s = (await app.inject({ method: "POST", url: "/api/konto/2fa/start", headers: { ...H, cookie } })).json();
    if (s.geheim) await app.inject({ method: "POST", url: "/api/konto/2fa/bestaetigen", headers: { ...H, cookie }, payload: { code: authenticator.generate(s.geheim) } });
  }
  return cookie;
}
const get = (url, cookie) => app.inject({ method: "GET", url, headers: { cookie } });
const send = (method, url, cookie, payload) => app.inject({ method, url, headers: { ...H, cookie }, payload });
const morgenWerktag = () => { for (let i = 1; i < 8; i++) { const d = new Date(Date.now() + i * 864e5); if (d.getDay() >= 1 && d.getDay() <= 5) return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }); } };

describe("CORE: Konflikte erkennen", () => {
  const e = (id, wt, l, raum, klasse, lp, extra = {}) => ({ id, wochentag: wt, lektion: l, raum, klasse_id: klasse, klasse, fach: "X", lp: lp.join(", "), lp_ids: lp, woche: "alle", gruppe: "", ...extra });
  it("Raum, Lehrperson und Klasse doppelt; A- und B-Woche sind kein Konflikt", () => {
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"]), e(2, 1, 1, "A12", "3b", ["p2"])]).map((k) => k.art)).toEqual(["raum"]);
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"]), e(2, 1, 1, "B04", "3b", ["p1"])]).map((k) => k.art)).toEqual(["lehrperson"]);
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"]), e(2, 1, 1, "B04", "3a", ["p2"])]).map((k) => k.art)).toEqual(["klasse"]);
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"], { gruppe: "A" }), e(2, 1, 1, "B04", "3a", ["p2"], { gruppe: "B" })])).toEqual([]);
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"], { woche: "A" }), e(2, 1, 1, "A12", "3b", ["p2"], { woche: "B" })])).toEqual([]);
    expect(konflikte([e(1, 1, 1, "A12", "3a", ["p1"]), e(2, 1, 2, "A12", "3b", ["p1"])])).toEqual([]);
  });
});

describe("CORE", () => {
  let admin, keller, lea, kunz;
  beforeAll(async () => {
    admin = await anmelden("admin@seeufer.test");
    keller = await anmelden("martin.keller@seeufer.test");
    kunz = await anmelden("barbara.kunz@seeufer.test");
    lea = await anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  });

  it("nur für das Personal", async () => {
    expect((await get("/api/core", lea)).statusCode).toBe(403);
    expect((await get("/api/core/stundenplan", lea)).statusCode).toBe(403);
    const h = (await get("/api/core", keller)).json();
    expect(h.zahlen.raeume).toBe(13);
    expect(h.zahlen.konflikte).toBe(1);
    expect(h.absenzen).toBeNull(); // Lehrperson ohne Schulübersicht
    expect(h.darf).toMatchObject({ stundenplan: false, raeume: false, personal: false });
    expect((await get("/api/core", admin)).json().absenzen).not.toBeNull();
  });

  it("Stundenplan nach Klasse, Lehrperson und Raum; der Konflikt im A12", async () => {
    const k = (await get("/api/core/stundenplan?sicht=klasse", keller)).json();
    expect(k.klassen.map((x) => x.name)).toEqual(["3a", "3b", "5c"]);
    expect(k.eintraege.length).toBe(25); // 3a
    expect(k.konflikte).toHaveLength(1);
    expect(k.konflikte[0]).toMatchObject({ art: "raum", wer: "A12", wochentag: 2, lektion: 1 });
    const ich = (await get("/api/core/stundenplan?sicht=lehrperson", keller)).json();
    expect(ich.wahl).toBe(k.lehrpersonen.find((p) => p.kuerzel === "KEM").id);
    expect(ich.eintraege.every((e) => e.lp.includes("KEM"))).toBe(true);
    const r = (await get("/api/core/stundenplan?sicht=raum&id=A12", keller)).json();
    expect(r.eintraege.every((e) => e.raum === "A12")).toBe(true);
    expect(r.raeume).toContain("Turnhalle 1");
  });

  it("Lektion verschieben löst den Konflikt (nur Administration)", async () => {
    const r = (await get("/api/core/stundenplan?sicht=raum&id=A12", admin)).json();
    const latein = r.eintraege.find((e) => e.kuerzel === "L");
    expect((await send("PATCH", `/api/core/stundenplan/${latein.id}`, keller, { raum: "A14" })).statusCode).toBe(403);
    expect((await send("PATCH", `/api/core/stundenplan/${latein.id}`, admin, { raum: "A15" })).statusCode).toBe(200);
    expect((await get("/api/core", admin)).json().zahlen.konflikte).toBe(0);
    expect((await send("PATCH", `/api/core/stundenplan/${latein.id}`, admin, { wochentag: 9 })).statusCode).toBe(400);
  });

  it("Räume: Belegung, Reservation ohne Überschneidung, löschen nur eigene", async () => {
    const tag = morgenWerktag();
    const d = (await get(`/api/core/raeume?datum=${tag}`, keller)).json();
    const aula = d.raeume.find((r) => r.name === "Aula");
    const a12 = d.raeume.find((r) => r.name === "A12");
    expect(a12.belegung.length).toBeGreaterThan(0);
    const frei = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((l) => !aula.belegung.some((b) => b.von <= l && b.bis >= l));
    const ok = await send("POST", `/api/core/raeume/${aula.id}/reservationen`, keller, { datum: tag, von: frei, bis: frei, zweck: "Probe Theatergruppe" });
    expect(ok.statusCode).toBe(200);
    const doppelt = await send("POST", `/api/core/raeume/${aula.id}/reservationen`, kunz, { datum: tag, von: frei, bis: frei, zweck: "Sitzung" });
    expect(doppelt.statusCode).toBe(409);
    expect(doppelt.json().fehler).toMatch(/Probe Theatergruppe/);
    const besetzt = a12.belegung[0];
    expect((await send("POST", `/api/core/raeume/${a12.id}/reservationen`, kunz, { datum: tag, von: besetzt.von, bis: besetzt.von, zweck: "Sitzung" })).statusCode).toBe(409);
    expect((await send("POST", `/api/core/raeume/${aula.id}/reservationen`, kunz, { datum: "2020-01-01", von: 1, bis: 1, zweck: "x" })).statusCode).toBe(400);
    expect((await send("POST", `/api/core/raeume/${aula.id}/reservationen`, lea, { datum: tag, von: 1, bis: 1, zweck: "x" })).statusCode).toBe(403);
    expect((await send("DELETE", `/api/core/reservationen/${ok.json().id}`, kunz)).statusCode).toBe(403);
    expect((await send("DELETE", `/api/core/reservationen/${ok.json().id}`, keller)).statusCode).toBe(200);
  });

  it("Räume verwalten: anlegen, umbenennen zieht den Stundenplan mit, löschen nur ohne Lektionen", async () => {
    expect((await send("POST", "/api/core/raeume", keller, { name: "C01" })).statusCode).toBe(403);
    const c = await send("POST", "/api/core/raeume", admin, { name: "C01", art: "zimmer", plaetze: 20 });
    expect(c.statusCode).toBe(200);
    expect((await send("POST", "/api/core/raeume", admin, { name: "C01" })).statusCode).toBe(409);
    expect((await send("DELETE", `/api/core/raeume/${c.json().id}`, admin)).statusCode).toBe(200);
    const d = (await get("/api/core/raeume", admin)).json();
    const b04 = d.raeume.find((r) => r.name === "B04");
    expect((await send("DELETE", `/api/core/raeume/${b04.id}`, admin)).statusCode).toBe(409);
    expect((await send("PATCH", `/api/core/raeume/${b04.id}`, admin, { name: "B4" })).statusCode).toBe(200);
    const plan = (await get("/api/core/stundenplan?sicht=raum&id=B4", admin)).json();
    expect(plan.eintraege.length).toBeGreaterThan(0);
    await send("PATCH", `/api/core/raeume/${b04.id}`, admin, { name: "B04" });
  });

  it("Personal: Verzeichnis für alle, Pensum nur für Schulleitung und Administration", async () => {
    const lp = (await get("/api/core/personal", keller)).json();
    const brt = lp.personal.find((p) => p.kuerzel === "BRT");
    expect(brt).toMatchObject({ funktion: "Lehrperson, Klassenlehrperson 3b", pensum: null, klp: ["3b"] });
    expect(brt.faecher).toEqual(["M"]);
    expect(brt.lektionen).toBe(13); // Mathematik 3a (5), 3b (4), 5c (4)
    expect(lp.personal.some((p) => p.funktion === "Sekretariat")).toBe(true);
    expect(lp.personal.some((p) => p.rollen.includes("schueler"))).toBe(false);
    const ad = (await get("/api/core/personal", admin)).json();
    expect(ad.personal.find((p) => p.kuerzel === "BRT").pensum).toBe(100);
    expect((await send("PATCH", `/api/core/personal/${brt.id}`, keller, { funktion: "Chef" })).statusCode).toBe(403);
    expect((await send("PATCH", `/api/core/personal/${brt.id}`, admin, { funktion: "Prorektor", pensum: 90 })).statusCode).toBe(200);
    expect((await send("PATCH", `/api/core/personal/${brt.id}`, admin, { pensum: 120 })).statusCode).toBe(400);
    const det = (await get(`/api/core/personal/${brt.id}`, keller)).json();
    expect(det).toMatchObject({ funktion: "Prorektor", pensum: null });
    expect(det.stundenplan).toHaveLength(13);
  });

  it("Absenzen-Übersicht nur für Schulleitung und Administration", async () => {
    expect((await get("/api/core/absenzen", keller)).statusCode).toBe(403);
    const a = (await get("/api/core/absenzen", admin)).json();
    expect(a.klassen.map((k) => k.name)).toEqual(["3a", "3b", "5c"]);
    expect(a.klassen[0]).toHaveProperty("offen");
  });
});
