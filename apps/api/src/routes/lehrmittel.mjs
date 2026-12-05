// Lehrmittel einbinden:
//   Moodle: Kurssicherung (.mbz) hochladen → Vorschau → Ordner pro Abschnitt mit Dateien, Textseiten und Links im eigenen Material,
//           Fragen aus Tests in die eigene Aufgabenbank. Auf Wunsch gleich für eine Klasse freigeben.
//   OneDrive: eigene Dateien durchsuchen und als Material übernehmen (Kopie, später mit «Aktualisieren») oder als Link.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, suchText } from "@schule/shared";
import { id, optId, text } from "../hilfen.mjs";
import { mbzEntpacken, kursLesen } from "../moodle.mjs";
import { dateiAblegen } from "./material.mjs";
import { graphVerbunden, graphHolen } from "./onenote.mjs";
import { dateiart, sauberName, MAX_GROESSE } from "../material/dateien.mjs";

const GRAPH = "https://graph.microsoft.com/v1.0";
const MAX_MBZ = 300 * 1024 * 1024;

async function ordnerAnlegen(q, ctx, name, eltern = null) {
  const [o] = await q("INSERT INTO ordner (besitzer_id, eltern_id, name) VALUES ($1,$2,$3) RETURNING id", [ctx.personId, eltern, String(name).trim().slice(0, 80) || "Ordner"]);
  return o.id;
}
async function materialAnlegen(q, req, { ordner, fach, typ, titel, beschreibung = "", url = null, inhalt = null, herkunft, datei = null }) {
  const [m] = await q(`INSERT INTO material (besitzer_id, ordner_id, fach_id, typ, titel, beschreibung, url, inhalt, herkunft, quelle) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [req.ctx.personId, ordner, fach, typ, String(titel).trim().slice(0, 160) || "Ohne Titel", String(beschreibung).slice(0, 2000), url, inhalt, herkunft, herkunft.quelle === "moodle" ? "Moodle" : "OneDrive"]);
  if (datei) await dateiAblegen(q, req, m.id, 1, datei);
  return m.id;
}
async function freigeben(q, req, uid, ids) {
  pruefe(req.ctx, "material.freigeben", { besitzerId: req.ctx.personId, unterrichtId: uid });
  for (const mid of ids) await q("INSERT INTO freigabe (material_id, unterricht_id, erstellt_von) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [mid, uid, req.ctx.personId]);
}

/* ---------- OneDrive: Beispieldaten für Tests (ONENOTE_TEST=1) ---------- */
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
function testOneDrive(url) {
  const J = (v) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
  if (url.includes("/root/children") || url.includes("/items/root/children")) return J({ value: [{ id: "d1", name: "Unterricht", folder: { childCount: 1 } }, { id: "f1", name: "Arbeitsblatt Zellen.pdf", file: { mimeType: "application/pdf" }, size: PDF.length, webUrl: "https://onedrive.test/f1", lastModifiedDateTime: "2026-11-01T10:00:00Z" }] });
  if (url.includes("/items/d1/children")) return J({ value: [{ id: "f2", name: "Lösungen.pdf", file: { mimeType: "application/pdf" }, size: PDF.length, webUrl: "https://onedrive.test/f2" }] });
  if (/\/items\/f\d\/content/.test(url)) return new Response(PDF, { status: 200, headers: { "content-type": "application/pdf" } });
  if (/\/items\/f\d(\?|$)/.test(url)) { const fid = /items\/(f\d)/.exec(url)[1]; return J({ id: fid, name: fid === "f1" ? "Arbeitsblatt Zellen.pdf" : "Lösungen.pdf", file: { mimeType: "application/pdf" }, size: PDF.length, webUrl: "https://onedrive.test/" + fid, eTag: "e2" }); }
  return new Response("{}", { status: 404 });
}
const graph = (req, url) => graphHolen(req, url, testOneDrive);
async function graphJson(req, url) {
  const r = await graph(req, url);
  if (r.status === 401 || r.status === 403) fehler(401, "Kein Zugriff auf OneDrive. Bitte neu verbinden.", "onedrive");
  if (r.status === 404) fehler(404, "Diese Datei gibt es in OneDrive nicht mehr.");
  if (!r.ok) fehler(502, "OneDrive antwortet gerade nicht. Bitte später nochmals versuchen.");
  return r.json();
}
const itemId = (x) => (/^[A-Za-z0-9!._-]{1,200}$/.test(String(x || "")) ? String(x) : fehler(400, "Ungültige Datei."));
async function oneDriveDatei(req, iid) {
  const meta = await graphJson(req, `${GRAPH}/me/drive/items/${encodeURIComponent(iid)}?$select=id,name,size,file,webUrl,eTag`);
  if (!meta.file) fehler(400, `«${meta.name}» ist ein Ordner.`);
  if (meta.size > MAX_GROESSE) fehler(413, `«${meta.name}» ist grösser als 50 MB.`);
  const name = sauberName(meta.name);
  if (!dateiart(name)) fehler(415, `«${meta.name}»: Diese Dateiart ist als Material nicht erlaubt.`);
  const r = await graph(req, `${GRAPH}/me/drive/items/${encodeURIComponent(iid)}/content`);
  if (!r.ok) fehler(502, `«${meta.name}» konnte nicht geladen werden.`);
  return { meta, datei: { name, buf: Buffer.from(await r.arrayBuffer()) } };
}

export default async function (app) {
  /* ========== Moodle ========== */
  app.post("/api/lehrmittel/moodle", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "material.erstellen");
    if (!req.isMultipart || !req.isMultipart()) fehler(400, "Bitte die Kurssicherung (.mbz) wählen.");
    const felder = {}; let buf = null, name = "";
    for await (const part of req.parts({ limits: { fileSize: MAX_MBZ, files: 1 } })) {
      if (part.type !== "file") { felder[part.fieldname] = part.value; continue; }
      buf = await part.toBuffer(); name = part.filename;
      if (part.file.truncated) fehler(413, "Die Kurssicherung ist grösser als 300 MB. Bitte ohne Nutzerdaten und ohne grosse Videos sichern.");
    }
    if (!buf) fehler(400, "Bitte die Kurssicherung (.mbz) wählen.");
    let kurs;
    try { kurs = kursLesen(await mbzEntpacken(buf)); }
    catch (e) { fehler(e.status || 400, e.status ? e.message : "Diese Datei lässt sich nicht als Moodle-Kurssicherung lesen. In Moodle: Kurs › Sicherung, Format .mbz."); }
    const zahlen = { abschnitte: kurs.abschnitte.length, dateien: 0, texte: 0, links: 0, fragen: kurs.fragen.length, tests: 0 };
    for (const a of kurs.abschnitte) for (const x of a.aktivitaeten) {
      if (x.art === "dateien") zahlen.dateien += x.dateien.filter((d) => dateiart(sauberName(d.name))).length;
      if (x.art === "text") zahlen.texte++; if (x.art === "link") zahlen.links++; if (x.art === "test") zahlen.tests++;
    }
    const vorschau = { kurs: kurs.kurs, datei: name, zahlen, hinweise: kurs.hinweise,
      abschnitte: kurs.abschnitte.map((a) => ({ titel: a.titel, aktivitaeten: a.aktivitaeten.map((x) => ({ art: x.art, titel: x.titel, dateien: x.dateien ? x.dateien.length : undefined })) })),
      fragen: kurs.fragen.slice(0, 20).map((f) => ({ name: f.name, typ: f.teil.typ })) };
    if (felder.vorschau === "1") return { vorschau: true, ...vorschau };

    const fach = optId(felder.fach_id || null);
    const uid = felder.unterricht_id ? id(felder.unterricht_id) : null;
    const wurzel = await ordnerAnlegen(q, req.ctx, `Moodle: ${kurs.kurs}`);
    const herkunft = { quelle: "moodle", kurs: kurs.kurs.slice(0, 160), datei: String(name).slice(0, 160), am: new Date().toISOString() };
    const neu = []; let nichtErlaubt = 0;
    for (const a of kurs.abschnitte) {
      const o = await ordnerAnlegen(q, req.ctx, a.titel, wurzel);
      if (a.text && a.text.length > 30) neu.push(await materialAnlegen(q, req, { ordner: o, fach, typ: "text", titel: a.titel, inhalt: a.text.slice(0, 100000), herkunft }));
      for (const x of a.aktivitaeten) {
        if (x.art === "link" && /^https?:\/\//.test(x.url)) neu.push(await materialAnlegen(q, req, { ordner: o, fach, typ: "link", titel: x.titel, beschreibung: x.beschreibung, url: x.url.slice(0, 2000), herkunft }));
        else if (x.art === "text" && (x.text || x.beschreibung)) neu.push(await materialAnlegen(q, req, { ordner: o, fach, typ: "text", titel: x.titel, beschreibung: x.beschreibung, inhalt: (x.text || x.beschreibung).slice(0, 100000), herkunft }));
        else if (x.art === "dateien") for (const d of x.dateien) {
          const dn = sauberName(d.name);
          if (!dateiart(dn) || d.buf.length > MAX_GROESSE) { nichtErlaubt++; continue; }
          try {
            await q("SAVEPOINT md");
            neu.push(await materialAnlegen(q, req, { ordner: o, fach, typ: "datei", titel: x.dateien.length > 1 ? dn.replace(/\.[^.]+$/, "") : x.titel, beschreibung: x.beschreibung, herkunft, datei: { name: dn, buf: d.buf } }));
            await q("RELEASE SAVEPOINT md");
          } catch (e) { await q("ROLLBACK TO SAVEPOINT md"); nichtErlaubt++; }
        }
      }
    }
    // Fragen in die Aufgabenbank
    const sw = ["moodle", kurs.kurs.toLowerCase().slice(0, 40)];
    for (const f of kurs.fragen) await q("INSERT INTO aufgabe (besitzer_id, fach_id, typ, inhalt, loesung, punkte, schlagworte, geteilt, such_text) VALUES ($1,$2,$3,$4,$5,$6,$7,'privat',$8)",
      [req.ctx.personId, fach, f.teil.typ, f.teil.inhalt, f.teil.loesung, f.teil.punkte, [...new Set([...sw, f.kategorie ? f.kategorie.toLowerCase().slice(0, 40) : null].filter(Boolean))], suchText(f.teil)]);
    if (uid && felder.freigeben === "1") await freigeben(q, req, uid, neu);
    await protokolliere(q, req, "lehrmittel.moodle", "ordner", wurzel, null, { kurs: kurs.kurs, material: neu.length, fragen: kurs.fragen.length });
    if (nichtErlaubt) vorschau.hinweise.push(`${nichtErlaubt} Dateien haben eine Dateiart, die als Material nicht erlaubt ist, oder sind zu gross.`);
    return { vorschau: false, ...vorschau, ordner_id: wurzel, material: neu.length, aufgaben: kurs.fragen.length, freigegeben: !!(uid && felder.freigeben === "1") };
  }));

  /* ========== OneDrive ========== */
  app.get("/api/onedrive/status", geschuetzt(async (req, res, q) => {
    const [s] = await q("SELECT ms_tenant FROM schule");
    return { verbunden: graphVerbunden(req, true), moeglich: process.env.ONENOTE_TEST === "1" || !!(s && s.ms_tenant && process.env.MS_CLIENT_ID) };
  }));
  app.get("/api/onedrive/ordner", geschuetzt(async (req) => {
    pruefe(req.ctx, "material.erstellen");
    if (!graphVerbunden(req, true)) fehler(401, "Bitte zuerst mit OneDrive verbinden.", "onedrive");
    const oid = req.query.id ? itemId(req.query.id) : "root";
    const pfad = oid === "root" ? "/me/drive/root/children" : `/me/drive/items/${encodeURIComponent(oid)}/children`;
    const d = await graphJson(req, `${GRAPH}${pfad}?$select=id,name,size,folder,file,webUrl,lastModifiedDateTime&$top=200&$orderby=name`);
    return { eintraege: (d.value || []).map((x) => ({ id: x.id, name: x.name, ordner: !!x.folder, anzahl: x.folder ? x.folder.childCount : undefined, groesse: x.size, geaendert: x.lastModifiedDateTime,
      erlaubt: !x.folder && !!dateiart(sauberName(x.name)) && x.size <= MAX_GROESSE })).sort((a, b) => (a.ordner === b.ordner ? a.name.localeCompare(b.name, "de") : a.ordner ? -1 : 1)) };
  }));
  // Übernehmen: art «kopie» (Datei in RESCOOL, unabhängig von OneDrive) oder «link» (Verweis; Schüler/innen brauchen Zugriff in OneDrive)
  app.post("/api/onedrive/uebernehmen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "material.erstellen");
    if (!graphVerbunden(req, true)) fehler(401, "Bitte zuerst mit OneDrive verbinden.", "onedrive");
    const b = req.body || {};
    const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 30).map(itemId);
    if (!ids.length) fehler(400, "Bitte mindestens eine Datei wählen.");
    const art = b.art === "link" ? "link" : "kopie";
    const fach = optId(b.fach_id || null), ordner = optId(b.ordner_id || null);
    if (ordner) { const [o] = await q("SELECT 1 FROM ordner WHERE id = $1 AND besitzer_id = $2", [ordner, req.ctx.personId]); if (!o) fehler(404, "Ordner nicht gefunden."); }
    const neu = [];
    for (const iid of ids) {
      if (art === "link") {
        const meta = await graphJson(req, `${GRAPH}/me/drive/items/${encodeURIComponent(iid)}?$select=id,name,webUrl`);
        neu.push(await materialAnlegen(q, req, { ordner, fach, typ: "link", titel: meta.name.replace(/\.[^.]+$/, ""), url: meta.webUrl, herkunft: { quelle: "onedrive", item: iid, art } }));
      } else {
        const { meta, datei } = await oneDriveDatei(req, iid);
        neu.push(await materialAnlegen(q, req, { ordner, fach, typ: "datei", titel: datei.name.replace(/\.[^.]+$/, ""), herkunft: { quelle: "onedrive", item: iid, art, etag: meta.eTag || null, web: meta.webUrl || null }, datei }));
      }
    }
    if (b.unterricht_id) await freigeben(q, req, id(b.unterricht_id), neu);
    await protokolliere(q, req, "lehrmittel.onedrive", "material", neu[0], null, { anzahl: neu.length, art });
    return { ok: true, anzahl: neu.length, ids: neu };
  }));
  // Kopie aus OneDrive auf den neuesten Stand bringen (neue Version, alte bleibt in der Versionsliste)
  app.post("/api/onedrive/aktualisieren/:mid", geschuetzt(async (req, res, q) => {
    const [m] = await q("SELECT id, herkunft FROM material WHERE id = $1 AND besitzer_id = $2 AND geloescht_am IS NULL", [id(req.params.mid), req.ctx.personId]);
    if (!m || !m.herkunft || m.herkunft.quelle !== "onedrive" || m.herkunft.art !== "kopie") fehler(404, "Dieses Material stammt nicht aus OneDrive.");
    if (!graphVerbunden(req, true)) fehler(401, "Bitte zuerst mit OneDrive verbinden.", "onedrive");
    const { meta, datei } = await oneDriveDatei(req, m.herkunft.item);
    if (meta.eTag && meta.eTag === m.herkunft.etag) return { ok: true, neu: false };
    const [{ nr }] = await q("SELECT coalesce(max(nr), 0) + 1 AS nr FROM material_version WHERE material_id = $1", [m.id]);
    await dateiAblegen(q, req, m.id, nr, datei);
    await q("UPDATE material SET herkunft = herkunft || $1::jsonb WHERE id = $2", [{ etag: meta.eTag || null, aktualisiert: new Date().toISOString() }, m.id]);
    await protokolliere(q, req, "material.version", "material", m.id, null, { quelle: "onedrive" });
    return { ok: true, neu: true };
  }));
}
