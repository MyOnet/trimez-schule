// Semesterplanung: Wochenplan pro Unterricht (Thema, Ziele, Notiz). Pro Woche: Anzahl Lektionen (Stundenplan ohne Ferien
// und Ausfälle), dazu Aufträge, Prüfungen, Termine und Material, die in diese Woche fallen. Plan aus einem anderen Unterricht
// übernehmen (z. B. Parallelklasse oder Vorjahr). Die Klasse sieht Thema und Ziele, wenn die Lehrperson das freigibt.
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { darf, pruefe, wochenbeginn, plusTage, wochentag, abWoche, kalenderwoche } from "@schule/shared";
import { id, text, datum, unterrichtLaden, heute } from "../hilfen.mjs";

const tagIso = (t) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

async function semesterWaehlen(q, u, sid) {
  const liste = await q("SELECT id, nr, von::text AS von, bis::text AS bis FROM semester WHERE schuljahr_id = $1 ORDER BY nr", [u.schuljahr_id]);
  if (!liste.length) fehler(409, "Für dieses Schuljahr sind keine Semester erfasst.");
  const h = heute();
  const s = (sid && liste.find((x) => x.id === sid)) || liste.find((x) => x.von <= h && x.bis >= h) || liste.find((x) => x.von > h) || liste[liste.length - 1];
  return { s, liste };
}

/** Wochen eines Semesters mit Lektionen, Ferien und allem, was in die Woche fällt */
async function plan(q, u, s, mitNotiz) {
  const von = wochenbeginn(s.von), bis = s.bis;
  const ferien = await q(`SELECT titel, (von AT TIME ZONE 'Europe/Zurich')::date::text AS von, (bis AT TIME ZONE 'Europe/Zurich')::date::text AS bis FROM termin
    WHERE art = 'ferien' AND fuer = 'schule' AND von < ($2::date + 1) AND bis >= $1::date`, [von, bis]);
  const inFerien = (d) => ferien.find((f) => d >= f.von && d <= f.bis);
  const sp = await q("SELECT wochentag, lektion, woche, gueltig_von::text AS gv, gueltig_bis::text AS gb FROM stundenplan WHERE unterricht_id = $1", [u.id]);
  const aend = await q("SELECT datum::text AS datum, lektion, art FROM stundenplan_aenderung WHERE unterricht_id = $1 AND datum BETWEEN $2 AND $3", [u.id, von, bis]);
  const zeilen = await q("SELECT woche::text AS woche, thema, ziele, notiz FROM semesterplan_woche WHERE unterricht_id = $1 AND woche BETWEEN $2 AND $3", [u.id, von, bis]);
  const pruef = await q("SELECT id, titel, datum::text AS datum, status FROM pruefung WHERE unterricht_id = $1 AND datum BETWEEN $2 AND $3", [u.id, von, bis]);
  const termine = await q(`SELECT id, art, titel, (von AT TIME ZONE 'Europe/Zurich')::date::text AS datum FROM termin WHERE unterricht_id = $1 AND art <> 'ferien'
    AND (von AT TIME ZONE 'Europe/Zurich')::date BETWEEN $2 AND $3`, [u.id, von, bis]);
  const auftr = await q(`SELECT id, titel, status, (faellig_am AT TIME ZONE 'Europe/Zurich')::date::text AS datum FROM auftrag WHERE unterricht_id = $1 AND faellig_am IS NOT NULL
    AND (faellig_am AT TIME ZONE 'Europe/Zurich')::date BETWEEN $2 AND $3`, [u.id, von, bis]);
  const mat = await q(`SELECT m.id, m.titel, (f.ab AT TIME ZONE 'Europe/Zurich')::date::text AS datum FROM freigabe f JOIN material m ON m.id = f.material_id
    WHERE f.unterricht_id = $1 AND (f.ab AT TIME ZONE 'Europe/Zurich')::date BETWEEN $2 AND $3`, [u.id, von, bis]);
  const wochen = [];
  for (let w = von; w <= bis; w = plusTage(w, 7)) {
    const ende = plusTage(w, 6);
    let lektionen = 0, ferientage = 0; let ferienName = null;
    for (let d = w; d <= plusTage(w, 5); d = plusTage(d, 1)) {
      if (d < s.von || d > s.bis) continue;
      const f = inFerien(d); if (f) { ferientage++; ferienName = f.titel; continue; }
      const wt = wochentag(d);
      for (const e of sp.filter((x) => x.wochentag === wt && (x.woche === "alle" || x.woche === abWoche(d)) && (!x.gv || x.gv <= d) && (!x.gb || x.gb >= d)))
        if (!aend.some((a) => a.datum === d && a.lektion === e.lektion && a.art === "ausfall")) lektionen++;
      lektionen += aend.filter((a) => a.datum === d && a.art === "zusatz").length;
    }
    const z = zeilen.find((x) => x.woche === w) || { thema: "", ziele: "", notiz: "" };
    const drin = (x) => x.datum >= w && x.datum <= ende;
    wochen.push({ woche: w, kw: kalenderwoche(w), ab: abWoche(w), lektionen, ferien: ferientage >= 5 ? ferienName || "Ferien" : null, ferientage,
      thema: z.thema, ziele: z.ziele, ...(mitNotiz ? { notiz: z.notiz } : {}),
      pruefungen: pruef.filter(drin), termine: termine.filter(drin), auftraege: mitNotiz ? auftr.filter(drin) : auftr.filter((a) => drin(a) && a.status !== "entwurf"), material: mitNotiz ? mat.filter(drin) : [] });
  }
  return wochen;
}

