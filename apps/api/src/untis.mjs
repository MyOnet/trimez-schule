// Untis-Export lesen (Datei → Export → «Untis-Schnittstelle», DIF-Dateien GPU0xx.TXT). Feldreihenfolge nach der
// Untis-Dokumentation (Technische Information › Allgemeine Schnittstellen):
//   GPU001 Stundenplan: 1 Unt-Nr, 2 Klasse, 3 Lehrer, 4 Fach, 5 Raum, 6 Tag, 7 Stunde
//   GPU002 Unterricht:  1 Unt-Nr, 5 Klasse, 6 Lehrer, 7 Fach, 12 Gruppe, 15 Datum von, 16 Datum bis
//   GPU003 Klassen:     1 Name, 2 Langname
//   GPU004 Lehrer:      1 Name (Kürzel), 2 Langname (Nachname), 4 Personal-Nr., 29 Vorname, 33 E-Mail
//   GPU006 Fächer:      1 Name (Kürzel), 2 Langname
//   GPU010 Schüler:     1 Name, 2 Langname (Nachname), 8 Vorname, 9 Schülernummer, 10 Klasse, 14 E-Mail
import { untisLesen } from "@schule/shared";

/** Eine DIF-Zeile in Felder zerlegen (Trenner ; , oder Tab, Felder in Anführungszeichen) */
export function felderLesen(z) {
  const trenner = z.includes(";") ? ";" : z.includes("\t") ? "\t" : ",";
  const f = []; let cur = "", inQ = false;
  for (let k = 0; k < z.length; k++) {
    const c = z[k];
    if (c === '"') { if (inQ && z[k + 1] === '"') { cur += '"'; k++; } else inQ = !inQ; }
    else if (c === trenner && !inQ) { f.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  f.push(cur.trim());
  return f;
}
const zeilen = (text) => String(text || "").replace(/^﻿/, "").split(/\r?\n/).filter((z) => z.trim()).map(felderLesen);
/** Untis speichert je nach Version in UTF-8 oder Windows-1252 */
export const textAus = (buf) => { const u = buf.toString("utf8"); return u.includes("�") ? buf.toString("latin1") : u; };
const datumUntis = (s) => (/^\d{8}$/.test(s || "") ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** Art der Datei: am Namen (GPU001.TXT …), sonst am Inhalt erraten */
export function dateiArt(name, text) {
  const m = /gpu0*(\d{1,3})/i.exec(name || "");
  if (m) return { 1: "stundenplan", 2: "unterricht", 3: "klassen", 4: "lehrer", 6: "faecher", 10: "schueler" }[Number(m[1])] || null;
  const z = zeilen(text).slice(0, 5);
  if (z.length && z.every((f) => f.length >= 7 && /^\d+$/.test(f[5]) && /^\d+$/.test(f[6]))) return "stundenplan";
  return null;
}

/** Alle Dateien eines Untis-Exports zusammenlesen → strukturierte Daten und Hinweise */
export function paketLesen(dateien) {
  const p = { faecher: [], lehrer: [], klassen: [], schueler: [], unterricht: [], stundenplan: [], hinweise: [], dateien: [] };
  for (const d of dateien) {
    const text = textAus(d.buf);
    const art = dateiArt(d.name, text);
    if (!art) { p.hinweise.push(`${d.name}: nicht erkannt (erwartet GPU001 bis GPU010).`); continue; }
    p.dateien.push({ name: d.name, art });
    if (art === "stundenplan") { const { eintraege, fehler } = untisLesen(text); p.stundenplan.push(...eintraege); if (fehler.length) p.hinweise.push(`${d.name}: ${fehler.length} Zeilen nicht lesbar.`); continue; }
    for (const f of zeilen(text)) {
      const g = (i) => (f[i - 1] || "").trim();
      if (art === "faecher" && g(1)) p.faecher.push({ kuerzel: g(1).slice(0, 12), name: (g(2) || g(1)).slice(0, 60) });
      if (art === "klassen" && g(1)) p.klassen.push({ name: g(1).slice(0, 12), langname: g(2).slice(0, 60) });
      if (art === "lehrer" && g(1)) p.lehrer.push({ kuerzel: g(1).slice(0, 6), nachname: (g(2) || g(1)).slice(0, 60), vorname: g(29).slice(0, 60), nummer: g(4).slice(0, 40), email: EMAIL.test(g(33)) ? g(33).toLowerCase() : "" });
      if (art === "schueler" && (g(2) || g(1))) p.schueler.push({ nachname: (g(2) || g(1)).slice(0, 60), vorname: g(8).slice(0, 60), nummer: g(9).slice(0, 40), klasse: g(10).slice(0, 12), email: EMAIL.test(g(14)) ? g(14).toLowerCase() : "" });
      if (art === "unterricht" && g(5) && g(7)) p.unterricht.push({ nr: g(1), klasse: g(5).slice(0, 12), lehrer: g(6).slice(0, 6), fach: g(7).slice(0, 12), gruppe: g(12).slice(0, 40), von: datumUntis(g(15)), bis: datumUntis(g(16)) });
    }
  }
  // Ableiten, was fehlt: Fächer, Klassen und Lehrkräfte, die nur im Unterricht oder Stundenplan vorkommen
  const fk = new Set(p.faecher.map((f) => f.kuerzel.toLowerCase()));
  const kn = new Set(p.klassen.map((k) => k.name.toLowerCase()));
  const lk = new Set(p.lehrer.map((l) => l.kuerzel.toLowerCase()));
  for (const u of [...p.unterricht, ...p.stundenplan]) {
    if (u.fach && !fk.has(u.fach.toLowerCase())) { fk.add(u.fach.toLowerCase()); p.faecher.push({ kuerzel: u.fach, name: u.fach, abgeleitet: true }); }
    if (u.klasse && !kn.has(u.klasse.toLowerCase())) { kn.add(u.klasse.toLowerCase()); p.klassen.push({ name: u.klasse, langname: "", abgeleitet: true }); }
    if (u.lehrer && !lk.has(u.lehrer.toLowerCase())) { lk.add(u.lehrer.toLowerCase()); p.lehrer.push({ kuerzel: u.lehrer, nachname: u.lehrer, vorname: "", nummer: "", email: "", abgeleitet: true }); }
  }
  // Unterricht ohne GPU002: aus dem Stundenplan ableiten (Klasse × Fach, Lehrperson aus der Lektion)
  if (!p.unterricht.length && p.stundenplan.length) {
    const s = new Map();
    for (const e of p.stundenplan) { const k = `${e.klasse}|${e.fach}|${e.lehrer}`; if (!s.has(k)) s.set(k, { nr: e.nr, klasse: e.klasse, lehrer: e.lehrer, fach: e.fach, gruppe: "", abgeleitet: true }); }
    p.unterricht = [...s.values()];
  }
  if (p.lehrer.some((l) => l.abgeleitet)) p.hinweise.push(`${p.lehrer.filter((l) => l.abgeleitet).length} Lehrpersonen nur mit Kürzel bekannt (GPU004 fehlt oder ist unvollständig). Namen und E-Mail später ergänzen.`);
  if (!p.dateien.some((d) => d.art === "schueler")) p.hinweise.push("Ohne GPU010 kommen keine Schülerinnen und Schüler mit. Die Klassenlisten lassen sich auch aus schulNetz oder Evento einlesen.");
  return p;
}

const FARBEN = ["#2C3FC4", "#C2412F", "#0F8578", "#7A3E9D", "#B4651A", "#2F7A55", "#0B6E8A", "#A8541C", "#5E6E0E", "#9C2A5A", "#3F5BD9", "#6B4E16"];

/**
 * Untis-Daten in die Datenbank übernehmen. vorschau=true: nur zählen, nichts ändern.
 * Abgleich: Fächer am Kürzel, Klassen am Namen (im Schuljahr), Lehrpersonen an Kürzel, Personal-Nr. oder E-Mail,
 * Schüler/innen an Schülernummer oder E-Mail. Der Stundenplan ersetzt alle früher aus Untis übernommenen Lektionen.
 */
export async function paketUebernehmen(q, p, { schuljahrId, vorschau }) {
  const z = { faecher: { neu: 0, gleich: 0 }, lehrer: { neu: 0, aktualisiert: 0 }, klassen: { neu: 0, gleich: 0 }, schueler: { neu: 0, aktualisiert: 0, klassenwechsel: 0 }, unterricht: { neu: 0, gleich: 0 }, stundenplan: { lektionen: 0, offen: 0 } };
  const lc = (s) => String(s || "").toLowerCase();
  // Fächer
  const faecher = new Map((await q("SELECT id, lower(kuerzel) AS k FROM fach")).map((f) => [f.k, f.id]));
  let fi = faecher.size;
  for (const f of p.faecher) {
    if (faecher.has(lc(f.kuerzel))) { z.faecher.gleich++; continue; }
    z.faecher.neu++;
    faecher.set(lc(f.kuerzel), vorschau ? "neu" : (await q("INSERT INTO fach (name, kuerzel, farbe) VALUES ($1,$2,$3) RETURNING id", [f.name, f.kuerzel, FARBEN[fi++ % FARBEN.length]]))[0].id);
  }
  // Lehrpersonen
  const personen = await q("SELECT p.id, lower(p.kuerzel) AS k, p.extern_id, lower(p.email::text) AS email FROM person p WHERE p.status = 'aktiv'");
  const lehrer = new Map();
  for (const l of p.lehrer) {
    const v = personen.find((x) => (l.nummer && x.extern_id === l.nummer) || (l.email && x.email === l.email) || (x.k && x.k === lc(l.kuerzel)));
    if (v) {
      z.lehrer.aktualisiert++; lehrer.set(lc(l.kuerzel), v.id);
      if (!vorschau && !l.abgeleitet) await q(`UPDATE person SET kuerzel = $1, nachname = $2, vorname = CASE WHEN $3 = '' THEN vorname ELSE $3 END,
        email = coalesce(nullif($4,''), email), extern_id = coalesce(nullif($5,''), extern_id) WHERE id = $6`, [l.kuerzel, l.nachname, l.vorname, l.email, l.nummer, v.id]);
    } else {
      z.lehrer.neu++;
      if (vorschau) { lehrer.set(lc(l.kuerzel), "neu"); continue; }
      const [n] = await q("INSERT INTO person (vorname, nachname, kuerzel, email, extern_id) VALUES ($1,$2,$3,nullif($4,''),nullif($5,'')) RETURNING id", [l.vorname || "", l.nachname, l.kuerzel, l.email, l.nummer]);
      lehrer.set(lc(l.kuerzel), n.id);
    }
    if (!vorschau) await q("INSERT INTO rolle (person_id, art) VALUES ($1,'lehrperson') ON CONFLICT DO NOTHING", [lehrer.get(lc(l.kuerzel))]);
  }
  // Klassen
  const klassen = new Map((await q("SELECT id, lower(name) AS n FROM klasse WHERE schuljahr_id = $1", [schuljahrId])).map((k) => [k.n, k.id]));
  for (const k of p.klassen) {
    if (klassen.has(lc(k.name))) { z.klassen.gleich++; continue; }
    z.klassen.neu++;
    const st = Number((k.name.match(/^\d/) || [])[0]) || null;
    klassen.set(lc(k.name), vorschau ? "neu" : (await q("INSERT INTO klasse (schuljahr_id, name, stufe) VALUES ($1,$2,$3) RETURNING id", [schuljahrId, k.name, st >= 1 && st <= 6 ? st : null]))[0].id);
  }
  // Schülerinnen und Schüler
  const inKlasse = new Map((await q("SELECT ks.person_id, ks.klasse_id FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id WHERE k.schuljahr_id = $1", [schuljahrId])).map((r) => [r.person_id, r.klasse_id]));
  for (const s of p.schueler) {
    const v = personen.find((x) => (s.nummer && x.extern_id === s.nummer) || (s.email && x.email === s.email));
    const kid = s.klasse ? klassen.get(lc(s.klasse)) : null;
    let pid = v && v.id;
    if (v) { z.schueler.aktualisiert++; if (!vorschau) await q("UPDATE person SET vorname = $1, nachname = $2, email = coalesce(nullif($3,''), email) WHERE id = $4", [s.vorname, s.nachname, s.email, v.id]); }
    else { z.schueler.neu++; if (!vorschau) pid = (await q("INSERT INTO person (vorname, nachname, email, extern_id) VALUES ($1,$2,nullif($3,''),nullif($4,'')) RETURNING id", [s.vorname, s.nachname, s.email, s.nummer]))[0].id; }
    if (pid && inKlasse.has(pid) && kid && inKlasse.get(pid) !== kid) z.schueler.klassenwechsel++;
    if (vorschau || !pid) continue;
    await q("INSERT INTO rolle (person_id, art) VALUES ($1,'schueler') ON CONFLICT DO NOTHING", [pid]);
    if (kid) {
      if (inKlasse.has(pid) && inKlasse.get(pid) !== kid) await q("DELETE FROM klasse_schueler WHERE person_id = $1 AND klasse_id = $2", [pid, inKlasse.get(pid)]);
      await q("INSERT INTO klasse_schueler (klasse_id, person_id, von) VALUES ($1,$2,current_date) ON CONFLICT DO NOTHING", [kid, pid]);
    }
  }
  // Unterricht (Klasse × Fach × Gruppe) mit Lehrpersonen
  const unt = new Map((await q(`SELECT u.id, lower(k.name) || '|' || lower(f.kuerzel) || '|' || lower(u.gruppe) AS key FROM unterricht u JOIN klasse k ON k.id = u.klasse_id JOIN fach f ON f.id = u.fach_id WHERE k.schuljahr_id = $1`, [schuljahrId])).map((u) => [u.key, u.id]));
  const nrZuUnt = new Map();
  for (const u of p.unterricht) {
    const key = `${lc(u.klasse)}|${lc(u.fach)}|${lc(u.gruppe)}`;
    let uid = unt.get(key);
    if (uid) z.unterricht.gleich++;
    else {
      z.unterricht.neu++;
      uid = vorschau ? "neu:" + key : (await q("INSERT INTO unterricht (klasse_id, fach_id, gruppe) VALUES ($1,$2,$3) ON CONFLICT (klasse_id, fach_id, gruppe) DO UPDATE SET gruppe = EXCLUDED.gruppe RETURNING id",
        [klassen.get(lc(u.klasse)), faecher.get(lc(u.fach)), u.gruppe]))[0].id;
      unt.set(key, uid);
    }
    nrZuUnt.set(`${u.nr}|${lc(u.klasse)}|${lc(u.fach)}`, uid);
    const lid = u.lehrer && lehrer.get(lc(u.lehrer));
    if (!vorschau && lid && !String(uid).startsWith("neu")) await q("INSERT INTO unterricht_lp (unterricht_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [uid, lid]);
  }
  // Stundenplan
  const lektionen = [];
  for (const e of p.stundenplan) {
    const uid = nrZuUnt.get(`${e.nr}|${lc(e.klasse)}|${lc(e.fach)}`) || unt.get(`${lc(e.klasse)}|${lc(e.fach)}|`)
      || [...unt.entries()].find(([k]) => k.startsWith(`${lc(e.klasse)}|${lc(e.fach)}|`))?.[1];
    if (uid) lektionen.push({ ...e, uid }); else z.stundenplan.offen++;
  }
  z.stundenplan.lektionen = lektionen.length;
  if (!vorschau && p.stundenplan.length) {
    await q("DELETE FROM stundenplan WHERE quelle = 'untis' AND unterricht_id IN (SELECT u.id FROM unterricht u JOIN klasse k ON k.id = u.klasse_id WHERE k.schuljahr_id = $1)", [schuljahrId]);
    for (const e of lektionen) await q(`INSERT INTO stundenplan (unterricht_id, wochentag, lektion, raum, quelle, extern_nr) VALUES ($1,$2,$3,$4,'untis',$5) ON CONFLICT DO NOTHING`,
      [e.uid, e.tag, e.stunde, e.raum.slice(0, 30) || null, e.nr.slice(0, 20)]);
  }
  return z;
}
