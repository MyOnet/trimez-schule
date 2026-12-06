// Eine echte Schule anlegen: erste Admin-Person kann sich mit dem Startpasswort anmelden, Schulen bleiben getrennt
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";

let app, db;
const root = new URL("..", import.meta.url).pathname;
beforeAll(async () => {
  app = await bauen();
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: "postgres://schule_owner:dev-owner@localhost/schule" }); await db.connect();
  await db.query("DELETE FROM schule WHERE kurzname = 'neuschule'");
});
afterAll(async () => { await db?.query("DELETE FROM schule WHERE kurzname = 'neuschule'"); await db?.end(); await app?.close(); });

describe("Schule anlegen", () => {
  it("legt Schule und Admin an; Anmeldung verlangt den zweiten Faktor", async () => {
    const aus = execSync(`node packages/db/schule-anlegen.mjs --kurz neuschule --name "Neue Schule" --kanton BE --admin "Anna Muster" --email anna@neu.test --sprache fr`, { cwd: root }).toString();
    const pw = aus.match(/Passwort:\s+(\S+)/)[1];
    expect(pw).toMatch(/^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/);
    const s = await app.inject({ method: "GET", url: "/api/schule/neuschule" });
    expect(s.json()).toMatchObject({ name: "Neue Schule", sprache: "fr" });
    const r = await app.inject({ method: "POST", url: "/api/s/neuschule/anmelden", headers: { "x-schule": "1" }, payload: { email: "anna@neu.test", passwort: pw } });
    expect(r.statusCode).toBe(200);
    // Admin ohne zweiten Faktor kommt nirgends hin, ausser zur Einrichtung
    const cookie = r.headers["set-cookie"].toString().split(";")[0];
    const v = await app.inject({ method: "GET", url: "/api/verwaltung/datenschutz", headers: { cookie, "x-schule": "1" } });
    expect(v.statusCode).toBe(403);
    expect(v.json().fehler).toMatch(/Zwei-Faktor/);
    // Doppelter Kurzname wird abgewiesen
    expect(() => execSync(`node packages/db/schule-anlegen.mjs --kurz neuschule --name "Nochmals" --kanton BE --admin "B C" --email b@c.test`, { cwd: root, stdio: "pipe" })).toThrow();
  });
});
