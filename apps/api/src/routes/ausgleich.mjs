// Nachteilsausgleich: Massnahmen pro Schülerin oder Schüler, die in jeder Prüfung von selbst gelten.
//   Erfassen: Administration, Schulleitung, Klassenlehrperson. Sehen: auch die Lehrpersonen, die die Person unterrichten (ohne Bemerkung).
//   Gespeichert werden nur die Massnahmen (mehr Zeit, Rechner, grössere Schrift, Vorlesen, Pausen, separater Raum),
//   keine Diagnosen. Beim Beginn einer Prüfung wird der Zeitzuschlag berechnet und im Versuch festgehalten.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { id, optDatum, text } from "../hilfen.mjs";

const leitung = (ctx) => ctx.rollen.has("admin") || ctx.rollen.has("schulleitung");
const MASSNAHMEN = ["rechner", "gross", "vorlesen", "pausen", "ruhig"];

/** Gültiger Nachteilsausgleich einer Person (oder null) */
export async function ausgleichFuer(q, personId) {
  const [a] = await q("SELECT zeit_prozent, rechner, gross, vorlesen, pausen, ruhig, bemerkung FROM nachteilsausgleich WHERE person_id = $1 AND (gueltig_bis IS NULL OR gueltig_bis >= current_date)", [personId]);
  if (!a || !(a.zeit_prozent > 0 || MASSNAHMEN.some((m) => a[m]))) return null;
  return a;
}
/** Zeitzuschlag in Minuten für eine Prüfung (aufgerundet) */
export const zuschlagMinuten = (a, dauer) => (a && a.zeit_prozent && dauer ? Math.min(600, Math.ceil((dauer * a.zeit_prozent) / 100)) : 0);

async function darfErfassen(q, ctx, pid) {
  if (leitung(ctx)) return true;
  const [k] = await q("SELECT 1 FROM klasse_schueler ks JOIN klasse k ON k.id = ks.klasse_id WHERE ks.person_id = $1 AND k.klassenlehrperson_id = $2 AND (ks.bis IS NULL OR ks.bis >= current_date)", [pid, ctx.personId]);
  return !!k;
}

export default async function (app) {
  // Liste: Leitung alle, Lehrpersonen ihre Klassen (optional eine Klasse)
  app.get("/api/nachteilsausgleich", geschuetzt(async (req, res, q) => {
    if (!leitung(req.ctx) && !req.ctx.rollen.has("lehrperson")) fehler(403, "Dafür fehlt Ihnen die Berechtigung.");
    const klasse = req.query.klasse_id ? id(req.query.klasse_id) : null;
    const klassen = leitung(req.ctx) ? null : [...req.ctx.klassen];
    const rows = await q(`SELECT p.id, p.vorname, p.nachname, k.id AS klasse_id, k.name AS klasse, (k.klassenlehrperson_id = $3) AS klp,
        a.zeit_prozent, a.rechner, a.gross, a.vorlesen, a.pausen, a.ruhig, a.bemerkung, a.gueltig_bis, a.geaendert_am
      FROM person p JOIN klasse_schueler ks ON ks.person_id = p.id AND (ks.bis IS NULL OR ks.bis >= current_date)
      JOIN klasse k ON k.id = ks.klasse_id JOIN schuljahr j ON j.id = k.schuljahr_id AND j.aktiv
      LEFT JOIN nachteilsausgleich a ON a.person_id = p.id
      WHERE p.status = 'aktiv' AND ($1::uuid IS NULL OR k.id = $1) AND ($2::uuid[] IS NULL OR k.id = ANY($2))
        AND ($1::uuid IS NOT NULL OR a.person_id IS NOT NULL)
      ORDER BY k.name, p.nachname, p.vorname`, [klasse, klassen, req.ctx.personId]);
    // Die Bemerkung sehen nur, die erfassen dürfen (Klassenlehrperson, Leitung). Die anderen Lehrpersonen brauchen nur die Massnahmen.
    return rows.map((r) => { const bearbeiten = leitung(req.ctx) || r.klp; return { ...r, bemerkung: bearbeiten ? r.bemerkung : null, bearbeiten, aktiv: !!r.zeit_prozent || MASSNAHMEN.some((m) => r[m]) }; });
  }));

  app.put("/api/nachteilsausgleich/:pid", geschuetzt(async (req, res, q) => {
    const pid = id(req.params.pid);
    if (!(await darfErfassen(q, req.ctx, pid))) fehler(403, "Den Nachteilsausgleich erfassen die Klassenlehrperson, die Schulleitung oder die Administration.");
    const b = req.body || {};
    const zeit = Math.round(Number(b.zeit_prozent) || 0);
    if (zeit < 0 || zeit > 100) fehler(400, "Zeitzuschlag zwischen 0 und 100 Prozent.", "zeit_prozent");
    const werte = [pid, zeit, ...MASSNAHMEN.map((m) => !!b[m]), text(b.bemerkung, 500), optDatum(b.gueltig_bis, "gueltig_bis"), req.ctx.personId];
    const [alt] = await q("SELECT * FROM nachteilsausgleich WHERE person_id = $1", [pid]);
    await q(`INSERT INTO nachteilsausgleich (person_id, zeit_prozent, rechner, gross, vorlesen, pausen, ruhig, bemerkung, gueltig_bis, erfasst_von) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (person_id) DO UPDATE SET zeit_prozent = EXCLUDED.zeit_prozent, rechner = EXCLUDED.rechner, gross = EXCLUDED.gross, vorlesen = EXCLUDED.vorlesen,
        pausen = EXCLUDED.pausen, ruhig = EXCLUDED.ruhig, bemerkung = EXCLUDED.bemerkung, gueltig_bis = EXCLUDED.gueltig_bis, erfasst_von = EXCLUDED.erfasst_von, geaendert_am = now()`, werte);
    await protokolliere(q, req, "nachteilsausgleich.gespeichert", "person", pid, alt ? { zeit_prozent: alt.zeit_prozent } : null, { zeit_prozent: zeit });
    return { ok: true };
  }));

  app.delete("/api/nachteilsausgleich/:pid", geschuetzt(async (req, res, q) => {
    const pid = id(req.params.pid);
    if (!(await darfErfassen(q, req.ctx, pid))) fehler(403, "Dafür fehlt Ihnen die Berechtigung.");
    await q("DELETE FROM nachteilsausgleich WHERE person_id = $1", [pid]);
    await protokolliere(q, req, "nachteilsausgleich.entfernt", "person", pid);
    return { ok: true };
  }));
}
