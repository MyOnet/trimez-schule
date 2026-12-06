// Wahl- und Freifächer: Die Administration legt eine Wahlrunde mit Angeboten an (Plätze, Mindestzahl, Zeiten),
// Schüler/innen geben ihre Wünsche in Reihenfolge an, RESCOOL teilt zu (Wunschreihenfolge, Plätze, Kurse unter der
// Mindestzahl fallen weg und ihre Leute werden neu verteilt) und bildet daraus Kurse mit Gruppe und Stundenplan.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe, mischen } from "@schule/shared";
import { id, optId, text, optDatum, heute, mitteilen } from "../hilfen.mjs";

const verwalten = (ctx) => pruefe(ctx, "schuljahr.verwalten");

async function rundeLaden(q, rid) {
  const [r] = await q("SELECT * FROM wahlrunde WHERE id = $1", [id(rid)]);
  if (!r) fehler(404, "Wahlrunde nicht gefunden.");
  return r;
}
const iso = (d) => (d ? (d instanceof Date ? d.toLocaleDateString("sv-SE") : String(d).slice(0, 10)) : null);
const offen = (r) => r.status === "offen" && (!r.offen_von || iso(r.offen_von) <= heute()) && (!r.offen_bis || iso(r.offen_bis) >= heute());

/** Wer darf in dieser Runde wählen: Schüler/innen des aktiven Jahrs mit passender Stufe */
async function waehlende(q, r) {
  return q(`SELECT DISTINCT ON (p.id) p.id, p.vorname, p.nachname, k.name AS klasse, k.stufe FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id
      JOIN klasse k ON k.id = ks.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id AND j.aktiv
    WHERE p.status = 'aktiv' AND k.uebung_von IS NULL AND (ks.bis IS NULL OR ks.bis >= current_date) AND (cardinality($1::smallint[]) = 0 OR k.stufe = ANY($1))
    ORDER BY p.id, k.name`, [r.stufen]);
}

/**
 * Zuteilung: Reihenfolge der Personen fest gemischt (fair, nachvollziehbar), dann Wunsch für Wunsch auffüllen.
 * Angebote unter der Mindestzahl fallen weg, solange es solche gibt (das kleinste zuerst), danach neu zuteilen.
 */
export function zuteilen({ personen, angebote, wahlen, anzahl, schluessel }) {
  let aktiv = new Set(angebote.map((a) => a.id));
  const reihenfolge = mischen(personen.map((p) => p.id), schluessel);
  const wuensche = new Map(personen.map((p) => [p.id, wahlen.filter((w) => w.person_id === p.id).sort((a, b) => a.prioritaet - b.prioritaet).map((w) => w.angebot_id)]));
  for (let runde = 0; runde < angebote.length + 1; runde++) {
    const belegt = new Map([...aktiv].map((a) => [a, []]));
    const hat = new Map(reihenfolge.map((p) => [p, []]));
    const maxP = Math.max(0, ...[...wuensche.values()].map((w) => w.length));
    for (let prio = 0; prio < maxP; prio++) for (const p of reihenfolge) {
      if (hat.get(p).length >= anzahl) continue;
      const a = wuensche.get(p)[prio];
      if (!a || !aktiv.has(a)) continue;
      const ang = angebote.find((x) => x.id === a);
      if (belegt.get(a).length >= ang.max) continue;
      belegt.get(a).push(p); hat.get(p).push(a);
    }
    const zuKlein = [...belegt].filter(([a, l]) => l.length < angebote.find((x) => x.id === a).min).sort((x, y) => x[1].length - y[1].length);
    if (!zuKlein.length) return { belegt, hat, weggefallen: angebote.filter((a) => !aktiv.has(a.id)).map((a) => a.id) };
    aktiv = new Set([...aktiv].filter((a) => a !== zuKlein[0][0]));
  }
  return { belegt: new Map(), hat: new Map(), weggefallen: angebote.map((a) => a.id) };
}

