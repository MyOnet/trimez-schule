// Notenexport, Schuljahreswechsel, Aufgabenanalyse, Ähnlichkeit, Unterrichtsfeedback, Wahlfächer, Sonderwochen
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { werkzeuge } from "./_hilfe.mjs";
import { naechsterName } from "../apps/api/src/routes/jahreswechsel.mjs";
import { zuteilen } from "../apps/api/src/routes/wahlen.mjs";
import { aehnlichePaare } from "../packages/shared/src/aehnlich.mjs";

let app, w, admin, keller, lea, mama, db, lid, schueler;
const sql = async (t, p) => (await db.query(t, p)).rows;
const S = (email) => w.anmelden(email, false);

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  const { bauen } = await import("../apps/api/src/server.mjs");
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  keller = await w.anmelden("martin.keller@seeufer.test");
  lea = await S("lea.ammann.26001@schueler.seeufer.test");
  mama = await S("daniela.ammann@eltern.seeufer.test");
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  [{ id: lid }] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
  // Zugang für alle in der 3a (im Seed haben nur einige einen)
  const { passwortHash } = await import("../apps/api/src/routes/anmeldung.mjs");
  const h = await passwortHash("Seeufer-Test-2026!");
  await sql(`INSERT INTO konto (schule_id, person_id, art, passwort_hash) SELECT p.schule_id, p.id, 'lokal', $1 FROM person p JOIN klasse_schueler ks ON ks.person_id = p.id JOIN klasse k ON k.id = ks.klasse_id
    WHERE k.name = '3a' AND p.email IS NOT NULL AND NOT EXISTS (SELECT 1 FROM konto x WHERE x.person_id = p.id AND x.art = 'lokal')`, [h]);
  schueler = await sql("SELECT p.id, p.email FROM person p JOIN klasse_schueler ks ON ks.person_id = p.id JOIN klasse k ON k.id = ks.klasse_id WHERE k.name = '3a' AND p.email IS NOT NULL AND EXISTS (SELECT 1 FROM konto x WHERE x.person_id = p.id AND x.art = 'lokal') ORDER BY p.nachname LIMIT 8");
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Hilfsfunktionen", () => {
  it("Klassennamen steigen eine Stufe", () => {
    expect(naechsterName("3a")).toBe("4a");
    expect(naechsterName("G2b")).toBe("G3b");
    expect(naechsterName("Sport")).toBeNull();
  });
  it("Zuteilung: Wünsche der Reihe nach, Plätze, zu kleine Kurse fallen weg", () => {
    const personen = Array.from({ length: 10 }, (_, i) => ({ id: "p" + i }));
    const angebote = [{ id: "A", min: 2, max: 4 }, { id: "B", min: 2, max: 10 }, { id: "C", min: 4, max: 10 }];
    const wahlen = personen.flatMap((p, i) => [
      { person_id: p.id, angebot_id: i < 7 ? "A" : "C", prioritaet: 1 }, { person_id: p.id, angebot_id: "B", prioritaet: 2 }]);
    const z = zuteilen({ personen, angebote, wahlen, anzahl: 1, schluessel: "x" });
    expect(z.belegt.get("A")).toHaveLength(4);          // nur vier Plätze
    expect(z.weggefallen).toEqual(["C"]);                // nur drei wollten C, Mindestzahl 4
    expect(z.belegt.get("B")).toHaveLength(6);          // drei aus dem Überlauf von A, drei aus C
  });
  it("Ähnlichkeit erkennt gemeinsame Passagen, Aufgabenstellung zählt nicht", () => {
    const basis = "Die Industrialisierung veränderte das Leben der Menschen in der Schweiz grundlegend weil Fabriken neue Arbeit in die Städte brachten und viele Familien vom Land wegzogen. In den Spinnereien arbeiteten auch Kinder lange Stunden, bis neue Gesetze die Arbeitszeit begrenzten und Schulen Pflicht wurden ";
    const a = basis + "eigene Gedanken von Anna über Textilindustrie im Glarnerland und Kinderarbeit";
    const b = basis + "Ben schreibt etwas völlig anderes über Eisenbahnen und Tunnelbau am Gotthard";
    const c = "Ein ganz eigener Text über die Alpen, Gletscher, Tourismus, Hotels, Zahnradbahnen und das Wetter in den Bergen. ".repeat(4);
    const p = aehnlichePaare([{ id: "a", text: a }, { id: "b", text: b }, { id: "c", text: c }]);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ a: "a", b: "b" });
    expect(p[0].stelle).toMatch(/industrialisierung/);
    expect(aehnlichePaare([{ id: "a", text: a }, { id: "b", text: b }], { ausnahme: basis })).toHaveLength(0);
  });
});

