// Import aus Untis (GPU-Dateien, auch als ZIP) und Abgleich mit schulNetz/Evento (Austritte)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import JSZip from "../apps/api/node_modules/jszip/lib/index.js";
import { bauen } from "../apps/api/src/server.mjs";
import { paketLesen, dateiArt } from "../apps/api/src/untis.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, admin, keller, db;
const sql = async (t, p) => (await db.query(t, p)).rows;
const leer = (n) => Array(n).fill("");
const zeile = (felder) => felder.map((f) => `"${f}"`).join(";");
// Felder an den Stellen der Untis-Dokumentation
const lehrer = (kz, nach, vor, mail, nr) => { const f = leer(41); f[0] = kz; f[1] = nach; f[3] = nr; f[28] = vor; f[32] = mail; return zeile(f); };
const schueler = (kurz, nach, vor, nr, kl, mail) => { const f = leer(14); f[0] = kurz; f[1] = nach; f[7] = vor; f[8] = nr; f[9] = kl; f[13] = mail; return zeile(f); };
const unterricht = (nr, kl, lp, fa, gr = "") => { const f = leer(20); f[0] = nr; f[1] = "3"; f[4] = kl; f[5] = lp; f[6] = fa; f[11] = gr; return zeile(f); };
const GPU = {
  "GPU006.TXT": [zeile(["CH", "Chemie"]), zeile(["PH", "Physik"])].join("\r\n"),
  "GPU003.TXT": [zeile(["4c", "Klasse 4c"])].join("\r\n"),
  "GPU004.TXT": [lehrer("ROS", "Roth", "Simone", "simone.roth@seeufer.test", "L901"), lehrer("KEM", "Keller", "Martin", "", "")].join("\r\n"),
  "GPU010.TXT": [schueler("BauNo", "Bauer", "Noah", "27001", "4c", "noah.bauer@schueler.seeufer.test"), schueler("MeiLi", "Meier", "Lina", "27002", "4c", "")].join("\r\n"),
  "GPU002.TXT": [unterricht("501", "4c", "ROS", "CH"), unterricht("502", "4c", "KEM", "PH")].join("\r\n"),
  "GPU001.TXT": ['"501";"4c";"ROS";"CH";"N12";1;3;1', '"501";"4c";"ROS";"CH";"N12";3;5;1', '"502";"4c";"KEM";"PH";"P2";2;1;1'].join("\r\n"),
};

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  keller = await w.anmelden("martin.keller@seeufer.test");
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Untis lesen", () => {
  it("erkennt die Dateien und liest die Felder an der richtigen Stelle", () => {
    expect(dateiArt("GPU004.TXT")).toBe("lehrer");
    expect(dateiArt("export/gpu010.txt")).toBe("schueler");
    const p = paketLesen(Object.entries(GPU).map(([name, t]) => ({ name, buf: Buffer.from(t, "latin1") })));
    expect(p.lehrer.find((l) => l.kuerzel === "ROS")).toMatchObject({ nachname: "Roth", vorname: "Simone", email: "simone.roth@seeufer.test", nummer: "L901" });
    expect(p.schueler[0]).toMatchObject({ nachname: "Bauer", vorname: "Noah", nummer: "27001", klasse: "4c" });
    expect(p.unterricht).toHaveLength(2);
    expect(p.stundenplan).toHaveLength(3);
  });
});

