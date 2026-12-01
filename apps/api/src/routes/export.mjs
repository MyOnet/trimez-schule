// Export für die Schulverwaltung (schulNetz, Evento und andere): Zeugnisnoten und Absenzen pro Klasse und Semester.
// Formate: Excel oder CSV (Semikolon, UTF-8 mit BOM, wie es Excel in der Schweiz erwartet), «lang» (eine Zeile pro Note)
// oder «breit» (eine Zeile pro Person, ein Fach pro Spalte). Oder: die Import-Vorlage der Schulverwaltung hochladen;
// RESCOOL erkennt die Spalten (Name, Vorname, Nummer, Fach, Note, Absenzen …) und füllt sie aus.
import ExcelJS from "exceljs";
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, fmtNote } from "@schule/shared";
import { id, optId, dateiLesen } from "../hilfen.mjs";
import { zeugnisDaten } from "./zeugnisse.mjs";

const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
// Spaltentitel, die RESCOOL in einer Vorlage erkennt (verglichen ohne Gross/Klein, Leerzeichen und Akzente)
const SPALTEN = {
  nummer: ["id", "nr", "nummer", "personennr", "personennummer", "schuelernr", "schuelernummer", "schuelerid", "personid", "externeid", "evento", "eventonr", "matrikelnr", "matrikelnummer"],
  nachname: ["name", "nachname", "familienname"],
  vorname: ["vorname"],
  klasse: ["klasse", "klassenbezeichnung"],
  geburtsdatum: ["geburtsdatum", "geboren", "gebdatum"],
  fach: ["fach", "fachkuerzel", "fachbezeichnung", "kurs", "anlass"],
  note: ["note", "zeugnisnote", "semesternote", "bewertung"],
  entschuldigt: ["entschuldigt", "absenzenentschuldigt", "entschuldigteabsenzen", "entschuldigtelektionen"],
  unentschuldigt: ["unentschuldigt", "absenzenunentschuldigt", "unentschuldigteabsenzen", "unentschuldigtelektionen"],
  offen: ["offen", "offeneabsenzen", "pendent"],
  verspaetungen: ["verspaetungen", "verspaetet", "verspatungen"],
};
export function spalteErkennen(titel) {
  const t = norm(titel);
  if (!t) return null;
  for (const [k, liste] of Object.entries(SPALTEN)) if (liste.includes(t)) return k;
  return null;
}
const noteText = (n) => (n == null ? "" : fmtNote(n));

async function daten(q, ctx, kid, sem) {
  pruefe(ctx, "zeugnis.erstellen", { klasseId: kid });
  const d = await zeugnisDaten(q, kid, sem);
  const ext = await q("SELECT id, extern_id FROM person WHERE id = ANY($1)", [d.zeilen.map((z) => z.id)]);
  for (const z of d.zeilen) z.nummer = ext.find((e) => e.id === z.id)?.extern_id || "";
  return d;
}

/** Tabellen (Kopf + Zeilen) für die Formate */
export function tabelle(d, art, layout) {
  const gd = (z) => (z.geburtsdatum ? new Date(z.geburtsdatum).toLocaleDateString("de-CH") : "");
  if (art === "absenzen") {
    return [["Nummer", "Nachname", "Vorname", "Klasse", "Semester", "Entschuldigt", "Unentschuldigt", "Offen", "Verspätungen"],
      ...d.zeilen.map((z) => [z.nummer, z.nachname, z.vorname, d.klasse.name, `${d.klasse.schuljahr} S${d.semester.nr}`, z.absenzen.entschuldigt, z.absenzen.unentschuldigt, z.absenzen.offen, z.absenzen.verspaetungen])];
  }
  if (layout === "breit") {
    return [["Nummer", "Nachname", "Vorname", "Klasse", "Geburtsdatum", ...d.faecher.map((f) => f.kuerzel || f.name)],
      ...d.zeilen.map((z) => [z.nummer, z.nachname, z.vorname, d.klasse.name, gd(z), ...d.faecher.map((f) => noteText(z.noten.find((n) => n.fach_id === f.id)?.note))])];
  }
  const kopf = ["Nummer", "Nachname", "Vorname", "Klasse", "Fach", "Fachkürzel", "Note", "Semester"];
  return [kopf, ...d.zeilen.flatMap((z) => z.noten.map((n) => [z.nummer, z.nachname, z.vorname, d.klasse.name, n.fach, n.kuerzel || "", noteText(n.note), `${d.klasse.schuljahr} S${d.semester.nr}`]))];
}

