// Einstieg einer Schule:
//   Einrichtungs-Assistent für die Administration: was ist eingerichtet, was fehlt noch, wohin geht es als Nächstes.
//   Übungsklasse für Lehrpersonen: eigene Klasse mit vier Übungsschülerinnen und -schülern und einer Beispielprüfung,
//   um RESCOOL gefahrlos auszuprobieren (auch die Prüfung aus Sicht der Schüler/innen, mit eigenem Zugang).
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe } from "@schule/shared";
import { passwortHash } from "./anmeldung.mjs";
import { id } from "../hilfen.mjs";
import crypto from "node:crypto";

const SCHRITTE = [
  { id: "schuljahr", titel: "Schuljahr und Semester", text: "Daten des Schuljahrs und der beiden Semester. Grundlage für Noten, Zeugnisse und Stundenplan.", pfad: "schuljahre" },
  { id: "import", titel: "Klassen, Lehrpersonen und Stundenplan einlesen", text: "Aus Untis (GPU-Dateien) und aus schulNetz oder Evento. Vorhandenes wird erkannt, nicht doppelt angelegt.", pfad: "import" },
  { id: "faecher", titel: "Fächer prüfen", text: "Namen, Kürzel und Farben. Die Farben erscheinen im Stundenplan und auf dem Desktop.", pfad: "faecher" },
  { id: "unterricht", titel: "Unterricht zuteilen", text: "Jeder Unterricht braucht mindestens eine Lehrperson. Sonst sieht ihn niemand.", pfad: "unterricht" },
  { id: "anmeldung", titel: "Anmeldung", text: "Mit Microsoft 365 oder Edulog melden sich alle mit dem Schulkonto an, ohne neues Passwort.", pfad: "core/anmeldung" },
  { id: "lernumgebung", titel: "Lernumgebung für Prüfungen", text: "App auf den Geräten verteilen und festlegen, ob sie während Lektionen sperrt.", pfad: "core/lernumgebung" },
  { id: "datenschutz", titel: "Datenschutz", text: "Löschfristen prüfen und die Vorlagen (AV-Vertrag, Verzeichnis) mit der Schulleitung durchgehen.", pfad: "core/datenschutz" },
  { id: "einladen", titel: "Lehrpersonen informieren", text: "Jede Lehrperson kann in einer eigenen Übungsklasse alles ausprobieren, bevor die echten Klassen starten.", pfad: "personen?rolle=lehrperson" },
];