describe("Notenexport", () => {
  it("Vorschau und CSV mit Personennummer; Klassenlehrperson nur eigene Klassen", async () => {
    await sql("UPDATE person SET extern_id = 'E-26001' WHERE id = $1", [lid]);
    await sql("UPDATE fach SET extern_kuerzel = 'DEU' WHERE kuerzel = 'D'");
    const v = (await w.get("/api/notenexport", admin)).json();
    expect(v.klassen.length).toBeGreaterThanOrEqual(3);
    expect(v.pruefung.personen).toBeGreaterThan(0);
    const k = (await w.get("/api/notenexport", keller)).json();
    expect(k.klassen.map((x) => x.name)).toEqual(["3a"]);
    expect((await w.get("/api/notenexport", lea)).statusCode).toBe(403);
    const r = await w.get(`/api/notenexport?datei=csv&klassen=${k.klassen[0].id}&dezimal=komma`, keller);
    expect(r.headers["content-type"]).toMatch(/csv/);
    const zeilen = r.body.replace(/^﻿/, "").trim().split("\r\n");
    expect(zeilen[0]).toMatch(/^Personennummer;Nachname;Vorname/);
    expect(zeilen.some((z) => z.startsWith("E-26001;Ammann;Lea") && z.includes(";DEU;"))).toBe(true);
    const b = await w.get(`/api/notenexport?datei=xlsx&format=breit`, admin);
    expect(b.headers["content-type"]).toMatch(/spreadsheet/);
  });
});

describe("Aufgabenanalyse und Ähnlichkeit (API)", () => {
  it("Analyse pro Aufgabe nach einer Prüfung", async () => {
    const [p] = await sql("SELECT id FROM pruefung WHERE titel = 'Kleider machen Leute'");
    const code = (await w.send("POST", `/api/pruefungen/${p.id}/starten`, keller)).json().startcode;
    for (const s of schueler.slice(0, 6)) {
      const c = await S(s.email);
      const v = (await w.send("POST", "/api/pruefungen/beitreten", c, { code })).json().versuch_id;
      const d = (await w.get(`/api/versuche/${v}`, c)).json();
      const t = d.teile.find((x) => x.typ === "einfach");
      await w.send("POST", `/api/versuche/${v}/antworten`, c, { eintraege: [{ seq: 1, teil_id: t.id, wert: t.inhalt.optionen[0].id }] });
      await w.send("POST", `/api/versuche/${v}/abgeben`, c);
    }
    await w.send("POST", `/api/pruefungen/${p.id}/beenden`, keller);
    const a = (await w.get(`/api/pruefungen/${p.id}/analyse`, keller)).json();
    expect(a.arbeiten).toBe(6);
    const e = a.aufgaben.find((x) => x.typ === "einfach");
    expect(e.anzahl).toBe(6);
    expect(e.verteilung.reduce((s, o) => s + o.anzahl, 0)).toBe(6);
    expect(e.verteilung[0].anzahl).toBe(6);
    expect((await w.get(`/api/pruefungen/${p.id}/analyse`, lea)).statusCode).not.toBe(200);
  });
  it("ähnliche Abgaben eines Auftrags", async () => {
    const [u] = await sql("SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '3a' AND f.kuerzel = 'D'");
    const a = (await w.send("POST", `/api/unterricht/${u.id}/auftraege`, keller, { titel: "Aufsatz Heimat", anleitung: "Schreiben Sie über Ihre Heimat.", abgabe: { text: true, datei: false } })).json();
    await w.send("POST", `/api/auftraege/${a.id}/veroeffentlichen`, keller, {});
    const gleich = "Meine Heimat ist ein kleines Dorf am See mit einer alten Kirche, einem Bahnhof und vielen Bauernhöfen rund um den Hügel. Im Sommer baden wir im See und im Winter fahren wir Schlitten auf dem Hügel hinter der Schule. ";
    const texte = [gleich.repeat(2) + "Ich mag das Dorf.", gleich.repeat(2) + "Ich will hier bleiben.", "Ganz anders: Ich wohne in der Stadt Zürich nahe beim Hauptbahnhof, es ist laut und lebendig, mit Trams, Museen, Kinos, Märkten und vielen Menschen aus aller Welt. ".repeat(3)];
    for (const [i, t] of texte.entries()) {
      const c = await S(schueler[i].email);
      await w.send("PUT", `/api/auftraege/${a.id}/meine-abgabe`, c, { text: t });
      const r = await w.send("POST", `/api/auftraege/${a.id}/abgeben`, c, {});
      expect(r.statusCode, r.body).toBe(200);
    }
    const r = (await w.get(`/api/auftraege/${a.id}/aehnlichkeit`, keller)).json();
    expect(r.verglichen).toBe(3);
    expect(r.paare).toHaveLength(1);
    expect(r.paare[0].wert).toBeGreaterThan(0.8);
  });
});