function angebotLesen(b) {
  const zeiten = (Array.isArray(b.zeiten) ? b.zeiten : []).slice(0, 8).map((z) => ({ tag: Math.round(Number(z.tag)), lektion: Math.round(Number(z.lektion)) }))
    .filter((z) => z.tag >= 1 && z.tag <= 6 && z.lektion >= 1 && z.lektion <= 16);
  const min = Math.max(0, Math.round(Number(b.min ?? 8)) || 0), max = Math.max(1, Math.round(Number(b.max ?? 24)) || 1);
  if (min > max) fehler(400, "Die Mindestzahl ist grösser als die Plätze.", "min");
  return { titel: text(b.titel, 120) || fehler(400, "Bitte einen Titel eingeben.", "titel"), beschreibung: text(b.beschreibung, 2000), fach_id: optId(b.fach_id || null),
    lehrperson_id: optId(b.lehrperson_id || null), min, max, zeiten, raum: text(b.raum, 30) };
}

export default async function (app) {
  /* ---------- Administration ---------- */
  app.get("/api/wahlrunden", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    return q(`SELECT r.*, j.bezeichnung AS schuljahr, (SELECT count(*)::int FROM wahlangebot a WHERE a.runde_id = r.id) AS angebote,
        (SELECT count(DISTINCT w.person_id)::int FROM wahl w WHERE w.runde_id = r.id) AS gewaehlt
      FROM wahlrunde r JOIN schuljahr j ON j.id = r.schuljahr_id ORDER BY r.erstellt_am DESC`);
  }));
  app.post("/api/wahlrunden", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const b = req.body || {};
    const [j] = await q("SELECT id FROM schuljahr WHERE id = $1", [id(b.schuljahr_id)]);
    if (!j) fehler(400, "Bitte das Schuljahr wählen, in dem die Kurse stattfinden.", "schuljahr_id");
    const [r] = await q(`INSERT INTO wahlrunde (schuljahr_id, titel, art, stufen, anzahl, prioritaeten, offen_von, offen_bis) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [j.id, text(b.titel, 160) || fehler(400, "Bitte einen Titel eingeben.", "titel"), b.art === "frei" ? "frei" : "wahl",
        (Array.isArray(b.stufen) ? b.stufen : []).map(Number).filter((s) => s >= 1 && s <= 9), Math.min(6, Math.max(1, Number(b.anzahl) || 1)),
        Math.min(6, Math.max(1, Number(b.prioritaeten) || 3)), optDatum(b.offen_von, "offen_von"), optDatum(b.offen_bis, "offen_bis")]);
    await protokolliere(q, req, "wahlrunde.erstellt", "wahlrunde", r.id);
    return r;
  }));
  app.get("/api/wahlrunden/:id", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    const angebote = await q(`SELECT a.*, f.name AS fach, p.vorname || ' ' || p.nachname AS lehrperson,
        (SELECT count(*)::int FROM wahl w WHERE w.angebot_id = a.id AND w.prioritaet = 1) AS erste_wahl,
        (SELECT count(*)::int FROM wahl w WHERE w.angebot_id = a.id) AS genannt,
        (SELECT count(*)::int FROM wahl w WHERE w.angebot_id = a.id AND w.zugeteilt) AS zugeteilt
      FROM wahlangebot a LEFT JOIN fach f ON f.id = a.fach_id LEFT JOIN person p ON p.id = a.lehrperson_id WHERE a.runde_id = $1 ORDER BY a.titel`, [r.id]);
    const personen = await waehlende(q, r);
    const wahlen = await q("SELECT person_id, angebot_id, prioritaet, zugeteilt FROM wahl WHERE runde_id = $1", [r.id]);
    const ohne = personen.filter((p) => !wahlen.some((w) => w.person_id === p.id));
    const ohneZuteilung = r.status === "zugeteilt" || r.status === "abgeschlossen"
      ? personen.filter((p) => wahlen.filter((w) => w.person_id === p.id && w.zugeteilt).length < r.anzahl && (r.art === "wahl" || wahlen.some((w) => w.person_id === p.id))) : [];
    return { ...r, angebote, berechtigt: personen.length, gewaehlt: personen.length - ohne.length, ohneWahl: ohne.slice(0, 200), ohneZuteilung,
      teilnehmer: r.status === "offen" || r.status === "entwurf" ? null : Object.fromEntries(angebote.map((a) => [a.id, personen.filter((p) => wahlen.some((w) => w.person_id === p.id && w.angebot_id === a.id && w.zugeteilt))])) };
  }));
  app.patch("/api/wahlrunden/:id", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    const b = req.body || {};
    const status = ["entwurf", "offen", "zugeteilt", "abgeschlossen"].includes(b.status) ? b.status : r.status;
    if (status === "offen" && r.status === "entwurf") {
      const [{ n }] = await q("SELECT count(*)::int AS n FROM wahlangebot WHERE runde_id = $1", [r.id]);
      if (!n) fehler(409, "Bitte zuerst Angebote erfassen.");
      await mitteilen(q, (await waehlende(q, r)).map((p) => p.id), { art: "wahl", titel: `${r.art === "frei" ? "Freifächer" : "Wahlfächer"}: ${r.titel}`, text: "Bitte Ihre Wünsche angeben.", link: "/wahlen" });
    }
    const [n] = await q(`UPDATE wahlrunde SET titel = coalesce($2, titel), status = $3, offen_von = CASE WHEN $4 THEN $5::date ELSE offen_von END, offen_bis = CASE WHEN $6 THEN $7::date ELSE offen_bis END,
      anzahl = coalesce($8, anzahl), prioritaeten = coalesce($9, prioritaeten) WHERE id = $1 RETURNING *`,
      [r.id, b.titel ? text(b.titel, 160) : null, status, "offen_von" in b, optDatum(b.offen_von, "offen_von"), "offen_bis" in b, optDatum(b.offen_bis, "offen_bis"),
        b.anzahl ? Math.min(6, Math.max(1, Number(b.anzahl))) : null, b.prioritaeten ? Math.min(6, Math.max(1, Number(b.prioritaeten))) : null]);
    return n;
  }));
  app.delete("/api/wahlrunden/:id", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    if (r.status === "abgeschlossen") fehler(409, "Aus dieser Runde sind schon Kurse entstanden.");
    await q("DELETE FROM wahlrunde WHERE id = $1", [r.id]);
    return { ok: true };
  }));
  app.post("/api/wahlrunden/:id/angebote", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    if (r.status === "abgeschlossen") fehler(409, "Diese Runde ist abgeschlossen.");
    const a = angebotLesen(req.body || {});
    const [n] = await q(`INSERT INTO wahlangebot (runde_id, titel, beschreibung, fach_id, lehrperson_id, min, max, zeiten, raum) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [r.id, a.titel, a.beschreibung, a.fach_id, a.lehrperson_id, a.min, a.max, JSON.stringify(a.zeiten), a.raum]);
    return n;
  }));
  app.put("/api/wahlangebote/:id", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const a = angebotLesen(req.body || {});
    const [n] = await q(`UPDATE wahlangebot SET titel=$2, beschreibung=$3, fach_id=$4, lehrperson_id=$5, min=$6, max=$7, zeiten=$8, raum=$9 WHERE id = $1 RETURNING *`,
      [id(req.params.id), a.titel, a.beschreibung, a.fach_id, a.lehrperson_id, a.min, a.max, JSON.stringify(a.zeiten), a.raum]);
    if (!n) fehler(404, "Angebot nicht gefunden.");
    return n;
  }));
  app.delete("/api/wahlangebote/:id", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    await q("DELETE FROM wahlangebot WHERE id = $1 AND unterricht_id IS NULL", [id(req.params.id)]);
    return { ok: true };
  }));

  app.post("/api/wahlrunden/:id/zuteilen", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    if (r.status === "abgeschlossen") fehler(409, "Aus dieser Runde sind schon Kurse entstanden.");
    const angebote = await q("SELECT id, titel, min, max FROM wahlangebot WHERE runde_id = $1", [r.id]);
    const personen = await waehlende(q, r);
    const wahlen = await q("SELECT person_id, angebot_id, prioritaet FROM wahl WHERE runde_id = $1", [r.id]);
    const z = zuteilen({ personen, angebote, wahlen, anzahl: r.anzahl, schluessel: r.id });
    await q("UPDATE wahl SET zugeteilt = false WHERE runde_id = $1", [r.id]);
    for (const [pid, liste] of z.hat) if (liste.length) await q("UPDATE wahl SET zugeteilt = true WHERE runde_id = $1 AND person_id = $2 AND angebot_id = ANY($3)", [r.id, pid, liste]);
    await q("UPDATE wahlrunde SET status = 'zugeteilt' WHERE id = $1", [r.id]);
    const ohne = [...z.hat].filter(([pid, l]) => l.length < r.anzahl && (r.art === "wahl" || wahlen.some((w) => w.person_id === pid))).length;
    const erste = [...z.hat].filter(([pid, l]) => l.length && wahlen.some((w) => w.person_id === pid && w.prioritaet === 1 && l.includes(w.angebot_id))).length;
    await protokolliere(q, req, "wahlrunde.zugeteilt", "wahlrunde", r.id, null, { ohne, erste, weggefallen: z.weggefallen.length });
    return { ok: true, ohneZuteilung: ohne, ersterWunsch: erste, weggefallen: angebote.filter((a) => z.weggefallen.includes(a.id)).map((a) => a.titel) };
  }));

  // Kurse bilden: pro Angebot mit Teilnehmenden ein Unterricht (Gruppe) mit Lehrperson, Teilnehmenden und Stundenplan
  app.post("/api/wahlrunden/:id/kurse", geschuetzt(async (req, res, q) => {
    verwalten(req.ctx);
    const r = await rundeLaden(q, req.params.id);
    if (r.status !== "zugeteilt") fehler(409, r.status === "abgeschlossen" ? "Die Kurse sind schon gebildet." : "Bitte zuerst zuteilen.");
    const angebote = await q("SELECT * FROM wahlangebot WHERE runde_id = $1", [r.id]);
    const z = { kurse: 0, teilnehmende: 0, lektionen: 0, ohneFach: [] };
    for (const a of angebote) {
      const leute = await q("SELECT person_id FROM wahl WHERE angebot_id = $1 AND zugeteilt", [a.id]);
      if (!leute.length) continue;
      if (!a.fach_id) { z.ohneFach.push(a.titel); continue; }
      // Klasse im Zieljahr: die, in der die meisten Teilnehmenden sind
      const [k] = await q(`SELECT ks.klasse_id, count(*) AS n FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id
        WHERE k.schuljahr_id = $1 AND ks.person_id = ANY($2) AND (ks.bis IS NULL OR ks.bis >= current_date) GROUP BY 1 ORDER BY 2 DESC LIMIT 1`, [r.schuljahr_id, leute.map((x) => x.person_id)]);
      if (!k) fehler(409, `Für «${a.titel}» sind die Teilnehmenden im Zieljahr noch in keiner Klasse. Bitte zuerst den Schuljahreswechsel machen.`);
      const gruppe = (r.art === "frei" ? "Freifach " : "Wahlfach ") + a.titel;
      const [u] = await q(`INSERT INTO unterricht (klasse_id, fach_id, gruppe) VALUES ($1,$2,$3) ON CONFLICT (klasse_id, fach_id, gruppe) DO UPDATE SET gruppe = EXCLUDED.gruppe RETURNING id`, [k.klasse_id, a.fach_id, gruppe.slice(0, 40)]);
      if (a.lehrperson_id) await q("INSERT INTO unterricht_lp (unterricht_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, a.lehrperson_id]);
      for (const l of leute) await q("INSERT INTO unterricht_schueler (unterricht_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, l.person_id]);
      for (const t of a.zeiten || []) { await q("INSERT INTO stundenplan (unterricht_id, wochentag, lektion, raum, quelle) VALUES ($1,$2,$3,$4,'manuell')", [u.id, t.tag, t.lektion, a.raum || null]); z.lektionen++; }
      await q("UPDATE wahlangebot SET unterricht_id = $2 WHERE id = $1", [a.id, u.id]);
      await mitteilen(q, leute.map((x) => x.person_id), { art: "wahl", titel: `Zugeteilt: ${a.titel}`, text: r.titel });
      z.kurse++; z.teilnehmende += leute.length;
    }
    await q("UPDATE wahlrunde SET status = 'abgeschlossen' WHERE id = $1", [r.id]);
    await protokolliere(q, req, "wahlrunde.kurse", "wahlrunde", r.id, null, z);
    return { ok: true, ...z };
  }));

  /* ---------- Schüler/innen ---------- */
  app.get("/api/meine-wahlen", geschuetzt(async (req, res, q) => {
    if (!req.ctx.rollen.has("schueler")) return [];
    const runden = await q("SELECT r.*, j.bezeichnung AS schuljahr FROM wahlrunde r JOIN schuljahr j ON j.id = r.schuljahr_id WHERE r.status IN ('offen','zugeteilt','abgeschlossen') ORDER BY r.offen_bis NULLS LAST");
    const out = [];
    for (const r of runden) {
      if (!(await waehlende(q, r)).some((p) => p.id === req.ctx.personId)) continue;
      const angebote = await q("SELECT id, titel, beschreibung, zeiten, (SELECT name FROM fach WHERE id = fach_id) AS fach FROM wahlangebot WHERE runde_id = $1 ORDER BY titel", [r.id]);
      const meine = await q("SELECT angebot_id, prioritaet, zugeteilt FROM wahl WHERE runde_id = $1 AND person_id = $2 ORDER BY prioritaet", [r.id, req.ctx.personId]);
      out.push({ id: r.id, titel: r.titel, art: r.art, schuljahr: r.schuljahr, anzahl: r.anzahl, prioritaeten: r.prioritaeten, offen_bis: iso(r.offen_bis), status: r.status, offen: offen(r),
        angebote, wuensche: meine.map((w) => w.angebot_id), zugeteilt: r.status === "offen" ? [] : meine.filter((w) => w.zugeteilt).map((w) => w.angebot_id) });
    }
    return out;
  }));
  app.put("/api/wahlrunden/:id/meine-wahl", geschuetzt(async (req, res, q) => {
    const r = await rundeLaden(q, req.params.id);
    if (!offen(r)) fehler(409, "Die Wahl ist nicht offen.");
    if (!(await waehlende(q, r)).some((p) => p.id === req.ctx.personId)) fehler(403, "Diese Wahl ist nicht für Sie.");
    const ids = [...new Set((Array.isArray(req.body && req.body.wuensche) ? req.body.wuensche : []).map(id))].slice(0, r.prioritaeten);
    const gueltig = new Set((await q("SELECT id FROM wahlangebot WHERE runde_id = $1", [r.id])).map((a) => a.id));
    if (ids.some((x) => !gueltig.has(x))) fehler(400, "Unbekanntes Angebot.");
    const noetig = r.art === "wahl" ? Math.min(r.prioritaeten, gueltig.size) : 0;
    if (ids.length < noetig) fehler(400, `Bitte ${noetig} Wünsche in Reihenfolge angeben.`);
    await q("DELETE FROM wahl WHERE runde_id = $1 AND person_id = $2", [r.id, req.ctx.personId]);
    for (const [i, a] of ids.entries()) await q("INSERT INTO wahl (runde_id, person_id, angebot_id, prioritaet) VALUES ($1,$2,$3,$4)", [r.id, req.ctx.personId, a, i + 1]);
    return { ok: true, wuensche: ids };
  }));
}
