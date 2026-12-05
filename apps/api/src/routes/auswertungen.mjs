// Frühwarnung und Auswertungen.
//   Frühwarnung (Klassenlehrperson für ihre Klassen, Schulleitung und Administration für alle):
//     Wer droht nicht promoviert zu werden, wer hat mehrere ungenügende Fächer, wer fällt in einem Fach ab,
//     wer fehlt auffällig oft oder unentschuldigt. Nur freigegebene Noten zählen. Hinweise, keine Urteile.
//   Auswertungen (Schulleitung, Administration): Notenschnitte und ungenügende Fachnoten pro Klasse und Fach,
//     Absenzen pro Klasse, Prüfungsbelastung der kommenden Wochen.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { schnitt, fachnote, promotionPruefen } from "@schule/shared";
import { id, heute } from "../hilfen.mjs";

export const FRUEHWARNUNG_STANDARD = { ungenuegend: 2, absenzen_30: 12, unentschuldigt: 3, abfall: 1 };
const leitung = (ctx) => ctx.rollen.has("admin") || ctx.rollen.has("schulleitung");
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

async function semesterJetzt(q) {
  const [j] = await q("SELECT id, bezeichnung FROM schuljahr WHERE aktiv LIMIT 1");
  if (!j) return {};
  const [s] = await q("SELECT id, nr, von, bis FROM semester WHERE schuljahr_id = $1 ORDER BY ($2::date BETWEEN von AND bis) DESC, nr LIMIT 1", [j.id, heute()]);
  return { jahr: j, sem: s || null };
}

/** Noten und Absenzen pro Schüler/in der gewählten Klassen (aktuelles Semester) */
async function datenLaden(q, klassen, sem) {
  const schueler = await q(`SELECT p.id, p.vorname, p.nachname, k.id AS klasse_id, k.name AS klasse, k.stufe FROM klasse_schueler ks
      JOIN person p ON p.id = ks.person_id JOIN klasse k ON k.id = ks.klasse_id
      WHERE k.id = ANY($1) AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= current_date) ORDER BY k.name, p.nachname, p.vorname`, [klassen]);
  const noten = sem ? await q(`SELECT l.schueler_id, l.note, l.kennzeichen, b.gewicht, b.datum, b.unterricht_id, f.id AS fach_id, f.name AS fach
      FROM leistung l JOIN bewertung b ON b.id = l.bewertung_id JOIN unterricht u ON u.id = b.unterricht_id JOIN fach f ON f.id = u.fach_id
      WHERE u.klasse_id = ANY($1) AND b.semester_id = $2 AND b.status = 'freigegeben' ORDER BY b.datum`, [klassen, sem.id]) : [];
  const absenzen = await q(`SELECT a.schueler_id,
        count(*) FILTER (WHERE a.art = 'abwesend' AND a.datum >= current_date - 30)::int AS letzte30,
        count(*) FILTER (WHERE a.art = 'abwesend' AND ($2::date IS NULL OR a.datum >= $2))::int AS semester,
        count(*) FILTER (WHERE a.status = 'unentschuldigt' AND ($2::date IS NULL OR a.datum >= $2))::int AS unentschuldigt,
        count(*) FILTER (WHERE a.art = 'verspaetet' AND ($2::date IS NULL OR a.datum >= $2))::int AS verspaetet
      FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id WHERE ks.klasse_id = ANY($1) GROUP BY a.schueler_id`, [klassen, sem ? sem.von : null]);
  return { schueler, noten, absenzen: new Map(absenzen.map((a) => [a.schueler_id, a])) };
}

function proSchueler(d, s) {
  const eigene = d.noten.filter((n) => n.schueler_id === s.id);
  const faecher = new Map();
  for (const n of eigene) { if (!faecher.has(n.fach_id)) faecher.set(n.fach_id, { fach: n.fach, noten: [] }); faecher.get(n.fach_id).noten.push(n); }
  const fachnoten = [...faecher.values()].map((f) => {
    const sch = schnitt(f.noten).schnitt;
    const gueltig = f.noten.filter((n) => n.note != null && !n.kennzeichen);
    const letzte = gueltig.length ? Number(gueltig[gueltig.length - 1].note) : null;
    const vorher = gueltig.length >= 3 ? schnitt(gueltig.slice(0, -1)).schnitt : null;
    return { fach: f.fach, schnitt: sch, note: sch == null ? null : fachnote([sch]), letzte, vorher, anzahl: gueltig.length };
  }).sort((a, b) => (a.schnitt ?? 9) - (b.schnitt ?? 9));
  return { fachnoten, absenz: d.absenzen.get(s.id) || { letzte30: 0, semester: 0, unentschuldigt: 0, verspaetet: 0 } };
}