describe("Untis übernehmen", () => {
  it("nur Admins; erst Vorschau, nichts geändert", async () => {
    const dateien = Object.entries(GPU).map(([name, t]) => ({ name, buf: Buffer.from(t) }));
    expect((await w.hochladen("/api/import/untis", keller, { vorschau: "1" }, dateien)).statusCode).toBe(403);
    const r = (await w.hochladen("/api/import/untis", admin, { vorschau: "1" }, dateien)).json();
    expect(r.vorschau).toBe(true);
    expect(r.zahlen).toMatchObject({ faecher: { neu: 2 }, klassen: { neu: 1 }, lehrer: { neu: 1, aktualisiert: 1 }, schueler: { neu: 2 }, unterricht: { neu: 2 }, stundenplan: { lektionen: 3, offen: 0 } });
    expect(await sql("SELECT 1 FROM klasse WHERE name = '4c'")).toHaveLength(0);
  });

  it("als ZIP übernehmen: Fächer, Lehrperson, Klasse, Schüler/innen, Unterricht, Stundenplan", async () => {
    const zip = new JSZip(); for (const [n, t] of Object.entries(GPU)) zip.file("untis/" + n, t);
    const r = (await w.hochladen("/api/import/untis", admin, {}, [{ name: "untis-export.zip", buf: await zip.generateAsync({ type: "nodebuffer" }) }])).json();
    expect(r.vorschau).toBe(false);
    const [ros] = await sql("SELECT p.id, p.vorname, p.nachname, p.email FROM person p WHERE kuerzel = 'ROS'");
    expect(ros).toMatchObject({ vorname: "Simone", nachname: "Roth", email: "simone.roth@seeufer.test" });
    expect(await sql("SELECT 1 FROM rolle WHERE person_id = $1 AND art = 'lehrperson'", [ros.id])).toHaveLength(1);
    const kl = await sql("SELECT p.vorname FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id JOIN person p ON p.id = ks.person_id WHERE k.name = '4c' ORDER BY 1");
    expect(kl.map((x) => x.vorname)).toEqual(["Lina", "Noah"]);
    const unt = await sql(`SELECT f.kuerzel, (SELECT string_agg(p.kuerzel, ',') FROM unterricht_lp ul JOIN person p ON p.id = ul.person_id WHERE ul.unterricht_id = u.id) AS lp,
      (SELECT count(*)::int FROM stundenplan s WHERE s.unterricht_id = u.id) AS lektionen FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '4c' ORDER BY 1`);
    expect(unt).toEqual([{ kuerzel: "CH", lp: "ROS", lektionen: 2 }, { kuerzel: "PH", lp: "KEM", lektionen: 1 }]);
  });

  it("nochmals übernehmen ändert nichts doppelt", async () => {
    const dateien = Object.entries(GPU).map(([name, t]) => ({ name, buf: Buffer.from(t) }));
    const r = (await w.hochladen("/api/import/untis", admin, {}, dateien)).json();
    expect(r.zahlen).toMatchObject({ faecher: { neu: 0 }, klassen: { neu: 0 }, lehrer: { neu: 0 }, schueler: { neu: 0, aktualisiert: 2 }, unterricht: { neu: 0 } });
    expect((await sql("SELECT count(*)::int AS n FROM stundenplan s JOIN unterricht u ON u.id = s.unterricht_id JOIN klasse k ON k.id = u.klasse_id WHERE k.name = '4c'"))[0].n).toBe(3);
  });

  it("unbekannte Dateien werden abgewiesen", async () => {
    const r = await w.hochladen("/api/import/untis", admin, {}, [{ name: "notizen.txt", buf: Buffer.from("hallo") }]);
    expect(r.statusCode).toBe(400);
  });
});

describe("Abgleich mit schulNetz/Evento", () => {
  it("Spaltentitel aus Evento werden erkannt; fehlende Schüler/innen gelten auf Wunsch als ausgetreten", async () => {
    const csv = "Personen-Nr.;Name;Vorname;Klassenbezeichnung;E-Mail Schule\n" + ["27001;Bauer;Noah;4c;", "26001;Ammann;Lea;3a;lea.ammann.26001@schueler.seeufer.test", "x1;Muster;A;3a;", "x2;Muster;B;3a;", "x3;Muster;C;3a;"].join("\n");
    const v = (await w.hochladen("/api/import/vorschau", admin, {}, [{ name: "evento.csv", buf: Buffer.from(csv) }])).json();
    expect(v.spalten).toEqual(expect.arrayContaining(["nachname", "vorname", "email", "klasse", "nummer"]));
    await sql("UPDATE person SET extern_id = '26001' WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
    const [j] = await sql("SELECT id FROM schuljahr WHERE aktiv");
    const r = (await w.send("POST", "/api/import/ausfuehren", admin, { schuljahr_id: j.id, zeilen: v.zeilen, austritte: true })).json();
    expect(r.ausgetreten).toBeGreaterThanOrEqual(1); // z. B. Lina Meier (27002) fehlt in der Liste
    const [lina] = await sql("SELECT status FROM person WHERE extern_id = '27002'");
    expect(lina.status).toBe("ausgetreten");
    const [lea] = await sql("SELECT status FROM person WHERE extern_id = '26001'");
    expect(lea.status).toBe("aktiv");
  });
});
