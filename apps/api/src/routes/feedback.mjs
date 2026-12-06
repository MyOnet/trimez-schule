// Unterrichtsfeedback: kurze, anonyme Umfrage der Lehrperson in ihrem Unterricht.
//   Antworten werden ohne Person gespeichert (nur der Tag), wer schon geantwortet hat, steht getrennt.
//   Ergebnisse sieht nur die Lehrperson des Unterrichts, und erst ab fünf Antworten (sonst wären Einzelne erkennbar).
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, mischen } from "@schule/shared";
import { id, text, datum, heute, unterrichtLaden, schuelerVon, mitteilen } from "../hilfen.mjs";

export const MIN_ANTWORTEN = 5;
export const STANDARD_FRAGEN = [
  { id: "f1", art: "skala", text: "Ich weiss, was in diesem Fach von mir erwartet wird." },
  { id: "f2", art: "skala", text: "Das Tempo im Unterricht passt für mich." },
  { id: "f3", art: "skala", text: "Ich traue mich, im Unterricht Fragen zu stellen." },
  { id: "f4", art: "text", text: "Was soll so bleiben, was soll sich ändern?" },
];
export const SKALA = ["trifft nicht zu", "trifft eher nicht zu", "trifft eher zu", "trifft zu"];

function fragenLesen(f) {
  const liste = (Array.isArray(f) && f.length ? f : STANDARD_FRAGEN).slice(0, 8).map((x, i) => ({
    id: "f" + (i + 1), art: x.art === "text" ? "text" : "skala", text: String(x.text || "").trim().slice(0, 200) }));
  if (liste.some((x) => !x.text)) fehler(400, "Jede Frage braucht einen Text.", "fragen");
  return liste;
}

