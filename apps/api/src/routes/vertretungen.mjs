// CORE › Vertretungen: Abwesenheiten von Lehrpersonen erfassen, betroffene Lektionen sehen,
// passende freie Lehrpersonen vorschlagen, Vertretung oder Ausfall festlegen (Klasse und Vertretung werden benachrichtigt).
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, LEKTIONEN_STANDARD, wochentag, plusTage, abWoche } from "@schule/shared";
import { id, optId, text, datum, optDatum, heute, mitteilen } from "../hilfen.mjs";
import { EINTRAG } from "./core.mjs";
import { aenderungSpeichern } from "./kalender.mjs";

const GRUENDE = { krank: "Krankheit", weiterbildung: "Weiterbildung", urlaub: "Urlaub", anlass: "Schulanlass", andere: "Andere" };
const tagText = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "numeric" });

async function lektionenZeiten(q) {
  const [s] = await q("SELECT einstellungen FROM schule");
  const e = (s && s.einstellungen) || {};
  return Array.isArray(e.lektionen) && e.lektionen.length ? e.lektionen : LEKTIONEN_STANDARD;
}
async function ferienTage(q, von, bis) {
  const f = await q(`SELECT (von AT TIME ZONE 'Europe/Zurich')::date::text AS von, (bis AT TIME ZONE 'Europe/Zurich')::date::text AS bis FROM termin
    WHERE art = 'ferien' AND fuer = 'schule' AND von < ($2::date + 1) AND bis >= $1::date`, [von, bis]);
  return (d) => f.some((t) => d >= t.von && d <= t.bis);
}
const gilt = (s, d) => s.woche === "alle" || s.woche === abWoche(d);
const trifft = (a, d, l) => a.von <= d && a.bis >= d && (a.von_lektion == null || (l >= a.von_lektion && l <= a.bis_lektion));

/** Alle Lektionen abwesender Lehrpersonen im Zeitraum, mit Stand (offen, vertreten, Ausfall) */
async function betroffene(q, von, bis, nurPerson = null) {
  const abw = await q(`SELECT a.*, a.von::text AS von, a.bis::text AS bis, p.vorname, p.nachname, p.kuerzel FROM lp_abwesenheit a JOIN person p ON p.id = a.person_id
    WHERE a.von <= $2 AND a.bis >= $1 AND ($3::uuid IS NULL OR a.person_id = $3) ORDER BY a.von, p.nachname`, [von, bis, nurPerson]);
  if (!abw.length) return { abwesenheiten: abw, lektionen: [] };
  const zeiten = Object.fromEntries((await lektionenZeiten(q)).map((l) => [l.nr, l]));
  const ferien = await ferienTage(q, von, bis);
  const aend = await q(`SELECT a.id, a.datum::text AS datum, a.unterricht_id, a.lektion, a.art, a.vertretung_id, a.text, p.kuerzel, p.vorname, p.nachname
    FROM stundenplan_aenderung a LEFT JOIN person p ON p.id = a.vertretung_id WHERE a.datum BETWEEN $1 AND $2`, [von, bis]);
  const aus = [];
  for (let d = von; d <= bis; d = plusTage(d, 1)) {
    const wt = wochentag(d); if (wt > 6 || ferien(d)) continue;
    const heuteAbw = abw.filter((a) => a.von <= d && a.bis >= d); if (!heuteAbw.length) continue;
    const plan = (await q(EINTRAG + " AND s.wochentag = $2", [d, wt])).filter((s) => gilt(s, d));
    for (const s of plan) {
      const a = heuteAbw.find((x) => s.lp_ids.includes(x.person_id) && trifft(x, d, s.lektion)); if (!a) continue;
      const ae = aend.find((x) => x.datum === d && x.unterricht_id === s.unterricht_id && x.lektion === s.lektion);
      const andere = s.lp_ids.filter((x) => x !== a.person_id && !heuteAbw.some((y) => y.person_id === x && trifft(y, d, s.lektion)));
      aus.push({ datum: d, lektion: s.lektion, zeit: zeiten[s.lektion] ? `${zeiten[s.lektion].von}–${zeiten[s.lektion].bis}` : "", unterricht_id: s.unterricht_id,
        fach: s.fach, kuerzel: s.kuerzel, farbe: s.farbe, klasse: s.klasse, raum: s.raum, lp: s.lp,
        abwesend: { id: a.person_id, kuerzel: a.kuerzel, name: `${a.vorname} ${a.nachname}` },
        stand: !ae || ae.art === "raum" ? (andere.length ? "mitlehrperson" : "offen") : ae.art === "vertretung" ? "vertreten" : ae.art === "ausfall" ? "ausfall" : "offen",
        aenderung_id: ae && ae.art !== "raum" ? ae.id : null, text: ae ? ae.text : "",
        vertretung: ae && ae.art === "vertretung" ? { id: ae.vertretung_id, kuerzel: ae.kuerzel, name: `${ae.vorname} ${ae.nachname}` } : null });
    }
  }
  aus.sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : x.lektion - y.lektion));
  return { abwesenheiten: abw.map((a) => ({ ...a, grund_text: GRUENDE[a.grund] })), lektionen: aus };
}

