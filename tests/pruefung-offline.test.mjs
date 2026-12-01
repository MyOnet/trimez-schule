// Prüfung übersteht einen Internetausfall: Aufsicht sieht «offline seit», nach Ablauf der Zeit werden Antworten nachgeliefert,
// die Lernumgebung bleibt gesperrt, bis das passiert ist (höchstens 20 Minuten).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, lp, lea, elias, pid, vLea, vElias, teile, db;
const sql = (text, p) => db.query(text, p);

beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  app = await bauen(); w = werkzeuge(app);
  lp = await w.anmelden("martin.keller@seeufer.test");
  lea = await w.anmelden("lea.ammann.26001@schueler.seeufer.test", false);
  elias = await w.anmelden("elias.luthi.26002@schueler.seeufer.test", false);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  const [p] = (await sql("SELECT id FROM pruefung WHERE titel = 'Kleider machen Leute'")).rows; pid = p.id;
  const code = (await w.send("POST", `/api/pruefungen/${pid}/starten`, lp)).json().startcode;
  vLea = (await w.send("POST", "/api/pruefungen/beitreten", lea, { code })).json().versuch_id;
  vElias = (await w.send("POST", "/api/pruefungen/beitreten", elias, { code })).json().versuch_id;
  const r0 = (await w.get(`/api/versuche/${vLea}`, lea)).json();
  teile = r0.teile.filter((t) => t.typ !== "abschnitt");
});
afterAll(async () => { await db?.end(); await app?.close(); });

describe("Prüfung ohne Verbindung", () => {
  it("die Aufsicht zeigt, wer sich seit über 30 Sekunden nicht mehr gemeldet hat", async () => {
    await sql("UPDATE versuch SET gesehen_am = now() - interval '2 minutes' WHERE id = $1", [vElias]);
    const a = (await w.get(`/api/pruefungen/${pid}/aufsicht`, lp)).json();
    const zeile = (id) => a.schueler.find((s) => s.versuch && s.versuch.id === id).versuch;
    expect(zeile(vElias).offline_seit).toBeTruthy();
    expect(zeile(vLea).offline_seit).toBeNull();
    // meldet sich wieder: nicht mehr offline
    await w.get(`/api/versuche/${vElias}`, elias);
    const b = (await w.get(`/api/pruefungen/${pid}/aufsicht`, lp)).json();
    expect(b.schueler.find((s) => s.versuch && s.versuch.id === vElias).versuch.offline_seit).toBeNull();
  });

  it("Zeit läuft ab, während Lea offline ist: Antworten von vorher werden nachgeliefert, spätere nicht", async () => {
    // Prüfung endete vor 2 Minuten, Lea hat sich zuletzt 5 Minuten vor dem Ende gemeldet
    await sql("UPDATE pruefung SET gestartet_am = now() - make_interval(mins => dauer_min + 2) WHERE id = $1", [pid]);
    await sql("UPDATE versuch SET gesehen_am = now() - interval '7 minutes', letzte_aktivitaet = now() - interval '7 minutes' WHERE id = $1", [vLea]);
    // während der Zeit war Elias online: keine Nachlieferung
    await sql("UPDATE versuch SET gesehen_am = now() - interval '1 minute' WHERE id = $1", [vElias]);
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json()).toMatchObject({ pflicht: true, grund: "pruefung" });
    const v = (await w.get(`/api/versuche/${vLea}`, lea)).json();
    expect(v.status).toBe("abgegeben"); expect(v.nachlieferung).toBe(true);
    const ende = Date.now() - 2 * 60000;
    const kurz = teile.find((t) => t.typ === "kurz"), frei = teile.find((t) => t.typ === "freitext");
    const r = (await w.send("POST", `/api/versuche/${vLea}/antworten`, lea, { eintraege: [
      { seq: 1, teil_id: kurz.id, wert: "Strapinski", zeit: new Date(ende - 4 * 60000).toISOString() },
      { seq: 2, teil_id: frei.id, wert: "zu spät geschrieben", zeit: new Date(ende + 5 * 60000).toISOString() }] })).json();
    expect(r.nachgeliefert).toBe(1);
    const [n] = (await sql("SELECT antworten, abgabe_hash FROM versuch WHERE id = $1", [vLea])).rows;
    expect(n.antworten[kurz.id]).toBe("Strapinski"); expect(n.antworten[frei.id]).toBeUndefined();
    const [warn] = (await sql("SELECT detail FROM versuch_warnung WHERE versuch_id = $1 AND art = 'offline'", [vLea])).rows;
    expect(warn.detail).toMatch(/1 Antworten/);
    // danach meldet sich das Gerät: frei, die Nachlieferung ist vorbei
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
    expect((await w.get(`/api/versuche/${vLea}`, lea)).json().nachlieferung).toBe(false);
    expect((await w.send("POST", `/api/versuche/${vLea}/antworten`, lea, { eintraege: [{ seq: 3, teil_id: kurz.id, wert: "x", zeit: new Date(ende - 60000).toISOString() }] })).statusCode).toBe(409);
  });

  it("wer bis zum Ende online war, kann nichts nachliefern", async () => {
    const v = (await w.get(`/api/versuche/${vElias}`, elias)).json();
    expect(v.status).toBe("abgegeben"); expect(v.nachlieferung).toBe(false);
    expect((await w.get("/api/lernumgebung/pflicht", elias)).json().pflicht).toBe(false);
  });

  it("nach 20 Minuten ist die Nachfrist vorbei", async () => {
    await sql("UPDATE pruefung SET gestartet_am = now() - make_interval(mins => dauer_min + 25) WHERE id = $1", [pid]);
    await sql("UPDATE versuch SET gesehen_am = now() - interval '40 minutes', letzte_aktivitaet = now() - interval '40 minutes' WHERE id = $1", [vLea]);
    expect((await w.get(`/api/versuche/${vLea}`, lea)).json().nachlieferung).toBe(false);
    expect((await w.get("/api/lernumgebung/pflicht", lea)).json().pflicht).toBe(false);
  });
});
