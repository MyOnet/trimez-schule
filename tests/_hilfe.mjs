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
  // multipart von Hand: felder { name: wert }, dateien [{ feld, name, buf }]
  const hochladen = (url, cookie, felder = {}, dateien = []) => {
    const g = "----rescool" + Math.random().toString(16).slice(2), teile = [];
    for (const [k, v] of Object.entries(felder)) teile.push(Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    for (const d of dateien) teile.push(Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="${d.feld || "datei"}"; filename="${d.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(d.buf), Buffer.from("\r\n"));
    teile.push(Buffer.from(`--${g}--\r\n`));
    return app.inject({ method: "POST", url, headers: { ...H, cookie, "content-type": `multipart/form-data; boundary=${g}` }, payload: Buffer.concat(teile) });
  };
  return { anmelden, get, send, hochladen };
}
