// Datenschutz nach revDSG: Auskunft (alle Daten einer Person als Datei), Löschfristen, Aufräumen nach Frist.
// Die Auskunft sucht alle Tabellen, die auf die Person verweisen (Fremdschlüssel), damit neue Bereiche automatisch dabei sind.
import { geschuetzt } from "../sitzung.mjs";
import { mitSchule, sql } from "../db.mjs";
import { fehler } from "../fehler.mjs";
import { protokolliere } from "../protokoll.mjs";
import { pruefe } from "@schule/shared";
import { id } from "../hilfen.mjs";
import { kiVerfuegbar } from "../pruefung/umwandeln.mjs";
import { speicher } from "../material/speicher.mjs";

// Geheimnisse und technische Werte gehören nicht in die Auskunft
const GEHEIM = /hash|geheim|token|passwort|schluessel_wert|ip_hash/i;
const FRISTEN = ["ausgetretene_monate", "pruefungsprotokoll_monate", "protokoll_monate", "nachrichten_monate", "mitteilungen_monate", "anlass_notfall_monate", "ausgleich_monate", "beobachtungen_monate"];

let verweiseCache = null;
async function verweise(q) {
  if (verweiseCache) return verweiseCache;
  verweiseCache = await q(`SELECT c.conrelid::regclass::text AS tabelle, a.attname AS spalte
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.confrelid = 'person'::regclass ORDER BY 1, 2`);
  return verweiseCache;
}
const bereinigen = (zeile) => Object.fromEntries(Object.entries(zeile).filter(([k, v]) => !GEHEIM.test(k) && !Buffer.isBuffer(v)));

export async function datenAuskunft(q, pid) {
  const [p] = await q("SELECT * FROM person WHERE id = $1", [pid]);
  if (!p) fehler(404, "Person nicht gefunden.");
  const daten = {};
  for (const { tabelle, spalte } of await verweise(q)) {
    if (!/^[a-z_][a-z0-9_]*$/.test(tabelle) || !/^[a-z_][a-z0-9_]*$/.test(spalte)) continue;
    const zeilen = await q(`SELECT * FROM ${tabelle} WHERE ${spalte} = $1 LIMIT 20000`, [pid]);
    if (!zeilen.length) continue;
    const schluessel = spalte === "person_id" || spalte === "schueler_id" ? tabelle : `${tabelle} (${spalte})`;
    daten[schluessel] = zeilen.map(bereinigen);
  }
  // Was die Person getan hat (Protokoll, ohne Fremdschlüssel)
  const prot = await q("SELECT zeit, aktion, objekt_typ, objekt_id FROM protokoll WHERE person_id = $1 ORDER BY zeit DESC LIMIT 20000", [pid]);
  if (prot.length) daten["protokoll"] = prot;
  return {
    erstellt_am: new Date().toISOString(),
    hinweis: "Auskunft nach Art. 25 DSG: alle in RESCOOL gespeicherten Daten zu dieser Person. Dateien (z. B. abgegebene Arbeiten) sind mit Namen aufgeführt und können in RESCOOL geöffnet werden. Passwörter und Schlüssel werden nie herausgegeben.",
    person: bereinigen(p),
    daten,
  };
}
const dateiname = (p) => `daten-${String(p.vorname + "-" + p.nachname).toLowerCase().normalize("NFD").replace(/[^a-z0-9-]/g, "")}-${new Date().toISOString().slice(0, 10)}.json`;

/** Dateien im Speicher löschen, deren Einträge in der Datenbank weg sind (Liste aus dem Trigger speicher_vormerken) */
export async function speicherAufraeumen(q, max = 500) {
  // Papierkorb: als gelöscht markierte Dateien nach 30 Tagen endgültig entfernen (der Inhalt ist schon weg)
  await q("DELETE FROM datei WHERE geloescht_am IS NOT NULL AND geloescht_am < now() - interval '30 days'");
  const liste = await q("SELECT speicher_key FROM speicher_loeschliste ORDER BY zeit LIMIT $1", [max]);
  let n = 0;
  for (const { speicher_key } of liste) {
    try { await speicher.loeschen(speicher_key); } catch (e) { if (!/Ungültiger Dateischlüssel/.test(e.message)) continue; }
    await q("DELETE FROM speicher_loeschliste WHERE speicher_key = $1", [speicher_key]);
    n++;
  }
  return n;
}

export async function datenschutzLauf(log) {
  try {
    const faellig = (await sql("SELECT datenschutz_faellig() AS id")).rows;
    for (const { id: sid } of faellig) await mitSchule(sid, async (q) => {
      await q("SELECT datenschutz_aufraeumen($1, false)", [sid]);
      await speicherAufraeumen(q);
    });
  } catch (e) { log && log.error({ err: e }, "Datenschutz: Aufräumen fehlgeschlagen"); }
}

