// LUMA: Lernkarten, Lernkartei, Lernpläne, Rechte (geteilte Stapel, privater Lernstand)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { authenticator } from "../apps/api/node_modules/otplib/index.js";
import { bauen } from "../apps/api/src/server.mjs";
import { naechsterStand, planVorlage } from "../apps/api/src/routes/luma.mjs";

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

describe("Lernkartei-Regeln", () => {
  it("gewusst: ein Fach höher, länger bis zur nächsten Wiederholung", () => {
    expect(naechsterStand(0, "gewusst", "2026-12-01")).toEqual({ fach: 1, faellig: "2026-12-02", richtig: 1, falsch: 0 });
    expect(naechsterStand(3, "gewusst", "2026-12-01")).toMatchObject({ fach: 4, faellig: "2026-12-09" });
    expect(naechsterStand(5, "gewusst", "2026-12-01")).toMatchObject({ fach: 5, faellig: "2026-12-17" });
  });
  it("nochmal: zurück auf Fach 0, heute; schwer: Fach bleibt, morgen", () => {
    expect(naechsterStand(4, "nochmal", "2026-12-01")).toEqual({ fach: 0, faellig: "2026-12-01", richtig: 0, falsch: 1 });
    expect(naechsterStand(3, "schwer", "2026-12-01")).toMatchObject({ fach: 3, faellig: "2026-12-02" });
    expect(naechsterStand(0, "schwer", "2026-12-01")).toMatchObject({ fach: 1 });
  });
  it("Lernplan: erster Schritt sammeln, letzter wiederholen, nie am Prüfungstag", () => {
    const s = planVorlage("2026-12-01", "2026-12-08", "Stilmittel");
    expect(s).toHaveLength(7);
    expect(s[0].text).toMatch(/Unterlagen sammeln/);
    expect(s.at(-1)).toEqual({ datum: "2026-12-07", text: "Alles kurz wiederholen und früh schlafen" });
    expect(s.at(-2).text).toMatch(/Probeprüfung/);
    expect(s.some((x) => x.text.includes("«Stilmittel»"))).toBe(true);
    expect(planVorlage("2026-12-01", "2026-12-01")).toHaveLength(1);
    expect(planVorlage("2026-12-01", "2027-03-01")).toHaveLength(21);
  });
});