export default async function (app) {
  app.get("/api/fruehwarnung", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx;
    if (!leitung(ctx) && !(ctx.klp && ctx.klp.size)) fehler(403, "Die Frühwarnung sehen Klassenlehrpersonen, die Schulleitung und die Administration.");
    const { jahr, sem } = await semesterJetzt(q);
    if (!jahr) return { semester: null, schueler: [], klassen: [], schwellen: FRUEHWARNUNG_STANDARD };
    const alle = await q("SELECT id, name FROM klasse WHERE schuljahr_id = $1 AND uebung_von IS NULL ORDER BY name", [jahr.id]);
    const erlaubt = leitung(ctx) ? alle : alle.filter((k) => ctx.klp.has(k.id));
    const wahl = req.query.klasse_id ? erlaubt.filter((k) => k.id === id(req.query.klasse_id)) : erlaubt;
    const [sc] = await q("SELECT fruehwarnung FROM schule");
    const sw = { ...FRUEHWARNUNG_STANDARD, ...(sc.fruehwarnung || {}) };
    const d = await datenLaden(q, wahl.map((k) => k.id), sem);
    const liste = [];
    for (const s of d.schueler) {
      const { fachnoten, absenz } = proSchueler(d, s);
      const gruende = [];
      const mitNote = fachnoten.filter((f) => f.note != null);
      const unter = mitNote.filter((f) => f.note < 4);
      const promo = mitNote.length >= 3 ? promotionPruefen(mitNote.map((f) => ({ fach: f.fach, note: f.note }))) : null;
      if (promo && promo.gruende.length) gruende.push({ art: "promotion", gewicht: 3, text: "Promotion gefährdet: " + promo.gruende.join(" ") });
      else if (unter.length >= sw.ungenuegend) gruende.push({ art: "ungenuegend", gewicht: 2, text: `${unter.length} ungenügende Fächer: ${unter.map((f) => `${f.fach} ${f.schnitt.toFixed(2)}`).join(", ")}` });
      for (const f of fachnoten) if (f.letzte != null && f.vorher != null && f.vorher - f.letzte >= sw.abfall && f.letzte < 4.5)
        gruende.push({ art: "abfall", gewicht: 1, text: `${f.fach}: letzte Note ${f.letzte} nach Schnitt ${f.vorher.toFixed(2)}` });
      if (absenz.letzte30 >= sw.absenzen_30) gruende.push({ art: "absenzen", gewicht: 1, text: `${absenz.letzte30} Lektionen gefehlt in den letzten 30 Tagen` });
      if (absenz.unentschuldigt >= sw.unentschuldigt) gruende.push({ art: "unentschuldigt", gewicht: 2, text: `${absenz.unentschuldigt} unentschuldigte Absenzen in diesem Semester` });
      if (!gruende.length) continue;
      const punkte = gruende.reduce((a, g) => a + g.gewicht, 0);
      liste.push({ id: s.id, vorname: s.vorname, nachname: s.nachname, klasse: s.klasse, klasse_id: s.klasse_id, stufe: punkte >= 3 ? "hoch" : "beobachten",
        gruende, schnitt: mitNote.length ? r2(schnitt(mitNote.map((f) => ({ note: f.schnitt, gewicht: 1 }))).schnitt) : null, fachnoten, absenz });
    }
    liste.sort((a, b) => (a.stufe === b.stufe ? a.klasse.localeCompare(b.klasse) || a.nachname.localeCompare(b.nachname) : a.stufe === "hoch" ? -1 : 1));
    await protokolliere(q, req, "fruehwarnung.gelesen", "schuljahr", jahr.id, null, { klassen: wahl.length, treffer: liste.length });
    return { semester: sem ? { nr: sem.nr, jahr: jahr.bezeichnung } : null, klassen: erlaubt, schwellen: sw, schueler: liste, gesamt: d.schueler.length, leitung: leitung(ctx) };
  }));

  app.patch("/api/fruehwarnung/schwellen", geschuetzt(async (req, res, q) => {
    if (!leitung(req.ctx)) fehler(403, "Die Schwellen legt die Schulleitung fest.");
    const b = req.body || {}, w = {};
    const grenzen = { ungenuegend: [1, 8], absenzen_30: [1, 100], unentschuldigt: [1, 50], abfall: [0.25, 3] };
    for (const [k, [lo, hi]] of Object.entries(grenzen)) if (b[k] !== undefined) {
      const n = Number(b[k]); if (!(n >= lo && n <= hi)) fehler(400, `Wert zwischen ${lo} und ${hi}.`, k); w[k] = k === "abfall" ? Math.round(n * 4) / 4 : Math.round(n);
    }
    await q("UPDATE schule SET fruehwarnung = fruehwarnung || $1::jsonb", [w]);
    await protokolliere(q, req, "fruehwarnung.schwellen", "schule", null, null, w);
    return { ok: true };
  }));

  app.get("/api/auswertungen", geschuetzt(async (req, res, q) => {
    if (!leitung(req.ctx)) fehler(403, "Die Auswertungen sind für die Schulleitung und die Administration.");
    const { jahr, sem } = await semesterJetzt(q);
    if (!jahr) return { semester: null, klassen: [], faecher: [], belastung: [] };
    const klassen = await q("SELECT id, name, stufe FROM klasse WHERE schuljahr_id = $1 AND uebung_von IS NULL ORDER BY name", [jahr.id]);
    const d = await datenLaden(q, klassen.map((k) => k.id), sem);
    // pro Klasse
    const proKlasse = klassen.map((k) => {
      const sch = d.schueler.filter((s) => s.klasse_id === k.id);
      const fn = sch.flatMap((s) => proSchueler(d, s).fachnoten.filter((f) => f.note != null));
      const abs = sch.map((s) => d.absenzen.get(s.id) || { semester: 0, unentschuldigt: 0 });
      return { id: k.id, name: k.name, schueler: sch.length,
        schnitt: fn.length ? r2(fn.reduce((a, f) => a + f.schnitt, 0) / fn.length) : null,
        ungenuegend_anteil: fn.length ? r2(fn.filter((f) => f.note < 4).length / fn.length) : null,
        absenzen_pro_kopf: sch.length ? r2(abs.reduce((a, x) => a + x.semester, 0) / sch.length) : 0,
        unentschuldigt: abs.reduce((a, x) => a + x.unentschuldigt, 0) };
    });
    // pro Fach (über alle Klassen): Schnitt und Verteilung der Fachnoten
    const faecher = new Map();
    for (const s of d.schueler) for (const f of proSchueler(d, s).fachnoten) {
      if (f.note == null) continue;
      if (!faecher.has(f.fach)) faecher.set(f.fach, []);
      faecher.get(f.fach).push(f);
    }
    const proFach = [...faecher].map(([fach, l]) => ({ fach, anzahl: l.length, schnitt: r2(l.reduce((a, f) => a + f.schnitt, 0) / l.length),
      verteilung: [1, 2, 3, 4, 5, 6].map((n) => l.filter((f) => Math.floor(f.note) === n || (n === 6 && f.note === 6)).length),
      ungenuegend: l.filter((f) => f.note < 4).length })).sort((a, b) => a.fach.localeCompare(b.fach));
    // Prüfungsbelastung: angekündigte Prüfungen pro Klasse und Woche (nächste 8 Wochen)
    const belastung = await q(`SELECT k.name AS klasse, to_char(date_trunc('week', t.von AT TIME ZONE 'Europe/Zurich'), 'YYYY-MM-DD') AS woche, count(*)::int AS n
      FROM termin t JOIN unterricht u ON u.id = t.unterricht_id JOIN klasse k ON k.id = u.klasse_id
      WHERE t.art = 'pruefung' AND k.schuljahr_id = $1 AND k.uebung_von IS NULL AND t.von >= date_trunc('week', now()) AND t.von < date_trunc('week', now()) + interval '8 weeks'
      GROUP BY 1, 2 ORDER BY 1, 2`, [jahr.id]);
    // Nutzung: Prüfungen in RESCOOL, Material, aktive Lehrpersonen (letzte 30 Tage)
    const [nutzung] = await q(`SELECT
      (SELECT count(*) FROM pruefung p JOIN unterricht u ON u.id = p.unterricht_id JOIN klasse k ON k.id = u.klasse_id WHERE k.uebung_von IS NULL AND p.gestartet_am >= now() - interval '30 days')::int AS pruefungen,
      (SELECT count(*) FROM versuch v WHERE v.gestartet_am >= now() - interval '30 days')::int AS versuche,
      (SELECT count(*) FROM material m WHERE m.erstellt_am >= now() - interval '30 days')::int AS material,
      (SELECT count(DISTINCT s.person_id) FROM sitzung s JOIN rolle r ON r.person_id = s.person_id AND r.art = 'lehrperson' WHERE s.erstellt_am >= now() - interval '30 days')::int AS lehrpersonen_aktiv`);
    await protokolliere(q, req, "auswertungen.gelesen", "schuljahr", jahr.id);
    return { semester: sem ? { nr: sem.nr, jahr: jahr.bezeichnung } : null, klassen: proKlasse, faecher: proFach, belastung, nutzung };
  }));
}
