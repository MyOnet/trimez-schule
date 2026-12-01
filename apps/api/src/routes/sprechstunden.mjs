// Elterngespräche und Sprechstunden: Lehrpersonen geben Zeitfenster frei, Eltern (für ihr Kind) oder Schülerinnen und Schüler buchen.
// Buchbar sind Lehrpersonen, die das Kind unterrichten, und die Klassenlehrperson.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { kontext } from "../kontext.mjs";
import { zuerich, plusTage } from "@schule/shared";
import { id, optId, text, datum, mitteilen } from "../hilfen.mjs";

const ARTEN = { vor_ort: "vor Ort", online: "online", telefon: "am Telefon" };
const MIN_VORLAUF_MS = 2 * 3600e3; // bis 2 Stunden vorher buchen oder absagen
const uhr = (t) => new Date(t).toLocaleTimeString("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" });
const wann = (t) => `${new Date(t).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich", weekday: "short", day: "numeric", month: "numeric" })}, ${uhr(t)}`;
const istLp = (ctx) => ctx.rollen.has("lehrperson");

/** Abschnitte eines Fensters mit Belegung */
function abschnitte(s, termine) {
  const aus = [];
  for (let t = new Date(s.beginn).getTime(); t + s.dauer_min * 60e3 <= new Date(s.ende).getTime(); t += s.dauer_min * 60e3) {
    const b = termine.find((x) => new Date(x.beginn).getTime() === t);
    aus.push({ beginn: new Date(t).toISOString(), ende: new Date(t + s.dauer_min * 60e3).toISOString(), termin: b || null });
  }
  return aus;
}

/** Für wen darf die angemeldete Person buchen? Eltern: sichtbare Kinder; Schüler/in: sich selbst */
function buchbarFuer(ctx) {
  const k = new Set();
  if (ctx.rollen.has("eltern")) for (const x of ctx.kinder) k.add(x);
  if (ctx.rollen.has("schueler")) k.add(ctx.personId);
  return k;
}
async function lehrpersonenVonKind(q, kindId) {
  const kc = await kontext(q, kindId);
  if (!kc) return [];
  return q(`SELECT DISTINCT p.id, p.vorname, p.nachname, p.kuerzel, (k.id IS NOT NULL) AS klassenlehrperson,
      coalesce((SELECT string_agg(DISTINCT f.name, ', ') FROM unterricht_lp ul JOIN unterricht u ON u.id = ul.unterricht_id JOIN fach f ON f.id = u.fach_id
        WHERE ul.person_id = p.id AND u.id = ANY($1)), '') AS faecher
    FROM person p LEFT JOIN klasse k ON k.klassenlehrperson_id = p.id AND k.id = ANY($2)
    WHERE p.status = 'aktiv' AND (EXISTS (SELECT 1 FROM unterricht_lp ul WHERE ul.person_id = p.id AND ul.unterricht_id = ANY($1)) OR k.id IS NOT NULL)
    ORDER BY p.nachname`, [[...kc.unterricht], [...kc.klassen]]);
}