async function stand(q) {
  const [s] = await q("SELECT ms_tenant, edulog_an, stundenplan_sperre, einrichtung FROM schule");
  const [jahr] = await q("SELECT id, (SELECT count(*)::int FROM semester x WHERE x.schuljahr_id = j.id) AS semester FROM schuljahr j WHERE aktiv LIMIT 1");
  const [z] = await q(`SELECT
      (SELECT count(*) FROM klasse WHERE schuljahr_id = $1 AND uebung_von IS NULL)::int AS klassen,
      (SELECT count(*) FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id WHERE k.schuljahr_id = $1 AND k.uebung_von IS NULL)::int AS schueler,
      (SELECT count(*) FROM rolle r JOIN person p ON p.id = r.person_id WHERE r.art = 'lehrperson' AND p.status = 'aktiv' AND p.uebung_von IS NULL)::int AS lehrpersonen,
      (SELECT count(*) FROM fach)::int AS faecher,
      (SELECT count(*) FROM unterricht u JOIN klasse k ON k.id = u.klasse_id WHERE k.schuljahr_id = $1 AND k.uebung_von IS NULL)::int AS unterricht,
      (SELECT count(*) FROM unterricht u JOIN klasse k ON k.id = u.klasse_id WHERE k.schuljahr_id = $1 AND k.uebung_von IS NULL AND NOT EXISTS (SELECT 1 FROM unterricht_lp l WHERE l.unterricht_id = u.id))::int AS ohne_lp,
      (SELECT count(*) FROM stundenplan st JOIN unterricht u ON u.id = st.unterricht_id JOIN klasse k ON k.id = u.klasse_id WHERE k.schuljahr_id = $1)::int AS lektionen,
      (SELECT count(*) FROM klasse WHERE uebung_von IS NOT NULL)::int AS uebungsklassen,
      (SELECT count(*) FROM lu_stand)::int AS geraete`, [jahr ? jahr.id : null]);
  const markiert = s.einrichtung || {};
  const auto = {
    schuljahr: !!jahr && jahr.semester >= 1,
    import: z.klassen > 0 && z.schueler > 0 && z.lehrpersonen > 1,
    faecher: z.faecher > 0 && z.unterricht > 0,
    unterricht: z.unterricht > 0 && z.ohne_lp === 0,
    anmeldung: !!s.ms_tenant || s.edulog_an,
    lernumgebung: s.stundenplan_sperre || z.geraete > 0,
    datenschutz: false,
    einladen: z.uebungsklassen > 0,
  };
  const detail = {
    schuljahr: jahr ? `${jahr.semester} Semester` : "Noch kein aktives Schuljahr",
    import: `${z.klassen} Klassen, ${z.schueler} Schülerinnen und Schüler, ${z.lehrpersonen} Lehrpersonen${z.lektionen ? `, ${z.lektionen} Lektionen im Stundenplan` : ""}`,
    faecher: `${z.faecher} Fächer`,
    unterricht: z.unterricht ? (z.ohne_lp ? `${z.ohne_lp} von ${z.unterricht} ohne Lehrperson` : `${z.unterricht} Unterrichte, alle zugeteilt`) : "Noch kein Unterricht",
    anmeldung: s.ms_tenant ? "Microsoft 365 verbunden" : s.edulog_an ? "Edulog eingeschaltet" : "Nur E-Mail und Passwort",
    lernumgebung: z.geraete ? `${z.geraete} Geräte haben sich gemeldet` : "Noch kein Gerät",
    datenschutz: "",
    einladen: z.uebungsklassen ? `${z.uebungsklassen} Lehrpersonen haben eine Übungsklasse` : "Noch niemand hat geübt",
  };
  const schritte = SCHRITTE.map((x) => ({ ...x, detail: detail[x.id], status: markiert[x.id] === "erledigt" || auto[x.id] ? "erledigt" : markiert[x.id] === "spaeter" ? "spaeter" : "offen", automatisch: auto[x.id] }));
  const naechster = schritte.find((x) => x.status === "offen") || schritte.find((x) => x.status === "spaeter") || null;
  return { schritte, naechster: naechster && naechster.id, fertig: schritte.filter((x) => x.status === "erledigt").length, total: schritte.length };
}

/* ---------- Übungsklasse ---------- */
const VORNAMEN = [["Anna", "Beispiel"], ["Ben", "Muster"], ["Carla", "Probe"], ["David", "Versuch"]];
const wort = () => { const s = "bcdfghjkmnprstvwz", v = "aeiou"; let x = ""; for (const b of crypto.randomBytes(8)) x += (x.length % 2 ? v : s)[b % (x.length % 2 ? v.length : s.length)]; return x; };
const passwortNeu = () => `${wort()}-${wort()}-${crypto.randomInt(10, 99)}`;

const BEISPIEL = [
  { typ: "abschnitt", punkte: 0, inhalt: { titel: "Beispielprüfung", text: "So sieht eine Prüfung für Schülerinnen und Schüler aus. Antworten werden laufend gespeichert, auch ohne Verbindung." }, loesung: {} },
  { typ: "einfach", punkte: 1, inhalt: { frage: "Welche Stadt ist die Bundesstadt der Schweiz?", optionen: [{ id: "a", text: "Zürich" }, { id: "b", text: "Bern" }, { id: "c", text: "Genf" }] }, loesung: { richtig: "b" } },
  { typ: "zahl", punkte: 1, inhalt: { frage: "Wie viele Kantone hat die Schweiz?", einheit: "" }, loesung: { wert: 26, toleranz: 0 } },
  { typ: "formel", punkte: 2, inhalt: { frage: "Vereinfachen Sie $(x+1)^2 - 1$.", variablen: "x" }, loesung: { ausdruck: "x^2 + 2x" } },
  { typ: "freitext", punkte: 3, inhalt: { frage: "Beschreiben Sie in zwei, drei Sätzen, wie Sie RESCOOL im Unterricht einsetzen möchten.", zeilen: 5, raster: [
    { kriterium: "Inhalt", stufen: [{ punkte: 0, text: "fehlt" }, { punkte: 1, text: "teilweise" }, { punkte: 2, text: "klar und konkret" }] },
    { kriterium: "Sprache", stufen: [{ punkte: 0, text: "viele Fehler" }, { punkte: 1, text: "korrekt" }] }] }, loesung: { erwartung: "Konkretes Beispiel aus dem eigenen Fach." } },
];