export default async function (app) {
  // Lehrperson: Umfragen eines Unterrichts
  app.get("/api/unterricht/:uid/umfragen", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    pruefe(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const liste = await q(`SELECT u.id, u.titel, u.offen_bis::text, u.erstellt_am, (SELECT count(*)::int FROM umfrage_teilnahme t WHERE t.umfrage_id = u.id) AS antworten
      FROM umfrage u WHERE u.unterricht_id = $1 ORDER BY u.erstellt_am DESC`, [u.id]);
    return { umfragen: liste, schueler: (await schuelerVon(q, u)).length, standard: STANDARD_FRAGEN, minimum: MIN_ANTWORTEN };
  }));

  app.post("/api/unterricht/:uid/umfragen", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    pruefe(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const b = req.body || {};
    const bis = b.offen_bis ? datum(b.offen_bis, "offen_bis") : new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    if (bis < heute()) fehler(400, "Das Ende liegt in der Vergangenheit.", "offen_bis");
    const [x] = await q("INSERT INTO umfrage (unterricht_id, erstellt_von, titel, fragen, offen_bis) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [u.id, req.ctx.personId, text(b.titel, 160).trim() || `Rückmeldung ${u.fach}`, JSON.stringify(fragenLesen(b.fragen)), bis]);
    await mitteilen(q, (await schuelerVon(q, u)).map((s) => s.id), { art: "umfrage", titel: `Rückmeldung zum Unterricht ${u.fach}`, text: "Anonym, dauert zwei Minuten.", link: "/feedback" });
    await protokolliere(q, req, "umfrage.erstellt", "umfrage", x.id);
    return { id: x.id };
  }));

  app.get("/api/umfragen/:id/ergebnis", geschuetzt(async (req, res, q) => {
    const [u] = await q("SELECT * FROM umfrage WHERE id = $1", [id(req.params.id)]);
    if (!u || !darf(req.ctx, "auftrag.verwalten", { unterrichtId: u.unterricht_id })) fehler(404, "Umfrage nicht gefunden.");
    const antworten = await q("SELECT antworten FROM umfrage_antwort WHERE umfrage_id = $1", [u.id]);
    const n = antworten.length;
    if (n < MIN_ANTWORTEN) return { id: u.id, titel: u.titel, offen_bis: u.offen_bis, antworten: n, minimum: MIN_ANTWORTEN, fragen: u.fragen.map((f) => ({ ...f })), zuWenig: true };
    const fragen = u.fragen.map((f) => {
      const werte = antworten.map((a) => a.antworten[f.id]).filter((w) => w !== undefined && w !== null && w !== "");
      if (f.art === "skala") {
        const zahl = werte.map(Number).filter((w) => w >= 1 && w <= 4);
        return { ...f, anzahl: zahl.length, verteilung: [1, 2, 3, 4].map((k) => zahl.filter((w) => w === k).length), mittel: zahl.length ? Math.round((zahl.reduce((a, b) => a + b, 0) / zahl.length) * 10) / 10 : null };
      }
      // Freitext gemischt, damit die Reihenfolge nichts verrät
      return { ...f, anzahl: werte.length, texte: mischen(werte.map(String), u.id + f.id) };
    });
    return { id: u.id, titel: u.titel, offen_bis: u.offen_bis, antworten: n, minimum: MIN_ANTWORTEN, skala: SKALA, fragen };
  }));

  app.delete("/api/umfragen/:id", geschuetzt(async (req, res, q) => {
    const [u] = await q("SELECT * FROM umfrage WHERE id = $1", [id(req.params.id)]);
    if (!u || !darf(req.ctx, "auftrag.verwalten", { unterrichtId: u.unterricht_id })) fehler(404, "Umfrage nicht gefunden.");
    await q("DELETE FROM umfrage WHERE id = $1", [u.id]);
    return { ok: true };
  }));

  // Schüler/innen: offene Umfragen
  app.get("/api/meine-umfragen", geschuetzt(async (req, res, q) => {
    if (!req.ctx.rollen.has("schueler")) return [];
    const uids = [...(req.ctx.unterricht || [])];
    if (!uids.length) return [];
    return q(`SELECT u.id, u.titel, u.fragen, u.offen_bis::text, f.name AS fach, EXISTS (SELECT 1 FROM umfrage_teilnahme t WHERE t.umfrage_id = u.id AND t.person_id = $2) AS beantwortet
      FROM umfrage u JOIN unterricht x ON x.id = u.unterricht_id JOIN fach f ON f.id = x.fach_id
      WHERE u.unterricht_id = ANY($1) AND u.offen_bis >= current_date ORDER BY u.offen_bis`, [uids, req.ctx.personId]).then((l) => l.map((x) => ({ ...x, skala: SKALA })));
  }));

  app.post("/api/umfragen/:id/antworten", geschuetzt(async (req, res, q) => {
    const [u] = await q("SELECT * FROM umfrage WHERE id = $1", [id(req.params.id)]);
    if (!u || !req.ctx.rollen.has("schueler") || !(req.ctx.unterricht || new Set()).has(u.unterricht_id)) fehler(404, "Umfrage nicht gefunden.");
    if (String(u.offen_bis instanceof Date ? u.offen_bis.toISOString() : u.offen_bis).slice(0, 10) < heute()) fehler(409, "Diese Umfrage ist abgeschlossen.");
    const b = (req.body && req.body.antworten) || {};
    const antworten = {};
    for (const f of u.fragen) {
      const w = b[f.id];
      if (f.art === "skala") { const n = Number(w); if (n >= 1 && n <= 4) antworten[f.id] = Math.round(n); }
      else if (typeof w === "string" && w.trim()) antworten[f.id] = w.trim().slice(0, 1000);
    }
    if (!Object.keys(antworten).length) fehler(400, "Bitte mindestens eine Frage beantworten.");
    const r = await q("INSERT INTO umfrage_teilnahme (umfrage_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING person_id", [u.id, req.ctx.personId]);
    if (!r.length) fehler(409, "Sie haben schon geantwortet.");
    await q("INSERT INTO umfrage_antwort (umfrage_id, antworten) VALUES ($1,$2)", [u.id, antworten]);
    return { ok: true };
  }));
}
