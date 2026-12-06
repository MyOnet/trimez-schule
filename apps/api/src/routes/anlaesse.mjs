// Sonderwochen, Lager und Exkursionen: Programm, Kosten, Einwilligung der Eltern, Notfallkontakte, an einem Ort.
//   Erfassen: Klassenlehrperson (eigene Klassen), Schulleitung, Administration. Die Termine erscheinen im Kalender der Klassen.
//   Eltern bestätigen für ihr minderjähriges Kind; volljährige Schüler/innen bestätigen selbst.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { id, text, datum, optDatum, mitteilen } from "../hilfen.mjs";

const ARTEN = { sonderwoche: "Sonderwoche", lager: "Lager", exkursion: "Exkursion" };
const leitung = (ctx) => ctx.rollen.has("admin") || ctx.rollen.has("schulleitung");
const iso = (d) => (d instanceof Date ? d.toLocaleDateString("sv-SE") : String(d || "").slice(0, 10));
const volljaehrig = (geb, am) => { if (!geb) return false; const g = new Date(iso(geb)), a = new Date(am); return a.getFullYear() - g.getFullYear() - ((a.getMonth() < g.getMonth() || (a.getMonth() === g.getMonth() && a.getDate() < g.getDate())) ? 1 : 0) >= 18; };

async function anlassFuerLp(q, ctx, aid) {
  const [a] = await q("SELECT * FROM anlass WHERE id = $1", [id(aid)]);
  if (!a) fehler(404, "Anlass nicht gefunden.");
  if (!(leitung(ctx) || a.erstellt_von === ctx.personId || a.verantwortlich_id === ctx.personId || a.klassen.some((k) => ctx.klp && ctx.klp.has(k)))) fehler(404, "Anlass nicht gefunden.");
  return a;
}
function lesen(b) {
  const von = datum(b.von, "von"), bis = b.bis ? datum(b.bis, "bis") : von;
  if (bis < von) fehler(400, "Das Ende liegt vor dem Beginn.", "bis");
  const kosten = b.kosten === "" || b.kosten == null ? null : Math.round(Number(String(b.kosten).replace(",", ".")) * 100) / 100;
  if (kosten != null && !(kosten >= 0)) fehler(400, "Kosten als Betrag in Franken.", "kosten");
  return { art: ARTEN[b.art] ? b.art : "lager", titel: text(b.titel, 160) || fehler(400, "Bitte einen Titel eingeben.", "titel"), ort: text(b.ort, 160), von, bis,
    programm: text(b.programm, 20000), kosten, zahlbar_bis: optDatum(b.zahlbar_bis, "zahlbar_bis"), einwilligung: b.einwilligung !== false,
    antwort_bis: optDatum(b.antwort_bis, "antwort_bis"), begleitung: text(b.begleitung, 500), notfallnummer: text(b.notfallnummer, 40) };
}

