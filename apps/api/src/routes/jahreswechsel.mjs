// Schuljahreswechsel und Notenexport
//   Schuljahreswechsel (Administration): aus dem aktiven Schuljahr ins nächste. Klassen steigen eine Stufe auf (3a → 4a),
//     promovierte Schüler/innen gehen mit, nicht promovierte repetieren (gleiche Stufe), Abschlussklassen treten aus.
//     Auf Wunsch werden Unterricht (mit Lehrpersonen) und Stundenplan übernommen. Erst Vorschau, dann ausführen.
//   Notenexport (Administration, Schulleitung, Klassenlehrperson): Zeugnisnoten eines Semesters als CSV oder Excel
//     für den Import in die Schulverwaltung (schulNetz, Evento). Abgeglichen wird über die Personennummer der Schulverwaltung.
import ExcelJS from "exceljs";
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, fmtNote, ERGEBNIS } from "@schule/shared";
import { id, text } from "../hilfen.mjs";
import { zeugnisDaten } from "./zeugnisse.mjs";

const leitung = (ctx) => ctx.rollen.has("admin") || ctx.rollen.has("schulleitung");
/** Name der Klasse im nächsten Jahr: erste Ziffer um eins erhöhen (3a → 4a, G2b → G3b) */
export function naechsterName(name) {
  const m = /^(\D*)(\d+)(.*)$/.exec(name);
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}`.slice(0, 12) : null;
}

async function planLaden(q, zielId) {
  const [quelle] = await q("SELECT id, bezeichnung, von::text, bis::text FROM schuljahr WHERE aktiv LIMIT 1");
  if (!quelle) fehler(409, "Es gibt kein aktives Schuljahr.");
  const jahre = await q("SELECT id, bezeichnung, von::text, bis::text, aktiv FROM schuljahr WHERE id <> $1 AND von > $2 ORDER BY von", [quelle.id, quelle.von]);
  const ziel = zielId ? jahre.find((j) => j.id === zielId) || fehler(400, "Das Zieljahr muss nach dem aktiven Schuljahr beginnen.") : jahre[0] || null;
  const [sem] = await q("SELECT id, nr FROM semester WHERE schuljahr_id = $1 ORDER BY nr DESC LIMIT 1", [quelle.id]);
  const klassen = await q(`SELECT k.id, k.name, k.stufe, k.profil, k.klassenlehrperson_id, p.vorname || ' ' || p.nachname AS klp
    FROM klasse k LEFT JOIN person p ON p.id = k.klassenlehrperson_id WHERE k.schuljahr_id = $1 AND k.uebung_von IS NULL ORDER BY k.name`, [quelle.id]);
  const schueler = await q(`SELECT ks.klasse_id, p.id, p.vorname, p.nachname, pr.ergebnis FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id
      LEFT JOIN promotion pr ON pr.schueler_id = p.id AND pr.semester_id = $2
    WHERE ks.klasse_id = ANY($1) AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= $3) ORDER BY p.nachname, p.vorname`, [klassen.map((k) => k.id), sem ? sem.id : null, quelle.bis]);
  const maxStufe = Math.max(0, ...klassen.map((k) => k.stufe || 0));
  const zielKlassen = ziel ? await q("SELECT id, name FROM klasse WHERE schuljahr_id = $1", [ziel.id]) : [];
  return {
    quelle, ziel, jahre, semester: sem || null, maxStufe, zielKlassen,
    klassen: klassen.map((k) => {
      const abschluss = !!k.stufe && k.stufe >= maxStufe;
      return { ...k, abschluss, neu_name: abschluss ? null : naechsterName(k.name),
        schueler: schueler.filter((s) => s.klasse_id === k.id).map((s) => ({ id: s.id, vorname: s.vorname, nachname: s.nachname, ergebnis: s.ergebnis,
          aktion: abschluss && s.ergebnis !== "nicht_promoviert" ? "austritt" : s.ergebnis === "nicht_promoviert" ? "repetieren" : "weiter" })) };
    }),
  };
}

/* ---------- Notenexport ---------- */
function csv(zeilen) {
  const feld = (v) => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + zeilen.map((z) => z.map(feld).join(";")).join("\r\n") + "\r\n";
}
async function xlsx(zeilen, blatt) {
  const wb = new ExcelJS.Workbook(); wb.creator = "RESCOOL";
  const ws = wb.addWorksheet(blatt.slice(0, 31));
  zeilen.forEach((z) => ws.addRow(z));
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => { c.width = Math.min(40, Math.max(10, ...c.values.filter(Boolean).map((v) => String(v).length + 2))); });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
async function exportDaten(q, ctx, query) {
  const [jahr] = await q("SELECT id, bezeichnung FROM schuljahr WHERE id = coalesce($1::uuid, (SELECT id FROM schuljahr WHERE aktiv LIMIT 1))", [query.schuljahr_id ? id(query.schuljahr_id) : null]);
  if (!jahr) fehler(409, "Es gibt kein aktives Schuljahr.");
  const alle = await q("SELECT id, name, klassenlehrperson_id FROM klasse WHERE schuljahr_id = $1 AND uebung_von IS NULL ORDER BY name", [jahr.id]);
  const erlaubt = leitung(ctx) ? alle : alle.filter((k) => k.klassenlehrperson_id === ctx.personId);
  if (!erlaubt.length) fehler(403, "Den Notenexport machen die Administration, die Schulleitung oder die Klassenlehrperson.");
  const wahl = query.klassen ? String(query.klassen).split(",").map((x) => x.trim()).filter((x) => erlaubt.some((k) => k.id === x)) : erlaubt.map((k) => k.id);
  const semId = query.semester_id ? id(query.semester_id) : null;
  const extern = new Map((await q("SELECT id, extern_kuerzel FROM fach")).map((f) => [f.id, f.extern_kuerzel]));
  const personen = new Map();
  const daten = [];
  for (const kid of wahl) {
    const d = await zeugnisDaten(q, kid, semId);
    if (!personen.size) for (const p of await q("SELECT id, extern_id, geburtsdatum::text FROM person WHERE id IN (SELECT person_id FROM klasse_schueler WHERE klasse_id IN (SELECT id FROM klasse WHERE schuljahr_id = $1))", [jahr.id])) personen.set(p.id, p);
    daten.push(d);
  }
  const komma = query.dezimal === "komma";
  const note = (n) => (n == null ? "" : komma ? fmtNote(n).replace(".", ",") : fmtNote(n));
  const lang = [["Personennummer", "Nachname", "Vorname", "Geburtsdatum", "Klasse", "Schuljahr", "Semester", "Fach", "Fachkürzel", "Note", "Freigegeben"]];
  const faecher = new Map();
  for (const d of daten) for (const z of d.zeilen) for (const n of z.noten) { const k = extern.get(n.fach_id) || n.kuerzel; if (!faecher.has(k)) faecher.set(k, n.fach); }
  const kuerzel = [...faecher.keys()].sort();
  const breit = [["Personennummer", "Nachname", "Vorname", "Klasse", "Semester", ...kuerzel, "Promotion"]];
  let ohneNummer = 0, ohneNote = 0, nichtFrei = 0, zeilen = 0;
  for (const d of daten) for (const z of d.zeilen) {
    const p = personen.get(z.id) || {};
    if (!p.extern_id) ohneNummer++;
    const proFach = {};
    for (const n of z.noten) {
      const k = extern.get(n.fach_id) || n.kuerzel;
      if (n.note == null) ohneNote++; else if (!n.freigegeben) nichtFrei++;
      lang.push([p.extern_id || "", z.nachname, z.vorname, p.geburtsdatum || "", d.klasse.name, d.klasse.schuljahr, d.semester.nr, n.fach, k, note(n.note), n.freigegeben ? "ja" : "nein"]);
      proFach[k] = note(n.note); zeilen++;
    }
    breit.push([p.extern_id || "", z.nachname, z.vorname, d.klasse.name, d.semester.nr, ...kuerzel.map((k) => proFach[k] ?? ""), z.entscheid ? ERGEBNIS[z.entscheid.ergebnis] : ""]);
  }
  return { jahr, klassen: erlaubt, wahl, lang, breit, kuerzel: [...faecher].map(([k, name]) => ({ kuerzel: k, fach: name })), pruefung: { ohneNummer, ohneNote, nichtFrei, zeilen, personen: breit.length - 1 },
    semester: daten[0] ? daten[0].semester : null, semesterListe: daten[0] ? daten[0].semesterListe : [] };
}

export default async function (app) {
  app.get("/api/notenexport", geschuetzt(async (req, res, q) => {
    const d = await exportDaten(q, req.ctx, req.query);
    const datei = req.query.datei;
    if (datei === "csv" || datei === "xlsx") {
      const tab = req.query.format === "breit" ? d.breit : d.lang;
      const name = `Zeugnisnoten ${d.jahr.bezeichnung.replace(/\//g, "-")} S${d.semester ? d.semester.nr : ""}`;
      await protokolliere(q, req, "notenexport", "schuljahr", d.jahr.id, null, { klassen: d.wahl.length, format: req.query.format || "lang", datei });
      res.header("content-disposition", `attachment; filename="${name.replace(/[^\w .-]/g, "_")}.${datei}"; filename*=UTF-8''${encodeURIComponent(name)}.${datei}`);
      if (datei === "csv") { res.type("text/csv; charset=utf-8"); return csv(tab); }
      res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); return xlsx(tab, "Zeugnisnoten");
    }
    return { schuljahr: d.jahr.bezeichnung, klassen: d.klassen.map((k) => ({ id: k.id, name: k.name })), gewaehlt: d.wahl, semester: d.semester, semesterListe: d.semesterListe,
      pruefung: d.pruefung, faecher: d.kuerzel, vorschau: d.lang.slice(0, 8) };
  }));

  // Kürzel eines Fachs in der Schulverwaltung
  app.patch("/api/faecher/:id/extern", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "fach.verwalten");
    const k = text(req.body && req.body.extern_kuerzel, 40).trim() || null;
    const [f] = await q("UPDATE fach SET extern_kuerzel = $1 WHERE id = $2 RETURNING id, extern_kuerzel", [k, id(req.params.id)]);
    if (!f) fehler(404, "Fach nicht gefunden.");
    return f;
  }));

  /* ---------- Schuljahreswechsel ---------- */
  app.get("/api/jahreswechsel", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schuljahr.verwalten");
    return planLaden(q, req.query.ziel_id ? id(req.query.ziel_id) : null);
  }));

  app.post("/api/jahreswechsel", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schuljahr.verwalten");
    const b = req.body || {};
    const plan = await planLaden(q, b.ziel_id ? id(b.ziel_id) : null);
    if (!plan.ziel) fehler(400, "Bitte zuerst das neue Schuljahr anlegen (mit Semestern).");
    const ziel = plan.ziel;
    const aktionen = b.aktionen || {};
    const namen = b.namen || {};               // Klasse → Name im neuen Jahr (leer = Klasse endet)
    const klpMit = b.klp_mitnehmen !== false;
    const zielKlasse = new Map(plan.zielKlassen.map((k) => [k.name.toLowerCase(), k.id]));
    const z = { klassen: 0, weiter: 0, repetieren: 0, austritt: 0, unterricht: 0, lektionen: 0 };
    const klasseHolen = async (name, stufe, vorlage, vorher) => {
      const k = zielKlasse.get(name.toLowerCase());
      if (k) return k;
      const [n] = await q(`INSERT INTO klasse (schuljahr_id, name, stufe, profil, klassenlehrperson_id, vorher_id) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (schuljahr_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [ziel.id, name, stufe, vorlage ? vorlage.profil : null, vorlage && klpMit ? vorlage.klassenlehrperson_id : null, vorher]);
      zielKlasse.set(name.toLowerCase(), n.id); z.klassen++;
      return n.id;
    };
    const neuVon = new Map(); // alte Klasse → neue Klasse
    for (const k of plan.klassen) {
      const name = Object.prototype.hasOwnProperty.call(namen, k.id) ? String(namen[k.id] || "").trim().slice(0, 12) : k.neu_name;
      if (name) neuVon.set(k.id, await klasseHolen(name, k.stufe ? k.stufe + 1 : null, k, k.id));
    }
    for (const k of plan.klassen) for (const s of k.schueler) {
      const a = ["weiter", "repetieren", "austritt"].includes(aktionen[s.id]) ? aktionen[s.id] : s.aktion;
      let nk = null;
      if (a === "austritt") {
        await q(`UPDATE person SET status = 'ausgetreten' WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM rolle r WHERE r.person_id = $1 AND r.art IN ('lehrperson','admin','schulleitung'))`, [s.id]);
        z.austritt++;
      } else if (a === "repetieren") { nk = await klasseHolen(k.name, k.stufe, k, k.id); z.repetieren++; }
      else { nk = neuVon.get(k.id) || fehler(400, `Für die Klasse ${k.name} fehlt der neue Name (oder die Schüler/innen sollen austreten).`); z.weiter++; }
      await q("UPDATE klasse_schueler SET bis = $3 WHERE klasse_id = $1 AND person_id = $2 AND (bis IS NULL OR bis > $3)", [k.id, s.id, plan.quelle.bis]);
      if (nk) await q("INSERT INTO klasse_schueler (klasse_id, person_id, von) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [nk, s.id, ziel.von]);
    }
    // Unterricht (ohne Gruppen) mit Lehrpersonen übernehmen, auf Wunsch auch den Stundenplan
    if (b.unterricht !== false) for (const [alt, neu] of neuVon) {
      const liste = await q("SELECT id, fach_id, gruppe FROM unterricht WHERE klasse_id = $1", [alt]);
      for (const u of liste) {
        const [n] = await q(`INSERT INTO unterricht (klasse_id, fach_id, gruppe) VALUES ($1,$2,$3) ON CONFLICT (klasse_id, fach_id, gruppe) DO UPDATE SET gruppe = EXCLUDED.gruppe RETURNING id, (xmax = 0) AS neu`, [neu, u.fach_id, u.gruppe]);
        if (!n.neu) continue;
        z.unterricht++;
        await q("INSERT INTO unterricht_lp (unterricht_id, person_id, art) SELECT $1, person_id, art FROM unterricht_lp WHERE unterricht_id = $2 AND (bis IS NULL OR bis >= $3) ON CONFLICT DO NOTHING", [n.id, u.id, plan.quelle.bis]);
        if (u.gruppe) await q(`INSERT INTO unterricht_schueler (unterricht_id, person_id) SELECT $1, us.person_id FROM unterricht_schueler us
          JOIN klasse_schueler ks ON ks.person_id = us.person_id AND ks.klasse_id = $3 WHERE us.unterricht_id = $2 ON CONFLICT DO NOTHING`, [n.id, u.id, neu]);
        if (b.stundenplan) z.lektionen += (await q(`INSERT INTO stundenplan (unterricht_id, wochentag, lektion, raum, woche, quelle) SELECT $1, wochentag, lektion, raum, woche, 'manuell'
          FROM stundenplan WHERE unterricht_id = $2 AND (gueltig_bis IS NULL OR gueltig_bis >= $3) RETURNING id`, [n.id, u.id, plan.quelle.bis])).length;
      }
    }
    if (b.aktivieren) { await q("UPDATE schuljahr SET aktiv = false WHERE aktiv"); await q("UPDATE schuljahr SET aktiv = true WHERE id = $1", [ziel.id]); }
    await protokolliere(q, req, "schuljahr.wechsel", "schuljahr", ziel.id, { von: plan.quelle.bezeichnung }, { ...z, aktiviert: !!b.aktivieren });
    return { ok: true, ziel: ziel.bezeichnung, ...z, aktiviert: !!b.aktivieren };
  }));
}
