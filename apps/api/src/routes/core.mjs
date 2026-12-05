// RESCOOL – CORE: Stundenpläne, Räume, Personal, Absenzen und Verwaltung.
// Stundenplan nach Klasse, Lehrperson oder Raum, mit Konflikten (Raum, Lehrperson oder Klasse doppelt belegt).
// Räume: Verzeichnis, Belegung eines Tages (Stundenplan mit Änderungen und Reservationen), freie Räume, Reservation.
// Personal: Verzeichnis mit Funktion, Pensum, Fächern und Lektionen pro Woche.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, darf, LEKTIONEN_STANDARD, wochentag, wochenbeginn, plusTage } from "@schule/shared";
import { id, text, datum, optDatum, heute } from "../hilfen.mjs";

const RAUM_ARTEN = ["zimmer", "labor", "informatik", "turnhalle", "aula", "musik", "gestalten", "andere"];

async function lektionenZeiten(q) {
  const [s] = await q("SELECT einstellungen FROM schule");
  const e = (s && s.einstellungen) || {};
  return Array.isArray(e.lektionen) && e.lektionen.length ? e.lektionen : LEKTIONEN_STANDARD;
}
/** Welche Lektion läuft jetzt (oder kommt als Nächstes)? */
function jetztLektion(lektionen) {
  const jetzt = new Date().toLocaleTimeString("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const laeuft = lektionen.find((l) => l.von <= jetzt && jetzt < l.bis);
  const naechste = lektionen.find((l) => l.von > jetzt);
  return { jetzt, laeuft: laeuft ? laeuft.nr : null, naechste: naechste ? naechste.nr : null };
}

/** Stundenplan-Einträge, die an diesem Tag gelten (ohne Änderungen) */
export const EINTRAG = `SELECT s.id, s.unterricht_id, s.wochentag, s.lektion, coalesce(s.raum, '') AS raum, s.woche, f.name AS fach, f.kuerzel, f.farbe,
    k.id AS klasse_id, k.name AS klasse, u.gruppe,
    coalesce((SELECT string_agg(p.kuerzel, ', ' ORDER BY p.kuerzel) FROM unterricht_lp ul JOIN person p ON p.id = ul.person_id WHERE ul.unterricht_id = u.id), '') AS lp,
    coalesce((SELECT array_agg(ul.person_id) FROM unterricht_lp ul WHERE ul.unterricht_id = u.id), '{}') AS lp_ids
  FROM stundenplan s JOIN unterricht u ON u.id = s.unterricht_id JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id
  JOIN schuljahr j ON j.id = k.schuljahr_id
  WHERE j.aktiv AND (s.gueltig_von IS NULL OR s.gueltig_von <= $1) AND (s.gueltig_bis IS NULL OR s.gueltig_bis >= $1)`;

/** Konflikte: dieselbe Lektion zweimal im selben Raum, bei derselben Lehrperson oder in derselben Klasse */
export function konflikte(eintraege) {
  const aus = [];
  const nachSlot = new Map();
  for (const e of eintraege) { const k = `${e.wochentag}:${e.lektion}`; if (!nachSlot.has(k)) nachSlot.set(k, []); nachSlot.get(k).push(e); }
  for (const liste of nachSlot.values()) {
    for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
      const a = liste[i], b = liste[j];
      if (a.woche !== "alle" && b.woche !== "alle" && a.woche !== b.woche) continue;
      const basis = { wochentag: a.wochentag, lektion: a.lektion, ids: [a.id, b.id], text: `${a.fach} ${a.klasse} und ${b.fach} ${b.klasse}` };
      if (a.raum && a.raum === b.raum) aus.push({ ...basis, art: "raum", wer: a.raum });
      const gemeinsam = a.lp_ids.filter((x) => b.lp_ids.includes(x));
      if (gemeinsam.length) aus.push({ ...basis, art: "lehrperson", wer: a.lp.split(", ").find((k) => b.lp.split(", ").includes(k)) || a.lp, person_ids: gemeinsam });
      if (a.klasse_id === b.klasse_id && (!a.gruppe || !b.gruppe)) aus.push({ ...basis, art: "klasse", wer: a.klasse });
    }
  }
  return aus;
}

