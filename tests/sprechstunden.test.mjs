// Elterngespräche: Lehrperson gibt Sprechstunde frei, Mutter bucht für Lea, Doppelbuchung, Kalender, Absage
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, keller, mama, lea, elias, kellerId, leaId, eliasId, sid, tag, frei;
const inTagen = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  keller = await w.anmelden("martin.keller@seeufer.test");
  mama = await w.anmelden("daniela.ammann@eltern.seeufer.test", false);
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  elias = await w.anmelden("elias.luthi.26002@schueler.seeufer.test", false);
  kellerId = (await w.get("/api/ich", keller)).json().person.id;
  leaId = (await w.get("/api/ich", lea)).json().person.id;
  eliasId = (await w.get("/api/ich", elias)).json().person.id;
  tag = inTagen(7);
});
afterAll(async () => { await app?.close(); });

describe("Sprechstunden", () => {
  it("Lehrperson gibt ein Zeitfenster frei, auch für mehrere Wochen", async () => {
    expect((await w.send("POST", "/api/sprechstunden", lea, { datum: tag, von: "16:00", bis: "17:00", dauer_min: 15 })).statusCode).toBe(403);
    expect((await w.send("POST", "/api/sprechstunden", keller, { datum: tag, von: "17:00", bis: "16:00", dauer_min: 15 })).statusCode).toBe(400);
    const r = (await w.send("POST", "/api/sprechstunden", keller, { datum: tag, von: "16:00", bis: "17:00", dauer_min: 15, arten: ["vor_ort", "telefon"], ort: "Zimmer B12", fuer: "beide", wochen: 2 })).json();
    expect(r.ids).toHaveLength(2); sid = r.ids[0];
    expect((await w.send("POST", "/api/sprechstunden", keller, { datum: tag, von: "16:30", bis: "17:30", dauer_min: 15 })).statusCode).toBe(409);
    const m = (await w.get("/api/sprechstunden/meine", keller)).json();
    expect(m.fenster[0].abschnitte).toHaveLength(4);
  });

  it("Mutter sieht Keller mit freien Zeiten und bucht für Lea", async () => {
    const b = (await w.get("/api/sprechstunden/buchbar", mama)).json();
    expect(b.kinder.map((k) => k.id)).toContain(leaId);
    const k = b.lehrpersonen.find((l) => l.id === kellerId);
    expect(k.fenster[0].frei).toHaveLength(4); frei = k.fenster[0].frei;
    // nicht für fremde Kinder, nicht zu Zeiten ausserhalb der Abschnitte
    expect((await w.send("POST", "/api/sprechtermine", mama, { sprechstunde_id: sid, beginn: frei[0], kind_id: eliasId })).statusCode).toBe(403);
    expect((await w.send("POST", "/api/sprechtermine", mama, { sprechstunde_id: sid, beginn: frei[0].replace(":00.000", ":07.000"), kind_id: leaId })).statusCode).toBe(400);
    const r = await w.send("POST", "/api/sprechtermine", mama, { sprechstunde_id: sid, beginn: frei[1], kind_id: leaId, art: "telefon", anliegen: "Leistungen in Deutsch" });
    expect(r.statusCode).toBe(200);
    // derselbe Abschnitt ist weg; für dasselbe Kind bei derselben Lehrperson nicht doppelt
    expect((await w.get("/api/sprechstunden/buchbar", mama)).json().lehrpersonen.find((l) => l.id === kellerId).fenster[0].frei).toHaveLength(3);
    expect((await w.send("POST", "/api/sprechtermine", lea, { sprechstunde_id: sid, beginn: frei[2], kind_id: leaId })).statusCode).toBe(409);
    // ein anderes Kind (Elias, selbst) bekommt den belegten Abschnitt nicht
    expect((await w.send("POST", "/api/sprechtermine", elias, { sprechstunde_id: sid, beginn: frei[1], kind_id: eliasId })).statusCode).toBe(409);
  });

  it("Keller sieht die Buchung, im Kalender und als Mitteilung", async () => {
    const m = (await w.get("/api/sprechstunden/meine", keller)).json();
    const t = m.fenster[0].abschnitte[1].termin;
    expect(t).toMatchObject({ kind: "Lea Ammann", gebucht_von_name: "Daniela Ammann", art: "telefon", anliegen: "Leistungen in Deutsch", durch_eltern: true });
    const k = (await w.get(`/api/kalender?von=${tag}&bis=${tag}`, keller)).json();
    expect(k.eintraege.some((e) => e.art === "gespraech" && /Daniela Ammann \(Lea Ammann\)/.test(e.titel))).toBe(true);
    const km = (await w.get(`/api/kalender?von=${tag}&bis=${tag}`, mama)).json();
    expect(km.eintraege.some((e) => e.art === "gespraech" && e.titel === "Gespräch bei Martin Keller")).toBe(true);
    const mit = (await w.get("/api/mitteilungen", keller)).json();
    expect(JSON.stringify(mit)).toMatch(/Gespräch gebucht/);
  });

  it("Mutter sagt ab, Keller löscht die Sprechstunde", async () => {
    const meine = (await w.get("/api/sprechtermine/meine", mama)).json();
    expect(meine).toHaveLength(1); expect(meine[0].absagbar).toBe(true);
    expect((await w.send("DELETE", `/api/sprechtermine/${meine[0].id}`, elias)).statusCode).toBe(404);
    expect((await w.send("DELETE", `/api/sprechtermine/${meine[0].id}`, mama)).statusCode).toBe(200);
    expect((await w.get("/api/sprechtermine/meine", mama)).json()).toHaveLength(0);
    await w.send("POST", "/api/sprechtermine", mama, { sprechstunde_id: sid, beginn: frei[0], kind_id: leaId });
    expect((await w.send("DELETE", `/api/sprechstunden/${sid}`, keller)).json().abgesagt).toBe(1);
    expect((await w.get("/api/sprechtermine/meine", mama)).json()).toHaveLength(0);
  });
});
