// LUMA: Lernkarten (mit Lernkartei: Fächer 0–5), Lernpläne mit Schritten, Fortschritt und Prüfungsvorbereitung.
// Eigene Stapel und Pläne sind privat. Lehrpersonen können Stapel mit ihrem Unterricht teilen; Lernende lernen sie,
// der Lernstand bleibt aber persönlich und ist für Lehrpersonen nicht sichtbar.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, plusTage } from "@schule/shared";
import { id, optId, text, pflicht, datum, heute } from "../hilfen.mjs";

/** Tage bis zur nächsten Wiederholung je Fach (Fach 4 und 5 gelten als «sicher») */
export const FACH_TAGE = [0, 1, 2, 4, 8, 16];
export const SICHER_AB = 4;
const MAX_KARTEN = 500;
const NEU_PRO_RUNDE = 20;
const MAX_RUNDE = 40;

/** Neuer Stand nach einer Antwort: «nochmal» zurück auf Fach 0 (heute), «schwer» bleibt (morgen), «gewusst» ein Fach höher */
export function naechsterStand(fach, bewertung, tag) {
  if (bewertung === "nochmal") return { fach: 0, faellig: tag, richtig: 0, falsch: 1 };
  if (bewertung === "schwer") { const f = Math.max(1, fach); return { fach: f, faellig: plusTage(tag, 1), richtig: 1, falsch: 0 }; }
  const f = Math.min(5, fach + 1);
  return { fach: f, faellig: plusTage(tag, FACH_TAGE[f]), richtig: 1, falsch: 0 };
}

/** Schritte für einen Lernplan bis zur Prüfung (am Prüfungstag selbst keiner). Höchstens 21 Tage. */
export function planVorlage(von, ziel, stapelTitel) {
  const tage = [];
  for (let d = von; d < ziel && tage.length < 60; d = plusTage(d, 1)) tage.push(d);
  const nutzbar = tage.slice(-21);
  const karten = stapelTitel ? `Lernkarten «${stapelTitel}» lernen` : "Lernkarten lernen";
  if (!nutzbar.length) return [{ datum: von, text: "Das Wichtigste kurz wiederholen" }];
  if (nutzbar.length === 1) return [{ datum: nutzbar[0], text: "Das Wichtigste wiederholen und früh schlafen" }];
  const mitte = [karten, "Zusammenfassung auf einer Seite schreiben", "Übungsaufgaben lösen", karten, "Schwierige Karten wiederholen", "Übungsaufgaben lösen"];
  return nutzbar.map((d, i) => {
    if (i === 0) return { datum: d, text: "Unterlagen sammeln: Notizen, Material und Aufträge zum Thema" };
    if (i === nutzbar.length - 1) return { datum: d, text: "Alles kurz wiederholen und früh schlafen" };
    if (i === nutzbar.length - 2 && nutzbar.length >= 4) return { datum: d, text: "Probeprüfung unter Zeitdruck" };
    return { datum: d, text: mitte[(i - 1) % mitte.length] };
  });
}

async function stapelLaden(q, ctx, sid) {
  const [s] = await q(`SELECT s.*, f.name AS fach, f.farbe, k.name AS klasse, p.vorname || ' ' || p.nachname AS von
    FROM lern_stapel s JOIN person p ON p.id = s.besitzer_id LEFT JOIN unterricht u ON u.id = s.unterricht_id
    LEFT JOIN fach f ON f.id = u.fach_id LEFT JOIN klasse k ON k.id = u.klasse_id WHERE s.id = $1`, [id(sid)]);
  if (!s) fehler(404, "Stapel nicht gefunden.");
  const eigen = s.besitzer_id === ctx.personId;
  const bearbeiten = eigen || (!!s.unterricht_id && darf(ctx, "luma.teilen", { unterrichtId: s.unterricht_id }));
  const lesen = bearbeiten || (!!s.unterricht_id && ctx.unterricht.has(s.unterricht_id));
  if (!lesen) fehler(404, "Stapel nicht gefunden.");
  return { s, eigen, bearbeiten };
}

async function planLaden(q, ctx, pid) {
  const [p] = await q("SELECT * FROM lern_plan WHERE id = $1", [id(pid)]);
  if (!p || p.person_id !== ctx.personId) fehler(404, "Lernplan nicht gefunden.");
  return p;
}

