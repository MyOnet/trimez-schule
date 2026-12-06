// Mein Konto › Benachrichtigungen: Push auf diesem Gerät ein- und ausschalten, Arten wählen
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useLaden, Laden, useMeldung } from "../ui.jsx";
import { t as tr, locale } from "../sprache/index.js";

const kannPush = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
const istIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installiert = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function geraetName() {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac OS X/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : /CrOS/.test(u) ? "Chromebook" : /Linux/.test(u) ? "Linux" : "Gerät";
  const br = /Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
  return br ? `${os}, ${br}` : os;
}
function schluesselBytes(b64) {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export default function PushEinstellungen() {
  const z = useLaden("/api/push");
  const zeige = useMeldung();
  const [hier, setHier] = useState(null); // Abo dieses Geräts (oder null)
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!kannPush()) return;
    navigator.serviceWorker.getRegistration("/").then((r) => r && r.pushManager.getSubscription()).then((s) => setHier(s || null)).catch(() => {});
  }, []);
  const einschalten = async (schluessel) => {
    setBusy(true);
    try {
      const erlaubt = await Notification.requestPermission();
      if (erlaubt !== "granted") throw new Error("Benachrichtigungen sind für RESCOOL im Browser blockiert. In den Website-Einstellungen erlauben und nochmals versuchen.");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: schluesselBytes(schluessel) });
      await api("/api/push/abo", { methode: "POST", daten: { abo: s.toJSON(), geraet: geraetName() } });
      setHier(s); zeige("Benachrichtigungen eingeschaltet"); z.neu();
    } catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  const ausschalten = async () => {
    setBusy(true);
    try { if (hier) { await api("/api/push/abo", { methode: "DELETE", daten: { endpoint: hier.endpoint } }); await hier.unsubscribe(); } setHier(null); zeige("Auf diesem Gerät ausgeschaltet"); z.neu(); }
    catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  const wahl = async (aus, vorschau) => { try { await api("/api/push/wahl", { methode: "PUT", daten: { aus, vorschau } }); z.neu(); } catch (x) { zeige(x.message, true); } };
  const testen = async () => { try { await api("/api/push/test", { methode: "POST", daten: {} }); zeige("Test gesendet"); } catch (x) { zeige(x.message, true); } };
  const geraetAbmelden = async (endpoint) => { try { await api("/api/push/abo", { methode: "DELETE", daten: { endpoint } }); z.neu(); } catch (x) { zeige(x.message, true); } };

  return <section className="karte stapel"><h2>{tr("Benachrichtigungen")}</h2>
    <Laden zustand={z}>{(d) => {
      if (!d.verfuegbar) return <p className="leise">{tr("Auf diesem Server sind Benachrichtigungen noch nicht eingerichtet.")}</p>;
      const aktiv = !!hier && d.geraete.some((g) => g.endpoint === hier.endpoint);
      return <>
        <p>{tr("Neue Nachrichten, Änderungen im Stundenplan und korrigierte Prüfungen direkt aufs Handy oder den Computer, auch wenn RESCOOL geschlossen ist.")}</p>
        {!kannPush() ? (istIOS() && !installiert()
          ? <p className="hinweis">{tr("Auf iPhone und iPad zuerst RESCOOL zum Home-Bildschirm hinzufügen: in Safari auf")} <b>{tr("Teilen")}</b> {tr("tippen, dann")} <b>{tr("Zum Home-Bildschirm")}</b>{tr(". Danach RESCOOL von dort öffnen und hier einschalten.")}</p>
          : <p className="hinweis">{tr("Dieser Browser unterstützt keine Benachrichtigungen.")}</p>)
          : <div className="reihe" style={{ flexWrap: "wrap", alignItems: "center" }}>
            {aktiv ? <><span className="chip gruen">{tr("Auf diesem Gerät eingeschaltet")}</span>
              <button className="knopf klein-knopf" disabled={busy} onClick={testen}>{tr("Test senden")}</button>
              <button className="knopf klein-knopf leise-knopf" disabled={busy} onClick={ausschalten}>{tr("Ausschalten")}</button></>
              : <button className="knopf haupt-knopf" disabled={busy} onClick={() => einschalten(d.schluessel)}>{tr("Auf diesem Gerät einschalten")}</button>}
          </div>}
        <fieldset className="push-arten"><legend>{tr("Was soll kommen?")}</legend>
          {Object.entries(d.gruppen).map(([k, t]) => <label key={k} className="push-art"><input type="checkbox" checked={!d.aus.includes(k)}
            onChange={(e) => wahl(e.target.checked ? d.aus.filter((x) => x !== k) : [...d.aus, k], d.vorschau)} />{t}</label>)}
          <label className="push-art push-vorschau"><input type="checkbox" checked={d.vorschau} onChange={(e) => wahl(d.aus, e.target.checked)} />{tr("Inhalt auf dem Sperrbildschirm zeigen")}<small className="leise">{tr("Aus: nur «Neue Nachricht» ohne Absender und Text.")}</small></label>
        </fieldset>
        {d.geraete.length > 0 && <div><h3 className="push-titel">{tr("Geräte")}</h3><ul className="push-geraete">{d.geraete.map((g) => <li key={g.endpoint}>
          <span>{g.geraet || "Gerät"}{hier && g.endpoint === hier.endpoint && <span className="leise"> (dieses)</span>}</span>
          <small className="leise">{tr("seit")} {new Date(g.erstellt_am).toLocaleDateString(locale())}</small>
          <button className="knopf klein-knopf leise-knopf" onClick={() => geraetAbmelden(g.endpoint)}>{tr("Entfernen")}</button>
        </li>)}</ul></div>}
      </>;
    }}</Laden>
  </section>;
}
