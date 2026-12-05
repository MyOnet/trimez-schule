// Einstieg einer Schule: Einrichtungs-Assistent, Übungsklasse, Nachteilsausgleich, Aufgabenpool, Mathe-Eingabe,
// Bewertungsraster und anonyme Korrektur, Frühwarnung und Auswertungen, Moodle-Import und OneDrive.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import zlib from "node:zlib";
import { werkzeuge } from "./_hilfe.mjs";

process.env.ONENOTE_TEST = "1";
let app, w, admin, keller, lea, db, lid;
const sql = async (t, p) => (await db.query(t, p)).rows;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  const { bauen } = await import("../apps/api/src/server.mjs");
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  keller = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  [{ id: lid }] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Einrichtungs-Assistent", () => {
  it("zeigt den Stand; Schritte lassen sich als erledigt oder später markieren", async () => {
    expect((await w.get("/api/einrichtung", keller)).statusCode).toBe(403);
    const s = (await w.get("/api/einrichtung", admin)).json();
    expect(s.schritte.find((x) => x.id === "schuljahr").status).toBe("erledigt");
    expect(s.schritte.find((x) => x.id === "datenschutz").status).toBe("offen");
    const n = (await w.send("PATCH", "/api/einrichtung", admin, { schritt: "datenschutz", status: "erledigt" })).json();
    expect(n.schritte.find((x) => x.id === "datenschutz").status).toBe("erledigt");
    expect(n.fertig).toBe(s.fertig + 1);
  });
});

describe("Übungsklasse", () => {
  let k;
  it("Lehrperson bekommt eine eigene Klasse mit vier Übungspersonen und einer Beispielprüfung", async () => {
    k = (await w.send("POST", "/api/uebungsklasse", keller, {})).json().klasse;
    expect(k.name).toMatch(/^Übung/);
    expect(k.schueler).toHaveLength(4);
    expect(k.pruefungen[0].titel).toBe("Beispielprüfung");
    // zweimal: dieselbe Klasse
    expect((await w.send("POST", "/api/uebungsklasse", keller, {})).json().klasse.id).toBe(k.id);
    // zählt nicht in der Einrichtung als echte Klasse, aber «einladen» ist erledigt
    const s = (await w.get("/api/einrichtung", admin)).json();
    expect(s.schritte.find((x) => x.id === "einladen").status).toBe("erledigt");
  });
  it("Zugang für eine Übungsperson: anmelden und die Beispielprüfung schreiben", async () => {
    const z = (await w.send("POST", `/api/uebungsklasse/zugang/${k.schueler[0].id}`, keller, {})).json();
    expect(z.passwort).toMatch(/^[a-z]+-[a-z]+-\d\d$/);
    const r = await app.inject({ method: "POST", url: "/api/s/seeufer/anmelden", headers: { "x-schule": "1" }, payload: { email: z.email, passwort: z.passwort } });
    expect(r.statusCode).toBe(200);
    const cookie = r.headers["set-cookie"].split(";")[0];
    const code = (await w.send("POST", `/api/pruefungen/${k.pruefungen[0].id}/starten`, keller)).json().startcode;
    const v = (await w.send("POST", "/api/pruefungen/beitreten", cookie, { code })).json();
    const d = (await w.get(`/api/versuche/${v.versuch_id}`, cookie)).json();
    expect(d.teile.map((t) => t.typ)).toContain("formel");
    // Fremde Übungspersonen: nein
    expect((await w.send("POST", `/api/uebungsklasse/zugang/${lid}`, keller, {})).statusCode).toBe(404);
  });
  it("zurücksetzen löscht alles", async () => {
    expect((await w.send("DELETE", "/api/uebungsklasse", keller)).json().ok).toBe(true);
    expect((await w.get("/api/uebungsklasse", keller)).json().klasse).toBeNull();
  });
});