export function csv(zeilen) {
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

/** Vorlage ausfüllen: erste Tabelle, Kopfzeile in den ersten 10 Zeilen suchen, Personen über Nummer oder Name finden */
export async function vorlageFuellen(buf, d, art) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch { fehler(400, "Die Vorlage liess sich nicht lesen. Bitte eine Excel-Datei (.xlsx) hochladen."); }
  const ws = wb.worksheets[0];
  if (!ws) fehler(400, "Die Vorlage hat keine Tabelle.");
  let kopfZeile = 0, karte = {};
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const k = {}; ws.getRow(r).eachCell((c, i) => { const s = spalteErkennen(c.text); if (s && !k[s]) k[s] = i; });
    const faecher = {}; ws.getRow(r).eachCell((c, i) => { const f = d.faecher.find((x) => norm(x.kuerzel) === norm(c.text) || norm(x.name) === norm(c.text)); if (f) faecher[f.id] = i; });
    if ((k.nachname || k.nummer) && (Object.keys(k).length + Object.keys(faecher).length) >= 2) { kopfZeile = r; karte = { ...k, faecher }; break; }
  }
  if (!kopfZeile) fehler(400, "In der Vorlage fehlt eine Kopfzeile mit «Name» oder «Nummer». Erkannt werden z. B. Nummer, Name, Vorname, Klasse, Fach, Note, Entschuldigt, Unentschuldigt.");
  const breit = Object.keys(karte.faecher).length > 0 && !karte.note;
  if (art === "noten" && !breit && !karte.note) fehler(400, "Die Vorlage hat weder eine Spalte «Note» noch Spalten mit Fächern.");
  if (art === "absenzen" && !karte.entschuldigt && !karte.unentschuldigt) fehler(400, "Die Vorlage hat keine Spalte «Entschuldigt» oder «Unentschuldigt».");
  const finde = (row) => {
    const nr = karte.nummer ? String(row.getCell(karte.nummer).text).trim() : "";
    if (nr) { const z = d.zeilen.find((x) => x.nummer && x.nummer === nr); if (z) return z; }
    const nn = karte.nachname ? norm(row.getCell(karte.nachname).text) : "", vn = karte.vorname ? norm(row.getCell(karte.vorname).text) : "";
    if (!nn) return null;
    const treffer = d.zeilen.filter((x) => norm(x.nachname) === nn && (!vn || norm(x.vorname) === vn));
    return treffer.length === 1 ? treffer[0] : null;
  };
  const fach = (row) => { if (!karte.fach) return null; const t = norm(row.getCell(karte.fach).text); return d.faecher.find((f) => norm(f.kuerzel) === t || norm(f.name) === t) || null; };
  const setzen = (row, spalte, wert) => { if (spalte) row.getCell(spalte).value = wert; };
  let gefuellt = 0; const gefunden = new Set(); const unbekannt = [];
  const leer = ws.rowCount <= kopfZeile;
  const fuellen = (row, z) => {
    gefunden.add(z.id);
    if (art === "absenzen") { setzen(row, karte.entschuldigt, z.absenzen.entschuldigt); setzen(row, karte.unentschuldigt, z.absenzen.unentschuldigt); setzen(row, karte.offen, z.absenzen.offen); setzen(row, karte.verspaetungen, z.absenzen.verspaetungen); gefuellt++; return; }
    if (breit) { for (const [fid, sp] of Object.entries(karte.faecher)) { const n = z.noten.find((x) => x.fach_id === fid); if (n && n.note != null) { row.getCell(sp).value = Number(n.note); gefuellt++; } } return; }
    const f = fach(row); const n = f && z.noten.find((x) => x.fach_id === f.id);
    if (n && n.note != null) { row.getCell(karte.note).value = Number(n.note); gefuellt++; }
  };
  if (leer) {
    // Leere Vorlage: Zeilen anhängen
    const zeilen = art === "noten" && !breit ? d.zeilen.flatMap((z) => z.noten.map((n) => ({ z, n }))) : d.zeilen.map((z) => ({ z }));
    for (const { z, n } of zeilen) {
      const row = ws.addRow([]);
      setzen(row, karte.nummer, z.nummer); setzen(row, karte.nachname, z.nachname); setzen(row, karte.vorname, z.vorname); setzen(row, karte.klasse, d.klasse.name);
      if (n) { setzen(row, karte.fach, n.kuerzel || n.fach); if (n.note != null) { row.getCell(karte.note).value = Number(n.note); gefuellt++; } gefunden.add(z.id); }
      else fuellen(row, z);
    }
  } else {
    for (let r = kopfZeile + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      if (!row.hasValues) continue;
      const z = finde(row);
      if (!z) { const t = [karte.nachname && row.getCell(karte.nachname).text, karte.vorname && row.getCell(karte.vorname).text].filter(Boolean).join(" ") || `Zeile ${r}`; unbekannt.push(t); continue; }
      fuellen(row, z);
    }
  }
  const fehlen = d.zeilen.filter((z) => !gefunden.has(z.id)).map((z) => `${z.vorname} ${z.nachname}`);
  return { buf: Buffer.from(await wb.xlsx.writeBuffer()), bericht: { gefuellt, unbekannt: [...new Set(unbekannt)].slice(0, 50), fehlen, spalten: Object.keys(karte).filter((k) => k !== "faecher"), faecher: Object.keys(karte.faecher).length } };
}