/** Freie Lehrpersonen für eine Lektion, die besten zuerst (gleiches Fach, kennt die Klasse, ohnehin im Haus, wenige Vertretungen) */
export async function vorschlaege(q, d, l, unterrichtId) {
  const wt = wochentag(d);
  const [u] = await q("SELECT u.id, u.fach_id, u.klasse_id FROM unterricht u WHERE u.id = $1", [unterrichtId]);
  if (!u) fehler(404, "Unterricht nicht gefunden.");
  const lps = await q(`SELECT p.id, p.vorname, p.nachname, p.kuerzel FROM person p WHERE p.status = 'aktiv'
    AND EXISTS (SELECT 1 FROM rolle r WHERE r.person_id = p.id AND r.art = 'lehrperson' AND (r.gueltig_bis IS NULL OR r.gueltig_bis >= $1))
    AND NOT EXISTS (SELECT 1 FROM unterricht_lp ul WHERE ul.unterricht_id = $2 AND ul.person_id = p.id)`, [d, unterrichtId]);
  const plan = (await q(EINTRAG + " AND s.wochentag = $2", [d, wt])).filter((s) => gilt(s, d));
  const aend = await q("SELECT unterricht_id, lektion, art, vertretung_id FROM stundenplan_aenderung WHERE datum = $1", [d]);
  const faellt = (s) => aend.some((a) => a.unterricht_id === s.unterricht_id && a.lektion === s.lektion && (a.art === "ausfall" || a.art === "vertretung"));
  const abw = await q("SELECT person_id, von::text AS von, bis::text AS bis, von_lektion, bis_lektion FROM lp_abwesenheit WHERE von <= $1 AND bis >= $1", [d]);
  const faecher = await q(`SELECT DISTINCT ul.person_id, u.fach_id, u.klasse_id FROM unterricht_lp ul JOIN unterricht u ON u.id = ul.unterricht_id
    JOIN klasse k ON k.id = u.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id WHERE j.aktiv`);
  const bisher = await q(`SELECT vertretung_id AS id, count(*)::int AS n FROM stundenplan_aenderung WHERE art = 'vertretung' AND datum BETWEEN $1::date - 30 AND $1::date + 30 GROUP BY 1`, [d]);
  const aus = [];
  for (const p of lps) {
    const eigene = plan.filter((s) => s.lp_ids.includes(p.id) && !faellt(s));
    if (eigene.some((s) => s.lektion === l)) continue;                                       // unterrichtet selbst
    if (aend.some((a) => a.art === "vertretung" && a.vertretung_id === p.id && a.lektion === l)) continue; // vertritt schon
    if (abw.some((a) => a.person_id === p.id && trifft(a, d, l))) continue;                  // selbst abwesend
    let punkte = 0; const gruende = [];
    if (faecher.some((f) => f.person_id === p.id && f.fach_id === u.fach_id)) { punkte += 4; gruende.push("unterrichtet das Fach"); }
    if (faecher.some((f) => f.person_id === p.id && f.klasse_id === u.klasse_id)) { punkte += 3; gruende.push("kennt die Klasse"); }
    if (eigene.some((s) => Math.abs(s.lektion - l) === 1)) { punkte += 2; gruende.push("Lektion davor oder danach"); }
    else if (eigene.length) { punkte += 1; gruende.push("am Tag im Haus"); }
    const n = (bisher.find((b) => b.id === p.id) || {}).n || 0;
    punkte -= Math.min(3, n * 0.5);
    if (n) gruende.push(`${n} ${n === 1 ? "Vertretung" : "Vertretungen"} in ±30 Tagen`);
    aus.push({ id: p.id, kuerzel: p.kuerzel, name: `${p.vorname} ${p.nachname}`, punkte, gruende, lektionen_am_tag: eigene.length });
  }
  aus.sort((a, b) => b.punkte - a.punkte || a.name.localeCompare(b.name));
  return aus.slice(0, 20);
}