export default async function routes(app) {
  // Auskunft: eigene Daten (jede Person)
  app.get("/api/konto/meine-daten", geschuetzt(async (req, res, q) => {
    const d = await datenAuskunft(q, req.ctx.personId);
    await protokolliere(q, req, "datenschutz.auskunft", "person", req.ctx.personId);
    res.header("content-type", "application/json; charset=utf-8").header("content-disposition", `attachment; filename="${dateiname(d.person)}"`);
    return JSON.stringify(d, null, 2);
  }, { konto: true }));

  // Auskunft für eine andere Person (Admin), z. B. auf Anfrage von Eltern oder einer ausgetretenen Person
  app.get("/api/verwaltung/datenschutz/personen/:id/daten", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const d = await datenAuskunft(q, id(req.params.id));
    await protokolliere(q, req, "datenschutz.auskunft", "person", req.params.id);
    res.header("content-type", "application/json; charset=utf-8").header("content-disposition", `attachment; filename="${dateiname(d.person)}"`);
    return JSON.stringify(d, null, 2);
  }));
  app.get("/api/verwaltung/datenschutz/personen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const such = String(req.query.q || "").trim().slice(0, 60);
    if (such.length < 2) return [];
    return q(`SELECT p.id, p.vorname, p.nachname, p.email, p.status, p.ausgetreten_am, array_agg(DISTINCT r.art) FILTER (WHERE r.art IS NOT NULL) AS rollen
      FROM person p LEFT JOIN rolle r ON r.person_id = p.id
      WHERE (p.vorname || ' ' || p.nachname || ' ' || coalesce(p.email,'') || ' ' || coalesce(p.extern_id,'')) ILIKE '%' || $1 || '%'
      GROUP BY p.id ORDER BY p.nachname, p.vorname LIMIT 30`, [such]);
  }));

  // Löschfristen
  app.get("/api/verwaltung/datenschutz", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const [s] = await q("SELECT id, datenschutz, datenschutz_zuletzt, datenschutz_ergebnis, einstellungen FROM schule WHERE id = aktuelle_schule()");
    const [v] = await q("SELECT datenschutz_aufraeumen($1, true) AS v", [s.id]);
    const [a] = await q("SELECT count(*)::int AS n FROM person WHERE status = 'ausgetreten'");
    // KI: auf dem Server eingerichtet (Schlüssel) und von der Schule erlaubt
    const e = s.einstellungen || {};
    const zugriffe = await q("SELECT zeit, person, grund, umfang, anfrage_von FROM betriebszugriff ORDER BY zeit DESC LIMIT 100");
    return { zugriffe, fristen: s.datenschutz, zuletzt: s.datenschutz_zuletzt, ergebnis: s.datenschutz_ergebnis, vorschau: v.v, ausgetreten: a.n,
      ki: { erlaubt: e.ki !== false, eingerichtet: kiVerfuegbar({}) } };
  }));
  app.patch("/api/verwaltung/datenschutz", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const [s] = await q("SELECT datenschutz FROM schule WHERE id = aktuelle_schule()");
    const neu = { ...s.datenschutz };
    for (const k of FRISTEN) if (req.body && k in req.body) {
      const n = Number(req.body[k]);
      if (!Number.isInteger(n) || n < 0 || n > 240) fehler(400, "Bitte eine ganze Zahl von 0 bis 240 Monaten angeben (0 = nie löschen).", k);
      neu[k] = n;
    }
    if (neu.ausgetretene_monate > 0 && neu.ausgetretene_monate < 3) fehler(400, "Ausgetretene Personen frühestens nach 3 Monaten löschen (Zeit für Zeugnisse und Rückfragen).", "ausgetretene_monate");
    await q("UPDATE schule SET datenschutz = $1 WHERE id = aktuelle_schule()", [neu]);
    await protokolliere(q, req, "datenschutz.fristen", "schule", null, s.datenschutz, neu);
    return { fristen: neu };
  }));
  // KI-Funktion (Prüfung aus Word/PDF umwandeln) für die ganze Schule erlauben oder sperren
  app.put("/api/verwaltung/datenschutz/ki", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const erlaubt = !!(req.body && req.body.erlaubt);
    const [s] = await q("SELECT einstellungen FROM schule WHERE id = aktuelle_schule()");
    const neu = { ...(s.einstellungen || {}), ki: erlaubt };
    await q("UPDATE schule SET einstellungen = $1 WHERE id = aktuelle_schule()", [neu]);
    await protokolliere(q, req, "datenschutz.ki", "schule", null, { ki: (s.einstellungen || {}).ki !== false }, { ki: erlaubt });
    return { erlaubt };
  }));
  app.post("/api/verwaltung/datenschutz/aufraeumen", geschuetzt(async (req, res, q) => {
    pruefe(req.ctx, "schule.einstellungen");
    const [r] = await q("SELECT datenschutz_aufraeumen(aktuelle_schule(), false) AS v");
    const dateien = await speicherAufraeumen(q);
    return { ...r.v, dateien };
  }));
}