describe("Nachteilsausgleich", () => {
  it("Klassenlehrperson erfasst; gilt in der Prüfung von selbst (Zeit, Rechner, Schrift)", async () => {
    expect((await w.send("PUT", `/api/nachteilsausgleich/${lid}`, lea, { zeit_prozent: 50 })).statusCode).toBe(403);
    expect((await w.send("PUT", `/api/nachteilsausgleich/${lid}`, keller, { zeit_prozent: 25, rechner: true, gross: true, bemerkung: "Prüfungen im Nebenraum möglich" })).json().ok).toBe(true);
    const liste = (await w.get("/api/nachteilsausgleich", keller)).json();
    expect(liste.find((x) => x.id === lid)).toMatchObject({ zeit_prozent: 25, rechner: true, bearbeiten: true });
    const [p] = await sql("SELECT id, dauer_min FROM pruefung WHERE titel = 'Kleider machen Leute'");
    const code = (await w.send("POST", `/api/pruefungen/${p.id}/starten`, keller)).json().startcode;
    const v = (await w.send("POST", "/api/pruefungen/beitreten", lea, { code })).json();
    const d = (await w.get(`/api/versuche/${v.versuch_id}`, lea)).json();
    expect(d.pruefung.ausgleich).toMatchObject({ zeit_min: Math.ceil(p.dauer_min * 0.25), gross: true, rechner: true });
    expect(d.pruefung.einstellungen.rechner).toBe(true);
    const a = (await w.get(`/api/pruefungen/${p.id}/aufsicht`, keller)).json();
    expect(a.schueler.find((s) => s.id === lid).ausgleich.zeit_prozent).toBe(25);
    await w.send("POST", `/api/pruefungen/${p.id}/beenden`, keller);
  });
});

describe("Pool, Mathe-Eingabe, Raster und anonyme Korrektur", () => {
  let pid, teile;
  it("Prüfung mit Pool (2 aus 3), Formel und Freitext mit Raster", async () => {
    const [u] = await sql("SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '3a' AND f.kuerzel = 'D'");
    pid = (await w.send("POST", "/api/pruefungen", keller, { unterricht_id: u.id, titel: "Pooltest", dauer_min: 30 })).json().id;
    const add = (teil, pool) => w.send("POST", `/api/pruefungen/${pid}/teile`, keller, { teil, pool });
    for (const z of [2, 3, 5]) await add({ typ: "zahl", punkte: 1, inhalt: { frage: `Was ist ${z} + ${z}?` }, loesung: { wert: 2 * z } }, "Rechnen");
    await add({ typ: "formel", punkte: 2, inhalt: { frage: "Vereinfachen Sie $(x+1)^2 - 1$.", variablen: "x" }, loesung: { ausdruck: "x^2+2x" } });
    const ft = (await add({ typ: "freitext", punkte: 0, inhalt: { frage: "Begründen Sie.", raster: [
      { kriterium: "Inhalt", stufen: [{ punkte: 0, text: "fehlt" }, { punkte: 2, text: "gut" }] }, { kriterium: "Sprache", stufen: [{ punkte: 0, text: "" }, { punkte: 1, text: "" }] }] } })).json();
    expect(Number(ft.punkte)).toBe(3);
    const pu = await w.send("PUT", `/api/pruefungen/${pid}`, keller, { status: "bereit", einstellungen: { pools: { Rechnen: 2 }, aufgaben_mischen: true, anonym: true } });
    expect(pu.json().status).toBe("bereit");
    const e = (await w.get(`/api/pruefungen/${pid}`, keller)).json();
    expect(Number(e.punkte)).toBe(7); // 2 aus Pool + 2 + 3
    teile = e.teile;
  });
  it("jede Person bekommt 2 von 3 Poolaufgaben; Formel wird automatisch erkannt", async () => {
    const code = (await w.send("POST", `/api/pruefungen/${pid}/starten`, keller)).json().startcode;
    const v = (await w.send("POST", "/api/pruefungen/beitreten", lea, { code })).json().versuch_id;
    const d = (await w.get(`/api/versuche/${v}`, lea)).json();
    const zahlen = d.teile.filter((t) => t.typ === "zahl");
    expect(zahlen).toHaveLength(2);
    const formel = d.teile.find((t) => t.typ === "formel");
    expect(formel.inhalt).not.toHaveProperty("ausdruck");
    const eintraege = [...zahlen.map((t, i) => ({ seq: i + 1, teil_id: t.id, wert: String(2 * Number(/(\d) \+/.exec(t.inhalt.frage)[1])) })),
      { seq: 3, teil_id: formel.id, wert: "x(x+2)" }, { seq: 4, teil_id: d.teile.find((t) => t.typ === "freitext").id, wert: "Weil es so ist." }];
    expect((await w.send("POST", `/api/versuche/${v}/antworten`, lea, { eintraege })).json().seq).toBe(4);
    await w.send("POST", `/api/versuche/${v}/abgeben`, lea);
    await w.send("POST", `/api/pruefungen/${pid}/beenden`, keller);
  });
  it("Korrektur anonym; Raster ergibt die Punkte; aufdecken zeigt die Namen", async () => {
    let k = (await w.get(`/api/pruefungen/${pid}/korrektur`, keller)).json();
    expect(k.pruefung.anonym).toBe(true);
    const s = k.schueler.find((x) => x.versuch);
    expect(s.nachname).toMatch(/^Arbeit \d\d$/);
    expect(s.punkte).toBe(4); // 2 Poolaufgaben + Formel
    expect(s.offen).toBe(1);
    const ft = teile.find((t) => t.typ === "freitext");
    const r = (await w.send("PUT", `/api/versuche/${s.versuch.id}/korrektur/${ft.id}`, keller, { raster: { 0: 1, 1: 1 }, kommentar: "" })).json();
    expect(r.punkte).toBe(3);
    k = (await w.get(`/api/pruefungen/${pid}/korrektur`, keller)).json();
    expect(k.schueler.find((x) => x.versuch).punkte).toBe(7);
    await w.send("POST", `/api/pruefungen/${pid}/aufdecken`, keller);
    k = (await w.get(`/api/pruefungen/${pid}/korrektur`, keller)).json();
    expect(k.schueler.find((x) => x.versuch).nachname).toBe("Ammann");
  });
});

