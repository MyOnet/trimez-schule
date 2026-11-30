// PULSE: Kontakte, Klassenchat (Moderation), Gruppen, Direktnachrichten, ungelesen
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { authenticator } from "../apps/api/node_modules/otplib/index.js";
import { bauen } from "../apps/api/src/server.mjs";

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

describe("PULSE", () => {
  let lea, elias, keller, frei, admin, s5c, klasse, gruppe, ids;
  beforeAll(async () => {
    lea = await anmelden("lea.ammann.26001@schueler.seeufer.test", false);
    elias = await anmelden("elias.luthi.26002@schueler.seeufer.test", false);
    keller = await anmelden("martin.keller@seeufer.test");
    frei = await anmelden("barbara.kunz@seeufer.test");
    admin = await anmelden("admin@seeufer.test");
    const kontakte = (await get("/api/pulse/kontakte", lea)).json();
    ids = Object.fromEntries(kontakte.map((k) => [`${k.vorname} ${k.nachname}`, k.id]));
  });

  it("Liste: Klassenchat, Gruppe und Direktnachricht mit Ungelesenem", async () => {
    const r = await get("/api/pulse", lea);
    expect(r.statusCode).toBe(200);
    const l = r.json();
    klasse = l.find((g) => g.art === "klasse"); gruppe = l.find((g) => g.art === "gruppe");
    expect(klasse).toMatchObject({ titel: "Klasse 3a", leitung: false });
    expect(klasse.ungelesen).toBe(2);
    expect(gruppe).toMatchObject({ titel: "Gruppenarbeit Ökologie", leitung: true, mitglieder: 3 });
    expect(l.find((g) => g.art === "direkt").titel).toBe("Martin Keller");
    expect((await get("/api/pulse/ungelesen", lea)).json().ungelesen).toBe(3); // 2 im Klassenchat, 1 in der Gruppe
  });

  it("Kontakte: Lernende sehen Klasse und eigene Lehrpersonen, nicht fremde Klassen", async () => {
    expect(ids["Martin Keller"]).toBeTruthy();
    expect(ids["Elias Lüthi"]).toBeTruthy();
    expect(ids["Barbara Kunz"]).toBeUndefined(); // unterrichtet die 3a nicht
    const k = (await get("/api/pulse/kontakte", lea)).json();
    expect(k.every((x) => x.rolle === "lehrperson" || x.klasse === "3a")).toBe(true);
  });

  it("Eltern haben kein PULSE", async () => {
    const mama = await anmelden("daniela.ammann@eltern.seeufer.test", false);
    expect((await get("/api/pulse", mama)).statusCode).toBe(403);
    expect((await get("/api/pulse/ungelesen", mama)).json().ungelesen).toBe(0);
  });

  it("Verlauf lesen markiert als gelesen; angeheftete Nachricht", async () => {
    const d = (await get(`/api/pulse/${klasse.id}`, lea)).json();
    expect(d.nachrichten.length).toBe(5);
    expect(d.angeheftet.text).toMatch(/Kapitel 4/);
    expect(d.nachrichten[2].antwort.text).toMatch(/schon vorher/);
    expect(d.mitglieder.some((m) => m.leitung && m.vorname === "Martin")).toBe(true);
    expect(d.mitglieder.filter((m) => !m.leitung)).toHaveLength(20);
    const l = (await get("/api/pulse", lea)).json();
    expect(l.find((g) => g.id === klasse.id).ungelesen).toBe(0);
  });

  it("Schreiben, nur Neues abholen, bearbeiten, eigene löschen", async () => {
    const vorher = (await get(`/api/pulse/${klasse.id}`, elias)).json().jetzt;
    const r = await send("POST", `/api/pulse/${klasse.id}/nachrichten`, lea, { text: "Ja, auf Seite 112." });
    expect(r.statusCode).toBe(200);
    const neu = (await get(`/api/pulse/${klasse.id}?nach=${encodeURIComponent(vorher)}`, elias)).json();
    expect(neu.nachrichten.map((n) => n.text)).toEqual(["Ja, auf Seite 112."]);
    expect((await send("POST", `/api/pulse/${klasse.id}/nachrichten`, lea, { text: "   " })).statusCode).toBe(400);
    expect((await send("PATCH", `/api/pulse/nachrichten/${r.json().id}`, elias, { text: "gehackt" })).statusCode).toBe(403);
    expect((await send("PATCH", `/api/pulse/nachrichten/${r.json().id}`, lea, { text: "Ja, auf Seite 114." })).statusCode).toBe(200);
    expect((await send("DELETE", `/api/pulse/nachrichten/${r.json().id}`, elias)).statusCode).toBe(403);
    expect((await send("DELETE", `/api/pulse/nachrichten/${r.json().id}`, lea)).statusCode).toBe(200);
    const d = (await get(`/api/pulse/${klasse.id}`, lea)).json();
    expect(d.nachrichten.at(-1)).toMatchObject({ geloescht: true, text: "" });
  });

  it("Lehrperson moderiert: nur Lehrpersonen schreiben, löschen, anheften", async () => {
    const lk = (await get("/api/pulse", keller)).json().find((g) => g.id === klasse.id);
    expect(lk.leitung).toBe(true);
    expect((await send("PATCH", `/api/pulse/${klasse.id}`, lea, { nur_leitung: true })).statusCode).toBe(403);
    expect((await send("PATCH", `/api/pulse/${klasse.id}`, keller, { nur_leitung: true })).statusCode).toBe(200);
    const nein = await send("POST", `/api/pulse/${klasse.id}/nachrichten`, lea, { text: "Hallo?" });
    expect(nein.statusCode).toBe(403); expect(nein.json().fehler).toMatch(/nur Lehrpersonen/);
    expect((await send("POST", `/api/pulse/${klasse.id}/nachrichten`, keller, { text: "Ruhe bitte, Prüfung läuft." })).statusCode).toBe(200);
    await send("PATCH", `/api/pulse/${klasse.id}`, keller, { nur_leitung: false });
    const m = await send("POST", `/api/pulse/${klasse.id}/nachrichten`, elias, { text: "Unpassende Nachricht" });
    expect((await send("DELETE", `/api/pulse/nachrichten/${m.json().id}`, keller)).statusCode).toBe(200);
    expect((await send("PATCH", `/api/pulse/${klasse.id}`, keller, { angeheftet_id: m.json().id })).statusCode).toBe(404);
  });

  it("Fremde sehen das Gespräch nicht; die Administration liest nicht mit", async () => {
    expect((await get(`/api/pulse/${klasse.id}`, frei)).statusCode).toBe(404); // Barbara Kunz unterrichtet die 3a nicht
    expect((await get(`/api/pulse/${klasse.id}`, admin)).statusCode).toBe(404);
    expect((await get(`/api/pulse/${gruppe.id}`, keller)).statusCode).toBe(404);
  });

  it("Direktnachricht: nur an Kontakte, pro Paar ein Gespräch", async () => {
    const a = await send("POST", "/api/pulse/direkt", lea, { person_id: ids["Elias Lüthi"] });
    const b = await send("POST", "/api/pulse/direkt", elias, { person_id: (await get("/api/pulse/kontakte", elias)).json().find((k) => k.vorname === "Lea").id });
    expect(a.json().id).toBe(b.json().id);
    // Ein Schüler aus der 5c ist kein Kontakt von Lea
    const kk = (await get("/api/pulse/kontakte", keller)).json().find((k) => k.klasse === "5c");
    expect((await send("POST", "/api/pulse/direkt", lea, { person_id: kk.id })).statusCode).toBe(403);
  });

  it("Gruppen: anlegen, aufnehmen, verlassen; Leitung geht weiter", async () => {
    const r = await send("POST", "/api/pulse/gruppen", lea, { titel: "Lerngruppe Mathe", mitglieder: [ids["Elias Lüthi"]] });
    expect(r.statusCode).toBe(200);
    const g = r.json().id;
    expect((await send("POST", `/api/pulse/${g}/mitglieder`, elias, { person_id: ids["Alina Sutter"] })).statusCode).toBe(403);
    expect((await send("POST", `/api/pulse/${g}/mitglieder`, lea, { person_id: ids["Alina Sutter"] })).statusCode).toBe(200);
    const me = (await get(`/api/pulse/${g}`, lea)).json();
    expect((await send("DELETE", `/api/pulse/${g}/mitglieder/${me.ich}`, lea)).statusCode).toBe(200);
    expect((await get(`/api/pulse/${g}`, lea)).statusCode).toBe(404);
    expect((await get(`/api/pulse/${g}`, elias)).json().leitung).toBe(true);
    expect((await send("POST", "/api/pulse/gruppen", lea, { titel: "Leer", mitglieder: [] })).statusCode).toBe(400);
  });
});