async function tagZaehlen(q, pid, feld, tag) {
  await q(`INSERT INTO lern_tag (person_id, datum, ${feld}) VALUES ($1, $2, 1)
    ON CONFLICT (person_id, datum) DO UPDATE SET ${feld} = lern_tag.${feld} + 1`, [pid, tag]);
}

/** Kommende Prüfungen in den eigenen Kursen (angekündigte Termine und Prüfungen mit Datum) */
async function kommendePruefungen(q, ctx, von, bis) {
  const meine = [...ctx.unterricht];
  if (!meine.length) return [];
  return q(`SELECT x.*, f.name AS fach, f.farbe, k.name AS klasse,
      (SELECT lp.id FROM lern_plan lp WHERE lp.person_id = $4 AND (lp.termin_id = x.termin_id OR lp.pruefung_id = x.pruefung_id) LIMIT 1) AS plan_id
    FROM (
      SELECT t.id AS termin_id, t.pruefung_id, t.titel, (t.von AT TIME ZONE 'Europe/Zurich')::date AS datum, t.unterricht_id
        FROM termin t WHERE t.art = 'pruefung' AND t.unterricht_id = ANY($1) AND (t.von AT TIME ZONE 'Europe/Zurich')::date BETWEEN $2 AND $3
      UNION ALL
      SELECT NULL, p.id, p.titel, p.datum, p.unterricht_id FROM pruefung p
        WHERE p.unterricht_id = ANY($1) AND p.datum BETWEEN $2 AND $3 AND NOT EXISTS (SELECT 1 FROM termin t WHERE t.pruefung_id = p.id)
    ) x JOIN unterricht u ON u.id = x.unterricht_id JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id
    ORDER BY x.datum, f.name`, [meine, von, bis, ctx.personId]);
}

const stapelSpalten = `s.id, s.titel, s.beschreibung, s.unterricht_id, s.besitzer_id, s.geaendert_am, f.name AS fach, f.farbe, k.name AS klasse,
  p.vorname || ' ' || p.nachname AS von,
  (SELECT count(*)::int FROM lern_karte c WHERE c.stapel_id = s.id) AS karten,
  (SELECT count(*)::int FROM lern_karte c LEFT JOIN lern_stand st ON st.karte_id = c.id AND st.person_id = $1 WHERE c.stapel_id = s.id AND st.karte_id IS NULL) AS neu,
  (SELECT count(*)::int FROM lern_karte c JOIN lern_stand st ON st.karte_id = c.id AND st.person_id = $1 WHERE c.stapel_id = s.id AND st.faellig <= $2) AS faellig,
  (SELECT count(*)::int FROM lern_karte c JOIN lern_stand st ON st.karte_id = c.id AND st.person_id = $1 WHERE c.stapel_id = s.id AND st.fach >= ${SICHER_AB}) AS sicher`;
const stapelVon = `FROM lern_stapel s JOIN person p ON p.id = s.besitzer_id LEFT JOIN unterricht u ON u.id = s.unterricht_id
  LEFT JOIN fach f ON f.id = u.fach_id LEFT JOIN klasse k ON k.id = u.klasse_id`;

function kartenLesen(liste) {
  if (!Array.isArray(liste)) fehler(400, "Ungültige Karten.");
  if (liste.length > MAX_KARTEN) fehler(400, `Höchstens ${MAX_KARTEN} Karten pro Stapel.`);
  return liste.map((k, i) => {
    const vorne = text(k && k.vorne, 1000), hinten = text(k && k.hinten, 2000);
    if (!vorne && !hinten) return null;
    if (!vorne) fehler(400, `Karte ${i + 1}: Bitte die Vorderseite ausfüllen.`, `karten.${i}.vorne`);
    if (!hinten) fehler(400, `Karte ${i + 1}: Bitte die Rückseite ausfüllen.`, `karten.${i}.hinten`);
    return { id: k.id ? id(k.id) : null, vorne, hinten };
  }).filter(Boolean);
}

function schritteLesen(liste) {
  if (!Array.isArray(liste)) fehler(400, "Ungültige Schritte.");
  if (liste.length > 120) fehler(400, "Höchstens 120 Schritte pro Plan.");
  return liste.map((s, i) => ({ id: s && s.id ? id(s.id) : null, datum: datum(s && s.datum, `schritte.${i}.datum`), text: pflicht(s && s.text, 200, `Schritt ${i + 1}: Bitte beschreiben, was zu tun ist.`, `schritte.${i}.text`) }));
}