describe("Frühwarnung und Auswertungen", () => {
  it("Klassenlehrperson sieht ihre Klasse, Schüler/innen nichts", async () => {
    expect((await w.get("/api/fruehwarnung", lea)).statusCode).toBe(403);
    // zwei ungenügende Fächer und viele Absenzen für Lea
    const [sem] = await sql("SELECT id FROM semester WHERE nr = 1");
    for (const fk of ["F", "E"]) {
      const [u] = await sql("SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '3a' AND f.kuerzel = $1", [fk]);
      const [b] = await sql("INSERT INTO bewertung (schule_id, unterricht_id, semester_id, titel, status) SELECT schule_id, $1, $2, 'Test', 'freigegeben' FROM unterricht WHERE id = $1 RETURNING id", [u.id, sem.id]);
      await sql("INSERT INTO leistung (schule_id, bewertung_id, schueler_id, note) SELECT schule_id, $1, $2, 3 FROM bewertung WHERE id = $1", [b.id, lid]);
    }
    for (let d = 1; d <= 3; d++) await sql("INSERT INTO absenz (schule_id, schueler_id, datum, lektion, status) SELECT schule_id, $1, current_date - $2::int, 1, 'unentschuldigt' FROM person WHERE id = $1", [lid, d]);
    const f = (await w.get("/api/fruehwarnung", keller)).json();
    expect(f.klassen.map((k) => k.name)).toEqual(["3a"]);
    const leaW = f.schueler.find((s) => s.id === lid);
    expect(leaW.stufe).toBe("hoch");
    expect(leaW.gruende.map((g) => g.art)).toEqual(expect.arrayContaining(["unentschuldigt"]));
    expect(leaW.gruende.some((g) => g.art === "ungenuegend" || g.art === "promotion")).toBe(true);
  });
  it("Auswertungen nur für die Leitung", async () => {
    expect((await w.get("/api/auswertungen", keller)).statusCode).toBe(403);
    const a = (await w.get("/api/auswertungen", admin)).json();
    expect(a.klassen.map((k) => k.name)).toEqual(expect.arrayContaining(["3a", "3b", "5c"]));
    expect(a.klassen.find((k) => k.name === "3a").unentschuldigt).toBeGreaterThanOrEqual(3);
    expect(a.faecher.length).toBeGreaterThan(0);
  });
});

