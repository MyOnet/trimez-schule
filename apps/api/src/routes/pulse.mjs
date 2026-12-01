// PULSE: Nachrichten, Klassenchats, Gruppen und Zusammenarbeit.
// Kontakte: Schüler/innen schreiben der eigenen Klasse und den eigenen Lehrpersonen; Lehrpersonen, Schulleitung und
// Administration den eigenen Schüler/innen und dem ganzen Kollegium. Eltern haben kein PULSE.
// Klassenchats: einer pro Klasse, Mitglieder ergeben sich aus der Klasse (Schüler/innen) und dem Unterricht (Lehrpersonen).
// Lehrpersonen moderieren: Nachrichten löschen, anheften, «nur Lehrpersonen schreiben». Die Administration liest keine Gespräche.
import { pushVormerken } from "../push.mjs";
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe } from "@schule/shared";
import { id, optId, text, pflicht } from "../hilfen.mjs";

const MAX_GRUPPE = 60;
const SEITE = 80;
const istPersonal = (ctx) => ctx.rollen.has("lehrperson") || ctx.rollen.has("schulleitung") || ctx.rollen.has("admin");

/** Personen, denen die angemeldete Person schreiben darf */
export async function kontakte(q, ctx) {
  const liste = new Map();
  const add = (rows, rolle) => { for (const r of rows) if (r.id !== ctx.personId && !liste.has(r.id)) liste.set(r.id, { ...r, rolle }); };
  if (ctx.rollen.has("schueler")) {
    add(await q(`SELECT p.id, p.vorname, p.nachname, k.name AS klasse FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id JOIN klasse k ON k.id = ks.klasse_id
      WHERE ks.klasse_id IN (SELECT klasse_id FROM klasse_schueler WHERE person_id = $1 AND (bis IS NULL OR bis >= current_date))
        AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= current_date)`, [ctx.personId]), "schueler");
    add(await q(`SELECT DISTINCT p.id, p.vorname, p.nachname, NULL::text AS klasse FROM unterricht_lp ul JOIN person p ON p.id = ul.person_id
      WHERE ul.unterricht_id = ANY($1) AND p.status = 'aktiv' AND (ul.bis IS NULL OR ul.bis >= current_date)`, [[...ctx.unterricht]]), "lehrperson");
  }
  if (istPersonal(ctx)) {
    add(await q(`SELECT DISTINCT p.id, p.vorname, p.nachname, NULL::text AS klasse FROM rolle r JOIN person p ON p.id = r.person_id
      WHERE r.art IN ('lehrperson','schulleitung','admin') AND p.status = 'aktiv' AND (r.gueltig_bis IS NULL OR r.gueltig_bis >= current_date)`), "lehrperson");
    const klassen = [...new Set([...ctx.klp, ...(await q("SELECT DISTINCT u.klasse_id FROM unterricht u WHERE u.id = ANY($1)", [[...ctx.lehrt]])).map((r) => r.klasse_id)])];
    add(await q(`SELECT p.id, p.vorname, p.nachname, k.name AS klasse FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id JOIN klasse k ON k.id = ks.klasse_id
      WHERE ks.klasse_id = ANY($1) AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= current_date)`, [klassen]), "schueler");
  }
  return [...liste.values()].sort((a, b) => (a.rolle === b.rolle ? 0 : a.rolle === "lehrperson" ? -1 : 1) || a.nachname.localeCompare(b.nachname, "de") || a.vorname.localeCompare(b.vorname, "de"));
}

/** Klassen, deren Klassenchat die Person sieht, und ob sie ihn leitet (Lehrperson der Klasse) */
async function meineKlassen(q, ctx) {
  const rows = await q(`SELECT k.id, k.name, false AS leitung FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id
      WHERE ks.person_id = $1 AND j.aktiv AND (ks.bis IS NULL OR ks.bis >= current_date)
    UNION SELECT k.id, k.name, true FROM klasse k JOIN schuljahr j ON j.id = k.schuljahr_id
      WHERE j.aktiv AND (k.klassenlehrperson_id = $1 OR k.id IN (SELECT u.klasse_id FROM unterricht u WHERE u.id = ANY($2)))`, [ctx.personId, [...ctx.lehrt]]);
  const m = new Map();
  for (const r of rows) m.set(r.id, { ...r, leitung: (m.get(r.id) && m.get(r.id).leitung) || r.leitung });
  return [...m.values()];
}