/** Belegung aller Räume an einem Tag: Stundenplan mit Änderungen (Ausfall, Raumwechsel, Zusatz) und Reservationen */
async function belegung(q, tag) {
  const wt = wochentag(tag);
  const plan = (await q(EINTRAG + " AND s.wochentag = $2", [tag, wt])).map((e) => ({ ...e, quelle: "plan" }));
  const aend = await q(`SELECT a.*, f.name AS fach, f.kuerzel, f.farbe, k.name AS klasse FROM stundenplan_aenderung a JOIN unterricht u ON u.id = a.unterricht_id
    JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id WHERE a.datum = $1`, [tag]);
  const lektionen = [];
  for (const e of plan) {
    const a = aend.find((x) => x.unterricht_id === e.unterricht_id && x.lektion === e.lektion);
    if (a && a.art === "ausfall") continue;
    lektionen.push(a && a.art === "raum" ? { ...e, raum: a.raum || "", geaendert: true } : e);
  }
  for (const a of aend.filter((x) => x.art === "zusatz" && x.raum)) lektionen.push({ id: a.id, lektion: a.lektion, raum: a.raum, fach: a.fach, kuerzel: a.kuerzel, farbe: a.farbe, klasse: a.klasse, lp: "", quelle: "zusatz" });
  const reservationen = await q(`SELECT r.id, r.raum_id, r.von, r.bis, r.zweck, r.person_id, o.name AS raum, p.vorname, p.nachname, p.kuerzel
    FROM raum_reservation r JOIN raum_ort o ON o.id = r.raum_id LEFT JOIN person p ON p.id = r.person_id WHERE r.datum = $1 ORDER BY r.von`, [tag]);
  return { lektionen, reservationen };
}

function raumBelegt(bel, raum, von, bis, ohne = null) {
  const l = bel.lektionen.find((e) => e.raum === raum.name && e.lektion >= von && e.lektion <= bis);
  if (l) return `${l.lektion}. Lektion: ${l.fach} ${l.klasse}`;
  const r = bel.reservationen.find((x) => x.raum_id === raum.id && x.id !== ohne && x.von <= bis && x.bis >= von);
  if (r) return `${r.von === r.bis ? `${r.von}.` : `${r.von}.–${r.bis}.`} Lektion: ${r.zweck}`;
  return null;
}

const personalSql = `SELECT p.id, p.vorname, p.nachname, p.kuerzel, p.email,
    array(SELECT r.art FROM rolle r WHERE r.person_id = p.id AND r.art IN ('admin','schulleitung','lehrperson') AND (r.gueltig_bis IS NULL OR r.gueltig_bis >= current_date) ORDER BY r.art) AS rollen,
    coalesce(pe.funktion, '') AS funktion, pe.pensum, coalesce(pe.telefon, '') AS telefon, coalesce(pe.buero, '') AS buero, pe.eintritt::text AS eintritt,
    array(SELECT DISTINCT f.kuerzel FROM unterricht_lp ul JOIN unterricht u ON u.id = ul.unterricht_id JOIN klasse k ON k.id = u.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id
      JOIN fach f ON f.id = u.fach_id WHERE ul.person_id = p.id AND j.aktiv ORDER BY f.kuerzel) AS faecher,
    array(SELECT k.name FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id WHERE j.aktiv AND k.klassenlehrperson_id = p.id ORDER BY k.name) AS klp,
    (SELECT count(*)::int FROM stundenplan s JOIN unterricht_lp ul ON ul.unterricht_id = s.unterricht_id JOIN unterricht u ON u.id = s.unterricht_id
      JOIN klasse k ON k.id = u.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id WHERE ul.person_id = p.id AND j.aktiv AND s.woche = 'alle'
      AND (s.gueltig_von IS NULL OR s.gueltig_von <= current_date) AND (s.gueltig_bis IS NULL OR s.gueltig_bis >= current_date)) AS lektionen
  FROM person p LEFT JOIN personal pe ON pe.person_id = p.id
  WHERE p.status = 'aktiv' AND EXISTS (SELECT 1 FROM rolle r WHERE r.person_id = p.id AND r.art IN ('admin','schulleitung','lehrperson') AND (r.gueltig_bis IS NULL OR r.gueltig_bis >= current_date))`;