export default async function (app) {
  app.get("/api/unterricht/:uid/semesterplan", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    const lp = darf(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const [e] = await q("SELECT fuer_klasse FROM semesterplan_einstellung WHERE unterricht_id = $1", [u.id]);
    const fuerKlasse = !!(e && e.fuer_klasse);
    const einsicht = req.ctx.rollen.has("admin") || req.ctx.rollen.has("schulleitung");
    if (!lp && !einsicht && !(fuerKlasse && req.ctx.unterricht.has(u.id))) fehler(404, "Semesterplan nicht gefunden.");
    const { s, liste } = await semesterWaehlen(q, u, req.query.semester ? id(req.query.semester) : null);
    const wochen = await plan(q, u, s, lp);
    // andere eigene Unterrichte (zum Übernehmen), mit Anzahl geplanter Wochen
    const quellen = lp ? await q(`SELECT u2.id, k.name AS klasse, f.name AS fach, j.bezeichnung AS schuljahr, count(w.id)::int AS wochen
      FROM unterricht u2 JOIN unterricht_lp ul ON ul.unterricht_id = u2.id AND ul.person_id = $1 JOIN klasse k ON k.id = u2.klasse_id JOIN fach f ON f.id = u2.fach_id
      JOIN schuljahr j ON j.id = k.schuljahr_id JOIN semesterplan_woche w ON w.unterricht_id = u2.id AND (w.thema <> '' OR w.ziele <> '')
      WHERE u2.id <> $2 GROUP BY u2.id, k.name, f.name, j.bezeichnung, j.von ORDER BY j.von DESC, (u2.fach_id = $3) DESC, k.name`, [req.ctx.personId, u.id, u.fach_id]) : [];
    return { unterricht: { id: u.id, klasse: u.klasse, fach: u.fach, farbe: u.farbe, gruppe: u.gruppe }, semester: s, semesterListe: liste, wochen, bearbeiten: lp, fuer_klasse: fuerKlasse, quellen,
      summe: { lektionen: wochen.reduce((a, w) => a + w.lektionen, 0), geplant: wochen.filter((w) => w.thema).length, schulwochen: wochen.filter((w) => !w.ferien).length } };
  }));

  app.put("/api/unterricht/:uid/semesterplan/:woche", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    pruefe(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const w = datum(req.params.woche);
    if (wochentag(w) !== 1) fehler(400, "Die Woche beginnt am Montag.", "woche");
    const b = req.body || {};
    const neu = { thema: text(b.thema, 160), ziele: text(b.ziele, 2000), notiz: text(b.notiz, 2000) };
    if (!neu.thema && !neu.ziele && !neu.notiz) { await q("DELETE FROM semesterplan_woche WHERE unterricht_id = $1 AND woche = $2", [u.id, w]); return { ok: true, leer: true }; }
    await q(`INSERT INTO semesterplan_woche (unterricht_id, woche, thema, ziele, notiz, geaendert_von) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (unterricht_id, woche) DO UPDATE SET thema = EXCLUDED.thema, ziele = EXCLUDED.ziele, notiz = EXCLUDED.notiz, geaendert_von = EXCLUDED.geaendert_von, geaendert_am = now()`,
      [u.id, w, neu.thema, neu.ziele, neu.notiz, req.ctx.personId]);
    return { ok: true };
  }));

  app.put("/api/unterricht/:uid/semesterplan-einstellung", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    pruefe(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const an = !!(req.body && req.body.fuer_klasse);
    await q("INSERT INTO semesterplan_einstellung (unterricht_id, fuer_klasse) VALUES ($1,$2) ON CONFLICT (unterricht_id) DO UPDATE SET fuer_klasse = EXCLUDED.fuer_klasse", [u.id, an]);
    return { fuer_klasse: an };
  }));

  // Plan übernehmen: Woche für Woche in Reihenfolge der Schulwochen (Ferien werden übersprungen), bestehende Einträge bleiben
  app.post("/api/unterricht/:uid/semesterplan/uebernehmen", geschuetzt(async (req, res, q) => {
    const u = await unterrichtLaden(q, req.params.uid);
    pruefe(req.ctx, "auftrag.verwalten", { unterrichtId: u.id });
    const b = req.body || {};
    const quelle = await unterrichtLaden(q, b.von_unterricht_id);
    if (!darf(req.ctx, "auftrag.verwalten", { unterrichtId: quelle.id }) && !(await q("SELECT 1 FROM unterricht_lp WHERE unterricht_id = $1 AND person_id = $2", [quelle.id, req.ctx.personId])).length)
      fehler(403, "Nur aus eigenem Unterricht.");
    const { s: ziel } = await semesterWaehlen(q, u, b.semester ? id(b.semester) : null);
    const { s: qs } = await semesterWaehlen(q, quelle, b.von_semester ? id(b.von_semester) : null);
    // Quelle: alle geplanten Wochen des gewählten Semesters (bzw. des Semesters mit gleicher Nummer)
    const qSem = b.von_semester ? qs : (await q("SELECT id, nr, von::text AS von, bis::text AS bis FROM semester WHERE schuljahr_id = $1 AND nr = $2", [quelle.schuljahr_id, ziel.nr]))[0] || qs;
    const qWochen = (await plan(q, quelle, qSem, true)).filter((w) => !w.ferien);
    const zWochen = (await plan(q, u, ziel, true)).filter((w) => !w.ferien);
    let n = 0;
    for (let i = 0; i < Math.min(qWochen.length, zWochen.length); i++) {
      const a = qWochen[i], z = zWochen[i];
      if (!a.thema && !a.ziele) continue;
      if (z.thema || z.ziele) continue;
      await q(`INSERT INTO semesterplan_woche (unterricht_id, woche, thema, ziele, notiz, geaendert_von) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (unterricht_id, woche) DO UPDATE SET thema = EXCLUDED.thema, ziele = EXCLUDED.ziele, geaendert_von = EXCLUDED.geaendert_von, geaendert_am = now()`,
        [u.id, z.woche, a.thema, a.ziele, b.mit_notizen ? a.notiz : z.notiz || "", req.ctx.personId]);
      n++;
    }
    await protokolliere(q, req, "semesterplan.uebernommen", "unterricht", u.id, null, { von: quelle.id, wochen: n });
    return { wochen: n };
  }));
}
