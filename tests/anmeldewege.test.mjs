// Anmeldewege der Schule einrichten: Microsoft-Mandant, Edulog, edu-ID, Passwort (ohne sich auszusperren)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { bauen } from "../apps/api/src/server.mjs";
import { werkzeuge } from "./_hilfe.mjs";

let app, w, admin, keller;
beforeAll(async () => {
  execSync("node packages/db/seed.mjs", { cwd: new URL("..", import.meta.url).pathname });
  process.env.EDULOG_CLIENT_ID = "test-edulog"; process.env.MS_CLIENT_ID = "test-ms";
  app = await bauen(); w = werkzeuge(app);
  admin = await w.anmelden("admin@seeufer.test"); keller = await w.anmelden("martin.keller@seeufer.test");
});
afterAll(async () => { delete process.env.EDULOG_CLIENT_ID; delete process.env.MS_CLIENT_ID; await app.close(); });

describe("Anmeldewege", () => {
  it("nur die Administration", async () => {
    expect((await w.get("/api/verwaltung/anmeldung", keller)).statusCode).toBe(403);
    const d = (await w.get("/api/verwaltung/anmeldung", admin)).json();
    expect(d).toMatchObject({ lokale_konten_an: true, edulog_an: false, server: { ms: true, edulog: true } });
    expect(d.rueckruf).toMatch(/\/api\/oidc\/rueckruf$/);
  });
  it("Microsoft über die Mandanten-ID verbinden; Zustimmungs-Link", async () => {
    const t = "0b3a9c1e-1111-4222-8333-944455556666";
    const d = (await w.send("POST", "/api/verwaltung/anmeldung/microsoft", admin, { domain: t })).json();
    expect(d.ms_tenant).toBe(t);
    expect(d.zustimmung).toContain(`/${t}/adminconsent?client_id=test-ms`);
    expect((await w.get("/api/schule/seeufer")).json().wege).toMatchObject({ ms: true, lokal: true, edulog: false });
    expect((await w.send("POST", "/api/verwaltung/anmeldung/microsoft", admin, { domain: "<x>" })).statusCode).toBe(400);
  });
  it("Edulog einschalten zeigt den Knopf", async () => {
    await w.send("PATCH", "/api/verwaltung/anmeldung", admin, { edulog_an: true });
    expect((await w.get("/api/schule/seeufer")).json().wege.edulog).toBe(true);
  });
  it("niemand sperrt sich aus", async () => {
    // Wer mit Passwort angemeldet ist, kann die Passwörter nicht ohne Bestätigung ausschalten
    expect((await w.send("PATCH", "/api/verwaltung/anmeldung", admin, { lokale_konten_an: false })).statusCode).toBe(409);
    await w.send("DELETE", "/api/verwaltung/anmeldung/microsoft", admin);
    await w.send("PATCH", "/api/verwaltung/anmeldung", admin, { edulog_an: false, eduid_an: false });
    expect((await w.send("PATCH", "/api/verwaltung/anmeldung", admin, { lokale_konten_an: false, bestaetigt: true })).statusCode).toBe(409);
    expect((await w.get("/api/schule/seeufer")).json().wege.lokal).toBe(true);
  });
  it("Edulog-Anmeldung startet nur, wenn eingeschaltet", async () => {
    const r = await app.inject({ method: "GET", url: "/api/s/seeufer/oidc/edulog" });
    expect(r.statusCode).toBe(400);
  });
});