describe("LUMA über die API", () => {
  let lea, elias, keller, frei, stilId;
  beforeAll(async () => {
    lea = await anmelden("lea.ammann.26001@schueler.seeufer.test", false);
    elias = await anmelden("elias.luthi.26002@schueler.seeufer.test", false);
    keller = await anmelden("martin.keller@seeufer.test");
    frei = await anmelden("sandra.frei@seeufer.test");
  });

  it("Übersicht: geteilter Stapel, eigener Stapel, Prüfungen, Serie", async () => {
    const r = await get("/api/luma", lea);
    expect(r.statusCode).toBe(200);
    const d = r.json();
    const stil = d.stapel.find((s) => s.titel === "Stilmittel");
    stilId = stil.id;
    expect(stil).toMatchObject({ eigen: false, geteilt: true, karten: 10, fach: "Deutsch", sicher: 1 });
    expect(d.stapel.find((s) => s.titel.startsWith("Ökologie"))).toMatchObject({ eigen: true, karten: 8 });
    expect(d.pruefungen.map((p) => p.titel)).toEqual(expect.arrayContaining(["Stilmittel und Gedichtanalyse", "Ökologie"]));
    expect(d.pruefungen.find((p) => p.titel === "Stilmittel und Gedichtanalyse").plan_id).toBeTruthy();
    expect(d.serie).toBe(5);
    expect(d.plaene[0].heute.length).toBeGreaterThan(0);
  });

  it("Eltern haben kein LUMA", async () => {
    const mama = await anmelden("daniela.ammann@eltern.seeufer.test", false);
    expect((await get("/api/luma", mama)).statusCode).toBe(403);
  });

  it("Lernen: fällige und neue Karten, Antwort verschiebt die Karte", async () => {
    const r = (await get(`/api/luma/stapel/${stilId}/lernen`, lea)).json();
    expect(r.karten.length).toBe(4 + 4); // 4 fällige (heute), 4 neue; 2 sind später dran
    const k = r.karten[0];
    const a = await send("POST", `/api/luma/karten/${k.id}/antwort`, lea, { bewertung: "gewusst" });
    expect(a.statusCode).toBe(200);
    expect(a.json().fach).toBe((k.fach ?? 0) + 1);
    expect((await send("POST", `/api/luma/karten/${k.id}/antwort`, lea, { bewertung: "vielleicht" })).statusCode).toBe(400);
    const nach = (await get(`/api/luma/stapel/${stilId}/lernen`, lea)).json();
    expect(nach.karten.some((x) => x.id === k.id)).toBe(false);
  });

  it("Lernstand ist persönlich: Elias beginnt beim selben Stapel von vorne", async () => {
    const r = (await get(`/api/luma/stapel/${stilId}`, elias)).json();
    expect(r.zahlen).toMatchObject({ karten: 10, neu: 10, sicher: 0 });
    expect(r.bearbeiten).toBe(false);
  });

  it("Lernende können geteilte Stapel nicht ändern, aber kopieren", async () => {
    expect((await send("PUT", `/api/luma/stapel/${stilId}/karten`, lea, { karten: [] })).statusCode).toBe(403);
    expect((await send("DELETE", `/api/luma/stapel/${stilId}`, lea)).statusCode).toBe(403);
    const k = await send("POST", `/api/luma/stapel/${stilId}/kopieren`, lea);
    expect(k.statusCode).toBe(200);
    const kopie = (await get(`/api/luma/stapel/${k.json().id}`, lea)).json();
    expect(kopie).toMatchObject({ titel: "Stilmittel (Kopie)", eigen: true, bearbeiten: true });
    expect(kopie.karten).toHaveLength(10);
  });

  it("Eigene Stapel sind privat; fremde Klassen sehen geteilte Stapel nicht", async () => {
    const d = (await get("/api/luma", lea)).json();
    const oeko = d.stapel.find((s) => s.titel.startsWith("Ökologie"));
    expect((await get(`/api/luma/stapel/${oeko.id}`, elias)).statusCode).toBe(404);
    expect((await get(`/api/luma/stapel/${oeko.id}`, keller)).statusCode).toBe(404);
  });

  it("Lehrperson teilt nur im eigenen Unterricht", async () => {
    const d = (await get("/api/luma", keller)).json();
    const kurs = d.kurse[0];
    expect(kurs).toBeTruthy();
    const ok = await send("POST", "/api/luma/stapel", keller, { titel: "Wortarten", unterricht_id: kurs.id, karten: [{ vorne: "Nomen", hinten: "Namenwort" }, { vorne: "", hinten: "" }] });
    expect(ok.statusCode).toBe(200);
    expect((await get(`/api/luma/stapel/${ok.json().id}`, keller)).json().karten).toHaveLength(1);
    // Sandra Frei unterrichtet Französisch: Deutsch-Unterricht von Keller ist nicht ihrer
    const deutsch = d.kurse.find((u) => u.fach === "Deutsch");
    expect((await send("POST", "/api/luma/stapel", frei, { titel: "Fremd", unterricht_id: deutsch.id })).statusCode).toBe(403);
    // Lernende dürfen nicht teilen
    expect((await send("POST", "/api/luma/stapel", lea, { titel: "Geteilt", unterricht_id: deutsch.id })).statusCode).toBe(403);
  });

  it("Karten-Editor behält Kennungen (und damit den Lernstand)", async () => {
    const d = (await get("/api/luma", lea)).json();
    const oeko = d.stapel.find((s) => s.titel.startsWith("Ökologie"));
    const vorher = (await get(`/api/luma/stapel/${oeko.id}`, lea)).json();
    const karten = vorher.karten.map((k) => ({ id: k.id, vorne: k.vorne, hinten: k.hinten })).slice(1);
    karten.push({ vorne: "Symbiose", hinten: "Zusammenleben zweier Arten zum gegenseitigen Nutzen." });
    expect((await send("PUT", `/api/luma/stapel/${oeko.id}/karten`, lea, { karten })).statusCode).toBe(200);
    const nachher = (await get(`/api/luma/stapel/${oeko.id}`, lea)).json();
    expect(nachher.karten).toHaveLength(8);
    expect(nachher.karten[0].id).toBe(vorher.karten[1].id);
    expect(nachher.karten[0].fach).toBe(vorher.karten[1].fach);
    expect((await send("PUT", `/api/luma/stapel/${oeko.id}/karten`, lea, { karten: [{ vorne: "Nur vorne", hinten: "" }] })).statusCode).toBe(400);
  });

  it("Lernplan aus einer Prüfung, Schritte abhaken, nur für sich selbst", async () => {
    const d = (await get("/api/luma", lea)).json();
    const bio = d.pruefungen.find((p) => p.titel === "Ökologie");
    const r = await send("POST", "/api/luma/plaene", lea, { termin_id: bio.termin_id });
    expect(r.statusCode).toBe(200);
    const plan = (await get(`/api/luma/plaene/${r.json().id}`, lea)).json();
    expect(plan.titel).toBe("Biologie: Ökologie");
    expect(plan.ziel_datum).toBe(bio.datum);
    expect(plan.schritte.length).toBeGreaterThan(5);
    expect(plan.schritte.every((s) => s.datum < bio.datum)).toBe(true);
    const s0 = plan.schritte[0];
    expect((await send("POST", `/api/luma/schritte/${s0.id}/erledigt`, lea, { erledigt: true })).statusCode).toBe(200);
    expect((await get(`/api/luma/plaene/${plan.id}`, lea)).json().schritte[0].erledigt).toBe(true);
    expect((await get(`/api/luma/plaene/${plan.id}`, elias)).statusCode).toBe(404);
    expect((await send("POST", `/api/luma/schritte/${s0.id}/erledigt`, elias, { erledigt: false })).statusCode).toBe(404);
    // Eigene Schritte bearbeiten
    const neu = [...plan.schritte.map((s) => ({ id: s.id, datum: s.datum, text: s.text })), { datum: plan.schritte[0].datum, text: "Mit Elias üben" }];
    expect((await send("PUT", `/api/luma/plaene/${plan.id}/schritte`, lea, { schritte: neu })).statusCode).toBe(200);
    const nach = (await get(`/api/luma/plaene/${plan.id}`, lea)).json();
    expect(nach.schritte.find((s) => s.id === s0.id).erledigt).toBe(true);
    expect(nach.schritte.some((s) => s.text === "Mit Elias üben")).toBe(true);
    // Prüfung einer fremden Klasse: nicht gefunden
    expect((await send("POST", "/api/luma/plaene", lea, { termin_id: "00000000-0000-0000-0000-000000000000" })).statusCode).toBe(404);
    expect((await send("POST", "/api/luma/plaene", lea, { titel: "Alt", ziel_datum: "2020-01-01" })).statusCode).toBe(400);
  });
});