describe("Unterrichtsfeedback", () => {
  let uid, fid;
  it("Lehrperson erstellt, Schüler/innen antworten einmal und anonym, Ergebnis ab fünf Antworten", async () => {
    [{ id: uid }] = await sql("SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.name = '3a' AND f.kuerzel = 'D'");
    fid = (await w.send("POST", `/api/unterricht/${uid}/umfragen`, keller, {})).json().id;
    const offen = (await w.get("/api/meine-umfragen", lea)).json();
    expect(offen.find((x) => x.id === fid).fragen).toHaveLength(4);
    expect((await w.send("POST", `/api/umfragen/${fid}/antworten`, lea, { antworten: { f1: 4, f2: 2, f4: "Mehr Gruppenarbeiten" } })).statusCode).toBe(200);
    expect((await w.send("POST", `/api/umfragen/${fid}/antworten`, lea, { antworten: { f1: 1 } })).statusCode).toBe(409);
    let e = (await w.get(`/api/umfragen/${fid}/ergebnis`, keller)).json();
    expect(e.zuWenig).toBe(true);
    for (const s of schueler.filter((s) => s.id !== lid).slice(0, 4)) await w.send("POST", `/api/umfragen/${fid}/antworten`, await S(s.email), { antworten: { f1: 3, f2: 3, f3: 4 } });
    e = (await w.get(`/api/umfragen/${fid}/ergebnis`, keller)).json();
    expect(e.antworten).toBe(5);
    expect(e.fragen[0].verteilung).toEqual([0, 0, 4, 1]);
    expect(e.fragen[3].texte).toEqual(["Mehr Gruppenarbeiten"]);
    // Leitung sieht es nicht
    expect((await w.get(`/api/umfragen/${fid}/ergebnis`, admin)).statusCode).toBe(404);
    // keine Personenspalte in den Antworten
    expect(Object.keys((await sql("SELECT * FROM umfrage_antwort LIMIT 1"))[0])).not.toContain("person_id");
  });
});

