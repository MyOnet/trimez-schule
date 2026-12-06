// Push-Benachrichtigungen: Abo prüfen und speichern, Mitteilungen und PULSE-Nachrichten lösen Push aus, Arten ausschalten, Vorschau
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import webpush from "../apps/api/node_modules/web-push/src/index.js";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, push, keller, lea, admin, kellerId, leaId;
const erhalten = [];
const abo = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/test-${n}`, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } });
const warten = () => new Promise((r) => setTimeout(r, 60));

beforeAll(async () => {
  const k = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC = k.publicKey; process.env.VAPID_PRIVATE = k.privateKey;
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  push = await import("../apps/api/src/push.mjs");
  push.testSender(async (a) => { if (a.endpoint.endsWith("weg")) { const e = new Error("weg"); e.statusCode = 410; throw e; } erhalten.push(a); });
  const { bauen } = await import("../apps/api/src/server.mjs");
  app = await bauen(); w = werkzeuge(app);
  keller = await w.anmelden("martin.keller@seeufer.test");
  admin = await w.anmelden("admin@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  kellerId = (await w.get("/api/ich", keller)).json().person.id;
  leaId = (await w.get("/api/ich", lea)).json().person.id;
});
afterAll(async () => { await app?.close(); });

describe("Push", () => {
  it("Abo: nur bekannte Push-Dienste, vollständige Schlüssel", async () => {
    const s = (await w.get("/api/push", lea)).json();
    expect(s.verfuegbar).toBe(true); expect(s.schluessel).toBe(process.env.VAPID_PUBLIC); expect(s.geraete).toEqual([]);
    expect((await w.send("POST", "/api/push/abo", lea, { abo: { ...abo(1), endpoint: "https://example.com/push" } })).statusCode).toBe(400);
    expect((await w.send("POST", "/api/push/abo", lea, { abo: { ...abo(1), keys: { p256dh: "x", auth: "y" } } })).statusCode).toBe(400);
    expect((await w.send("POST", "/api/push/abo", lea, { abo: abo("lea"), geraet: "iPhone" })).statusCode).toBe(200);
    expect((await w.send("POST", "/api/push/abo", keller, { abo: abo("keller") })).statusCode).toBe(200);
    expect((await w.get("/api/push", lea)).json().geraete).toHaveLength(1);
  });

  it("Test-Push an die eigenen Geräte", async () => {
    erhalten.length = 0;
    expect((await w.send("POST", "/api/push/test", lea, {})).json().geraete).toBe(1);
    await warten();
    expect(erhalten).toHaveLength(1); expect(erhalten[0].inhalt.url).toBe("/s/seeufer/konto");
  });

  it("eine PULSE-Nachricht geht an die anderen im Gespräch, nicht an die schreibende Person", async () => {
    const g = (await w.send("POST", "/api/pulse/direkt", keller, { person_id: leaId })).json();
    erhalten.length = 0;
    expect((await w.send("POST", `/api/pulse/${g.id}/nachrichten`, keller, { text: "Bitte morgen das Buch mitbringen." })).statusCode).toBe(200);
    await warten();
    expect(erhalten.map((a) => a.person_id)).toEqual([leaId]);
    // Voreinstellung: kein Inhalt auf dem Sperrbildschirm
    expect(erhalten[0].inhalt).toMatchObject({ titel: "Neue Nachricht in PULSE", url: `/s/seeufer/pulse/${g.id}` });
    expect(JSON.stringify(erhalten[0].inhalt)).not.toMatch(/Buch/);
    // eingeschaltet: Absender und Text
    await w.send("PUT", "/api/push/wahl", lea, { aus: [], vorschau: true });
    erhalten.length = 0;
    await w.send("POST", `/api/pulse/${g.id}/nachrichten`, keller, { text: "Bitte morgen das Buch mitbringen." });
    await warten();
    expect(erhalten[0].inhalt).toMatchObject({ titel: "Martin Keller", text: "Bitte morgen das Buch mitbringen.", url: `/s/seeufer/pulse/${g.id}` });
  });

  it("ohne Vorschau steht nur ein allgemeiner Text auf dem Sperrbildschirm; ausgeschaltete Arten kommen nicht", async () => {
    expect((await w.send("PUT", "/api/push/wahl", lea, { aus: ["stundenplan", "quatsch"], vorschau: false })).json()).toEqual({ aus: ["stundenplan"], vorschau: false });
    const g = (await w.send("POST", "/api/pulse/direkt", keller, { person_id: leaId })).json();
    erhalten.length = 0;
    await w.send("POST", `/api/pulse/${g.id}/nachrichten`, keller, { text: "Geheim" });
    await warten();
    expect(erhalten[0].inhalt.titel).toBe("Neue Nachricht in PULSE"); expect(JSON.stringify(erhalten[0].inhalt)).not.toMatch(/Geheim/);
    // Stundenplan-Mitteilung (Ausfall) erreicht Lea nicht mehr per Push, Keller schon
    const ueb = (await w.get("/api/uebersicht", keller)).json();
    const u = ueb.meinUnterricht.find((x) => x.klasse === "3a");
    erhalten.length = 0;
    await w.send("POST", "/api/stundenplan/aenderungen", admin, { unterricht_id: u.id, datum: "2027-03-03", lektion: 2, art: "ausfall" });
    await warten();
    expect(erhalten.some((a) => a.person_id === leaId)).toBe(false);
    expect(erhalten.some((a) => a.person_id === kellerId)).toBe(true);
  });

  it("abgelaufene Abos werden entfernt; abmelden", async () => {
    await w.send("POST", "/api/push/abo", lea, { abo: abo("weg") });
    expect((await w.get("/api/push", lea)).json().geraete).toHaveLength(2);
    await w.send("PUT", "/api/push/wahl", lea, { aus: [], vorschau: true });
    await w.send("POST", "/api/push/test", lea, {});
    await new Promise((r) => setTimeout(r, 300));
    expect((await w.get("/api/push", lea)).json().geraete).toHaveLength(1);
    await w.send("DELETE", "/api/push/abo", lea, { endpoint: abo("lea").endpoint });
    expect((await w.get("/api/push", lea)).json().geraete).toHaveLength(0);
  });
});