function abwesenheitEingabe(b) {
  const von = datum(b.von), bis = optDatum(b.bis) || von;
  if (bis < von) fehler(400, "Das Ende liegt vor dem Beginn.", "bis");
  if (bis > plusTage(von, 366)) fehler(400, "Höchstens ein Jahr am Stück.", "bis");
  let vl = b.von_lektion === "" || b.von_lektion == null ? null : Number(b.von_lektion);
  let bl = b.bis_lektion === "" || b.bis_lektion == null ? vl : Number(b.bis_lektion);
  if (vl != null && !(Number.isInteger(vl) && Number.isInteger(bl) && vl >= 1 && bl <= 16 && bl >= vl)) fehler(400, "Bitte die Lektionen prüfen.", "von_lektion");
  return { von, bis, vl, bl, grund: GRUENDE[b.grund] ? b.grund : "andere", notiz: text(b.notiz, 200) };
}

export default async function (app) {
  // Übersicht für die Schulleitung: wer fehlt, welche Lektionen sind betroffen
  app.get("/api/core/vertretungen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.aendern");
    const von = optDatum(req.query.von) || heute();
    const bis = optDatum(req.query.bis) || plusTage(von, 13);
    if (bis < von || bis > plusTage(von, 62)) fehler(400, "Zeitraum höchstens zwei Monate.", "bis");
    const b = await betroffene(q, von, bis);
    return { von, bis, ...b, offen: b.lektionen.filter((x) => x.stand === "offen").length };
  }));
  app.get("/api/core/vertretungen/vorschlaege", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.aendern");
    const l = Number(req.query.lektion); if (!(l >= 1 && l <= 16)) fehler(400, "Bitte die Lektion angeben.", "lektion");
    return vorschlaege(q, datum(req.query.datum), l, id(req.query.unterricht_id));
  }));
  // Vertretung oder Ausfall festlegen (dieselbe Änderung wie im Kalender; Klasse, Lehrperson und Vertretung erhalten eine Mitteilung)
  app.post("/api/core/vertretungen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.aendern");
    const b = req.body || {};
    if (!["vertretung", "ausfall"].includes(b.art)) fehler(400, "Bitte Vertretung oder Ausfall wählen.", "art");
    if (b.art === "vertretung") {
      const frei = await vorschlaege(q, datum(b.datum), Number(b.lektion), id(b.unterricht_id));
      if (!frei.some((p) => p.id === b.vertretung_id) && !b.trotzdem) fehler(409, "Diese Lehrperson ist in dieser Lektion nicht frei.", "vertretung_id");
    }
    return aenderungSpeichern(q, req, { ...b, raum: b.raum || null });
  }));
  // Alle noch offenen Lektionen im Zeitraum als Ausfall markieren
  app.post("/api/core/vertretungen/rest-ausfall", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.aendern");
    const von = datum(req.body && req.body.von), bis = optDatum(req.body && req.body.bis) || von;
    if (bis < von || bis > plusTage(von, 62)) fehler(400, "Zeitraum höchstens zwei Monate.", "bis");
    const { lektionen } = await betroffene(q, von, bis, optId(req.body && req.body.person_id));
    let n = 0;
    for (const x of lektionen.filter((y) => y.stand === "offen")) { await aenderungSpeichern(q, req, { art: "ausfall", datum: x.datum, lektion: x.lektion, unterricht_id: x.unterricht_id, text: text(req.body.text, 300) }); n++; }
    return { ausfall: n };
  }));
  app.delete("/api/core/vertretungen/:id", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.aendern");
    const [a] = await q("DELETE FROM stundenplan_aenderung WHERE id = $1 AND art IN ('vertretung','ausfall') RETURNING *", [id(req.params.id)]);
    if (!a) fehler(404, "Nicht gefunden.");
    if (a.vertretung_id) await mitteilen(q, [a.vertretung_id], { art: "stundenplan", titel: "Vertretung aufgehoben", text: `${tagText(a.datum)}, ${a.lektion}. Lektion`, link: "/kalender" });
    await protokolliere(q, req, "stundenplan.vertretung_aufgehoben", "stundenplan_aenderung", a.id, a, null);
    return { ok: true };
  }));

  /* ---------- Abwesenheiten ---------- */
  // Eigene Abwesenheiten (Lehrperson) und betroffene Lektionen
  app.get("/api/core/abwesenheiten/meine", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.nutzen");
    const von = heute();
    return betroffene(q, von, plusTage(von, 60), req.ctx.personId);
  }));
  app.post("/api/core/abwesenheiten", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.nutzen");
    const b = req.body || {};
    const pid = optId(b.person_id) || req.ctx.personId;
    const fremd = pid !== req.ctx.personId;
    if (fremd) pruefe(req.ctx, "stundenplan.aendern");
    const e = abwesenheitEingabe(b);
    const [p] = await q("SELECT id, vorname, nachname, kuerzel FROM person WHERE id = $1 AND status = 'aktiv'", [pid]);
    if (!p) fehler(404, "Person nicht gefunden.");
    const [a] = await q(`INSERT INTO lp_abwesenheit (person_id, von, bis, von_lektion, bis_lektion, grund, notiz, erstellt_von) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [pid, e.von, e.bis, e.vl, e.bl, e.grund, e.notiz, req.ctx.personId]);
    const { lektionen } = await betroffene(q, e.von, e.bis, pid);
    const mine = lektionen.filter((x) => x.abwesend.id === pid);
    // Schulleitung erfährt es, wenn sich eine Lehrperson selbst abmeldet
    if (!fremd) {
      const sl = (await q("SELECT DISTINCT person_id FROM rolle WHERE art = 'schulleitung'")).map((r) => r.person_id);
      await mitteilen(q, sl, { art: "vertretung", titel: `${p.kuerzel || p.nachname} abwesend: ${tagText(e.von)}${e.bis !== e.von ? `–${tagText(e.bis)}` : ""}`,
        text: `${GRUENDE[e.grund]}. ${mine.length} ${mine.length === 1 ? "Lektion" : "Lektionen"} betroffen.`, link: "/core/vertretungen", schluessel: `abwesenheit:${a.id}` });
    }
    await protokolliere(q, req, "abwesenheit.erfasst", "lp_abwesenheit", a.id, null, { person: pid, von: e.von, bis: e.bis, grund: e.grund });
    return { id: a.id, lektionen: mine.length };
  }));
  app.delete("/api/core/abwesenheiten/:id", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.nutzen");
    const [a] = await q("SELECT * FROM lp_abwesenheit WHERE id = $1", [id(req.params.id)]);
    if (!a) fehler(404, "Nicht gefunden.");
    if (a.person_id !== req.ctx.personId) pruefe(req.ctx, "stundenplan.aendern");
    await q("DELETE FROM lp_abwesenheit WHERE id = $1", [a.id]);
    await protokolliere(q, req, "abwesenheit.geloescht", "lp_abwesenheit", a.id, { von: a.von, bis: a.bis }, null);
    return { ok: true };
  }));
}