// Kleine Moodle-Kurssicherung von Hand (tar.gz)
function tar(dateien) {
  const teile = [];
  for (const [name, inhalt] of Object.entries(dateien)) {
    const daten = Buffer.from(inhalt); const kopf = Buffer.alloc(512);
    kopf.write(name, 0); kopf.write("0000644\0", 100); kopf.write("0000000\0", 108); kopf.write("0000000\0", 116);
    kopf.write(daten.length.toString(8).padStart(11, "0") + "\0", 124); kopf.write("00000000000\0", 136); kopf.write("        ", 148); kopf.write("0", 156); kopf.write("ustar\0" + "00", 257);
    let s = 0; for (const b of kopf) s += b; kopf.write(s.toString(8).padStart(6, "0") + "\0 ", 148);
    teile.push(kopf, daten, Buffer.alloc((512 - (daten.length % 512)) % 512));
  }
  teile.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(teile));
}
const PDF = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
const HASH = "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12";
const MBZ = tar({
  "moodle_backup.xml": `<?xml version="1.0"?><moodle_backup><information><original_course_fullname>Biologie 3a</original_course_fullname><contents>
    <activities><activity><moduleid>1</moduleid><sectionid>10</sectionid><modulename>resource</modulename><title>Arbeitsblatt Zelle</title><directory>activities/resource_1</directory></activity>
    <activity><moduleid>2</moduleid><sectionid>10</sectionid><modulename>url</modulename><title>Zellbiologie online</title><directory>activities/url_2</directory></activity>
    <activity><moduleid>3</moduleid><sectionid>11</sectionid><modulename>page</modulename><title>Mitose in Kürze</title><directory>activities/page_3</directory></activity>
    <activity><moduleid>4</moduleid><sectionid>11</sectionid><modulename>forum</modulename><title>Forum</title><directory>activities/forum_4</directory></activity></activities>
    <sections><section><sectionid>10</sectionid><title>Die Zelle</title><directory>sections/section_10</directory></section><section><sectionid>11</sectionid><title>Zellteilung</title><directory>sections/section_11</directory></section></sections>
  </contents></information></moodle_backup>`,
  "sections/section_10/section.xml": `<section id="10"><number>1</number><name>Die Zelle</name><summary></summary></section>`,
  "sections/section_11/section.xml": `<section id="11"><number>2</number><name>Zellteilung</name><summary></summary></section>`,
  "activities/resource_1/resource.xml": `<activity><resource><name>Arbeitsblatt Zelle</name><intro>&lt;p&gt;Bis Freitag lösen.&lt;/p&gt;</intro></resource></activity>`,
  "activities/resource_1/inforef.xml": `<inforef><fileref><file><id>7</id></file></fileref></inforef>`,
  "activities/url_2/url.xml": `<activity><url><name>Zellbiologie online</name><externalurl>https://www.example.org/zelle</externalurl><intro></intro></url></activity>`,
  "activities/page_3/page.xml": `<activity><page><name>Mitose in Kürze</name><content>&lt;h2&gt;Phasen&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Prophase&lt;/li&gt;&lt;li&gt;Metaphase&lt;/li&gt;&lt;/ul&gt;</content></page></activity>`,
  "files.xml": `<files><file id="7"><contenthash>${HASH}</contenthash><component>mod_resource</component><filearea>content</filearea><filename>zelle.pdf</filename><mimetype>application/pdf</mimetype></file></files>`,
  [`files/ab/${HASH}`]: PDF,
  "questions.xml": `<question_categories><question_category id="1"><name>Zelle</name><contextid>5</contextid><question_bank_entries><question_bank_entry><question_version><question_versions><questions>
    <question id="100"><parent>0</parent><name>Organell</name><questiontext>&lt;p&gt;Wo findet die Zellatmung statt?&lt;/p&gt;</questiontext><qtype>multichoice</qtype><defaultmark>1</defaultmark>
      <plugin_qtype_multichoice_question><answers><answer id="1"><answertext>Mitochondrium</answertext><fraction>1.0000000</fraction></answer><answer id="2"><answertext>Ribosom</answertext><fraction>0.0000000</fraction></answer></answers>
      <multichoice><single>1</single></multichoice></plugin_qtype_multichoice_question></question>
    <question id="101"><parent>0</parent><name>Chromosomen</name><questiontext>Wie viele Chromosomen hat eine menschliche Körperzelle?</questiontext><qtype>numerical</qtype><defaultmark>2</defaultmark>
      <plugin_qtype_numerical_question><answers><answer id="3"><answertext>46</answertext><fraction>1.0000000</fraction></answer></answers><numerical_records><numerical_record><answer>3</answer><tolerance>0</tolerance></numerical_record></numerical_records></plugin_qtype_numerical_question></question>
    <question id="102"><parent>0</parent><name>Lücken</name><questiontext>{1:SHORTANSWER:=x}</questiontext><qtype>multianswer</qtype><defaultmark>1</defaultmark></question>
  </questions></question_versions></question_version></question_bank_entry></question_bank_entries></question_category></question_categories>`,
});

