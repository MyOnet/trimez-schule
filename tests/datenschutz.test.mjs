// Datenschutz: Auskunft (eigene Daten, Admin für andere), Löschfristen, Aufräumen ausgetretener Personen und alter Protokolle
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, admin, lp, lea, db, schule;
const sql = async (t, p) => (await db.query(t, p)).rows;

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test");
  lp = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  [schule] = await sql("SELECT id FROM schule WHERE kurzname = 'seeufer'");
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Auskunft", () => {
  it("Lea lädt ihre eigenen Daten herunter, ohne Passwörter und Schlüssel", async () => {
    const r = await w.get("/api/konto/meine-daten", lea);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-disposition"]).toMatch(/attachment; filename="daten-lea-ammann-/);
    const d = r.json();
    expect(d.person.vorname).toBe("Lea");
    expect(Object.keys(d.daten)).toEqual(expect.arrayContaining(["rolle", "konto"]));
    expect(JSON.stringify(d)).not.toMatch(/passwort_hash|totp_geheimnis|token_hash|\$argon2/);
  });
  it("nur Admins sehen Daten anderer Personen", async () => {
    const [p] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
    expect((await w.get(`/api/verwaltung/datenschutz/personen/${p.id}/daten`, lp)).statusCode).toBe(403);
    const r = await w.get(`/api/verwaltung/datenschutz/personen/${p.id}/daten`, admin);
    expect(r.statusCode).toBe(200); expect(r.json().person.id).toBe(p.id);
    const such = (await w.get("/api/verwaltung/datenschutz/personen?q=ammann", admin)).json();
    expect(such.some((x) => x.id === p.id)).toBe(true);
    const [prot] = await sql("SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'datenschutz.auskunft' AND objekt_id = $1", [p.id]);
    expect(prot.n).toBeGreaterThan(0);
  });
});

describe("Löschfristen", () => {
  it("Fristen prüfen und speichern", async () => {
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", lp, { protokoll_monate: 12 })).statusCode).toBe(403);
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { protokoll_monate: -1 })).statusCode).toBe(400);
    expect((await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { ausgetretene_monate: 1 })).statusCode).toBe(400);
    const r = (await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { protokoll_monate: 12, ausgetretene_monate: 6 })).json();
    expect(r.fristen).toMatchObject({ protokoll_monate: 12, ausgetretene_monate: 6, pruefungsprotokoll_monate: 24 });
  });
  it("Austritt setzt das Datum; nach der Frist wird gelöscht oder anonymisiert, alte Protokolle verschwinden", async () => {
    const [elias] = await sql("SELECT id FROM person WHERE email = 'elias.luthi.26002@schueler.seeufer.test'");
    const [keller] = await sql("SELECT id FROM person WHERE email = 'martin.keller@seeufer.test'");
    await sql("UPDATE person SET status = 'ausgetreten' WHERE id = ANY($1)", [[elias.id, keller.id]]);
    const [a] = await sql("SELECT ausgetreten_am FROM person WHERE id = $1", [elias.id]);
    expect(a.ausgetreten_am).toBeTruthy();
    // vor der Frist: nichts
    let v = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(v.vorschau.personen_geloescht).toBe(0);
    await sql("UPDATE person SET ausgetreten_am = now() - interval '7 months' WHERE id = ANY($1)", [[elias.id, keller.id]]);
    await sql("INSERT INTO protokoll (schule_id, zeit, aktion) VALUES ($1, now() - interval '13 months', 'test.alt'), ($1, now(), 'test.neu')", [schule.id]);
    v = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(v.vorschau.personen_geloescht).toBe(2); expect(v.vorschau.protokoll).toBeGreaterThanOrEqual(1);
    const r = (await w.send("POST", "/api/verwaltung/datenschutz/aufraeumen", admin, {})).json();
    expect(r.personen_geloescht + r.personen_anonymisiert).toBe(2);
    // Elias (Schüler) ist weg, Keller (besitzt Material und Prüfungen) bleibt anonym
    expect(await sql("SELECT 1 FROM person WHERE id = $1", [elias.id])).toHaveLength(0);
    const [k] = await sql("SELECT vorname, nachname, email FROM person WHERE id = $1", [keller.id]);
    expect(k).toEqual({ vorname: "Gelöschte", nachname: "Person", email: null });
    expect(await sql("SELECT 1 FROM konto WHERE person_id = $1", [keller.id])).toHaveLength(0);
    expect(await sql("SELECT 1 FROM protokoll WHERE aktion = 'test.alt'")).toHaveLength(0);
    expect(await sql("SELECT 1 FROM protokoll WHERE aktion = 'test.neu'")).toHaveLength(1);
    const z = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(z.zuletzt).toBeTruthy(); expect(z.vorschau.personen_geloescht).toBe(0);
  });
  it("die App selbst kann Protokolle weiterhin nicht löschen", async () => {
    const pg = (await import("pg")).default;
    const c = new pg.Client({ connectionString: "postgres://schule_app:dev-app@localhost/schule" }); await c.connect();
    await expect(c.query("DELETE FROM protokoll")).rejects.toThrow(/permission denied/);
    await c.end();
  });
});