async function uebungFinden(q, pid) {
  const [k] = await q(`SELECT k.id, k.name, u.id AS unterricht_id, f.name AS fach FROM klasse k LEFT JOIN unterricht u ON u.klasse_id = k.id LEFT JOIN fach f ON f.id = u.fach_id
    WHERE k.uebung_von = $1 ORDER BY k.erstellt_am DESC LIMIT 1`, [pid]);
  if (!k) return null;
  const schueler = await q(`SELECT p.id, p.vorname, p.nachname, p.email, EXISTS (SELECT 1 FROM konto x WHERE x.person_id = p.id AND x.art = 'lokal') AS zugang
    FROM person p WHERE p.uebung_von = $1 AND p.status = 'aktiv' ORDER BY p.vorname`, [pid]);
  const pruefungen = k.unterricht_id ? await q("SELECT id, titel, status FROM pruefung WHERE unterricht_id = $1 ORDER BY erstellt_am", [k.unterricht_id]) : [];
  return { ...k, schueler, pruefungen };
}

export default async function (app) {
  app.get("/api/einrichtung", geschuetzt(async (req, res, q) => { pruefe(req.ctx, "schule.einstellungen"); return stand(q); }));
  app.patch("/api/einrichtung", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const b = req.body || {};
    if (!SCHRITTE.some((x) => x.id === b.schritt)) fehler(400, "Unbekannter Schritt.");
    const wert = ["erledigt", "spaeter"].includes(b.status) ? b.status : null;
    await q(wert ? "UPDATE schule SET einrichtung = einrichtung || jsonb_build_object($1::text, $2::text)" : "UPDATE schule SET einrichtung = einrichtung - $1::text", wert ? [b.schritt, wert] : [b.schritt]);
    await protokolliere(q, req, "einrichtung.schritt", "schule", null, null, { schritt: b.schritt, status: wert });
    return stand(q);
  }));

  app.get("/api/uebungsklasse", geschuetzt(async (req, res, q) => {
    if (!req.ctx.rollen.has("lehrperson")) fehler(403, "Die Übungsklasse ist für Lehrpersonen.");
    return { klasse: await uebungFinden(q, req.ctx.personId) };
  }));

  app.post("/api/uebungsklasse", geschuetzt(async (req, res, q) => {
    if (!req.ctx.rollen.has("lehrperson")) fehler(403, "Die Übungsklasse ist für Lehrpersonen.");
    const vorhanden = await uebungFinden(q, req.ctx.personId);
    if (vorhanden) return { klasse: vorhanden };
    const [jahr] = await q("SELECT id FROM schuljahr WHERE aktiv LIMIT 1");
    if (!jahr) fehler(409, "Die Schule hat noch kein aktives Schuljahr. Bitte die Administration fragen.");
    const ich = req.ctx.person;
    const kz = String(ich.kuerzel || (ich.vorname || "").slice(0, 1) + (ich.nachname || "").slice(0, 2) || "LP").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5) || "LP";
    let name = `Übung ${kz}`.slice(0, 12);
    for (let n = 2; (await q("SELECT 1 FROM klasse WHERE schuljahr_id = $1 AND name = $2", [jahr.id, name])).length; n++) name = `Übung ${kz}${n}`.slice(0, 12);
    const [k] = await q("INSERT INTO klasse (schuljahr_id, name, uebung_von, klassenlehrperson_id) VALUES ($1,$2,$3,$3) RETURNING id", [jahr.id, name, req.ctx.personId]);
    // Fach: das erste eigene, sonst irgendeins
    const [f] = await q(`SELECT f.id FROM fach f ORDER BY EXISTS (SELECT 1 FROM unterricht u JOIN unterricht_lp l ON l.unterricht_id = u.id WHERE u.fach_id = f.id AND l.person_id = $1) DESC, f.name LIMIT 1`, [req.ctx.personId]);
    if (!f) fehler(409, "Die Schule hat noch keine Fächer. Bitte die Administration fragen.");
    const [u] = await q("INSERT INTO unterricht (klasse_id, fach_id, gruppe) VALUES ($1,$2,'') RETURNING id", [k.id, f.id]);
    await q("INSERT INTO unterricht_lp (unterricht_id, person_id) VALUES ($1,$2)", [u.id, req.ctx.personId]);
    const [s] = await q("SELECT kurzname FROM schule");
    const marke = crypto.randomBytes(3).toString("hex");
    for (const [i, [vn, nn]] of VORNAMEN.entries()) {
      const [p] = await q("INSERT INTO person (vorname, nachname, email, uebung_von) VALUES ($1,$2,$3,$4) RETURNING id",
        [vn, nn, `uebung-${marke}-${i + 1}@${s.kurzname}.uebung.rescool.ch`, req.ctx.personId]);
      await q("INSERT INTO rolle (person_id, art) VALUES ($1,'schueler')", [p.id]);
      await q("INSERT INTO klasse_schueler (klasse_id, person_id, von) VALUES ($1,$2,current_date)", [k.id, p.id]);
    }
    const [pr] = await q(`INSERT INTO pruefung (unterricht_id, erstellt_von, titel, dauer_min, status, einstellungen) VALUES ($1,$2,'Beispielprüfung',20,'bereit',$3) RETURNING id`,
      [u.id, req.ctx.personId, { rueckwaerts: true, mischen: true, hinweise: "Das ist eine Übungsprüfung. Nichts davon zählt.", hilfsmittel: "", rechner: true, anonym: true }]);
    for (const [i, t] of BEISPIEL.entries()) await q("INSERT INTO pruefung_teil (pruefung_id, nr, typ, inhalt, loesung, punkte) VALUES ($1,$2,$3,$4,$5,$6)", [pr.id, i + 1, t.typ, t.inhalt, t.loesung, t.punkte]);
    await protokolliere(q, req, "uebungsklasse.erstellt", "klasse", k.id);
    return { klasse: await uebungFinden(q, req.ctx.personId) };
  }));

  // Zugang für eine Übungsschülerin oder einen Übungsschüler: neues Passwort, einmal angezeigt.
  // Damit lässt sich die Prüfung in einem privaten Fenster oder in der Lernumgebung aus Schülersicht schreiben.
  app.post("/api/uebungsklasse/zugang/:pid", geschuetzt(async (req, res, q) => {
    const [p] = await q("SELECT id, email, vorname FROM person WHERE id = $1 AND uebung_von = $2 AND status = 'aktiv'", [id(req.params.pid), req.ctx.personId]);
    if (!p) fehler(404, "Diese Übungsperson gehört nicht zu Ihrer Übungsklasse.");
    const pw = passwortNeu();
    await q(`INSERT INTO konto (person_id, art, passwort_hash) VALUES ($1,'lokal',$2)
      ON CONFLICT (person_id) WHERE art = 'lokal' DO UPDATE SET passwort_hash = EXCLUDED.passwort_hash, fehlversuche = 0, gesperrt_bis = NULL`, [p.id, await passwortHash(pw)]);
    await q("DELETE FROM sitzung WHERE person_id = $1", [p.id]);
    await protokolliere(q, req, "uebungsklasse.zugang", "person", p.id);
    return { email: p.email, passwort: pw };
  }));

  // Übungsklasse zurücksetzen: alles löschen (Prüfungen, Versuche, Übungspersonen)
  app.delete("/api/uebungsklasse", geschuetzt(async (req, res, q) => {
    const k = await uebungFinden(q, req.ctx.personId);
    if (!k) return { ok: true };
    await q("DELETE FROM pruefung WHERE unterricht_id IN (SELECT id FROM unterricht WHERE klasse_id = $1)", [k.id]);
    await q("DELETE FROM sitzung WHERE person_id IN (SELECT id FROM person WHERE uebung_von = $1)", [req.ctx.personId]);
    await q("DELETE FROM klasse WHERE id = $1 AND uebung_von = $2", [k.id, req.ctx.personId]);
    // Übungspersonen: löschen, wenn nichts mehr an ihnen hängt, sonst austreten lassen
    for (const s of k.schueler) {
      try { await q("SAVEPOINT up"); await q("DELETE FROM person WHERE id = $1 AND uebung_von = $2", [s.id, req.ctx.personId]); await q("RELEASE SAVEPOINT up"); }
      catch { await q("ROLLBACK TO SAVEPOINT up"); await q("UPDATE person SET status = 'ausgetreten' WHERE id = $1", [s.id]); }
    }
    await protokolliere(q, req, "uebungsklasse.geloescht", "klasse", k.id);
    return { ok: true };
  }));
}
