// Export für die Schulverwaltung: Zeugnisnoten und Absenzen als CSV/Excel und als ausgefüllte Vorlage
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import ExcelJS from "../apps/api/node_modules/exceljs/excel.js";
import { bauen } from "../apps/api/src/server.mjs";
import { spalteErkennen, csv } from "../apps/api/src/routes/export.mjs";
import { werkzeuge, H } from "./_hilfe.mjs";

let app, w, admin, keller, lea, kid3a;
function hochladen(url, cookie, felder, inhalt) {
  const g = "----t" + Date.now(), teile = [];
  for (const [k, v] of Object.entries(felder)) teile.push(Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  teile.push(Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="datei"; filename="vorlage.xlsx"\r\nContent-Type: application/octet-stream\r\n\r\n`), inhalt, Buffer.from(`\r\n--${g}--\r\n`));
  return app.inject({ method: "POST", url, headers: { ...H, cookie, "content-type": `multipart/form-data; boundary=${g}` }, payload: Buffer.concat(teile) });
}
async function mappe(zeilen) { const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Import"); zeilen.forEach((z) => ws.addRow(z)); return Buffer.from(await wb.xlsx.writeBuffer()); }
async function lesen(buf) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const ws = wb.worksheets[0]; const out = []; ws.eachRow((r) => out.push(r.values.slice(1).map((v) => (v && v.result !== undefined ? v.result : v)))); return out; }

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test"); keller = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  kid3a = (await w.get("/api/export/optionen", admin)).json().klassen.find((k) => k.name === "3a").id;
});
afterAll(() => app.close());

describe("Spalten erkennen", () => {
  it("deutsch, ohne Akzente, Leerzeichen und Gross/Klein", () => {
    expect(spalteErkennen("Nachname")).toBe("nachname"); expect(spalteErkennen("Name")).toBe("nachname");
    expect(spalteErkennen("Personen-Nr.")).toBe("nummer"); expect(spalteErkennen("Zeugnisnote")).toBe("note");
    expect(spalteErkennen("Verspätungen")).toBe("verspaetungen"); expect(spalteErkennen("Bemerkung")).toBeNull();
    expect(csv([["a;b", 'x"y']])).toBe('﻿"a;b";"x""y"\r\n');
  });
});

describe("Export", () => {
  it("nur wer Zeugnisse erstellen darf (Admin, Schulleitung, Klassenlehrperson)", async () => {
    expect((await w.get("/api/export/optionen", lea)).statusCode).toBe(403);
    const k = (await w.get("/api/export/optionen", keller)).json().klassen.map((x) => x.name);
    expect(k).toEqual(["3a"]); // Klassenlehrperson der 3a
  });
  it("CSV lang: eine Zeile pro Note, Semikolon, BOM", async () => {
    const r = await w.get(`/api/export/klassen/${kid3a}?art=noten&format=csv`, admin);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-disposition"]).toMatch(/Zeugnisnoten_3a_.*\.csv/);
    const zeilen = r.body.replace(/^﻿/, "").trim().split("\r\n");
    expect(zeilen[0]).toBe("Nummer;Nachname;Vorname;Klasse;Fach;Fachkürzel;Note;Semester");
    expect(zeilen.length).toBeGreaterThan(20);
    expect(zeilen.some((z) => /;Ammann;Lea;3a;/.test(z))).toBe(true);
  });
  it("Excel breit und Absenzen", async () => {
    const r = await w.get(`/api/export/klassen/${kid3a}?art=noten&format=xlsx&layout=breit`, admin);
    const t = await lesen(r.rawPayload);
    expect(t[0].slice(0, 5)).toEqual(["Nummer", "Nachname", "Vorname", "Klasse", "Geburtsdatum"]);
    expect(t[0]).toContain("D");
    const a = await lesen((await w.get(`/api/export/klassen/${kid3a}?art=absenzen&format=xlsx`, admin)).rawPayload);
    expect(a[0]).toEqual(["Nummer", "Nachname", "Vorname", "Klasse", "Semester", "Entschuldigt", "Unentschuldigt", "Offen", "Verspätungen"]);
  });
  it("Vorlage mit Personen ausfüllen (breit, Fachspalten)", async () => {
    const vorlage = await mappe([["Schulverwaltung Import"], ["Name", "Vorname", "D", "E", "Bemerkung"], ["Ammann", "Lea", null, null, "x"], ["Unbekannt", "Hans", null, null, ""]]);
    const b = (await hochladen(`/api/export/klassen/${kid3a}/vorlage`, admin, { art: "noten", bericht: "1" }, vorlage)).json();
    expect(b.gefuellt).toBeGreaterThan(0);
    expect(b.unbekannt).toEqual(["Unbekannt Hans"]);
    expect(b.fehlen.length).toBeGreaterThan(10);
    const r = await hochladen(`/api/export/klassen/${kid3a}/vorlage`, admin, { art: "noten" }, vorlage);
    const t = await lesen(r.rawPayload);
    expect(t[2][0]).toBe("Ammann"); expect(typeof t[2][3]).toBe("number"); expect(t[2][4]).toBe("x");
  });
  it("leere Vorlage (lang) wird mit Zeilen gefüllt; ohne Kopfzeile verständlicher Fehler", async () => {
    const t = await lesen((await hochladen(`/api/export/klassen/${kid3a}/vorlage`, admin, { art: "noten" }, await mappe([["Nachname", "Vorname", "Fach", "Note"]]))).rawPayload);
    expect(t.length).toBeGreaterThan(20);
    expect(t[1].length).toBe(4);
    const f = await hochladen(`/api/export/klassen/${kid3a}/vorlage`, admin, { art: "noten" }, await mappe([["a", "b"]]));
    expect(f.statusCode).toBe(400); expect(f.json().fehler).toMatch(/Kopfzeile/);
  });
});