describe("Wahlfächer", () => {
  it("Runde, Angebote, Wünsche, Zuteilung", async () => {
    const [j] = await sql("SELECT id FROM schuljahr WHERE aktiv");
    const r = (await w.send("POST", "/api/wahlrunden", admin, { titel: "Freifächer 2027", schuljahr_id: j.id, art: "frei", stufen: [3], anzahl: 1, prioritaeten: 2 })).json();
    const [f] = await sql("SELECT id FROM fach WHERE kuerzel = 'D'");
    const a1 = (await w.send("POST", `/api/wahlrunden/${r.id}/angebote`, admin, { titel: "Theater", fach_id: f.id, min: 1, max: 2, zeiten: [{ tag: 3, lektion: 9 }] })).json();
    const a2 = (await w.send("POST", `/api/wahlrunden/${r.id}/angebote`, admin, { titel: "Chor", fach_id: f.id, min: 1, max: 10 })).json();
    expect((await w.send("PATCH", `/api/wahlrunden/${r.id}`, admin, { status: "offen" })).statusCode).toBe(200);
    const meine = (await w.get("/api/meine-wahlen", lea)).json();
    expect(meine[0].angebote).toHaveLength(2);
    for (const s of schueler.slice(0, 3)) expect((await w.send("PUT", `/api/wahlrunden/${r.id}/meine-wahl`, await S(s.email), { wuensche: [a1.id, a2.id] })).statusCode).toBe(200);
    const z = (await w.send("POST", `/api/wahlrunden/${r.id}/zuteilen`, admin, {})).json();
    expect(z.ersterWunsch).toBe(2);
    const d = (await w.get(`/api/wahlrunden/${r.id}`, admin)).json();
    expect(d.teilnehmer[a1.id]).toHaveLength(2);
    expect(d.teilnehmer[a2.id]).toHaveLength(1);
    const k = (await w.send("POST", `/api/wahlrunden/${r.id}/kurse`, admin, {})).json();
    expect(k).toMatchObject({ kurse: 2, teilnehmende: 3, lektionen: 1 });
    const [u] = await sql("SELECT u.id, (SELECT count(*)::int FROM unterricht_schueler us WHERE us.unterricht_id = u.id) AS n FROM unterricht u WHERE gruppe = 'Freifach Theater'");
    expect(u.n).toBe(2);
  });
});

describe("Sonderwochen und Lager", () => {
  let aid;
  it("Klassenlehrperson erfasst ein Lager; Mutter bestätigt mit Notfallkontakt; Leitung sieht die Liste", async () => {
    const [k] = await sql("SELECT id FROM klasse WHERE name = '3a'");
    const [k5] = await sql("SELECT id FROM klasse WHERE name = '5c'");
    expect((await w.send("POST", "/api/anlaesse", keller, { art: "lager", titel: "Skilager", von: "2027-02-08", bis: "2027-02-12", klassen: [k5.id] })).statusCode).toBe(403);
    const r = (await w.send("POST", "/api/anlaesse", keller, { art: "lager", titel: "Skilager Lenk", ort: "Lenk", von: "2027-02-08", bis: "2027-02-12", kosten: "280", antwort_bis: "2027-01-15", klassen: [k.id], programm: "Mo Anreise, Di bis Do Ski, Fr Rückreise" })).json();
    aid = r.id;
    expect(r.teilnehmende).toBeGreaterThan(10);
    expect(await sql("SELECT 1 FROM termin WHERE anlass_id = $1", [aid])).toHaveLength(1);
    // Lea selbst (minderjährig oder ohne Geburtsdatum) darf nicht bestätigen
    expect((await w.send("POST", `/api/anlaesse/${aid}/antwort`, lea, { einwilligung: "ja", notfallkontakt: "x" })).statusCode).toBe(403);
    const m = (await w.get("/api/meine-anlaesse", mama)).json();
    expect(m.find((x) => x.id === aid)).toMatchObject({ fuer: "Lea", einwilligung: "offen", darf_antworten: true });
    expect((await w.send("POST", `/api/anlaesse/${aid}/antwort`, mama, { person_id: lid, einwilligung: "ja" })).statusCode).toBe(400);
    expect((await w.send("POST", `/api/anlaesse/${aid}/antwort`, mama, { person_id: lid, einwilligung: "ja", notfallkontakt: "Daniela Ammann 079 000 00 00" })).statusCode).toBe(200);
    const d = (await w.get(`/api/anlaesse/${aid}`, admin)).json();
    const t = d.teilnehmende.find((x) => x.person_id === lid);
    expect(t).toMatchObject({ einwilligung: "ja", notfallkontakt: "Daniela Ammann 079 000 00 00", bestaetigt_durch: "Daniela Ammann" });
    expect((await w.send("PATCH", `/api/anlaesse/${aid}/teilnahme/${lid}`, keller, { bezahlt: true })).statusCode).toBe(200);
    const csv = await w.get(`/api/anlaesse/${aid}/notfallliste.csv`, keller);
    expect(csv.body).toMatch(/Ammann;Lea;ja;Daniela Ammann/);
    expect((await w.get(`/api/anlaesse/${aid}`, lea)).statusCode).toBe(404);
  });
});