/** Mitglieder eines Klassenchats: Schüler/innen der Klasse und Lehrpersonen, die dort unterrichten (oder die Klasse führen) */
async function klassenMitglieder(q, klasseId) {
  return q(`SELECT p.id, p.vorname, p.nachname, false AS leitung FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id
      WHERE ks.klasse_id = $1 AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= current_date)
    UNION SELECT p.id, p.vorname, p.nachname, true FROM person p WHERE p.status = 'aktiv' AND (p.id = (SELECT klassenlehrperson_id FROM klasse WHERE id = $1)
      OR p.id IN (SELECT ul.person_id FROM unterricht_lp ul JOIN unterricht u ON u.id = ul.unterricht_id WHERE u.klasse_id = $1 AND (ul.bis IS NULL OR ul.bis >= current_date)))
    ORDER BY leitung DESC, nachname, vorname`, [klasseId]);
}

/** Klassenchats der eigenen Klassen anlegen (falls nötig) und die eigene Mitgliedschaft sicherstellen */
async function klassenchatsSichern(q, ctx) {
  for (const k of await meineKlassen(q, ctx)) {
    await q(`INSERT INTO gespraech (art, titel, klasse_id) VALUES ('klasse', $1, $2) ON CONFLICT (klasse_id) WHERE art = 'klasse' DO NOTHING`, [`Klasse ${k.name}`, k.id]);
    const [g] = await q("SELECT id FROM gespraech WHERE art = 'klasse' AND klasse_id = $1", [k.id]);
    await q(`INSERT INTO gespraech_mitglied (gespraech_id, person_id, leitung, gelesen_bis) VALUES ($1, $2, $3, '-infinity')
      ON CONFLICT (gespraech_id, person_id) DO UPDATE SET leitung = $3`, [g.id, ctx.personId, k.leitung]);
  }
}

/** Zugang zu einem Gespräch. Klassenchats: Zugehörigkeit zur Klasse zählt, nicht ein alter Eintrag. */
async function zugang(q, ctx, gid) {
  const [g] = await q("SELECT * FROM gespraech WHERE id = $1", [id(gid)]);
  if (!g) fehler(404, "Gespräch nicht gefunden.");
  if (g.art === "klasse") {
    const k = (await meineKlassen(q, ctx)).find((x) => x.id === g.klasse_id);
    if (!k) fehler(404, "Gespräch nicht gefunden.");
    await q(`INSERT INTO gespraech_mitglied (gespraech_id, person_id, leitung, gelesen_bis) VALUES ($1,$2,$3,'-infinity') ON CONFLICT (gespraech_id, person_id) DO UPDATE SET leitung = $3`, [g.id, ctx.personId, k.leitung]);
    return { g, leitung: k.leitung };
  }
  const [m] = await q("SELECT * FROM gespraech_mitglied WHERE gespraech_id = $1 AND person_id = $2", [g.id, ctx.personId]);
  if (!m) fehler(404, "Gespräch nicht gefunden.");
  return { g, leitung: m.leitung };
}

const nachrichtAus = (n) => ({ id: n.id, autor_id: n.autor_id, autor: n.autor, text: n.geloescht_am ? "" : n.text, geloescht: !!n.geloescht_am, bearbeitet: !!n.bearbeitet_am,
  erstellt_am: n.erstellt_am, antwort: n.antwort_auf ? { id: n.antwort_auf, autor: n.antwort_autor, text: n.antwort_geloescht ? "" : (n.antwort_text || "").slice(0, 160) } : null });
const NACHRICHT_SQL = `SELECT n.*, p.vorname || ' ' || p.nachname AS autor, a.text AS antwort_text, a.geloescht_am IS NOT NULL AS antwort_geloescht, pa.vorname || ' ' || pa.nachname AS antwort_autor
  FROM nachricht n LEFT JOIN person p ON p.id = n.autor_id LEFT JOIN nachricht a ON a.id = n.antwort_auf LEFT JOIN person pa ON pa.id = a.autor_id`;