export default async function (app) {
  /* ---------- Lehrperson: eigene Sprechstunden ---------- */
  app.get("/api/sprechstunden/meine", geschuetzt(async (req, res, q) => {
    if (!istLp(req.ctx)) fehler(403, "Dieser Bereich ist für Lehrpersonen.");
    const fenster = await q("SELECT * FROM sprechstunde WHERE lehrperson_id = $1 AND ende > now() - interval '1 day' ORDER BY beginn LIMIT 200", [req.ctx.personId]);
    const termine = fenster.length ? await q(`SELECT t.id, t.sprechstunde_id, t.beginn, t.art, t.anliegen, t.gebucht_von, b.vorname || ' ' || b.nachname AS gebucht_von_name,
        k.id AS kind_id, k.vorname || ' ' || k.nachname AS kind, b.email,
        (SELECT kl.name FROM klasse_schueler ks JOIN klasse kl ON kl.id = ks.klasse_id JOIN schuljahr j ON j.id = kl.schuljahr_id AND j.aktiv WHERE ks.person_id = k.id LIMIT 1) AS klasse,
        (t.gebucht_von <> t.kind_id) AS durch_eltern
      FROM sprechtermin t JOIN person b ON b.id = t.gebucht_von JOIN person k ON k.id = t.kind_id
      WHERE t.sprechstunde_id = ANY($1) AND t.storniert_am IS NULL ORDER BY t.beginn`, [fenster.map((f) => f.id)]) : [];
    return { fenster: fenster.map((f) => ({ ...f, abschnitte: abschnitte(f, termine.filter((t) => t.sprechstunde_id === f.id)) })), arten: ARTEN };
  }));
  app.post("/api/sprechstunden", geschuetzt(async (req, res, q) => {
    if (!istLp(req.ctx)) fehler(403, "Dieser Bereich ist für Lehrpersonen.");
    const b = req.body || {};
    const tag = datum(b.datum);
    if (!/^\d{2}:\d{2}$/.test(b.von || "") || !/^\d{2}:\d{2}$/.test(b.bis || "")) fehler(400, "Bitte Beginn und Ende angeben.", "von");
    const dauer = Number(b.dauer_min);
    if (!(Number.isInteger(dauer) && dauer >= 5 && dauer <= 120)) fehler(400, "Dauer eines Gesprächs: 5 bis 120 Minuten.", "dauer_min");
    const arten = (Array.isArray(b.arten) ? b.arten : ["vor_ort"]).filter((a) => a in ARTEN);
    if (!arten.length) fehler(400, "Bitte mindestens eine Form wählen (vor Ort, online, Telefon).", "arten");
    const wochen = Math.max(1, Math.min(20, Number(b.wochen) || 1));
    const fuer = ["eltern", "schueler", "beide"].includes(b.fuer) ? b.fuer : "eltern";
    const neu = [];
    for (let w = 0; w < wochen; w++) {
      const d = plusTage(tag, 7 * w);
      const beginn = zuerich(d, b.von), ende = zuerich(d, b.bis);
      if (new Date(ende) <= new Date(beginn)) fehler(400, "Das Ende liegt vor dem Beginn.", "bis");
      if ((new Date(ende) - new Date(beginn)) / 60e3 < dauer) fehler(400, "Das Zeitfenster ist kürzer als ein Gespräch.", "bis");
      if (w === 0 && new Date(beginn) < Date.now() - 60e3) fehler(400, "Das Zeitfenster liegt in der Vergangenheit.", "datum");
      const [ueber] = await q("SELECT 1 FROM sprechstunde WHERE lehrperson_id = $1 AND beginn < $3 AND ende > $2", [req.ctx.personId, beginn, ende]);
      if (ueber) fehler(409, `Am ${wann(beginn)} gibt es schon eine Sprechstunde.`, "von");
      const [s] = await q(`INSERT INTO sprechstunde (lehrperson_id, beginn, ende, dauer_min, ort, arten, fuer, hinweis) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [req.ctx.personId, beginn, ende, dauer, text(b.ort, 80), arten, fuer, text(b.hinweis, 300)]);
      neu.push(s.id);
    }
    await protokolliere(q, req, "sprechstunde.erstellt", "sprechstunde", neu[0], null, { anzahl: neu.length });
    return { ids: neu };
  }));
  app.delete("/api/sprechstunden/:id", geschuetzt(async (req, res, q) => {
    const [s] = await q("SELECT * FROM sprechstunde WHERE id = $1 AND lehrperson_id = $2", [id(req.params.id), req.ctx.personId]);
    if (!s) fehler(404, "Sprechstunde nicht gefunden.");
    const gebucht = await q("SELECT gebucht_von, beginn FROM sprechtermin WHERE sprechstunde_id = $1 AND storniert_am IS NULL AND beginn > now()", [s.id]);
    const [ich] = await q("SELECT vorname, nachname FROM person WHERE id = $1", [req.ctx.personId]);
    for (const g of gebucht) await mitteilen(q, [g.gebucht_von], { art: "gespraech", titel: `Gespräch abgesagt: ${wann(g.beginn)}`, text: `${ich.vorname} ${ich.nachname} hat die Sprechstunde abgesagt. Bitte einen neuen Termin wählen.`, link: "/gespraeche" });
    await q("DELETE FROM sprechstunde WHERE id = $1", [s.id]);
    await protokolliere(q, req, "sprechstunde.geloescht", "sprechstunde", s.id, { beginn: s.beginn, gebucht: gebucht.length }, null);
    return { abgesagt: gebucht.length };
  }));

  /* ---------- Eltern und Schüler/innen: buchen ---------- */
  app.get("/api/sprechstunden/buchbar", geschuetzt(async (req, res, q) => {
    const erlaubt = buchbarFuer(req.ctx);
    if (!erlaubt.size) fehler(403, "Gespräche buchen Eltern sowie Schülerinnen und Schüler.");
    const kinder = await q("SELECT id, vorname, nachname FROM person WHERE id = ANY($1) ORDER BY vorname", [[...erlaubt]]);
    const kindId = req.query.kind_id ? id(req.query.kind_id) : kinder[0].id;
    if (!erlaubt.has(kindId)) fehler(403, "Für diese Person können Sie nicht buchen.");
    const selbst = kindId === req.ctx.personId;
    const lps = await lehrpersonenVonKind(q, kindId);
    const fenster = lps.length ? await q(`SELECT s.* FROM sprechstunde s WHERE s.lehrperson_id = ANY($1) AND s.ende > now() + interval '2 hours'
      AND s.fuer IN ('beide', $2) ORDER BY s.beginn LIMIT 300`, [lps.map((l) => l.id), selbst ? "schueler" : "eltern"]) : [];
    const termine = fenster.length ? await q("SELECT sprechstunde_id, beginn, gebucht_von, kind_id FROM sprechtermin WHERE sprechstunde_id = ANY($1) AND storniert_am IS NULL", [fenster.map((f) => f.id)]) : [];
    const grenze = Date.now() + MIN_VORLAUF_MS;
    return {
      kinder: kinder.map((k) => ({ ...k, selbst: k.id === req.ctx.personId })), kind_id: kindId, arten: ARTEN,
      lehrpersonen: lps.map((l) => ({ ...l, fenster: fenster.filter((f) => f.lehrperson_id === l.id).map((f) => ({ id: f.id, beginn: f.beginn, ende: f.ende, dauer_min: f.dauer_min, ort: f.ort, arten: f.arten, hinweis: f.hinweis,
        frei: abschnitte(f, termine.filter((t) => t.sprechstunde_id === f.id)).filter((a) => !a.termin && new Date(a.beginn).getTime() > grenze).map((a) => a.beginn) })).filter((f) => f.frei.length),
        schon: termine.some((t) => t.kind_id === kindId && fenster.some((f) => f.id === t.sprechstunde_id && f.lehrperson_id === l.id)) })),
    };
  }));
  app.post("/api/sprechtermine", geschuetzt(async (req, res, q) => {
    const b = req.body || {};
    const kindId = id(b.kind_id);
    if (!buchbarFuer(req.ctx).has(kindId)) fehler(403, "Für diese Person können Sie nicht buchen.");
    const [s] = await q("SELECT * FROM sprechstunde WHERE id = $1", [id(b.sprechstunde_id)]);
    if (!s) fehler(404, "Sprechstunde nicht gefunden.");
    const selbst = kindId === req.ctx.personId;
    if (!(s.fuer === "beide" || s.fuer === (selbst ? "schueler" : "eltern"))) fehler(403, "Diese Sprechstunde ist nicht für Sie gedacht.");
    if (!(await lehrpersonenVonKind(q, kindId)).some((l) => l.id === s.lehrperson_id)) fehler(403, "Diese Lehrperson unterrichtet das Kind nicht.");
    const t = new Date(b.beginn);
    if (isNaN(t) || !abschnitte(s, []).some((a) => new Date(a.beginn).getTime() === t.getTime())) fehler(400, "Bitte einen Zeitpunkt aus der Liste wählen.", "beginn");
    if (t.getTime() < Date.now() + MIN_VORLAUF_MS) fehler(409, "Dieser Termin ist zu kurzfristig. Bitte einen späteren wählen.", "beginn");
    const art = s.arten.includes(b.art) ? b.art : s.arten[0];
    const [doppelt] = await q(`SELECT 1 FROM sprechtermin t JOIN sprechstunde s2 ON s2.id = t.sprechstunde_id WHERE t.kind_id = $1 AND s2.lehrperson_id = $2 AND t.storniert_am IS NULL AND t.beginn > now()`, [kindId, s.lehrperson_id]);
    if (doppelt) fehler(409, "Bei dieser Lehrperson ist für dieses Kind schon ein Gespräch gebucht. Zuerst absagen, dann neu buchen.");
    let termin;
    try {
      [termin] = await q(`INSERT INTO sprechtermin (sprechstunde_id, beginn, gebucht_von, kind_id, art, anliegen) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [s.id, t.toISOString(), req.ctx.personId, kindId, art, text(b.anliegen, 500)]);
    } catch (e) { if (e.code === "23505") fehler(409, "Dieser Termin wurde gerade von jemand anderem gebucht. Bitte einen anderen wählen."); throw e; }
    const [ich] = await q("SELECT vorname, nachname FROM person WHERE id = $1", [req.ctx.personId]);
    const [kind] = await q("SELECT vorname, nachname FROM person WHERE id = $1", [kindId]);
    await mitteilen(q, [s.lehrperson_id], { art: "gespraech", titel: `Gespräch gebucht: ${wann(t)}`, text: `${ich.vorname} ${ich.nachname}${selbst ? "" : ` (für ${kind.vorname} ${kind.nachname})`}, ${ARTEN[art]}${b.anliegen ? `. ${text(b.anliegen, 200)}` : ""}`, link: "/gespraeche" });
    await protokolliere(q, req, "sprechtermin.gebucht", "sprechtermin", termin.id, null, { beginn: t.toISOString(), kind: kindId });
    return { id: termin.id };
  }));
  app.get("/api/sprechtermine/meine", geschuetzt(async (req, res, q) => {
    return q(`SELECT t.id, t.beginn, t.art, t.anliegen, s.dauer_min, s.ort, s.hinweis, p.vorname || ' ' || p.nachname AS lehrperson, p.kuerzel,
        k.vorname || ' ' || k.nachname AS kind, (t.beginn > now() + interval '2 hours') AS absagbar
      FROM sprechtermin t JOIN sprechstunde s ON s.id = t.sprechstunde_id JOIN person p ON p.id = s.lehrperson_id JOIN person k ON k.id = t.kind_id
      WHERE t.gebucht_von = $1 AND t.storniert_am IS NULL AND t.beginn > now() - interval '1 hour' ORDER BY t.beginn`, [req.ctx.personId]);
  }));
  // Absagen: wer gebucht hat (bis 2 Stunden vorher) oder die Lehrperson (jederzeit)
  app.delete("/api/sprechtermine/:id", geschuetzt(async (req, res, q) => {
    const [t] = await q("SELECT t.*, s.lehrperson_id FROM sprechtermin t JOIN sprechstunde s ON s.id = t.sprechstunde_id WHERE t.id = $1 AND t.storniert_am IS NULL", [id(req.params.id)]);
    if (!t) fehler(404, "Termin nicht gefunden.");
    const alsLp = t.lehrperson_id === req.ctx.personId;
    if (!alsLp && t.gebucht_von !== req.ctx.personId) fehler(404, "Termin nicht gefunden.");
    if (!alsLp && new Date(t.beginn).getTime() < Date.now() + MIN_VORLAUF_MS) fehler(409, "So kurzfristig bitte direkt bei der Lehrperson absagen (z. B. über PULSE).");
    await q("UPDATE sprechtermin SET storniert_am = now(), storniert_von = $1 WHERE id = $2", [req.ctx.personId, t.id]);
    const grund = text(req.body && req.body.grund, 200);
    await mitteilen(q, [alsLp ? t.gebucht_von : t.lehrperson_id], { art: "gespraech", titel: `Gespräch abgesagt: ${wann(t.beginn)}`, text: grund || (alsLp ? "Die Lehrperson hat abgesagt. Bitte einen neuen Termin wählen." : "Der Termin ist wieder frei."), link: "/gespraeche" });
    await protokolliere(q, req, "sprechtermin.abgesagt", "sprechtermin", t.id);
    return { ok: true };
  }));
}

/** Für den Kalender: gebuchte Gespräche (als Lehrperson oder als buchende Person) im Zeitraum */
export async function gespraecheImKalender(q, personId, von, bis) {
  return q(`SELECT t.id, t.beginn, t.beginn + make_interval(mins => s.dauer_min) AS ende, t.art, s.ort, s.lehrperson_id,
      p.vorname || ' ' || p.nachname AS lehrperson, k.vorname || ' ' || k.nachname AS kind, b.vorname || ' ' || b.nachname AS gebucht_von
    FROM sprechtermin t JOIN sprechstunde s ON s.id = t.sprechstunde_id JOIN person p ON p.id = s.lehrperson_id JOIN person k ON k.id = t.kind_id JOIN person b ON b.id = t.gebucht_von
    WHERE t.storniert_am IS NULL AND (s.lehrperson_id = $1 OR t.gebucht_von = $1)
      AND (t.beginn AT TIME ZONE 'Europe/Zurich')::date BETWEEN $2 AND $3`, [personId, von, bis]);
}