describe("Löschfristen für heikle Angaben (Dezember 2026)", () => {
  it("Notfallangaben nach dem Lager, abgelaufener Nachteilsausgleich, alte Beobachtungen, Feedback-Teilnahme nach Schluss", async () => {
    const [lea1] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
    const [kel] = await sql("SELECT id FROM person WHERE email = 'admin@seeufer.test'");
    // Lager, das vor drei Monaten zu Ende ging, mit Notfallkontakt und Allergiehinweis
    const [a] = await sql(`INSERT INTO anlass (schule_id, art, titel, von, bis, klassen, erstellt_von) VALUES ($1,'lager','Altes Lager', current_date - 100, current_date - 95, '{}', $2) RETURNING id`, [schule.id, kel.id]);
    await sql(`INSERT INTO anlass_teilnahme (schule_id, anlass_id, person_id, einwilligung, notfallkontakt, hinweis) VALUES ($1,$2,$3,'ja','Mutter 079 000 00 00','Nussallergie')`, [schule.id, a.id, lea1.id]);
    // Nachteilsausgleich, seit einem Jahr abgelaufen
    await sql(`INSERT INTO nachteilsausgleich (schule_id, person_id, zeit_prozent, gueltig_bis, erfasst_von) VALUES ($1,$2,25,current_date - 400,$3)
      ON CONFLICT (person_id) DO UPDATE SET gueltig_bis = EXCLUDED.gueltig_bis`, [schule.id, lea1.id, kel.id]);
    // Beobachtung von vor zwei Jahren
    const [u] = await sql("SELECT u.id FROM unterricht u JOIN klasse_schueler ks ON ks.klasse_id = u.klasse_id WHERE ks.person_id = $1 LIMIT 1", [lea1.id]);
    await sql(`INSERT INTO beobachtung (schule_id, unterricht_id, schueler_id, datum, wert, erfasst_von) VALUES ($1,$2,$3,current_date - 800,1,$4)`, [schule.id, u.id, lea1.id, kel.id]);
    // Geschlossene Umfrage mit Teilnahme
    const [f] = await sql(`INSERT INTO umfrage (schule_id, unterricht_id, erstellt_von, titel, fragen, offen_bis) VALUES ($1,$2,$3,'Alt','[]',current_date - 1) RETURNING id`, [schule.id, u.id, kel.id]);
    await sql("INSERT INTO umfrage_teilnahme (schule_id, umfrage_id, person_id) VALUES ($1,$2,$3)", [schule.id, f.id, lea1.id]);

    const v = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(v.vorschau.notfalldaten).toBeGreaterThanOrEqual(1);
    expect(v.vorschau.nachteilsausgleich).toBeGreaterThanOrEqual(1);
    expect(v.vorschau.beobachtungen).toBeGreaterThanOrEqual(1);
    const rr = await w.send("POST", "/api/verwaltung/datenschutz/aufraeumen", admin, {}); const r = rr.json();
    expect(r.notfalldaten).toBeGreaterThanOrEqual(1);

    const [t] = await sql("SELECT notfallkontakt, hinweis, einwilligung FROM anlass_teilnahme WHERE anlass_id = $1", [a.id]);
    expect(t).toEqual({ notfallkontakt: "", hinweis: "", einwilligung: "ja" });
    expect(await sql("SELECT 1 FROM nachteilsausgleich WHERE person_id = $1", [lea1.id])).toHaveLength(0);
    expect(await sql("SELECT 1 FROM beobachtung WHERE datum < current_date - 700 AND schueler_id = $1", [lea1.id])).toHaveLength(0);
    expect(await sql("SELECT 1 FROM umfrage_teilnahme WHERE umfrage_id = $1", [f.id])).toHaveLength(0);
  });

  it("neue Fristen lassen sich einstellen", async () => {
    const r = await w.send("PATCH", "/api/verwaltung/datenschutz", admin, { anlass_notfall_monate: 2, ausgleich_monate: 0, beobachtungen_monate: 24 });
    expect(r.statusCode).toBe(200);
    expect(r.json().fristen).toMatchObject({ anlass_notfall_monate: 2, ausgleich_monate: 0, beobachtungen_monate: 24 });
  });

  it("Push zeigt den Inhalt auf dem Sperrbildschirm erst, wenn man es einschaltet", async () => {
    await sql("DELETE FROM push_wahl WHERE person_id = (SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test')");
    expect((await w.get("/api/push", lea)).json().vorschau).toBe(false);
  });

  it("Bemerkung zum Nachteilsausgleich sehen nur Klassenlehrperson und Leitung", async () => {
    const [lea1] = await sql("SELECT id FROM person WHERE email = 'lea.ammann.26001@schueler.seeufer.test'");
    expect((await w.send("PUT", `/api/nachteilsausgleich/${lea1.id}`, admin, { zeit_prozent: 25, bemerkung: "nur für KLP" })).statusCode).toBe(200);
    const [kl] = await sql("SELECT k.id, k.klassenlehrperson_id FROM klasse k JOIN klasse_schueler ks ON ks.klasse_id = k.id JOIN schuljahr j ON j.id = k.schuljahr_id AND j.aktiv WHERE ks.person_id = $1 LIMIT 1", [lea1.id]);
    const [anderer] = await sql(`SELECT p.email FROM unterricht_lp ul JOIN unterricht u ON u.id = ul.unterricht_id JOIN person p ON p.id = ul.person_id
      JOIN konto ko ON ko.person_id = p.id AND ko.art = 'lokal' WHERE u.klasse_id = $1 AND p.id <> $2 LIMIT 1`, [kl.id, kl.klassenlehrperson_id]);
    if (!anderer) return; // Testdaten ohne zweite Lehrperson in der Klasse
    const lp2 = await w.anmelden(anderer.email);
    const liste = (await w.get(`/api/nachteilsausgleich?klasse_id=${kl.id}`, lp2)).json();
    const z = liste.find((x) => x.id === lea1.id);
    expect(z.zeit_prozent).toBe(25);
    expect(z.bemerkung).toBe(null);
    const leitung = (await w.get(`/api/nachteilsausgleich?klasse_id=${kl.id}`, admin)).json().find((x) => x.id === lea1.id);
    expect(leitung.bemerkung).toBe("nur für KLP");
  });
});