export default async function (app) {
  /* ---------- Übersicht: Stapel, Pläne, Prüfungen, Fortschritt ---------- */
  app.get("/api/luma", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const tag = heute();
    const stapel = await q(`SELECT ${stapelSpalten} ${stapelVon}
      WHERE s.besitzer_id = $1 OR (s.unterricht_id = ANY($3)) ORDER BY (s.besitzer_id = $1) DESC, s.geaendert_am DESC`, [ctx.personId, tag, [...ctx.unterricht]]);
    for (const s of stapel) { s.eigen = s.besitzer_id === ctx.personId; s.geteilt = !!s.unterricht_id; delete s.besitzer_id; }
    const plaene = await q(`SELECT lp.id, lp.titel, lp.ziel_datum::text AS ziel_datum, lp.stapel_id, f.name AS fach, f.farbe,
        (SELECT count(*)::int FROM lern_schritt s WHERE s.plan_id = lp.id) AS schritte,
        (SELECT count(*)::int FROM lern_schritt s WHERE s.plan_id = lp.id AND s.erledigt_am IS NOT NULL) AS erledigt,
        (SELECT json_agg(json_build_object('id', s.id, 'text', s.text, 'erledigt', s.erledigt_am IS NOT NULL) ORDER BY s.position)
           FROM lern_schritt s WHERE s.plan_id = lp.id AND s.datum = $2) AS heute
      FROM lern_plan lp LEFT JOIN unterricht u ON u.id = lp.unterricht_id LEFT JOIN fach f ON f.id = u.fach_id
      WHERE lp.person_id = $1 AND lp.ziel_datum >= $2::date - 7 ORDER BY lp.ziel_datum`, [ctx.personId, tag]);
    const pruefungen = await kommendePruefungen(q, ctx, tag, plusTage(tag, 60));
    const tage = await q("SELECT datum::text AS datum, karten, richtig, schritte FROM lern_tag WHERE person_id = $1 AND datum > $2::date - 28 ORDER BY datum", [ctx.personId, tag]);
    // Serie: Tage in Folge (bis heute oder gestern) mit gelernten Karten oder erledigten Schritten
    const aktiv = new Set(tage.filter((t) => t.karten + t.schritte > 0).map((t) => t.datum));
    let serie = 0; let d = aktiv.has(tag) ? tag : plusTage(tag, -1);
    while (aktiv.has(d)) { serie++; d = plusTage(d, -1); }
    const [summe] = await q(`SELECT count(*) FILTER (WHERE st.fach >= ${SICHER_AB})::int AS sicher, count(*)::int AS gesehen, coalesce(sum(st.richtig), 0)::int AS richtig, coalesce(sum(st.falsch), 0)::int AS falsch,
      count(*) FILTER (WHERE st.faellig <= $2)::int AS faellig FROM lern_stand st JOIN lern_karte c ON c.id = st.karte_id WHERE st.person_id = $1`, [ctx.personId, tag]);
    const kurse = ctx.lehrt.size ? await q(`SELECT u.id, f.name AS fach, k.name AS klasse, u.gruppe FROM unterricht u JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id
      WHERE u.id = ANY($1) ORDER BY k.name, f.name`, [[...ctx.lehrt]]) : [];
    return { heute: tag, vorname: ctx.person.vorname, stapel, plaene, pruefungen, tage, serie, summe, kurse };
  }));

  /* ---------- Stapel ---------- */
  app.post("/api/luma/stapel", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const b = req.body || {};
    const uid = optId(b.unterricht_id);
    if (uid) pruefe(ctx, "luma.teilen", { unterrichtId: uid });
    const [s] = await q("INSERT INTO lern_stapel (besitzer_id, unterricht_id, titel, beschreibung) VALUES ($1,$2,$3,$4) RETURNING id",
      [ctx.personId, uid, pflicht(b.titel, 120, "Bitte dem Stapel einen Namen geben.", "titel"), text(b.beschreibung, 600)]);
    const karten = b.karten ? kartenLesen(b.karten) : [];
    let i = 0;
    for (const k of karten) await q("INSERT INTO lern_karte (stapel_id, position, vorne, hinten) VALUES ($1,$2,$3,$4)", [s.id, i++, k.vorne, k.hinten]);
    if (uid) await protokolliere(q, req, "luma.stapel_geteilt", "lern_stapel", s.id);
    return { id: s.id };
  }));

  app.get("/api/luma/stapel/:sid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s, eigen, bearbeiten } = await stapelLaden(q, ctx, req.params.sid);
    const karten = await q(`SELECT c.id, c.vorne, c.hinten, st.fach, st.faellig::text AS faellig FROM lern_karte c
      LEFT JOIN lern_stand st ON st.karte_id = c.id AND st.person_id = $2 WHERE c.stapel_id = $1 ORDER BY c.position, c.erstellt_am`, [s.id, ctx.personId]);
    const tag = heute();
    const zahlen = { karten: karten.length, neu: karten.filter((k) => k.fach == null).length, faellig: karten.filter((k) => k.faellig && k.faellig <= tag).length, sicher: karten.filter((k) => k.fach >= SICHER_AB).length };
    return { id: s.id, titel: s.titel, beschreibung: s.beschreibung, unterricht_id: s.unterricht_id, fach: s.fach, farbe: s.farbe, klasse: s.klasse, von: s.von, eigen, bearbeiten, karten, zahlen };
  }));

  app.patch("/api/luma/stapel/:sid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s, bearbeiten } = await stapelLaden(q, ctx, req.params.sid);
    if (!bearbeiten) fehler(403, "Diesen Stapel können Sie nicht bearbeiten. Mit «Kopieren» erhalten Sie eine eigene Version.");
    const b = req.body || {};
    await q("UPDATE lern_stapel SET titel = $1, beschreibung = $2, geaendert_am = now() WHERE id = $3",
      [b.titel !== undefined ? pflicht(b.titel, 120, "Bitte dem Stapel einen Namen geben.", "titel") : s.titel, b.beschreibung !== undefined ? text(b.beschreibung, 600) : s.beschreibung, s.id]);
    return { ok: true };
  }));

  app.delete("/api/luma/stapel/:sid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s, bearbeiten } = await stapelLaden(q, ctx, req.params.sid);
    if (!bearbeiten) fehler(403, "Diesen Stapel können Sie nicht löschen.");
    await q("DELETE FROM lern_stapel WHERE id = $1", [s.id]);
    if (s.unterricht_id) await protokolliere(q, req, "luma.stapel_geloescht", "lern_stapel", s.id);
    return { ok: true };
  }));

  /** Alle Karten auf einmal speichern (Editor). Bestehende Karten behalten ihre Kennung und damit den Lernstand. */
  app.put("/api/luma/stapel/:sid/karten", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s, bearbeiten } = await stapelLaden(q, ctx, req.params.sid);
    if (!bearbeiten) fehler(403, "Diesen Stapel können Sie nicht bearbeiten.");
    const karten = kartenLesen((req.body || {}).karten);
    const bestehend = new Set((await q("SELECT id FROM lern_karte WHERE stapel_id = $1", [s.id])).map((r) => r.id));
    const behalten = karten.filter((k) => k.id && bestehend.has(k.id)).map((k) => k.id);
    await q("DELETE FROM lern_karte WHERE stapel_id = $1 AND NOT (id = ANY($2))", [s.id, behalten]);
    let i = 0;
    for (const k of karten) {
      if (k.id && bestehend.has(k.id)) await q("UPDATE lern_karte SET position = $1, vorne = $2, hinten = $3 WHERE id = $4", [i++, k.vorne, k.hinten, k.id]);
      else await q("INSERT INTO lern_karte (stapel_id, position, vorne, hinten) VALUES ($1,$2,$3,$4)", [s.id, i++, k.vorne, k.hinten]);
    }
    await q("UPDATE lern_stapel SET geaendert_am = now() WHERE id = $1", [s.id]);
    return { ok: true, karten: karten.length };
  }));

  /** Geteilten (oder eigenen) Stapel als eigene Kopie übernehmen */
  app.post("/api/luma/stapel/:sid/kopieren", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s } = await stapelLaden(q, ctx, req.params.sid);
    const [neu] = await q("INSERT INTO lern_stapel (besitzer_id, titel, beschreibung, kopie_von) VALUES ($1,$2,$3,$4) RETURNING id",
      [ctx.personId, `${s.titel} (Kopie)`.slice(0, 120), s.beschreibung, s.id]);
    await q("INSERT INTO lern_karte (stapel_id, position, vorne, hinten) SELECT $1, position, vorne, hinten FROM lern_karte WHERE stapel_id = $2", [neu.id, s.id]);
    return { id: neu.id };
  }));

  /* ---------- Lernen ---------- */
  /** Karten für eine Runde: fällige zuerst, dann neue. modus=alle: alle Karten gemischt (z. B. kurz vor der Prüfung). */
  app.get("/api/luma/stapel/:sid/lernen", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const { s } = await stapelLaden(q, ctx, req.params.sid);
    const tag = heute();
    const alle = req.query && req.query.modus === "alle";
    const karten = await q(`SELECT c.id, c.vorne, c.hinten, st.fach, st.faellig::text AS faellig FROM lern_karte c
      LEFT JOIN lern_stand st ON st.karte_id = c.id AND st.person_id = $2 WHERE c.stapel_id = $1 ORDER BY st.faellig NULLS LAST, st.fach, c.position`, [s.id, ctx.personId]);
    let runde;
    if (alle) runde = karten.map((k) => ({ k, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.k).slice(0, 200);
    else {
      const faellig = karten.filter((k) => k.faellig && k.faellig <= tag);
      const neu = karten.filter((k) => k.fach == null).slice(0, NEU_PRO_RUNDE);
      runde = [...faellig, ...neu].slice(0, MAX_RUNDE);
    }
    const naechste = karten.filter((k) => k.faellig && k.faellig > tag).map((k) => k.faellig).sort()[0] || null;
    return { id: s.id, titel: s.titel, fach: s.fach, farbe: s.farbe, karten: runde, naechste };
  }));

  app.post("/api/luma/karten/:kid/antwort", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const [k] = await q("SELECT id, stapel_id FROM lern_karte WHERE id = $1", [id(req.params.kid)]);
    if (!k) fehler(404, "Karte nicht gefunden.");
    await stapelLaden(q, ctx, k.stapel_id);
    const bewertung = String((req.body || {}).bewertung || "");
    if (!["nochmal", "schwer", "gewusst"].includes(bewertung)) fehler(400, "Ungültige Bewertung.");
    const tag = heute();
    const [alt] = await q("SELECT fach FROM lern_stand WHERE person_id = $1 AND karte_id = $2", [ctx.personId, k.id]);
    const n = naechsterStand(alt ? alt.fach : 0, bewertung, tag);
    await q(`INSERT INTO lern_stand (person_id, karte_id, fach, faellig, richtig, falsch, zuletzt) VALUES ($1,$2,$3,$4,$5,$6, now())
      ON CONFLICT (person_id, karte_id) DO UPDATE SET fach = $3, faellig = $4, richtig = lern_stand.richtig + $5, falsch = lern_stand.falsch + $6, zuletzt = now()`,
      [ctx.personId, k.id, n.fach, n.faellig, n.richtig, n.falsch]);
    await q(`INSERT INTO lern_tag (person_id, datum, karten, richtig) VALUES ($1, $2, 1, $3)
      ON CONFLICT (person_id, datum) DO UPDATE SET karten = lern_tag.karten + 1, richtig = lern_tag.richtig + $3`, [ctx.personId, tag, n.richtig]);
    return { fach: n.fach, faellig: n.faellig };
  }));

  /* ---------- Lernpläne ---------- */
  app.post("/api/luma/plaene", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const b = req.body || {};
    const tag = heute();
    let titel = text(b.titel, 120), ziel = b.ziel_datum ? datum(b.ziel_datum, "ziel_datum") : null, uid = optId(b.unterricht_id);
    const terminId = optId(b.termin_id), pruefungId = optId(b.pruefung_id);
    // Aus einer kommenden Prüfung: Titel, Datum und Unterricht übernehmen (nur aus den eigenen Kursen)
    if (terminId || pruefungId) {
      const p = (await kommendePruefungen(q, ctx, plusTage(tag, -1), plusTage(tag, 365))).find((x) => (terminId && x.termin_id === terminId) || (!terminId && x.pruefung_id === pruefungId));
      if (!p) fehler(404, "Prüfung nicht gefunden.");
      titel = titel || `${p.fach}: ${p.titel}`.slice(0, 120); ziel = ziel || p.datum; uid = p.unterricht_id;
    }
    if (!titel) fehler(400, "Bitte dem Lernplan einen Namen geben.", "titel");
    if (!ziel) fehler(400, "Bitte das Datum der Prüfung wählen.", "ziel_datum");
    if (ziel < tag) fehler(400, "Das Datum liegt in der Vergangenheit.", "ziel_datum");
    if (uid && !ctx.unterricht.has(uid)) uid = null;
    let stapelId = optId(b.stapel_id), stapelTitel = null;
    if (stapelId) { const { s } = await stapelLaden(q, ctx, stapelId); stapelTitel = s.titel; }
    const [p] = await q("INSERT INTO lern_plan (person_id, titel, ziel_datum, unterricht_id, stapel_id, termin_id, pruefung_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [ctx.personId, titel, ziel, uid, stapelId, terminId, pruefungId]);
    const schritte = b.vorlage === false ? [] : planVorlage(tag, ziel, stapelTitel);
    let i = 0;
    for (const s of schritte) await q("INSERT INTO lern_schritt (plan_id, datum, text, position) VALUES ($1,$2,$3,$4)", [p.id, s.datum, s.text, i++]);
    return { id: p.id };
  }));

  app.get("/api/luma/plaene/:pid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const p = await planLaden(q, ctx, req.params.pid);
    const schritte = await q("SELECT id, datum::text AS datum, text, erledigt_am IS NOT NULL AS erledigt FROM lern_schritt WHERE plan_id = $1 ORDER BY datum, position", [p.id]);
    const [u] = p.unterricht_id ? await q("SELECT f.name AS fach, f.farbe, k.name AS klasse FROM unterricht u JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id WHERE u.id = $1", [p.unterricht_id]) : [];
    let stapel = null;
    if (p.stapel_id) { try { const { s } = await stapelLaden(q, ctx, p.stapel_id); stapel = { id: s.id, titel: s.titel }; } catch { stapel = null; } }
    return { id: p.id, titel: p.titel, ziel_datum: p.ziel_datum, fach: u && u.fach, farbe: u && u.farbe, klasse: u && u.klasse, stapel, schritte, heute: heute() };
  }));

  app.patch("/api/luma/plaene/:pid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const p = await planLaden(q, ctx, req.params.pid);
    const b = req.body || {};
    let stapelId = p.stapel_id;
    if (b.stapel_id !== undefined) { stapelId = optId(b.stapel_id); if (stapelId) await stapelLaden(q, ctx, stapelId); }
    await q("UPDATE lern_plan SET titel = $1, ziel_datum = $2, stapel_id = $3 WHERE id = $4",
      [b.titel !== undefined ? pflicht(b.titel, 120, "Bitte dem Lernplan einen Namen geben.", "titel") : p.titel, b.ziel_datum !== undefined ? datum(b.ziel_datum, "ziel_datum") : p.ziel_datum, stapelId, p.id]);
    return { ok: true };
  }));

  app.delete("/api/luma/plaene/:pid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const p = await planLaden(q, ctx, req.params.pid);
    await q("DELETE FROM lern_plan WHERE id = $1", [p.id]);
    return { ok: true };
  }));

  /** Alle Schritte speichern (Editor). Erledigte bleiben erledigt, solange ihre Kennung mitkommt. */
  app.put("/api/luma/plaene/:pid/schritte", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const p = await planLaden(q, ctx, req.params.pid);
    const schritte = schritteLesen((req.body || {}).schritte);
    const bestehend = new Set((await q("SELECT id FROM lern_schritt WHERE plan_id = $1", [p.id])).map((r) => r.id));
    const behalten = schritte.filter((s) => s.id && bestehend.has(s.id)).map((s) => s.id);
    await q("DELETE FROM lern_schritt WHERE plan_id = $1 AND NOT (id = ANY($2))", [p.id, behalten]);
    let i = 0;
    for (const s of schritte) {
      if (s.id && bestehend.has(s.id)) await q("UPDATE lern_schritt SET datum = $1, text = $2, position = $3 WHERE id = $4", [s.datum, s.text, i++, s.id]);
      else await q("INSERT INTO lern_schritt (plan_id, datum, text, position) VALUES ($1,$2,$3,$4)", [p.id, s.datum, s.text, i++]);
    }
    return { ok: true };
  }));

  app.post("/api/luma/schritte/:sid/erledigt", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "luma.nutzen");
    const [s] = await q("SELECT s.id, s.erledigt_am, p.person_id FROM lern_schritt s JOIN lern_plan p ON p.id = s.plan_id WHERE s.id = $1", [id(req.params.sid)]);
    if (!s || s.person_id !== ctx.personId) fehler(404, "Schritt nicht gefunden.");
    const erledigt = !!(req.body || {}).erledigt;
    await q("UPDATE lern_schritt SET erledigt_am = $1 WHERE id = $2", [erledigt ? new Date().toISOString() : null, s.id]);
    if (erledigt && !s.erledigt_am) await tagZaehlen(q, ctx.personId, "schritte", heute());
    return { ok: true, erledigt };
  }));
}