export default async function (app) {
  /* ---------- Liste der Gespräche ---------- */
  app.get("/api/pulse", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    await klassenchatsSichern(q, ctx);
    const rows = await q(`SELECT g.id, g.art, g.titel, g.klasse_id, g.nur_leitung, g.letzte_am, m.leitung, m.stumm,
        (SELECT count(*)::int FROM nachricht n WHERE n.gespraech_id = g.id AND n.erstellt_am > m.gelesen_bis AND n.autor_id IS DISTINCT FROM $1 AND n.geloescht_am IS NULL) AS ungelesen,
        (SELECT json_build_object('text', CASE WHEN n.geloescht_am IS NULL THEN left(n.text, 120) ELSE '' END, 'geloescht', n.geloescht_am IS NOT NULL, 'autor', p.vorname, 'eigen', n.autor_id = $1, 'am', n.erstellt_am)
           FROM nachricht n LEFT JOIN person p ON p.id = n.autor_id WHERE n.gespraech_id = g.id ORDER BY n.erstellt_am DESC LIMIT 1) AS letzte,
        (SELECT json_build_object('id', p.id, 'vorname', p.vorname, 'nachname', p.nachname) FROM gespraech_mitglied x JOIN person p ON p.id = x.person_id
           WHERE x.gespraech_id = g.id AND x.person_id <> $1 AND g.art = 'direkt' LIMIT 1) AS partner,
        (SELECT count(*)::int FROM gespraech_mitglied x WHERE x.gespraech_id = g.id) AS mitglieder
      FROM gespraech g JOIN gespraech_mitglied m ON m.gespraech_id = g.id AND m.person_id = $1
      ORDER BY g.letzte_am DESC`, [ctx.personId]);
    // Klassenchats nur, solange man zur Klasse gehört
    const klassen = new Set((await meineKlassen(q, ctx)).map((k) => k.id));
    return rows.filter((g) => g.art !== "klasse" || klassen.has(g.klasse_id)).map((g) => ({ ...g, titel: g.art === "direkt" && g.partner ? `${g.partner.vorname} ${g.partner.nachname}` : g.titel }));
  }));

  app.get("/api/pulse/ungelesen", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx;
    if (!ctx.rollen.has("schueler") && !istPersonal(ctx)) return { ungelesen: 0 };
    const klassen = (await meineKlassen(q, ctx)).map((k) => k.id);
    const [r] = await q(`SELECT count(*)::int AS n FROM nachricht n JOIN gespraech g ON g.id = n.gespraech_id
      JOIN gespraech_mitglied m ON m.gespraech_id = g.id AND m.person_id = $1
      WHERE n.erstellt_am > m.gelesen_bis AND n.autor_id IS DISTINCT FROM $1 AND n.geloescht_am IS NULL AND NOT m.stumm
        AND (g.art <> 'klasse' OR g.klasse_id = ANY($2))`, [ctx.personId, klassen]);
    return { ungelesen: r.n };
  }));

  app.get("/api/pulse/kontakte", geschuetzt(async (req, res, q) => { pruefe(req.ctx, "pulse.nutzen"); return kontakte(q, req.ctx); }));

  /* ---------- Neue Gespräche ---------- */
  app.post("/api/pulse/direkt", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const pid = id((req.body || {}).person_id);
    if (!(await kontakte(q, ctx)).some((k) => k.id === pid)) fehler(403, "Dieser Person können Sie hier nicht schreiben.");
    const schluessel = [ctx.personId, pid].sort().join(":");
    await q("INSERT INTO gespraech (art, direkt_schluessel, erstellt_von) VALUES ('direkt', $1, $2) ON CONFLICT (schule_id, direkt_schluessel) WHERE art = 'direkt' DO NOTHING", [schluessel, ctx.personId]);
    const [g] = await q("SELECT id FROM gespraech WHERE art = 'direkt' AND direkt_schluessel = $1", [schluessel]);
    for (const p of [ctx.personId, pid]) await q("INSERT INTO gespraech_mitglied (gespraech_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [g.id, p]);
    return { id: g.id };
  }));

  app.post("/api/pulse/gruppen", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const b = req.body || {};
    const titel = pflicht(b.titel, 80, "Bitte der Gruppe einen Namen geben.", "titel");
    const erlaubt = new Set((await kontakte(q, ctx)).map((k) => k.id));
    const mitglieder = [...new Set((Array.isArray(b.mitglieder) ? b.mitglieder : []).map(id))];
    if (!mitglieder.length) fehler(400, "Bitte mindestens eine Person auswählen.", "mitglieder");
    if (mitglieder.length + 1 > MAX_GRUPPE) fehler(400, `Höchstens ${MAX_GRUPPE} Personen pro Gruppe.`, "mitglieder");
    if (mitglieder.some((m) => !erlaubt.has(m))) fehler(403, "Einige dieser Personen können Sie nicht in eine Gruppe aufnehmen.");
    const [g] = await q("INSERT INTO gespraech (art, titel, erstellt_von) VALUES ('gruppe', $1, $2) RETURNING id", [titel, ctx.personId]);
    await q("INSERT INTO gespraech_mitglied (gespraech_id, person_id, leitung) VALUES ($1,$2,true)", [g.id, ctx.personId]);
    for (const m of mitglieder) await q("INSERT INTO gespraech_mitglied (gespraech_id, person_id, gelesen_bis) VALUES ($1,$2,'-infinity')", [g.id, m]);
    return { id: g.id };
  }));

  /* ---------- Ein Gespräch: Verlauf (oder nur Neues seit «nach») ---------- */
  app.get("/api/pulse/:gid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const { g, leitung } = await zugang(q, ctx, req.params.gid);
    const nach = req.query && req.query.nach ? new Date(String(req.query.nach)) : null;
    const vor = req.query && req.query.vor ? new Date(String(req.query.vor)) : null;
    let liste;
    if (nach && !isNaN(nach)) liste = await q(`${NACHRICHT_SQL} WHERE n.gespraech_id = $1 AND (n.erstellt_am > $2 OR n.bearbeitet_am > $2 OR n.geloescht_am > $2) ORDER BY n.erstellt_am`, [g.id, nach.toISOString()]);
    else liste = (await q(`${NACHRICHT_SQL} WHERE n.gespraech_id = $1 ${vor && !isNaN(vor) ? "AND n.erstellt_am < $3" : ""} ORDER BY n.erstellt_am DESC LIMIT $2`, vor && !isNaN(vor) ? [g.id, SEITE, vor.toISOString()] : [g.id, SEITE])).reverse();
    await q("UPDATE gespraech_mitglied SET gelesen_bis = greatest(gelesen_bis, now()) WHERE gespraech_id = $1 AND person_id = $2", [g.id, ctx.personId]);
    const mitglieder = g.art === "klasse" ? await klassenMitglieder(q, g.klasse_id)
      : await q("SELECT p.id, p.vorname, p.nachname, m.leitung FROM gespraech_mitglied m JOIN person p ON p.id = m.person_id WHERE m.gespraech_id = $1 ORDER BY m.leitung DESC, p.nachname, p.vorname", [g.id]);
    let angeheftet = null;
    if (g.angeheftet_id) { const [a] = await q(`${NACHRICHT_SQL} WHERE n.id = $1 AND n.geloescht_am IS NULL`, [g.angeheftet_id]); angeheftet = a ? nachrichtAus(a) : null; }
    const partner = g.art === "direkt" ? mitglieder.find((m) => m.id !== ctx.personId) : null;
    // Gelesen: bis wann die anderen gelesen haben (nur für Direktgespräche, ohne Zeit pro Person in Gruppen)
    const [gelesen] = g.art === "direkt" ? await q("SELECT gelesen_bis FROM gespraech_mitglied WHERE gespraech_id = $1 AND person_id <> $2", [g.id, ctx.personId]) : [];
    return {
      id: g.id, art: g.art, titel: partner ? `${partner.vorname} ${partner.nachname}` : g.titel, nur_leitung: g.nur_leitung, leitung, ich: ctx.personId,
      darf_schreiben: !g.nur_leitung || leitung, mitglieder, angeheftet, nachrichten: liste.map(nachrichtAus), vollstaendig: !nach && liste.length < SEITE,
      gelesen_bis: gelesen ? gelesen.gelesen_bis : null, jetzt: new Date().toISOString(),
    };
  }));

  app.patch("/api/pulse/:gid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const { g, leitung } = await zugang(q, ctx, req.params.gid);
    const b = req.body || {};
    if (b.stumm !== undefined) await q("UPDATE gespraech_mitglied SET stumm = $1 WHERE gespraech_id = $2 AND person_id = $3", [!!b.stumm, g.id, ctx.personId]);
    const verwaltet = ["titel", "nur_leitung", "angeheftet_id"].some((k) => b[k] !== undefined);
    if (!verwaltet) return { ok: true };
    if (!leitung) fehler(403, g.art === "klasse" ? "Das können nur Lehrpersonen der Klasse." : "Das kann nur die Leitung der Gruppe.");
    if (g.art === "direkt") fehler(400, "In Direktnachrichten nicht möglich.");
    let angeheftet = g.angeheftet_id;
    if (b.angeheftet_id !== undefined) {
      angeheftet = optId(b.angeheftet_id);
      if (angeheftet && !(await q("SELECT 1 FROM nachricht WHERE id = $1 AND gespraech_id = $2 AND geloescht_am IS NULL", [angeheftet, g.id])).length) fehler(404, "Nachricht nicht gefunden.");
    }
    await q("UPDATE gespraech SET titel = $1, nur_leitung = $2, angeheftet_id = $3 WHERE id = $4",
      [g.art === "gruppe" && b.titel !== undefined ? pflicht(b.titel, 80, "Bitte der Gruppe einen Namen geben.", "titel") : g.titel, b.nur_leitung !== undefined ? !!b.nur_leitung : g.nur_leitung, angeheftet, g.id]);
    return { ok: true };
  }));

  /* ---------- Mitglieder von Gruppen ---------- */
  app.post("/api/pulse/:gid/mitglieder", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const { g, leitung } = await zugang(q, ctx, req.params.gid);
    if (g.art !== "gruppe") fehler(400, "Nur in Gruppen möglich.");
    if (!leitung) fehler(403, "Das kann nur die Leitung der Gruppe.");
    const pid = id((req.body || {}).person_id);
    if (!(await kontakte(q, ctx)).some((k) => k.id === pid)) fehler(403, "Diese Person können Sie nicht aufnehmen.");
    const [{ n }] = await q("SELECT count(*)::int AS n FROM gespraech_mitglied WHERE gespraech_id = $1", [g.id]);
    if (n >= MAX_GRUPPE) fehler(400, `Höchstens ${MAX_GRUPPE} Personen pro Gruppe.`);
    await q("INSERT INTO gespraech_mitglied (gespraech_id, person_id, gelesen_bis) VALUES ($1,$2,'-infinity') ON CONFLICT DO NOTHING", [g.id, pid]);
    return { ok: true };
  }));

  /** Gruppe verlassen (sich selbst) oder jemanden entfernen (Leitung) */
  app.delete("/api/pulse/:gid/mitglieder/:pid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const { g, leitung } = await zugang(q, ctx, req.params.gid);
    if (g.art !== "gruppe") fehler(400, "Nur in Gruppen möglich.");
    const pid = id(req.params.pid);
    if (pid !== ctx.personId && !leitung) fehler(403, "Das kann nur die Leitung der Gruppe.");
    await q("DELETE FROM gespraech_mitglied WHERE gespraech_id = $1 AND person_id = $2", [g.id, pid]);
    // Ohne Leitung übernimmt das älteste Mitglied; ohne Mitglieder verschwindet die Gruppe
    const rest = await q("SELECT person_id, leitung FROM gespraech_mitglied WHERE gespraech_id = $1 ORDER BY beigetreten_am", [g.id]);
    if (!rest.length) await q("DELETE FROM gespraech WHERE id = $1", [g.id]);
    else if (!rest.some((r) => r.leitung)) await q("UPDATE gespraech_mitglied SET leitung = true WHERE gespraech_id = $1 AND person_id = $2", [g.id, rest[0].person_id]);
    return { ok: true };
  }));

  /* ---------- Nachrichten ---------- */
  app.post("/api/pulse/:gid/nachrichten", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const { g, leitung } = await zugang(q, ctx, req.params.gid);
    if (g.nur_leitung && !leitung) fehler(403, g.art === "klasse" ? "Hier schreiben gerade nur Lehrpersonen." : "Hier schreibt gerade nur die Leitung der Gruppe.");
    const b = req.body || {};
    const t = pflicht(b.text, 4000, "Die Nachricht ist leer.", "text");
    const antwort = optId(b.antwort_auf);
    if (antwort && !(await q("SELECT 1 FROM nachricht WHERE id = $1 AND gespraech_id = $2", [antwort, g.id])).length) fehler(404, "Nachricht nicht gefunden.");
    const [n] = await q("INSERT INTO nachricht (gespraech_id, autor_id, text, antwort_auf) VALUES ($1,$2,$3,$4) RETURNING id, erstellt_am", [g.id, ctx.personId, t, antwort]);
    await q("UPDATE gespraech SET letzte_am = $1 WHERE id = $2", [n.erstellt_am, g.id]);
    await q("UPDATE gespraech_mitglied SET gelesen_bis = $1 WHERE gespraech_id = $2 AND person_id = $3", [n.erstellt_am, g.id, ctx.personId]);
    // Push an alle anderen, die das Gespräch nicht stumm geschaltet haben
    const an = (await q("SELECT person_id FROM gespraech_mitglied WHERE gespraech_id = $1 AND person_id <> $2 AND NOT stumm", [g.id, ctx.personId])).map((r) => r.person_id);
    if (an.length) {
      const [ich] = await q("SELECT vorname, nachname FROM person WHERE id = $1", [ctx.personId]);
      const wer = ich ? `${ich.vorname} ${ich.nachname}` : "Neue Nachricht";
      await pushVormerken(q, an, { art: "pulse", titel: g.art === "direkt" ? wer : `${wer} in ${g.titel || "PULSE"}`, text: t.length > 160 ? t.slice(0, 157) + " …" : t, link: `/pulse/${g.id}` });
    }
    return { id: n.id, erstellt_am: n.erstellt_am };
  }));

  app.patch("/api/pulse/nachrichten/:nid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const [n] = await q("SELECT * FROM nachricht WHERE id = $1", [id(req.params.nid)]);
    if (!n) fehler(404, "Nachricht nicht gefunden.");
    await zugang(q, ctx, n.gespraech_id);
    if (n.autor_id !== ctx.personId || n.geloescht_am) fehler(403, "Nur eigene Nachrichten lassen sich bearbeiten.");
    await q("UPDATE nachricht SET text = $1, bearbeitet_am = clock_timestamp() WHERE id = $2", [pflicht((req.body || {}).text, 4000, "Die Nachricht ist leer.", "text"), n.id]);
    return { ok: true };
  }));

  /** Löschen: eigene Nachrichten immer, in Klassenchats und Gruppen auch durch die Leitung (wird protokolliert) */
  app.delete("/api/pulse/nachrichten/:nid", geschuetzt(async (req, res, q) => {
    const ctx = req.ctx; pruefe(ctx, "pulse.nutzen");
    const [n] = await q("SELECT * FROM nachricht WHERE id = $1", [id(req.params.nid)]);
    if (!n) fehler(404, "Nachricht nicht gefunden.");
    const { g, leitung } = await zugang(q, ctx, n.gespraech_id);
    const eigen = n.autor_id === ctx.personId;
    if (!eigen && !(leitung && g.art !== "direkt")) fehler(403, "Diese Nachricht können Sie nicht löschen.");
    await q("UPDATE nachricht SET text = '', geloescht_am = clock_timestamp(), geloescht_von = $1 WHERE id = $2 AND geloescht_am IS NULL", [ctx.personId, n.id]);
    if (g.angeheftet_id === n.id) await q("UPDATE gespraech SET angeheftet_id = NULL WHERE id = $1", [g.id]);
    if (!eigen) await protokolliere(q, req, "pulse.nachricht_moderiert", "nachricht", n.id);
    return { ok: true };
  }));
}