describe("KI-Schalter der Schule", () => {
  it("Admin sperrt die KI; nur Admins dürfen", async () => {
    expect((await w.get("/api/verwaltung/datenschutz", admin)).json().ki.erlaubt).toBe(true);
    expect((await w.send("PUT", "/api/verwaltung/datenschutz/ki", lea, { erlaubt: false })).statusCode).toBe(403);
    expect((await w.send("PUT", "/api/verwaltung/datenschutz/ki", admin, { erlaubt: false })).json()).toEqual({ erlaubt: false });
    const [s] = await sql("SELECT einstellungen FROM schule WHERE id = $1", [schule.id]);
    expect(s.einstellungen.ki).toBe(false);
    await w.send("PUT", "/api/verwaltung/datenschutz/ki", admin, { erlaubt: true });
  });
});

describe("Zugriffe durch RESCOOL und Dateien im Speicher", () => {
  it("Zugriff wird festgehalten, die Schule sieht ihn und kann ihn nicht ändern", async () => {
    const root = new URL("..", import.meta.url).pathname;
    execSync(`node scripts/zugriff.mjs --schule seeufer --person "Test Betrieb" --grund "Fehler beim Notenexport prüfen" --umfang "Notenexport 4a"`, { cwd: root });
    const d = (await w.get("/api/verwaltung/datenschutz", admin)).json();
    expect(d.zugriffe[0]).toMatchObject({ person: "Test Betrieb", grund: "Fehler beim Notenexport prüfen", umfang: "Notenexport 4a" });
    const m = await sql("SELECT 1 FROM mitteilung WHERE art = 'datenschutz' AND titel = 'Zugriff durch RESCOOL'");
    expect(m.length).toBeGreaterThan(0);
    // die App darf die Liste nur lesen
    const app = new (await import("pg")).default.Client({ connectionString: "postgres://schule_app:dev-app@localhost/schule" });
    await app.connect();
    await expect(app.query("DELETE FROM betriebszugriff")).rejects.toThrow(/permission denied/);
    await app.end();
  });

  it("gelöschte Dateien verschwinden auch im Speicher", async () => {
    const fs = await import("node:fs/promises");
    const { speicher, neuerKey } = await import("../apps/api/src/material/speicher.mjs");
    const key = neuerKey(schule.id);
    await speicher.ablegen(key, Buffer.from("geheim"), "text/plain");
    const [f] = await sql(`INSERT INTO datei (schule_id, bezug_typ, bezug_id, name, mime, groesse, sha256, speicher_key)
      VALUES ($1, 'laufwerk', gen_random_uuid(), 'a.txt', 'text/plain', 6, 'x', $2) RETURNING id`, [schule.id, key]);
    await sql("DELETE FROM datei WHERE id = $1", [f.id]);
    expect(await sql("SELECT 1 FROM speicher_loeschliste WHERE speicher_key = $1", [key])).toHaveLength(1);
    const r = (await w.send("POST", "/api/verwaltung/datenschutz/aufraeumen", admin, {})).json();
    expect(r.dateien).toBeGreaterThanOrEqual(1);
    expect(await sql("SELECT 1 FROM speicher_loeschliste WHERE speicher_key = $1", [key])).toHaveLength(0);
    await expect(speicher.lesen(key)).rejects.toThrow();
  });
});

describe("Überwachung", () => {
  it("/api/gesund antwortet ohne Anmeldung", async () => {
    const r = await w.get("/api/gesund");
    expect(r.statusCode).toBe(200); expect(r.json()).toEqual({ ok: true });
  });
});
