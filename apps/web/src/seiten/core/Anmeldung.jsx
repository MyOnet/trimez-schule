// CORE › Verwaltung › Anmeldung: Mit welchen Konten melden sich Lehrpersonen, Schülerinnen und Schüler an?
// Microsoft 365 (Mandant der Schule), Edulog, edu-ID, eigenes Passwort.
import { useState } from "react";
import { api } from "../../api.js";
import { useLaden, Laden, useMeldung } from "../../ui.jsx";

export default function Anmeldung() {
  const z = useLaden("/api/verwaltung/anmeldung");
  const zeige = useMeldung();
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const tun = async (f, text) => { setBusy(true); try { await f(); zeige(text); z.neu(); } catch (x) { zeige(x.message, true); } setBusy(false); };
  const setzen = (k, v) => tun(() => api("/api/verwaltung/anmeldung", { methode: "PATCH", daten: { [k]: v } }), v ? "Eingeschaltet" : "Ausgeschaltet");
  return <Laden zustand={z}>{(d) => <section className="core-karte core-anmeldung">
    <h2>Anmeldung mit dem Schulkonto</h2>
    <p className="leise" style={{ margin: 0 }}>Lehrpersonen, Schülerinnen und Schüler melden sich mit dem Konto an, das sie schon haben. Zugeordnet wird über die E-Mail-Adresse, die in RESCOOL erfasst ist.</p>

    <div className="core-weg">
      <div className="core-weg-kopf"><svg width="22" height="22" viewBox="0 0 21 21" aria-hidden="true"><path fill="#F25022" d="M1 1h9v9H1z"/><path fill="#7FBA00" d="M11 1h9v9h-9z"/><path fill="#00A4EF" d="M1 11h9v9H1z"/><path fill="#FFB900" d="M11 11h9v9h-9z"/></svg><b>Microsoft 365</b>
        {d.ms_tenant ? <span className="chip gruen">verbunden</span> : <span className="chip">nicht verbunden</span>}</div>
      {d.ms_tenant ? <>
        <p>Mandant {d.ms_domain ? <b>{d.ms_domain}</b> : null} <code>{d.ms_tenant}</code>. Nur Konten aus diesem Mandanten kommen herein.</p>
        {d.zustimmung && <p>Einmalig nötig: Eine globale Administratorin oder ein globaler Administrator Ihrer Schule erlaubt RESCOOL den Zugriff. <a href={d.zustimmung} target="_blank" rel="noopener">Zustimmung in Microsoft erteilen</a></p>}
        <button className="knopf klein-knopf leise-knopf" disabled={busy} onClick={() => tun(() => api("/api/verwaltung/anmeldung/microsoft", { methode: "DELETE" }), "Microsoft 365 getrennt")}>Trennen</button>
      </> : <form className="reihe" onSubmit={(e) => { e.preventDefault(); tun(() => api("/api/verwaltung/anmeldung/microsoft", { methode: "POST", daten: { domain } }), "Microsoft 365 verbunden"); }}>
        <label className="feld" style={{ flex: 1 }}>Domäne der Schule<input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="z. B. ksseeufer.ch oder die Mandanten-ID" /></label>
        <button className="knopf haupt-knopf" disabled={busy || !domain.trim()} style={{ alignSelf: "end" }}>Verbinden</button>
      </form>}
      {!d.server.ms && <p className="hinweis">Auf dem Server fehlt noch die RESCOOL-App bei Microsoft (MS_CLIENT_ID). Bis sie eingetragen ist, erscheint der Knopf nicht.</p>}
    </div>

    <Weg titel="Edulog" text="Die Föderation der Schweizer Bildung. Schülerinnen und Schüler melden sich mit dem Konto ihres Kantons an." an={d.edulog_an} server={d.server.edulog} fehlt="EDULOG_CLIENT_ID (Vertrag mit Edulog als Dienstleistungsanbieterin)" onSetzen={(v) => setzen("edulog_an", v)} busy={busy} />
    <Weg titel="edu-ID (SWITCH)" text="Für Personen mit einer SWITCH edu-ID, z. B. Lehrpersonen mit Hochschulkonto." an={d.eduid_an} server={d.server.eduid} fehlt="EDUID_CLIENT_ID" onSetzen={(v) => setzen("eduid_an", v)} busy={busy} />
    <Weg titel="Eigenes Passwort" text="Konto mit Passwort und Zwei-Faktor-Code, z. B. für Eltern oder als Rückfallweg." an={d.lokale_konten_an} server onSetzen={(v) => setzen("lokale_konten_an", v)} busy={busy} />
    <p className="leise core-tipp">Rückruf-Adresse für Microsoft, Edulog und edu-ID: <code>{d.rueckruf}</code></p>
  </section>}</Laden>;
}

function Weg({ titel, text, an, server, fehlt, onSetzen, busy }) {
  return <div className="core-weg">
    <div className="core-weg-kopf"><b>{titel}</b>
      <label className="core-schalter" style={{ marginLeft: "auto" }}><input type="checkbox" checked={!!an} disabled={busy} onChange={(e) => onSetzen(e.target.checked)} />{an ? "an" : "aus"}</label></div>
    <p>{text}</p>
    {an && !server && <p className="hinweis">Eingeschaltet, aber auf dem Server fehlt noch {fehlt}. Bis dahin erscheint der Knopf nicht.</p>}
  </div>;
}