export default async function (app) {
  app.get("/api/export/optionen", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx;
    const klassen = (await q(`SELECT k.id, k.name, k.schuljahr_id FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id WHERE j.aktiv ORDER BY k.name`))
      .filter((k) => darf(ctx, "zeugnis.erstellen", { klasseId: k.id }));
    if (!klassen.length) fehler(403, "Keine Berechtigung.");
    const semester = await q("SELECT s.id, s.nr, j.bezeichnung, s.von::text, s.bis::text FROM semester s JOIN schuljahr j ON j.id = s.schuljahr_id WHERE j.aktiv ORDER BY s.nr");
    const heute = new Date().toISOString().slice(0, 10);
    return { klassen, semester, aktuell: (semester.find((s) => s.von <= heute && s.bis >= heute) || semester.at(-1))?.id || null };
  }));

  // ?art=noten|absenzen &format=xlsx|csv &layout=lang|breit &semester=
  app.get("/api/export/klassen/:kid", geschuetzt(async (req, res, q) => {
    const kid = id(req.params.kid);
    const art = req.query.art === "absenzen" ? "absenzen" : "noten";
    const format = req.query.format === "csv" ? "csv" : "xlsx";
    const d = await daten(q, req.ctx, kid, optId(req.query.semester));
    const t = tabelle(d, art, req.query.layout === "breit" ? "breit" : "lang");
    const name = `${art === "noten" ? "Zeugnisnoten" : "Absenzen"}_${d.klasse.name}_${d.klasse.schuljahr.replace(/\//g, "-")}_S${d.semester.nr}`.replace(/[^\w.-]+/g, "_");
    await protokolliere(q, req, "export.schulverwaltung", "klasse", kid, null, { art, format });
    if (format === "csv") { res.header("content-type", "text/csv; charset=utf-8").header("content-disposition", `attachment; filename="${name}.csv"`); return csv(t); }
    res.header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").header("content-disposition", `attachment; filename="${name}.xlsx"`);
    return xlsx(t, art === "noten" ? "Noten" : "Absenzen");
  }));

  // Vorlage der Schulverwaltung ausfüllen (multipart: datei, art, semester)
  app.post("/api/export/klassen/:kid/vorlage", geschuetzt(async (req, res, q) => {
    const kid = id(req.params.kid);
    const { felder, datei } = await dateiLesen(req);
    const buf = datei.buf, art = felder.art === "absenzen" ? "absenzen" : "noten", sem = optId(felder.semester), nurBericht = felder.bericht === "1";
    const d = await daten(q, req.ctx, kid, sem);
    const { buf: aus, bericht } = await vorlageFuellen(buf, d, art);
    await protokolliere(q, req, "export.vorlage", "klasse", kid, null, { art, gefuellt: bericht.gefuellt });
    if (nurBericht) return bericht;
    res.header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("content-disposition", `attachment; filename="${(art === "noten" ? "Noten" : "Absenzen")}_${d.klasse.name}_ausgefuellt.xlsx"`.replace(/[^\w".;= -]+/g, "_"))
      .header("x-bericht", encodeURIComponent(JSON.stringify(bericht)));
    return aus;
  }));
}
