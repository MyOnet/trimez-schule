// Moodle-Kurssicherung (.mbz) lesen: Abschnitte, Dateien, Textseiten, Links, Aufträge und Fragen aus Tests.
//   .mbz ist ein tar.gz (neuere Moodle) oder ein ZIP (ältere). Gelesen werden nur die Inhalte, keine Personen und keine Bewertungen
//   (Kurssicherung ohne Nutzerdaten empfohlen). Fragen werden in Aufgaben von RESCOOL umgewandelt, soweit es einen passenden Typ gibt.
import zlib from "node:zlib";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { teilEntwurf } from "@schule/shared";

const MAX_ENTPACKT = 400 * 1024 * 1024;

/** tar (ustar/gnu) entpacken → Map(pfad → Buffer) */
function tarLesen(buf) {
  const out = new Map(); let i = 0, summe = 0, langerName = null;
  while (i + 512 <= buf.length) {
    const kopf = buf.subarray(i, i + 512);
    if (kopf.every((b) => b === 0)) break;
    const feld = (a, l) => kopf.subarray(a, a + l).toString("utf8").replace(/\0.*$/s, "");
    let name = feld(0, 100); const praefix = feld(345, 155);
    if (praefix) name = praefix + "/" + name;
    const groesse = parseInt(feld(124, 12).trim() || "0", 8) || 0;
    const typ = String.fromCharCode(kopf[156] || 48);
    const daten = buf.subarray(i + 512, i + 512 + groesse);
    i += 512 + Math.ceil(groesse / 512) * 512;
    if (typ === "L") { langerName = daten.toString("utf8").replace(/\0.*$/s, ""); continue; }
    if (langerName) { name = langerName; langerName = null; }
    if (typ === "0" || typ === "\0") {
      summe += groesse; if (summe > MAX_ENTPACKT) throw Object.assign(new Error("Die Kurssicherung ist entpackt zu gross."), { status: 413 });
      out.set(name.replace(/^\.\//, ""), Buffer.from(daten));
    }
  }
  return out;
}

/** .mbz → Map(pfad → Buffer) */
export async function mbzEntpacken(buf) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const zip = await JSZip.loadAsync(buf); const out = new Map(); let summe = 0;
    for (const e of Object.values(zip.files)) {
      if (e.dir) continue;
      const b = await e.async("nodebuffer"); summe += b.length;
      if (summe > MAX_ENTPACKT) throw Object.assign(new Error("Die Kurssicherung ist entpackt zu gross."), { status: 413 });
      out.set(e.name.replace(/^\.\//, ""), b);
    }
    return out;
  }
  if (buf[0] === 0x1f && buf[1] === 0x8b) return tarLesen(zlib.gunzipSync(buf, { maxOutputLength: MAX_ENTPACKT }));
  return tarLesen(buf);
}

const LISTEN = new Set(["activity", "section", "file", "question", "answer", "match", "question_category", "question_bank_entry", "question_versions", "numerical_record", "fileref"]);
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", parseTagValue: false, trimValues: true, isArray: (n) => LISTEN.has(n) });
const xml = (dateien, pfad) => { const b = dateien.get(pfad); return b ? parser.parse(b.toString("utf8")) : null; };
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const str = (x) => (x == null ? "" : typeof x === "object" ? String(x["#text"] ?? "") : String(x));

/** HTML aus Moodle → lesbarer Text (Absätze, Listen, Links bleiben erkennbar) */
export function htmlZuText(html) {
  return str(html)
    .replace(/@@PLUGINFILE@@\/[^"' )]*/g, "")
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\s*li[^>]*>/gi, "\n• ").replace(/<\/\s*(p|div|h[1-6]|li|tr|table|ul|ol)\s*>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, h, t) => `${t.replace(/<[^>]+>/g, "")} (${h})`)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
// Formeln aus Moodle ($$…$$ oder \( … \)) in die Schreibweise von RESCOOL ($…$)
const formelnText = (s) => htmlZuText(s).replace(/\$\$([^$]+)\$\$/g, "$$$1$").replace(/\\\((.+?)\\\)/g, "$$$1$");

/** Alle Elemente «question» mit qtype irgendwo im Baum */
function fragenSammeln(knoten, out = [], kategorie = "") {
  if (!knoten || typeof knoten !== "object") return out;
  if (Array.isArray(knoten)) { for (const k of knoten) fragenSammeln(k, out, kategorie); return out; }
  const kat = knoten.name && knoten.contextid !== undefined ? str(knoten.name) : kategorie;
  for (const [k, v] of Object.entries(knoten)) {
    if (k === "question") for (const f of arr(v)) if (f && f.qtype) out.push({ ...f, _kategorie: kat }); else fragenSammeln(f, out, kat);
    else if (typeof v === "object") fragenSammeln(v, out, kat);
  }
  return out;
}
const plugin = (f, typ) => f[`plugin_qtype_${typ}_question`] || {};
const antworten = (f, typ) => arr((plugin(f, typ).answers || {}).answer).map((a) => ({ text: formelnText(a.answertext), fraction: Number(str(a.fraction)) || 0, id: a["@_id"] }));

/** Moodle-Frage → Teil von RESCOOL (oder null, wenn es keinen passenden Typ gibt) */
export function frageUmwandeln(f) {
  const qt = str(f.qtype), frage = formelnText(f.questiontext), punkte = Math.max(0, Number(str(f.defaultmark)) || 1);
  const name = str(f.name).slice(0, 120);
  const k = (i) => "abcdefghijklmnop"[i] || "x" + i;
  switch (qt) {
    case "multichoice": {
      const a = antworten(f, "multichoice"); const einzel = str((plugin(f, "multichoice").multichoice || {}).single) !== "0";
      const optionen = a.map((x, i) => ({ id: k(i), text: x.text }));
      return einzel
        ? { typ: "einfach", punkte, inhalt: { frage, optionen }, loesung: { richtig: k(a.findIndex((x) => x.fraction >= 0.999)) } }
        : { typ: "mehrfach", punkte, inhalt: { frage, optionen }, loesung: { richtig: a.map((x, i) => (x.fraction > 0 ? k(i) : null)).filter(Boolean), teilpunkte: true } };
    }
    case "truefalse": {
      const a = antworten(f, "truefalse");
      const wahr = a.find((x) => /^(true|wahr|richtig)$/i.test(x.text)) || a[0];
      return { typ: "einfach", punkte, inhalt: { frage, optionen: [{ id: "a", text: "Richtig" }, { id: "b", text: "Falsch" }] }, loesung: { richtig: wahr && wahr.fraction >= 0.999 ? "a" : "b" } };
    }
    case "shortanswer": {
      const a = antworten(f, "shortanswer").filter((x) => x.fraction >= 0.999 && !x.text.includes("*"));
      return { typ: "kurz", punkte, inhalt: { frage }, loesung: { antworten: a.map((x) => x.text), gross_klein: str((plugin(f, "shortanswer").shortanswer || {}).usecase) === "1" } };
    }
    case "numerical": {
      const p = plugin(f, "numerical");
      const rec = arr((p.numerical_records || {}).numerical_record);
      const a = antworten(f, "numerical").find((x) => x.fraction >= 0.999);
      const tol = rec.find((r) => !a || str(r.answer) === a.id) || rec[0];
      return { typ: "zahl", punkte, inhalt: { frage, einheit: "" }, loesung: { wert: a ? a.text : "", toleranz: tol ? str(tol.tolerance) : 0 } };
    }
    case "match": {
      const m = arr(((plugin(f, "match").matches) || {}).match).map((x, i) => ({ id: k(i), links: formelnText(x.questiontext), rechts: formelnText(x.answertext) })).filter((x) => x.links && x.rechts);
      return { typ: "zuordnung", punkte, inhalt: { frage, paare: m }, loesung: {} };
    }
    case "essay": return { typ: "freitext", punkte, inhalt: { frage, zeilen: 10 }, loesung: { erwartung: formelnText((plugin(f, "essay").essay || {}).graderinfo) } };
    case "description": return { typ: "abschnitt", punkte: 0, inhalt: { titel: name, text: frage }, loesung: {} };
  }
  return null;
}

/** Inhalt einer Kurssicherung → Abschnitte mit Aktivitäten, Fragen, Hinweise */
export function kursLesen(dateien) {
  const mb = xml(dateien, "moodle_backup.xml");
  if (!mb || !mb.moodle_backup) throw Object.assign(new Error("Das ist keine Moodle-Kurssicherung (moodle_backup.xml fehlt)."), { status: 400 });
  const info = mb.moodle_backup.information || {};
  const inhalt = info.contents || {};
  const kurs = str(info.original_course_fullname) || str(info.original_course_shortname) || "Moodle-Kurs";
  const hinweise = [];
  // Dateien (Inhalt liegt unter files/<2 Zeichen>/<contenthash>)
  const filesXml = xml(dateien, "files.xml");
  const dateiInfo = new Map(arr(filesXml && filesXml.files && filesXml.files.file).map((f) => [String(f["@_id"]), f]));
  const dateiHolen = (fid) => {
    const f = dateiInfo.get(String(fid)); if (!f) return null;
    const name = str(f.filename); if (!name || name === ".") return null;
    const hash = str(f.contenthash); const buf = dateien.get(`files/${hash.slice(0, 2)}/${hash}`);
    return buf ? { name, buf, mime: str(f.mimetype), bereich: `${str(f.component)}/${str(f.filearea)}` } : null;
  };
  const abschnitte = arr((inhalt.sections || {}).section).map((s) => {
    const sx = xml(dateien, `${str(s.directory)}/section.xml`);
    const sec = (sx && arr(sx.section)[0]) || {};
    return { id: str(s.sectionid), nr: Number(str(sec.number)) || 0, titel: str(s.title) || str(sec.name) || (Number(str(sec.number)) ? `Abschnitt ${str(sec.number)}` : "Allgemein"), text: htmlZuText(sec.summary), aktivitaeten: [] };
  });
  const nachId = new Map(abschnitte.map((a) => [a.id, a]));
  let uebersprungen = 0;
  for (const a of arr((inhalt.activities || {}).activity)) {
    const typ = str(a.modulename), dir = str(a.directory), titel = str(a.title).slice(0, 160) || typ;
    const x = xml(dateien, `${dir}/${typ}.xml`); const akt = (x && arr(x.activity)[0] && arr(x.activity)[0][typ]) || {};
    const refs = xml(dateien, `${dir}/inforef.xml`);
    const fids = arr(refs && refs.inforef && refs.inforef.fileref).flatMap((r) => arr(r.file)).map((f) => str(f.id));
    const dateienDerAkt = fids.map(dateiHolen).filter((f) => f && /\/(content)$/.test(f.bereich));
    const beschr = htmlZuText(akt.intro).slice(0, 2000);
    let eintrag = null;
    if (typ === "resource" || typ === "folder") eintrag = { art: "dateien", titel, beschreibung: beschr, dateien: dateienDerAkt };
    else if (typ === "url") eintrag = { art: "link", titel, beschreibung: beschr, url: str(akt.externalurl) };
    else if (typ === "page") eintrag = { art: "text", titel, beschreibung: beschr, text: htmlZuText(akt.content) };
    else if (typ === "label") { const t = htmlZuText(akt.intro); if (t) eintrag = { art: "text", titel: t.split("\n")[0].slice(0, 80) || "Hinweis", beschreibung: "", text: t }; }
    else if (typ === "assign") eintrag = { art: "text", titel, beschreibung: "Auftrag aus Moodle", text: beschr };
    else if (typ === "quiz") eintrag = { art: "test", titel, beschreibung: beschr };
    else uebersprungen++;
    if (!eintrag) continue;
    const ab = nachId.get(str(a.sectionid)) || abschnitte[0];
    if (ab) ab.aktivitaeten.push({ typ, ...eintrag });
  }
  if (uebersprungen) hinweise.push(`${uebersprungen} Aktivitäten ohne Entsprechung in RESCOOL (z. B. Forum, Glossar, H5P) wurden übersprungen.`);
  // Fragen
  const qx = xml(dateien, "questions.xml");
  const roh = fragenSammeln(qx);
  const fragen = []; let unbekannt = 0, unvollstaendig = 0;
  for (const f of roh) {
    if (str(f.parent) && str(f.parent) !== "0") continue; // Unterfragen (z. B. von «cloze») nicht einzeln
    const t = frageUmwandeln(f);
    if (!t) { unbekannt++; continue; }
    const { teil, fehler } = teilEntwurf(t);
    if (fehler) { unvollstaendig++; continue; }
    fragen.push({ name: str(f.name).slice(0, 120), kategorie: f._kategorie, teil });
  }
  if (unbekannt) hinweise.push(`${unbekannt} Fragen haben einen Typ, den RESCOOL nicht kennt (z. B. Lückentext «cloze», Drag-and-drop). Diese bitte von Hand übernehmen.`);
  if (unvollstaendig) hinweise.push(`${unvollstaendig} Fragen sind unvollständig (z. B. ohne richtige Antwort) und wurden übersprungen.`);
  return { kurs, abschnitte: abschnitte.filter((a) => a.aktivitaeten.length || a.text).sort((a, b) => a.nr - b.nr), fragen, hinweise };
}
