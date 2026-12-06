// Web Push: Benachrichtigungen aufs Handy oder den Computer, auch wenn RESCOOL nicht offen ist.
// Schlüssel (VAPID) nur in den Umgebungsvariablen: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_KONTAKT (mailto:…).
// Erzeugen: npx web-push generate-vapid-keys
import webpush from "web-push";
import { mitSchule } from "./db.mjs";

const PUB = process.env.VAPID_PUBLIC, PRIV = process.env.VAPID_PRIVATE;
let an = false;
if (PUB && PRIV) {
  try { webpush.setVapidDetails(process.env.VAPID_KONTAKT || "mailto:hallo@rescool.ch", PUB, PRIV); an = true; }
  catch (e) { console.error("Push: VAPID-Schlüssel ungültig:", e.message); }
}
export const pushVerfuegbar = () => an;
export const pushSchluessel = () => (an ? PUB : null);

// Nur die Push-Dienste der Browser (Google, Mozilla, Apple, Microsoft): keine beliebigen Adressen vom Server aus aufrufen
const DIENSTE = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)(:443)?\//i;
export const endpointErlaubt = (u) => typeof u === "string" && u.length <= 1000 && DIENSTE.test(u);

/** Gruppen, die man einzeln ausschalten kann */
export const PUSH_GRUPPEN = { pulse: "Nachrichten in PULSE", stundenplan: "Stundenplan und Vertretungen", note: "Korrigierte Prüfungen", auftrag: "Aufträge und Erinnerungen", absenz: "Absenzen", gespraech: "Gespräche und Sprechstunden", andere: "Weitere Mitteilungen" };
export const gruppeVon = (art) => ({ stundenplan: "stundenplan", vertretung: "stundenplan", pulse: "pulse", note: "note", pruefung: "note", auftrag: "auftrag", erinnerung: "auftrag", absenz: "absenz", gespraech: "gespraech" }[art] || "andere");

// Zum Testen: die letzten gesendeten Meldungen (statt sie wirklich zu senden, wenn PUSH_TEST gesetzt ist)
export const gesendet = [];
let senderFuerTest = null;
export const testSender = (f) => { senderFuerTest = f; };

/**
 * Push an Personen vormerken (innerhalb der Transaktion: Abos lesen). Gesendet wird kurz danach, ausserhalb der Transaktion.
 * link: Pfad innerhalb der Schule, z. B. «/pulse/…»
 */
export async function pushVormerken(q, personen, { art, titel, text = "", link = "" }) {
  if ((!an && !senderFuerTest) || !personen.length) return 0;
  const abos = await q(`SELECT a.id, a.person_id, a.endpoint, a.p256dh, a.auth, coalesce(w.aus, '{}') AS aus, coalesce(w.vorschau, false) AS vorschau
    FROM push_abo a LEFT JOIN push_wahl w ON w.person_id = a.person_id WHERE a.person_id = ANY($1)`, [[...new Set(personen)]]);
  const g = gruppeVon(art);
  const ziel = abos.filter((a) => !a.aus.includes(g));
  if (!ziel.length) return 0;
  const [s] = await q("SELECT id, kurzname FROM schule WHERE id = aktuelle_schule()");
  const url = `/s/${s.kurzname}${link || ""}`;
  const t = setTimeout(() => senden(s.id, ziel.map((a) => ({ ...a, inhalt: {
    titel: a.vorschau ? titel : g === "pulse" ? "Neue Nachricht in PULSE" : "Neue Mitteilung in RESCOOL",
    text: a.vorschau ? String(text).slice(0, 180) : "Zum Öffnen tippen.", url, tag: `${g}:${link}` } }))), senderFuerTest ? 0 : 800);
  if (t.unref) t.unref();
  return ziel.length;
}

async function senden(schuleId, liste) {
  const weg = [], ok = [], fehler = [];
  for (const a of liste) {
    try {
      if (senderFuerTest) await senderFuerTest(a);
      else await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(a.inhalt), { TTL: 86400, urgency: gruppeVon(a.inhalt.tag.split(":")[0]) === "pulse" ? "high" : "normal" });
      ok.push(a.id); gesendet.push({ person_id: a.person_id, ...a.inhalt });
      if (gesendet.length > 50) gesendet.shift();
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) weg.push(a.id); else fehler.push(a.id); // Abo abgelaufen bzw. vorübergehender Fehler
    }
  }
  try {
    await mitSchule(schuleId, async (q) => {
      if (ok.length) await q("UPDATE push_abo SET zuletzt_ok = now(), fehler = 0 WHERE id = ANY($1)", [ok]);
      if (fehler.length) await q("UPDATE push_abo SET fehler = fehler + 1 WHERE id = ANY($1)", [fehler]);
      await q("DELETE FROM push_abo WHERE id = ANY($1) OR fehler >= 5", [weg]);
    });
  } catch { /* Buchhaltung der Abos ist nicht kritisch */ }
}
