// Semesterplanung: Wochen mit Lektionen und Ferien, Thema und Ziele speichern, Prüfungen in ihrer Woche,
// Sichtbarkeit für die Klasse (ohne Notiz), Plan aus der Parallelklasse übernehmen
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, keller, lea, brunner, u3a, u3b, plan;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  keller = await w.anmelden("martin.keller@seeufer.test");
  brunner = await w.anmelden("thomas.brunner@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  const ueb = (await w.get("/api/uebersicht", keller)).json();
  u3a = ueb.meinUnterricht.find((u) => u.klasse === "3a").id;
  u3b = ueb.meinUnterricht.find((u) => u.klasse === "3b").id;
});
afterAll(async () => { await app?.close(); });

describe("Semesterplan", () => {
  it("Wochen des Semesters mit Lektionen; Ferienwochen ohne Lektionen", async () => {
    plan = (await w.get(`/api/unterricht/${u3a}/semesterplan`, keller)).json();
    expect(plan.bearbeiten).toBe(true);
    expect(plan.wochen.length).toBeGreaterThan(15);
    expect(plan.wochen.every((x) => new Date(x.woche + "T12:00:00Z").getUTCDay() === 1)).toBe(true);
    expect(plan.summe.lektionen).toBeGreaterThan(0);
    for (const x of plan.wochen.filter((y) => y.ferien)) expect(x.lektionen).toBe(0);
    // die Prüfung «Kleider machen Leute» steht in ihrer Woche
    expect(plan.wochen.some((x) => x.pruefungen.some((p) => p.titel === "Kleider machen Leute"))).toBe(true);
  });

  it("Thema, Ziele und Notiz speichern; nur Montage; fremde Lehrpersonen nicht", async () => {
    const schul = plan.wochen.filter((x) => !x.ferien);
    expect((await w.send("PUT", `/api/unterricht/${u3a}/semesterplan/${plusEinTag(schul[0].woche)}`, keller, { thema: "x" })).statusCode).toBe(400);
    expect((await w.send("PUT", `/api/unterricht/${u3a}/semesterplan/${schul[0].woche}`, brunner, { thema: "x" })).statusCode).toBe(403);
    await w.send("PUT", `/api/unterricht/${u3a}/semesterplan/${schul[0].woche}`, keller, { thema: "Novelle: Einstieg", ziele: "Merkmale einer Novelle nennen", notiz: "Buch bestellen!" });
    await w.send("PUT", `/api/unterricht/${u3a}/semesterplan/${schul[1].woche}`, keller, { thema: "Keller: Kleider machen Leute", ziele: "" });
    const p = (await w.get(`/api/unterricht/${u3a}/semesterplan`, keller)).json();
    expect(p.wochen.find((x) => x.woche === schul[0].woche)).toMatchObject({ thema: "Novelle: Einstieg", notiz: "Buch bestellen!" });
    expect(p.summe.geplant).toBe(2);
  });

  it("die Klasse sieht den Plan erst nach Freigabe, und ohne Notizen", async () => {
    expect((await w.get(`/api/unterricht/${u3a}/semesterplan`, lea)).statusCode).toBe(404);
    await w.send("PUT", `/api/unterricht/${u3a}/semesterplan-einstellung`, keller, { fuer_klasse: true });
    const p = (await w.get(`/api/unterricht/${u3a}/semesterplan`, lea)).json();
    expect(p.bearbeiten).toBe(false);
    const wo = p.wochen.find((x) => x.thema === "Novelle: Einstieg");
    expect(wo.notiz).toBeUndefined(); expect(wo.ziele).toBe("Merkmale einer Novelle nennen");
    expect(JSON.stringify(p)).not.toMatch(/Buch bestellen/);
  });

  it("Plan in die Parallelklasse übernehmen (ohne Notizen, Bestehendes bleibt)", async () => {
    const p0 = (await w.get(`/api/unterricht/${u3b}/semesterplan`, keller)).json();
    expect(p0.quellen.some((x) => x.id === u3a)).toBe(true);
    const zweite = p0.wochen.filter((x) => !x.ferien)[1].woche;
    await w.send("PUT", `/api/unterricht/${u3b}/semesterplan/${zweite}`, keller, { thema: "Eigenes Thema 3b" });
    const r = (await w.send("POST", `/api/unterricht/${u3b}/semesterplan/uebernehmen`, keller, { von_unterricht_id: u3a })).json();
    expect(r.wochen).toBe(1);
    const p = (await w.get(`/api/unterricht/${u3b}/semesterplan`, keller)).json();
    const schul = p.wochen.filter((x) => !x.ferien);
    expect(schul[0]).toMatchObject({ thema: "Novelle: Einstieg", notiz: "" });
    expect(schul[1].thema).toBe("Eigenes Thema 3b");
    expect((await w.send("POST", `/api/unterricht/${u3b}/semesterplan/uebernehmen`, brunner, { von_unterricht_id: u3a })).statusCode).toBe(403);
  });
});

function plusEinTag(d) { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); }