describe("Schuljahreswechsel", () => {
  it("Vorschau, dann ausführen: 3a → 4a, Abschlussklasse tritt aus, Unterricht und Stundenplan übernommen", async () => {
    expect((await w.get("/api/jahreswechsel", keller)).statusCode).toBe(403);
    let v = (await w.get("/api/jahreswechsel", admin)).json();
    if (!v.ziel) {
      await w.send("POST", "/api/schuljahre", admin, { bezeichnung: "2027/28", von: "2027-08-16", bis: "2028-07-14", semester: [{ nr: 1, von: "2027-08-16", bis: "2028-01-28" }, { nr: 2, von: "2028-01-31", bis: "2028-07-14" }] });
      v = (await w.get("/api/jahreswechsel", admin)).json();
    }
    expect(v.ziel.bezeichnung).toBe("2027/28");
    const k3a = v.klassen.find((k) => k.name === "3a"), k5c = v.klassen.find((k) => k.name === "5c");
    expect(k3a.neu_name).toBe("4a");
    expect(k5c.abschluss).toBe(true);
    expect(k5c.schueler.every((s) => s.aktion === "austritt")).toBe(true);
    // eine Person aus 3a repetiert
    const rep = k3a.schueler.find((s) => s.id !== lid);
    const r = (await w.send("POST", "/api/jahreswechsel", admin, { ziel_id: v.ziel.id, aktionen: { [rep.id]: "repetieren" }, stundenplan: true, aktivieren: true })).json();
    expect(r.ok).toBe(true);
    expect(r.austritt).toBe(k5c.schueler.length);
    expect(r.repetieren).toBe(1);
    const neu = await sql("SELECT k.name, (SELECT count(*)::int FROM klasse_schueler ks WHERE ks.klasse_id = k.id) AS n FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id WHERE j.bezeichnung = '2027/28' ORDER BY k.name");
    expect(neu.find((k) => k.name === "4a").n).toBe(k3a.schueler.length - 1);
    expect(neu.find((k) => k.name === "3a").n).toBe(1);
    expect(neu.some((k) => k.name === "6c")).toBe(false);
    const [st] = await sql("SELECT count(*)::int AS n FROM stundenplan s JOIN unterricht u ON u.id = s.unterricht_id JOIN klasse k ON k.id = u.klasse_id WHERE k.name = '4a'");
    expect(st.n).toBeGreaterThan(0);
    expect((await sql("SELECT aktiv FROM schuljahr WHERE bezeichnung = '2027/28'"))[0].aktiv).toBe(true);
    const [aus] = await sql("SELECT status FROM person WHERE id = $1", [k5c.schueler[0].id]);
    expect(aus.status).toBe("ausgetreten");
  });
});

describe("Sprache der Oberfläche", () => {
  it("eigene Sprache und Standardsprache der Schule", async () => {
    expect((await w.send("PATCH", "/api/konto/sprache", keller, { sprache: "fr" })).statusCode).toBe(200);
    expect((await w.get("/api/ich", keller)).json().person.sprache).toBe("fr");
    expect((await w.send("PATCH", "/api/konto/sprache", keller, { sprache: "en" })).statusCode).toBe(400);
    expect((await w.send("PATCH", "/api/schule/sprache", keller, { sprache: "it" })).statusCode).toBe(403);
    expect((await w.send("PATCH", "/api/schule/sprache", admin, { sprache: "it" })).statusCode).toBe(200);
    expect((await w.get("/api/schule/seeufer")).json().sprache).toBe("it");
    await w.send("PATCH", "/api/schule/sprache", admin, { sprache: "de" });
    await w.send("PATCH", "/api/konto/sprache", keller, { sprache: null });
    expect((await w.get("/api/ich", keller)).json().person.sprache).toBe(null);
  });
});
