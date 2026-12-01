// Gemeinsame Hilfen für die Tests (Anmelden mit Zwei-Faktor, Aufrufe)
import { authenticator } from "../apps/api/node_modules/otplib/index.js";
export const PW = "Seeufer-Test-2026!";
export const H = { "x-schule": "1" };
export function werkzeuge(app) {
  async function anmelden(email, mit2fa = true) {
    const r = await app.inject({ method: "POST", url: "/api/s/seeufer/anmelden", headers: H, payload: { email, passwort: PW } });
    const cookie = r.headers["set-cookie"].split(";")[0];
    if (mit2fa) {
      const s = (await app.inject({ method: "POST", url: "/api/konto/2fa/start", headers: { ...H, cookie } })).json();
      if (s.geheim) await app.inject({ method: "POST", url: "/api/konto/2fa/bestaetigen", headers: { ...H, cookie }, payload: { code: authenticator.generate(s.geheim) } });
    }
    return cookie;
  }
  const get = (url, cookie) => app.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });
  const send = (method, url, cookie, payload) => app.inject({ method, url, headers: { ...H, cookie }, payload });
  return { anmelden, get, send };
}