describe("Moodle-Import", () => {
  it("Vorschau zeigt Abschnitte, Dateien und Fragen, ändert nichts", async () => {
    const r = (await w.hochladen("/api/lehrmittel/moodle", keller, { vorschau: "1" }, [{ name: "kurs.mbz", buf: MBZ }])).json();
    expect(r.kurs).toBe("Biologie 3a");
    expect(r.zahlen).toMatchObject({ abschnitte: 2, dateien: 1, links: 1, texte: 1, fragen: 2 });
    expect(r.hinweise.join(" ")).toMatch(/übersprungen/);
    expect(await sql("SELECT 1 FROM ordner WHERE name = 'Moodle: Biologie 3a'")).toHaveLength(0);
  });
  it("übernehmen: Ordner, Material, Aufgabenbank; für die Klasse freigegeben", async () => {
    const [u] = await sql("SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '3a' AND f.kuerzel = 'D'");
    const r = (await w.hochladen("/api/lehrmittel/moodle", keller, { unterricht_id: u.id, freigeben: "1" }, [{ name: "kurs.mbz", buf: MBZ }])).json();
    expect(r.material, JSON.stringify(r)).toBe(3);
    expect(r.aufgaben).toBe(2);
    const m = await sql("SELECT m.typ, m.titel, m.inhalt FROM material m JOIN ordner o ON o.id = m.ordner_id JOIN ordner w ON w.id = o.eltern_id WHERE w.name = 'Moodle: Biologie 3a' ORDER BY m.typ");
    expect(m.map((x) => x.typ)).toEqual(["datei", "link", "text"]);
    expect(m.find((x) => x.typ === "text").inhalt).toMatch(/• Prophase/);
    const a = await sql("SELECT typ, loesung FROM aufgabe WHERE 'moodle' = ANY(schlagworte) ORDER BY typ");
    expect(a.map((x) => x.typ)).toEqual(["einfach", "zahl"]);
    const sicht = (await w.get("/api/uebersicht", lea)).json();
    expect(sicht.materialNeu).toBeGreaterThanOrEqual(3);
  });
});

describe("OneDrive", () => {
  it("Ordner durchsuchen, als Kopie übernehmen, aktualisieren", async () => {
    const s = (await w.get("/api/onedrive/status", keller)).json();
    expect(s.verbunden).toBe(true);
    const o = (await w.get("/api/onedrive/ordner", keller)).json();
    expect(o.eintraege[0]).toMatchObject({ name: "Unterricht", ordner: true });
    const datei = o.eintraege.find((x) => !x.ordner);
    expect(datei.erlaubt).toBe(true);
    const r = (await w.send("POST", "/api/onedrive/uebernehmen", keller, { ids: [datei.id], art: "kopie" })).json();
    expect(r.anzahl).toBe(1);
    const [m] = await sql("SELECT herkunft, typ FROM material WHERE id = $1", [r.ids[0]]);
    expect(m).toMatchObject({ typ: "datei", herkunft: { quelle: "onedrive", item: "f1" } });
    await sql(`UPDATE material SET herkunft = herkunft || '{"etag": "alt"}' WHERE id = $1`, [r.ids[0]]);
    const a = (await w.send("POST", `/api/onedrive/aktualisieren/${r.ids[0]}`, keller, {})).json();
    expect(a.neu).toBe(true);
    expect((await sql("SELECT count(*)::int AS n FROM material_version WHERE material_id = $1", [r.ids[0]]))[0].n).toBe(2);
    expect((await w.send("POST", `/api/onedrive/aktualisieren/${r.ids[0]}`, keller, {})).json().neu).toBe(false);
  });
});