export default async function (app) {
  app.get("/api/anlaesse", geschuetzt(async (req, res, q) => {
    if (!leitung(req.ctx) && !req.ctx.rollen.has("lehrperson")) fehler(403, "Dafür fehlt Ihnen die Berechtigung.");
    const klp = [...(req.ctx.klp || [])];
    return q(`SELECT a.id, a.art, a.titel, a.ort, a.von::text, a.bis::text, a.kosten, a.einwilligung, a.antwort_bis::text,
        (SELECT string_agg(k.name, ', ' ORDER BY k.name) FROM klasse k WHERE k.id = ANY(a.klassen)) AS klassen_namen,
        (SELECT count(*)::int FROM anlass_teilnahme t WHERE t.anlass_id = a.id) AS teilnehmende,
        (SELECT count(*)::int FROM anlass_teilnahme t WHERE t.anlass_id = a.id AND t.einwilligung = 'ja') AS ja,
        (SELECT count(*)::int FROM anlass_teilnahme t WHERE t.anlass_id = a.id AND t.einwilligung = 'nein') AS nein,
        (SELECT count(*)::int FROM anlass_teilnahme t WHERE t.anlass_id = a.id AND t.bezahlt) AS bezahlt
      FROM anlass a WHERE $1 OR a.erstellt_von = $2 OR a.verantwortlich_id = $2 OR a.klassen && $3::uuid[] ORDER BY a.von DESC`, [leitung(req.ctx), req.ctx.personId, klp]);
  }));

  app.post("/api/anlaesse", geschuetzt(async (req, res, q) => {
    const b = req.body || {};
    const d = lesen(b);
    const klassen = [...new Set((Array.isArray(b.klassen) ? b.klassen : []).map(id))];
    if (!klassen.length) fehler(400, "Bitte mindestens eine Klasse wählen.", "klassen");
    if (!leitung(req.ctx) && klassen.some((k) => !(req.ctx.klp && req.ctx.klp.has(k)))) fehler(403, "Anlässe erfassen die Klassenlehrperson (für ihre Klassen), die Schulleitung oder die Administration.");
    const [a] = await q(`INSERT INTO anlass (art, titel, ort, von, bis, programm, kosten, zahlbar_bis, einwilligung, antwort_bis, verantwortlich_id, begleitung, notfallnummer, klassen, erstellt_von)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$11) RETURNING *`,
      [d.art, d.titel, d.ort, d.von, d.bis, d.programm, d.kosten, d.zahlbar_bis, d.einwilligung, d.antwort_bis, req.ctx.personId, d.begleitung, d.notfallnummer, klassen]);
    const sch = await q(`SELECT DISTINCT ks.person_id FROM klasse_schueler ks JOIN person p ON p.id = ks.person_id WHERE ks.klasse_id = ANY($1) AND p.status = 'aktiv' AND (ks.bis IS NULL OR ks.bis >= current_date)`, [klassen]);
    for (const s of sch) await q("INSERT INTO anlass_teilnahme (anlass_id, person_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [a.id, s.person_id]);
    // Kalender: ein ganztägiger Termin pro Klasse
    for (const k of klassen) await q(`INSERT INTO termin (art, titel, beschreibung, von, bis, ganztag, fuer, klasse_id, ort, erstellt_von, anlass_id)
      VALUES ('anlass', $1, $2, ($3::date)::timestamp AT TIME ZONE 'Europe/Zurich', ($4::date + time '23:59')::timestamp AT TIME ZONE 'Europe/Zurich', true, 'klasse', $5, $6, $7, $8)`,
      [`${ARTEN[d.art]}: ${d.titel}`, d.programm.slice(0, 4000), d.von, d.bis, k, d.ort.slice(0, 80) || null, req.ctx.personId, a.id]);
    const eltern = sch.length ? await q("SELECT DISTINCT eltern_id FROM eltern_kind WHERE kind_id = ANY($1)", [sch.map((s) => s.person_id)]) : [];
    await mitteilen(q, [...sch.map((s) => s.person_id), ...eltern.map((e) => e.eltern_id)], { art: "anlass", titel: `${ARTEN[d.art]}: ${d.titel}`,
      text: d.einwilligung ? "Bitte Teilnahme bestätigen und Notfallkontakt angeben." : "Programm und Angaben sind jetzt sichtbar.", link: "/anlaesse" });
    await protokolliere(q, req, "anlass.erstellt", "anlass", a.id, null, { klassen: klassen.length, teilnehmende: sch.length });
    return { id: a.id, teilnehmende: sch.length };
  }));

  app.get("/api/anlaesse/:id", geschuetzt(async (req, res, q) => {
    const a = await anlassFuerLp(q, req.ctx, req.params.id);
    const t = await q(`SELECT t.*, p.vorname, p.nachname, p.geburtsdatum, k.name AS klasse, b.vorname || ' ' || b.nachname AS bestaetigt_durch
      FROM anlass_teilnahme t JOIN person p ON p.id = t.person_id LEFT JOIN person b ON b.id = t.bestaetigt_von
      LEFT JOIN LATERAL (SELECT k.name FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id WHERE ks.person_id = p.id AND k.id = ANY($2) LIMIT 1) k ON true
      WHERE t.anlass_id = $1 ORDER BY k.name, p.nachname, p.vorname`, [a.id, a.klassen]);
    const klassen = await q("SELECT id, name FROM klasse WHERE id = ANY($1) ORDER BY name", [a.klassen]);
    return { ...a, von: iso(a.von), bis: iso(a.bis), zahlbar_bis: a.zahlbar_bis && iso(a.zahlbar_bis), antwort_bis: a.antwort_bis && iso(a.antwort_bis), klassen_liste: klassen,
      teilnehmende: t.map((x) => ({ person_id: x.person_id, vorname: x.vorname, nachname: x.nachname, klasse: x.klasse, einwilligung: x.einwilligung, bestaetigt_durch: x.bestaetigt_durch,
        bestaetigt_am: x.bestaetigt_am, notfallkontakt: x.notfallkontakt, hinweis: x.hinweis, bezahlt: x.bezahlt, volljaehrig: volljaehrig(x.geburtsdatum, iso(a.von)) })) };
  }));

  app.put("/api/anlaesse/:id", geschuetzt(async (req, res, q) => {
    const a = await anlassFuerLp(q, req.ctx, req.params.id);
    const d = lesen({ ...req.body, art: req.body.art || a.art });
    await q(`UPDATE anlass SET art=$2, titel=$3, ort=$4, von=$5, bis=$6, programm=$7, kosten=$8, zahlbar_bis=$9, einwilligung=$10, antwort_bis=$11, begleitung=$12, notfallnummer=$13 WHERE id = $1`,
      [a.id, d.art, d.titel, d.ort, d.von, d.bis, d.programm, d.kosten, d.zahlbar_bis, d.einwilligung, d.antwort_bis, d.begleitung, d.notfallnummer]);
    await q(`UPDATE termin SET titel = $2, beschreibung = $3, von = ($4::date)::timestamp AT TIME ZONE 'Europe/Zurich', bis = ($5::date + time '23:59')::timestamp AT TIME ZONE 'Europe/Zurich', ort = $6 WHERE anlass_id = $1`,
      [a.id, `${ARTEN[d.art]}: ${d.titel}`, d.programm.slice(0, 4000), d.von, d.bis, d.ort.slice(0, 80) || null]);
    return { ok: true };
  }));
  app.delete("/api/anlaesse/:id", geschuetzt(async (req, res, q) => {
    const a = await anlassFuerLp(q, req.ctx, req.params.id);
    await q("DELETE FROM anlass WHERE id = $1", [a.id]);
    await protokolliere(q, req, "anlass.geloescht", "anlass", a.id);
    return { ok: true };
  }));
  // Leitung: bezahlt markieren, Teilnahme festhalten (z. B. Abmeldung per Brief)
  app.patch("/api/anlaesse/:id/teilnahme/:pid", geschuetzt(async (req, res, q) => {
    const a = await anlassFuerLp(q, req.ctx, req.params.id);
    const b = req.body || {};
    const [t] = await q(`UPDATE anlass_teilnahme SET bezahlt = coalesce($3, bezahlt),
        einwilligung = coalesce($4, einwilligung), bestaetigt_von = CASE WHEN $4 IS NULL THEN bestaetigt_von ELSE $5 END, bestaetigt_am = CASE WHEN $4 IS NULL THEN bestaetigt_am ELSE now() END
      WHERE anlass_id = $1 AND person_id = $2 RETURNING person_id`,
      [a.id, id(req.params.pid), typeof b.bezahlt === "boolean" ? b.bezahlt : null, ["ja", "nein", "offen"].includes(b.einwilligung) ? b.einwilligung : null, req.ctx.personId]);
    if (!t) fehler(404, "Diese Person nimmt nicht teil.");
    return { ok: true };
  }));
  // Notfallliste für die Leitung vor Ort (CSV)
  app.get("/api/anlaesse/:id/notfallliste.csv", geschuetzt(async (req, res, q) => {
    const a = await anlassFuerLp(q, req.ctx, req.params.id);
    const t = await q(`SELECT p.nachname, p.vorname, t.einwilligung, t.notfallkontakt, t.hinweis FROM anlass_teilnahme t JOIN person p ON p.id = t.person_id WHERE t.anlass_id = $1 AND t.einwilligung <> 'nein' ORDER BY p.nachname`, [a.id]);
    await protokolliere(q, req, "anlass.notfallliste", "anlass", a.id);
    const f = (v) => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    res.type("text/csv; charset=utf-8").header("content-disposition", `attachment; filename="Notfallliste.csv"`);
    return "﻿" + [["Nachname", "Vorname", "Teilnahme", "Notfallkontakt", "Hinweis"], ...t.map((x) => [x.nachname, x.vorname, x.einwilligung, x.notfallkontakt, x.hinweis])].map((z) => z.map(f).join(";")).join("\r\n") + "\r\n";
  }));

  /* ---------- Schüler/innen und Eltern ---------- */
  app.get("/api/meine-anlaesse", geschuetzt(async (req, res, q) => {
    const kinder = [...(req.ctx.kinder || [])];
    const personen = req.ctx.rollen.has("schueler") ? [req.ctx.personId, ...kinder] : kinder;
    if (!personen.length) return [];
    const rows = await q(`SELECT a.id, a.art, a.titel, a.ort, a.von, a.bis, a.programm, a.kosten, a.zahlbar_bis, a.einwilligung AS einwilligung_noetig, a.antwort_bis, a.begleitung, a.notfallnummer,
        v.vorname || ' ' || v.nachname AS verantwortlich, t.person_id, p.vorname, p.geburtsdatum, t.einwilligung, t.notfallkontakt, t.hinweis, t.bezahlt
      FROM anlass_teilnahme t JOIN anlass a ON a.id = t.anlass_id JOIN person p ON p.id = t.person_id LEFT JOIN person v ON v.id = a.verantwortlich_id
      WHERE t.person_id = ANY($1) AND a.bis >= current_date - 14 ORDER BY a.von`, [personen]);
    return rows.map((r) => {
      const selbst = r.person_id === req.ctx.personId;
      const vj = volljaehrig(r.geburtsdatum, iso(r.von));
      return { id: r.id, art: r.art, art_name: ARTEN[r.art], titel: r.titel, ort: r.ort, von: iso(r.von), bis: iso(r.bis), programm: r.programm, kosten: r.kosten, zahlbar_bis: r.zahlbar_bis && iso(r.zahlbar_bis),
        einwilligung_noetig: r.einwilligung_noetig, antwort_bis: r.antwort_bis && iso(r.antwort_bis), begleitung: r.begleitung, notfallnummer: r.notfallnummer, verantwortlich: r.verantwortlich,
        person_id: r.person_id, fuer: selbst ? null : r.vorname, einwilligung: r.einwilligung, notfallkontakt: r.notfallkontakt, hinweis: r.hinweis, bezahlt: r.bezahlt,
        darf_antworten: !selbst || vj || !r.einwilligung_noetig };
    });
  }));
  app.post("/api/anlaesse/:id/antwort", geschuetzt(async (req, res, q) => {
    const b = req.body || {};
    const pid = b.person_id ? id(b.person_id) : req.ctx.personId;
    const selbst = pid === req.ctx.personId;
    if (!selbst && !(req.ctx.kinder && req.ctx.kinder.has(pid))) fehler(403, "Dafür fehlt Ihnen die Berechtigung.");
    const [a] = await q("SELECT a.* FROM anlass a JOIN anlass_teilnahme t ON t.anlass_id = a.id AND t.person_id = $2 WHERE a.id = $1", [id(req.params.id), pid]);
    if (!a) fehler(404, "Anlass nicht gefunden.");
    if (selbst && a.einwilligung) {
      const [p] = await q("SELECT geburtsdatum FROM person WHERE id = $1", [pid]);
      if (!volljaehrig(p.geburtsdatum, iso(a.von))) fehler(403, "Für Minderjährige bestätigen die Eltern.");
    }
    const einw = ["ja", "nein"].includes(b.einwilligung) ? b.einwilligung : fehler(400, "Bitte Teilnahme bestätigen oder ablehnen.", "einwilligung");
    const kontakt = text(b.notfallkontakt, 200);
    if (einw === "ja" && !kontakt) fehler(400, "Bitte einen Notfallkontakt angeben (Name und Telefon).", "notfallkontakt");
    await q(`UPDATE anlass_teilnahme SET einwilligung = $3, notfallkontakt = $4, hinweis = $5, bestaetigt_von = $6, bestaetigt_am = now() WHERE anlass_id = $1 AND person_id = $2`,
      [a.id, pid, einw, kontakt, text(b.hinweis, 500), req.ctx.personId]);
    await protokolliere(q, req, "anlass.antwort", "anlass", a.id, null, { person: pid, einwilligung: einw });
    return { ok: true };
  }));
}
