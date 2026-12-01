// Push-Benachrichtigungen: Gerät anmelden und abmelden, Arten wählen, Test senden
import { geschuetzt } from "../sitzung.mjs";
import { fehler } from "../fehler.mjs";
import { text } from "../hilfen.mjs";
import { pushVerfuegbar, pushSchluessel, endpointErlaubt, PUSH_GRUPPEN, pushVormerken } from "../push.mjs";

export default async function (app) {
  app.get("/api/push", geschuetzt(async (req, res, q) => {
    const [w] = await q("SELECT aus, vorschau FROM push_wahl WHERE person_id = $1", [req.ctx.personId]);
    const abos = await q("SELECT endpoint, geraet, erstellt_am, zuletzt_ok FROM push_abo WHERE person_id = $1 ORDER BY erstellt_am", [req.ctx.personId]);
    return { verfuegbar: pushVerfuegbar(), schluessel: pushSchluessel(), gruppen: PUSH_GRUPPEN, aus: w ? w.aus : [], vorschau: w ? w.vorschau : true,
      geraete: abos.map((a) => ({ endpoint: a.endpoint, geraet: a.geraet, erstellt_am: a.erstellt_am, zuletzt_ok: a.zuletzt_ok })) };
  }, { konto: true }));
  app.post("/api/push/abo", geschuetzt(async (req, res, q) => {
    if (!pushVerfuegbar()) fehler(503, "Push-Benachrichtigungen sind auf diesem Server noch nicht eingerichtet.");
    const b = req.body || {}, s = b.abo || {};
    if (!endpointErlaubt(s.endpoint)) fehler(400, "Dieser Browser verwendet einen unbekannten Push-Dienst.", "endpoint");
    const k = s.keys || {};
    if (!/^[A-Za-z0-9_-]{40,200}={0,2}$/.test(k.p256dh || "") || !/^[A-Za-z0-9_-]{10,100}={0,2}$/.test(k.auth || "")) fehler(400, "Das Abo ist unvollständig.", "keys");
    await q(`INSERT INTO push_abo (person_id, endpoint, p256dh, auth, geraet) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (schule_id, endpoint) DO UPDATE SET person_id = EXCLUDED.person_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, geraet = EXCLUDED.geraet, fehler = 0`,
      [req.ctx.personId, s.endpoint, k.p256dh, k.auth, text(b.geraet, 80)]);
    const [{ n }] = await q("SELECT count(*)::int AS n FROM push_abo WHERE person_id = $1", [req.ctx.personId]);
    if (n > 10) await q("DELETE FROM push_abo WHERE id IN (SELECT id FROM push_abo WHERE person_id = $1 ORDER BY erstellt_am LIMIT $2)", [req.ctx.personId, n - 10]);
    return { ok: true };
  }, { konto: true }));
  app.delete("/api/push/abo", geschuetzt(async (req, res, q) => {
    const e = req.body && req.body.endpoint;
    if (e) await q("DELETE FROM push_abo WHERE person_id = $1 AND endpoint = $2", [req.ctx.personId, String(e)]);
    else await q("DELETE FROM push_abo WHERE person_id = $1", [req.ctx.personId]);
    return { ok: true };
  }, { konto: true }));
  app.put("/api/push/wahl", geschuetzt(async (req, res, q) => {
    const b = req.body || {};
    const aus = (Array.isArray(b.aus) ? b.aus : []).filter((g) => g in PUSH_GRUPPEN);
    await q(`INSERT INTO push_wahl (person_id, aus, vorschau) VALUES ($1,$2,$3) ON CONFLICT (person_id) DO UPDATE SET aus = EXCLUDED.aus, vorschau = EXCLUDED.vorschau`,
      [req.ctx.personId, aus, b.vorschau !== false]);
    return { aus, vorschau: b.vorschau !== false };
  }, { konto: true }));
  app.post("/api/push/test", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, geschuetzt(async (req, res, q) => {
    const n = await pushVormerken(q, [req.ctx.personId], { art: "test", titel: "RESCOOL", text: "So sehen Benachrichtigungen auf diesem Gerät aus.", link: "/konto" });
    if (!n) fehler(409, "Auf keinem Gerät eingeschaltet (oder «Weitere Mitteilungen» ist aus).");
    return { geraete: n };
  }, { konto: true }));
}