function raumEingabe(b) {
  const name = text(b.name, 30);
  if (!name) fehler(400, "Bitte den Namen des Raums angeben, z. B. «A12».", "name");
  const plaetze = b.plaetze === "" || b.plaetze == null ? null : Number(b.plaetze);
  if (plaetze !== null && !(Number.isInteger(plaetze) && plaetze >= 0 && plaetze <= 2000)) fehler(400, "Plätze: eine ganze Zahl bis 2000.", "plaetze");
  return { name, gebaeude: text(b.gebaeude, 40), art: RAUM_ARTEN.includes(b.art) ? b.art : "zimmer", plaetze, ausstattung: text(b.ausstattung, 300), reservierbar: b.reservierbar !== false, aktiv: b.aktiv !== false };
}

export default async function (app) {
  /* ---------- Heute ---------- */
  app.get("/api/core", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "core.nutzen");
    const tag = heute(), lektionen = await lektionenZeiten(q), zeit = jetztLektion(lektionen);
    const bel = await belegung(q, tag);
    const raeume = await q("SELECT id, name, art, plaetze FROM raum_ort WHERE aktiv ORDER BY name");
    const nr = zeit.laeuft || zeit.naechste;
    const frei = nr ? raeume.filter((r) => !raumBelegt(bel, r, nr, nr)) : [];
    const aenderungen = await q(`SELECT a.id, a.lektion, a.art, a.raum, a.text, f.name AS fach, f.farbe, k.name AS klasse, v.kuerzel AS vertretung
      FROM stundenplan_aenderung a JOIN unterricht u ON u.id = a.unterricht_id JOIN fach f ON f.id = u.fach_id JOIN klasse k ON k.id = u.klasse_id
      LEFT JOIN person v ON v.id = a.vertretung_id WHERE a.datum = $1 ORDER BY a.lektion, k.name`, [tag]);
    const alle = await q(EINTRAG, [tag]);
    const [p] = await q(`SELECT count(*)::int AS n FROM (${personalSql}) x`);
    let absenzen = null;
    if (darf(ctx, "absenz.klasse")) {
      const [a] = await q(`SELECT count(DISTINCT schueler_id)::int AS personen, count(*) FILTER (WHERE art = 'verspaetet')::int AS verspaetet FROM absenz WHERE datum = $1`, [tag]);
      const [e] = await q("SELECT count(*)::int AS n FROM entschuldigung WHERE status = 'eingereicht'");
      absenzen = { ...a, offeneEntschuldigungen: e.n };
    }
    return { datum: tag, lektionen, zeit, aenderungen, freieRaeume: frei.map((r) => ({ id: r.id, name: r.name, art: r.art, plaetze: r.plaetze })), freiIn: nr,
      zahlen: { personal: p.n, raeume: raeume.length, lektionenHeute: bel.lektionen.length, reservationenHeute: bel.reservationen.length, konflikte: konflikte(alle).length },
      absenzen, darf: { stundenplan: darf(ctx, "stundenplan.verwalten"), aendern: darf(ctx, "stundenplan.aendern"), raeume: darf(ctx, "core.raeume"), personal: darf(ctx, "core.personal"),
        absenzen: darf(ctx, "absenz.klasse"), verwalten: darf(ctx, "klasse.verwalten"),
        leitung: ctx.rollen.has("admin") || ctx.rollen.has("schulleitung"), klp: !!(ctx.klp && ctx.klp.size), lehrperson: ctx.rollen.has("lehrperson"), einstellungen: darf(ctx, "schule.einstellungen"), protokoll: darf(ctx, "protokoll.lesen"), zeugnisse: darf(ctx, "zeugnis.erstellen") } };
  }));

  /* ---------- Stundenplan ---------- */
  app.get("/api/core/stundenplan", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "core.nutzen");
    const tag = req.query.datum ? datum(req.query.datum) : heute();
    const sicht = ["klasse", "lehrperson", "raum"].includes(req.query.sicht) ? req.query.sicht : "klasse";
    const alle = await q(EINTRAG + " ORDER BY s.wochentag, s.lektion", [tag]);
    const k = konflikte(alle);
    const klassen = await q("SELECT k.id, k.name FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id WHERE j.aktiv ORDER BY k.name");
    const lehrpersonen = await q(`SELECT p.id, p.vorname, p.nachname, p.kuerzel FROM person p WHERE p.status = 'aktiv'
      AND EXISTS (SELECT 1 FROM rolle r WHERE r.person_id = p.id AND r.art = 'lehrperson') ORDER BY p.nachname, p.vorname`);
    const orte = await q("SELECT id, name, art, plaetze FROM raum_ort WHERE aktiv ORDER BY name");
    const raeume = [...new Set([...orte.map((r) => r.name), ...alle.map((e) => e.raum).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    let wahl = req.query.id || null;
    if (sicht === "klasse" && !wahl) wahl = klassen[0]?.id || null;
    if (sicht === "lehrperson" && !wahl) wahl = lehrpersonen.find((p) => p.id === ctx.personId)?.id || lehrpersonen[0]?.id || null;
    if (sicht === "raum" && !wahl) wahl = raeume[0] || null;
    const eintraege = alle.filter((e) => sicht === "klasse" ? e.klasse_id === wahl : sicht === "lehrperson" ? e.lp_ids.includes(wahl) : e.raum === wahl);
    const ids = new Set(eintraege.map((e) => e.id));
    const unterricht = sicht === "klasse" && wahl && darf(ctx, "stundenplan.verwalten")
      ? await q(`SELECT u.id, f.name AS fach, f.kuerzel, f.farbe, u.gruppe, coalesce((SELECT string_agg(p.kuerzel, ', ') FROM unterricht_lp ul JOIN person p ON p.id = ul.person_id WHERE ul.unterricht_id = u.id), '') AS lp
          FROM unterricht u JOIN fach f ON f.id = u.fach_id WHERE u.klasse_id = $1 ORDER BY f.name`, [id(wahl)]) : [];
    return { datum: tag, sicht, wahl, lektionen: await lektionenZeiten(q), eintraege: eintraege.map(({ lp_ids, ...e }) => e),
      konflikte: k.filter((x) => x.ids.some((i) => ids.has(i))).map(({ person_ids, ...x }) => x), konflikteGesamt: k.length,
      klassen, lehrpersonen: lehrpersonen.map((p) => ({ id: p.id, name: `${p.vorname} ${p.nachname}`, kuerzel: p.kuerzel })), raeume, orte, unterricht,
      darf: { verwalten: darf(ctx, "stundenplan.verwalten") } };
  }));
  // Lektion verschieben oder Raum ändern (Ziehen im Raster)
  app.patch("/api/core/stundenplan/:sid", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "stundenplan.verwalten");
    const [s] = await q("SELECT * FROM stundenplan WHERE id = $1", [id(req.params.sid)]);
    if (!s) fehler(404, "Lektion nicht gefunden.");
    const b = req.body || {};
    const wt = b.wochentag == null ? s.wochentag : Number(b.wochentag), l = b.lektion == null ? s.lektion : Number(b.lektion);
    if (!(wt >= 1 && wt <= 6) || !(l >= 1 && l <= 16)) fehler(400, "Bitte Tag und Lektion wählen.");
    const raum = b.raum === undefined ? s.raum : text(b.raum, 30) || null;
    try {
      const [n] = await q("UPDATE stundenplan SET wochentag = $2, lektion = $3, raum = $4, quelle = 'manuell' WHERE id = $1 RETURNING *", [s.id, wt, l, raum]);
      await protokolliere(q, req, "stundenplan.verschoben", "stundenplan", s.id, { wochentag: s.wochentag, lektion: s.lektion, raum: s.raum }, { wochentag: wt, lektion: l, raum });
      return n;
    } catch (e) { if (e.code === "23505") fehler(409, "Zu dieser Zeit ist dieser Unterricht schon eingetragen."); throw e; }
  }));

  /* ---------- Räume ---------- */
  app.get("/api/core/raeume", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "core.nutzen");
    const tag = req.query.datum ? datum(req.query.datum) : heute();
    const lektionen = await lektionenZeiten(q);
    const orte = await q("SELECT * FROM raum_ort ORDER BY aktiv DESC, name");
    const bel = await belegung(q, tag);
    const raeume = orte.map((r) => ({
      ...r,
      belegung: [...bel.lektionen.filter((e) => e.raum === r.name).map((e) => ({ art: "lektion", von: e.lektion, bis: e.lektion, text: `${e.fach} ${e.klasse}`, wer: e.lp, farbe: e.farbe, geaendert: !!e.geaendert })),
        ...bel.reservationen.filter((x) => x.raum_id === r.id).map((x) => ({ art: "reservation", id: x.id, von: x.von, bis: x.bis, text: x.zweck, wer: x.kuerzel || (x.vorname ? `${x.vorname} ${x.nachname}` : ""),
          eigene: x.person_id === ctx.personId }))].sort((a, b) => a.von - b.von),
    }));
    // Räume, die im Stundenplan vorkommen, aber noch nicht erfasst sind
    const unbekannt = [...new Set(bel.lektionen.map((e) => e.raum).filter((n) => n && !orte.some((o) => o.name === n)))].sort();
    return { datum: tag, lektionen, zeit: tag === heute() ? jetztLektion(lektionen) : null, raeume, unbekannt, arten: RAUM_ARTEN,
      darf: { verwalten: darf(ctx, "core.raeume"), reservieren: darf(ctx, "core.reservieren") } };
  }));
  app.post("/api/core/raeume", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.raeume");
    const r = raumEingabe(req.body || {});
    try {
      const [n] = await q("INSERT INTO raum_ort (name, gebaeude, art, plaetze, ausstattung, reservierbar, aktiv) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [r.name, r.gebaeude, r.art, r.plaetze, r.ausstattung, r.reservierbar, r.aktiv]);
      await protokolliere(q, req, "raum.erstellt", "raum_ort", n.id, null, { name: r.name });
      return n;
    } catch (e) { if (e.code === "23505") fehler(409, "Diesen Raum gibt es schon.", "name"); throw e; }
  }));
  app.patch("/api/core/raeume/:rid", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.raeume");
    const [alt] = await q("SELECT * FROM raum_ort WHERE id = $1", [id(req.params.rid)]);
    if (!alt) fehler(404, "Raum nicht gefunden.");
    const r = raumEingabe({ ...alt, ...(req.body || {}) });
    try {
      const [n] = await q("UPDATE raum_ort SET name = $2, gebaeude = $3, art = $4, plaetze = $5, ausstattung = $6, reservierbar = $7, aktiv = $8 WHERE id = $1 RETURNING *",
        [alt.id, r.name, r.gebaeude, r.art, r.plaetze, r.ausstattung, r.reservierbar, r.aktiv]);
      // Umbenannt: Stundenplan mitziehen
      if (r.name !== alt.name) await q("UPDATE stundenplan SET raum = $2 WHERE raum = $1", [alt.name, r.name]);
      await protokolliere(q, req, "raum.geaendert", "raum_ort", alt.id, { name: alt.name }, { name: r.name });
      return n;
    } catch (e) { if (e.code === "23505") fehler(409, "Diesen Raum gibt es schon.", "name"); throw e; }
  }));
  app.delete("/api/core/raeume/:rid", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.raeume");
    const [r] = await q("SELECT * FROM raum_ort WHERE id = $1", [id(req.params.rid)]);
    if (!r) fehler(404, "Raum nicht gefunden.");
    const [n] = await q("SELECT count(*)::int AS n FROM stundenplan WHERE raum = $1", [r.name]);
    if (n.n) fehler(409, `Der Raum steht noch ${n.n}-mal im Stundenplan. Stellen Sie ihn stattdessen auf «nicht aktiv».`);
    await q("DELETE FROM raum_ort WHERE id = $1", [r.id]);
    await protokolliere(q, req, "raum.geloescht", "raum_ort", r.id, { name: r.name }, null);
    return { ok: true };
  }));
  app.post("/api/core/raeume/:rid/reservationen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.reservieren");
    const [r] = await q("SELECT * FROM raum_ort WHERE id = $1 AND aktiv", [id(req.params.rid)]);
    if (!r) fehler(404, "Raum nicht gefunden.");
    if (!r.reservierbar && !darf(req.ctx, "core.raeume")) fehler(403, "Dieser Raum lässt sich nicht reservieren.");
    const b = req.body || {};
    const tag = datum(b.datum);
    if (tag < heute()) fehler(400, "Reservationen nur für heute oder später.", "datum");
    if (tag > plusTage(heute(), 366)) fehler(400, "Höchstens ein Jahr im Voraus.", "datum");
    const von = Number(b.von), bis = Number(b.bis ?? b.von);
    if (!(von >= 1 && von <= 16 && bis >= von && bis <= 16)) fehler(400, "Bitte die Lektionen wählen.", "von");
    const zweck = text(b.zweck, 120) || fehler(400, "Wofür brauchen Sie den Raum?", "zweck");
    const besetzt = raumBelegt(await belegung(q, tag), r, von, bis);
    if (besetzt) fehler(409, `${r.name} ist schon belegt (${besetzt}).`);
    const [n] = await q("INSERT INTO raum_reservation (raum_id, datum, von, bis, zweck, person_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [r.id, tag, von, bis, zweck, req.ctx.personId]);
    await protokolliere(q, req, "raum.reserviert", "raum_reservation", n.id, null, { raum: r.name, datum: tag, von, bis });
    return n;
  }));
  app.delete("/api/core/reservationen/:id", geschuetzt(async (req, res, q) => {
    const [r] = await q("SELECT * FROM raum_reservation WHERE id = $1", [id(req.params.id)]);
    if (!r) fehler(404, "Reservation nicht gefunden.");
    if (r.person_id !== req.ctx.personId && !darf(req.ctx, "core.raeume")) fehler(403, "Nur wer reserviert hat, kann die Reservation löschen.");
    await q("DELETE FROM raum_reservation WHERE id = $1", [r.id]);
    return { ok: true };
  }));

  /* ---------- Personal ---------- */
  app.get("/api/core/personal", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.nutzen");
    const liste = await q(personalSql + " ORDER BY p.nachname, p.vorname");
    const intern = darf(req.ctx, "core.personal");
    return { personal: liste.map((p) => intern ? p : { ...p, pensum: null, eintritt: null }), darf: { verwalten: intern } };
  }));
  app.get("/api/core/personal/:pid", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.nutzen");
    const [p] = await q(personalSql + " AND p.id = $1", [id(req.params.pid)]);
    if (!p) fehler(404, "Person nicht gefunden.");
    const intern = darf(req.ctx, "core.personal");
    const tag = heute();
    const plan = (await q(EINTRAG + " AND EXISTS (SELECT 1 FROM unterricht_lp ul WHERE ul.unterricht_id = s.unterricht_id AND ul.person_id = $2) ORDER BY s.wochentag, s.lektion", [tag, p.id])).map(({ lp_ids, ...e }) => e);
    return { ...p, ...(intern ? {} : { pensum: null, eintritt: null }), stundenplan: plan, lektionenZeiten: await lektionenZeiten(q), darf: { verwalten: intern } };
  }));
  app.patch("/api/core/personal/:pid", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "core.personal");
    const [p] = await q(personalSql + " AND p.id = $1", [id(req.params.pid)]);
    if (!p) fehler(404, "Person nicht gefunden.");
    const b = req.body || {};
    const pensum = b.pensum === "" || b.pensum == null ? null : Number(b.pensum);
    if (pensum !== null && !(Number.isInteger(pensum) && pensum >= 0 && pensum <= 100)) fehler(400, "Pensum: eine ganze Zahl von 0 bis 100.", "pensum");
    const neu = { funktion: text(b.funktion, 80), pensum, telefon: text(b.telefon, 30), buero: text(b.buero, 40), eintritt: optDatum(b.eintritt, "eintritt") };
    await q(`INSERT INTO personal (person_id, funktion, pensum, telefon, buero, eintritt) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (person_id) DO UPDATE SET funktion = $2, pensum = $3, telefon = $4, buero = $5, eintritt = $6, geaendert_am = now()`,
      [p.id, neu.funktion, neu.pensum, neu.telefon, neu.buero, neu.eintritt]);
    await protokolliere(q, req, "personal.geaendert", "person", p.id, { funktion: p.funktion, pensum: p.pensum }, { funktion: neu.funktion, pensum: neu.pensum });
    return { ok: true };
  }));

  /* ---------- Absenzen (Übersicht der Schule) ---------- */
  app.get("/api/core/absenzen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "absenz.klasse");
    const tag = req.query.datum ? datum(req.query.datum) : heute();
    const montag = wochenbeginn(tag);
    const klassen = await q(`SELECT k.id, k.name, (SELECT count(*)::int FROM klasse_schueler ks WHERE ks.klasse_id = k.id AND (ks.bis IS NULL OR ks.bis >= current_date)) AS schueler,
        coalesce(p.kuerzel, '') AS klp,
        (SELECT count(DISTINCT a.schueler_id)::int FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id AND ks.klasse_id = k.id WHERE a.datum = $1 AND a.art = 'abwesend') AS heute,
        (SELECT count(*)::int FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id AND ks.klasse_id = k.id WHERE a.datum = $1 AND a.art = 'verspaetet') AS verspaetet,
        (SELECT count(*)::int FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id AND ks.klasse_id = k.id WHERE a.datum BETWEEN $2 AND $1 AND a.art = 'abwesend') AS woche,
        (SELECT count(*)::int FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id AND ks.klasse_id = k.id WHERE a.status = 'offen') AS offen,
        (SELECT count(*)::int FROM absenz a JOIN klasse_schueler ks ON ks.person_id = a.schueler_id AND ks.klasse_id = k.id WHERE a.status = 'unentschuldigt') AS unentschuldigt,
        (SELECT count(*)::int FROM entschuldigung e JOIN klasse_schueler ks ON ks.person_id = e.schueler_id AND ks.klasse_id = k.id WHERE e.status = 'eingereicht') AS entschuldigungen
      FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id LEFT JOIN person p ON p.id = k.klassenlehrperson_id WHERE j.aktiv ORDER BY k.name`, [tag, montag]);
    const fehlen = await q(`SELECT p.id, p.vorname, p.nachname, k.name AS klasse, array_agg(a.lektion ORDER BY a.lektion) FILTER (WHERE a.lektion IS NOT NULL) AS lektionen,
        bool_or(a.status = 'entschuldigt') AS entschuldigt
      FROM absenz a JOIN person p ON p.id = a.schueler_id JOIN klasse_schueler ks ON ks.person_id = p.id JOIN klasse k ON k.id = ks.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id
      WHERE j.aktiv AND a.datum = $1 AND a.art = 'abwesend' GROUP BY p.id, k.name ORDER BY k.name, p.nachname`, [tag]);
    return { datum: tag, klassen, fehlen };
  }));
}
