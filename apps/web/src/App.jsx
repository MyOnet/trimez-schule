import { createContext, useContext, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Link, NavLink, Navigate, useParams, useNavigate, useLocation, Outlet } from "react-router-dom";
import { api } from "./api.js";
import { MeldungAnbieter, Symbol, Marke, Wortmarke, initialen } from "./ui.jsx";
import { TEXTE } from "@schule/shared";
import { setzeSprache, geraeteSprache, t } from "./sprache/index.js";
import Anmelden from "./seiten/Anmelden.jsx";
import ZweiterFaktor from "./seiten/ZweiterFaktor.jsx";
import Uebersicht from "./seiten/Uebersicht.jsx";
import Schuljahre from "./seiten/Schuljahre.jsx";
import Faecher from "./seiten/Faecher.jsx";
import Klassen, { KlasseDetail } from "./seiten/Klassen.jsx";
import Personen from "./seiten/Personen.jsx";
import UnterrichtSeite from "./seiten/Unterricht.jsx";
import Import from "./seiten/Import.jsx";
import Protokoll from "./seiten/Protokoll.jsx";
import Konto from "./seiten/Konto.jsx";
import Notenbuch from "./seiten/Notenbuch.jsx";
import Muendlich from "./seiten/Muendlich.jsx";
import MeineNoten from "./seiten/MeineNoten.jsx";
import Feedback from "./seiten/Feedback.jsx";
import Wahlen from "./seiten/Wahlen.jsx";
import Anlaesse from "./seiten/Anlaesse.jsx";
import Material from "./seiten/Material.jsx";
import MeinMaterial from "./seiten/MeinMaterial.jsx";
import UnterrichtMaterial from "./seiten/UnterrichtMaterial.jsx";
import Pruefungen from "./seiten/pruefung/Pruefungen.jsx";
import PruefungEditor from "./seiten/pruefung/PruefungEditor.jsx";
import PruefungVorschau from "./seiten/pruefung/Vorschau.jsx";
import Umwandlung from "./seiten/pruefung/Umwandlung.jsx";
import Pruefungsmodus from "./seiten/pruefung/Pruefungsmodus.jsx";
import Aufsicht from "./seiten/pruefung/Aufsicht.jsx";
import Korrektur from "./seiten/pruefung/Korrektur.jsx";
import Ergebnis from "./seiten/pruefung/Ergebnis.jsx";
import LernumgebungSeite from "./seiten/Lernumgebung.jsx";
import Lektion from "./seiten/Lektion.jsx";
import LektionSchueler from "./seiten/LektionSchueler.jsx";
import Auftraege, { AuftragDetail } from "./seiten/Auftraege.jsx";
import Raeume, { Raum } from "./seiten/Raum.jsx";
import Mitteilungen, { Glocke } from "./seiten/Mitteilungen.jsx";
import Formulare, { Formular, FormularOeffentlich } from "./seiten/Formulare.jsx";
import Kalender from "./seiten/Kalender.jsx";
import Gespraeche from "./seiten/Gespraeche.jsx";
import Semesterplan from "./seiten/Semesterplan.jsx";
import Absenzen, { SchuelerAbsenzen } from "./seiten/Absenzen.jsx";
import Ablage, { Laufwerk } from "./seiten/Ablage.jsx";
import Zeugnisse from "./seiten/Zeugnisse.jsx";
import Matura, { MaturaDetail } from "./seiten/Matura.jsx";
import Eltern from "./seiten/Eltern.jsx";
import Pulse, { PulseLink } from "./seiten/pulse/Pulse.jsx";
import Core from "./seiten/core/Core.jsx";
import Luma, { Stapel as LumaStapel, Lernen as LumaLernen, Plan as LumaPlan } from "./seiten/luma/Luma.jsx";
import { lazy, Suspense } from "react";
import Desktop from "./desktop/Desktop.jsx";
import { appIdVon } from "./desktop/apps.js";
const Notizbuecher = lazy(() => import("./notizbuch/Notizbuecher.jsx"));
const NotizbuchSeite = lazy(() => import("./notizbuch/Notizbuch.jsx"));
const Spaeter = ({ children }) => <Suspense fallback={<p className="leise">Wird geladen …</p>}>{children}</Suspense>;

const N = TEXTE.nav;
const IchCtx = createContext(null);
export const useIch = () => useContext(IchCtx);

function Bereich() {
  const { kurz } = useParams();
  const nav = useNavigate();
  const ort = useLocation();
  const [ich, setIch] = useState(undefined);
  const [rechte, setRechte] = useState({});
  const laden = async () => {
    try { const d = await api("/api/ich"); setzeSprache(d.person.sprache || d.schule.sprache || geraeteSprache()); setIch(d); setRechte(await api("/api/rechte")); }
    catch (e) { if (e.status === 401) nav(`/s/${kurz}/anmelden`, { replace: true }); else setIch(null); }
  };
  useEffect(() => { laden(); }, [kurz]);
  if (ich === undefined) return <p className="leise" style={{ padding: 32 }}>{t("Wird geladen …")}</p>;
  if (ich === null) return <div className="haupt"><div className="hinweis fehler">{t("Der Server ist gerade nicht erreichbar. Bitte Seite neu laden.")}</div></div>;
  if (ich.schule.kurzname !== kurz) return <Navigate to={`/s/${ich.schule.kurzname}/`} replace />;
  if (ich.zweiterFaktor.einrichtenPflicht && !ort.pathname.endsWith("/zweiter-faktor")) return <Navigate to={`/s/${kurz}/zweiter-faktor`} replace />;

  const abmelden = async () => { await api("/api/abmelden", { methode: "POST" }).catch(() => {}); location.assign(`/s/${kurz}/anmelden`); };
  const ctx = { ...ich, rechte, neu: laden };
  const voll = /\/notizbuch\/[0-9a-f-]{36}/.test(ort.pathname) || /\/pulse(\/|$)/.test(ort.pathname);
  const breit = /\/(noten|umwandlung\/[^/]+)$/.test(ort.pathname) || /\/pruefungen\/[^/]+(\/(aufsicht|korrektur))?$/.test(ort.pathname);
  // Seite in einem Fenster des Desktops (oder eingebettet, z. B. Notizbuch in der Prüfung): nur der Inhalt
  if (IM_FENSTER || new URLSearchParams(ort.search).get("eingebettet") === "1") return <IchCtx.Provider value={ctx}>
    {IM_FENSTER && <FensterBruecke kurz={kurz} />}
    <main className={"haupt fenster-seite" + (breit ? " breit" : "") + (voll || !IM_FENSTER ? " voll" : "") + (IM_FENSTER ? "" : " eingebettet")} id="inhalt"><Outlet /></main>
  </IchCtx.Provider>;
  // Zweiter Faktor muss zuerst eingerichtet werden: nur diese Seite
  if (ich.zweiterFaktor.einrichtenPflicht) return <IchCtx.Provider value={ctx}><main className="haupt" id="inhalt"><Outlet /></main></IchCtx.Provider>;
  const schueler = ich.rollen.includes("schueler") && ich.rollen.length === 1;
  const rel = ort.pathname.slice(`/s/${kurz}`.length) || "/";
  return <IchCtx.Provider value={ctx}>
    <Desktop ich={ich} rechte={rechte} kurz={kurz} startPfad={rel + ort.search} abmelden={abmelden} Lektion={schueler ? LektionImHintergrund : null} />
  </IchCtx.Provider>;
}

// Läuft diese Seite in einem Fenster des RESCOOL-Desktops?
const IM_FENSTER = typeof window !== "undefined" && window.self !== window.top && /^rescool-fenster/.test(window.name);

// Verbindung eines Fensters zum Desktop: Adresse melden, Links zu anderen Apps dort öffnen, Klicks holen das Fenster nach vorn.
function FensterBruecke({ kurz }) {
  const ort = useLocation();
  const nav = useNavigate();
  const basis = `/s/${kurz}`;
  const sende = ({ art, ...d }) => window.parent.postMessage({ rescool: art, ...d }, location.origin);
  useEffect(() => { sende({ art: "pfad", pfad: (ort.pathname.slice(basis.length) || "/") + ort.search }); }, [ort.pathname, ort.search]);
  useEffect(() => {
    const an = (e) => { if (e.source === window.parent && e.origin === location.origin && e.data?.rescool === "gehe") nav(basis + e.data.pfad); };
    const fokus = () => sende({ art: "fokus" });
    const klick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      // Fremde Seiten nie im Fenster: in der RESCOOL-App in Onyx (mit den Regeln der Lektion), sonst in einem neuen Tab
      if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) {
        e.preventDefault();
        const onyx = window.top.rescoolOnyx;
        if (onyx && typeof onyx.browser === "function") onyx.browser(u.href).catch(() => {}); else window.open(u.href, "_blank", "noopener");
        return;
      }
      if (u.origin !== location.origin || !(u.pathname === basis || u.pathname.startsWith(basis + "/"))) return;
      const ziel = (u.pathname.slice(basis.length) || "/") + u.search;
      const hier = location.pathname.slice(basis.length) || "/";
      if (/^\/(pruefung|anmelden)(\/|$)/.test(ziel) || appIdVon(ziel) !== appIdVon(hier)) { e.preventDefault(); sende({ art: "oeffnen", pfad: ziel }); }
    };
    const ereignisse = ["rescool-pulse", "rescool-mitteilungen"];
    const weiter = ereignisse.map((name) => { const f = () => sende({ art: "event", name }); addEventListener(name, f); return [name, f]; });
    addEventListener("message", an); addEventListener("pointerdown", fokus, true); addEventListener("focusin", fokus);
    document.addEventListener("click", klick, true);
    return () => { removeEventListener("message", an); removeEventListener("pointerdown", fokus, true); removeEventListener("focusin", fokus); document.removeEventListener("click", klick, true); weiter.forEach(([n, f]) => removeEventListener(n, f)); };
  }, [kurz]);
  return null;
}

// Prüfung und Anmeldung gehören nie in ein Fenster: ganze Seite übernehmen
function RahmenWaechter() {
  const ort = useLocation();
  useEffect(() => { if (IM_FENSTER && (/\/anmelden$|\/pruefung\//.test(ort.pathname) || !ort.pathname.startsWith("/s/"))) window.top.location.href = location.href; }, [ort.pathname]);
  return null;
}

// In der Lernumgebung: Die laufende Lektion gilt auf jeder Seite, nicht erst auf der Lektionsseite.
// Der regelmässige Abruf liefert der App die erlaubten Seiten (und meldet der Lehrperson, dass man dabei ist).
// Endet die Lektion, holt ein letzter Abruf «beendet», damit die App die Seiten wieder sperrt.
// Im normalen Modus der RESCOOL-App (Onyx) gilt dasselbe: Läuft eine Lektion, meldet die Seite Fach und freigegebene Seiten.
function LektionImHintergrund({ oeffnen }) {
  const lu = typeof window !== "undefined" ? window.trimezLernumgebung : undefined;
  const onyx = typeof window !== "undefined" ? window.rescoolOnyx : undefined;
  const ort = useLocation();
  const [l, setL] = useState(null);
  useEffect(() => {
    if (!lu && !onyx) return;
    let aus = false, letzte = null, uebergeben = null, sperreUebergeben = null;
    const pruefen = async () => {
      try {
        const d = await api("/api/meine-lektionen");
        const jetzt = d.laufend[0] || null;
        if (aus) return;
        setL(jetzt);
        // Auf einer Lektionsseite fragt die Seite selbst ab; sonst würden zwei Lektionen abwechselnd die erlaubten Seiten setzen
        // Ausserhalb der Lektionsseite meldet dieser Abruf der Lehrperson, dass man dabei ist (Lernumgebung und Onyx)
        const aufLektion = /\/lektion\/[0-9a-f-]{36}/.test(location.pathname);
        let x = null;
        if (jetzt) x = await api(`/api/lektionen/${jetzt.id}${aufLektion ? "" : `?puls=1&sichtbar=${document.hasFocus() ? 1 : 0}`}`);
        if (lu && !jetzt && letzte) await api(`/api/lektionen/${letzte}`);
        if (onyx) {
          const laeuft = x && !x.beendet;
          await onyx.modus(laeuft ? { art: "lektion", fach: jetzt.fach, seiten: (x.seiten || []).map((s) => s.url) } : { art: "frei" }).catch(() => {});
          // Verlangt die Lehrperson die Sperre, wechselt die App in den gesperrten Modus (einmal pro Lektion)
          if (laeuft && x.lernumgebung && x.lernumgebung.pflicht && uebergeben !== jetzt.id) {
            // Nur wenn der Server die Sperre wirklich verlangt (wer entlassen wurde, bleibt im normalen Modus)
            const p = await api("/api/lernumgebung/pflicht").catch(() => null);
            if (p && p.pflicht) { uebergeben = jetzt.id; onyx.pruefung().catch(() => {}); }
          }
        }
        // Sperre nach Stundenplan (wenn die Schule sie eingeschaltet hat): während der Lektion in den gesperrten Modus wechseln.
        // Der Abruf ist zugleich das Lebenszeichen für die Lehrperson («RESCOOL offen, aber nicht gesperrt»).
        if (onyx && !(x && !x.beendet)) {
          const p = await api("/api/lernumgebung/pflicht?app=1").catch(() => null);
          if (p && p.pflicht && p.grund === "stundenplan" && sperreUebergeben !== p.schluessel) { sperreUebergeben = p.schluessel; onyx.pruefung().catch(() => {}); }
        }
        letzte = jetzt ? jetzt.id : null;
      } catch { /* nächster Versuch in ein paar Sekunden */ }
    };
    pruefen(); const t = setInterval(pruefen, 5000);
    return () => { aus = true; clearInterval(t); };
  }, []);
  if ((!lu && !onyx) || !l) return null;
  return <button className="ml-lektion" onClick={() => oeffnen(`/lektion/${l.id}`)} title={`Lektion läuft: ${l.fach} bei ${l.lp_vorname} ${l.lp_nachname}`}><i aria-hidden="true" />{l.fach} läuft</button>;
}

// In der Lernumgebung: erlaubte Seiten als Tabs. Die App zeigt die fremde Seite unter dieser Leiste an,
// der Tab «RESCOOL» blendet sie aus. Nur erlaubte Seiten lassen sich öffnen (die App prüft jede Adresse).
function LernumgebungTabs() {
  const lu = typeof window !== "undefined" ? window.trimezLernumgebung : undefined;
  const [st, setSt] = useState({ tabs: [], aktiv: null });
  useEffect(() => {
    if (!lu || !lu.tabs) return;
    const laden = () => lu.tabs().then(setSt).catch(() => {});
    laden(); const t = setInterval(laden, 1500);
    window.addEventListener("trimez-tabs", laden);
    return () => { clearInterval(t); window.removeEventListener("trimez-tabs", laden); };
  }, []);
  const mit = !!lu && st.tabs.length > 0;
  useEffect(() => { document.body.classList.toggle("lu-mit-tabs", mit); }, [mit]);
  if (!mit) return null;
  const name = (u) => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, "")).slice(0, 40); } catch { return u; } };
  const tun = (p) => p.then(setSt).catch((x) => alert(String(x)));
  return <nav className="lu-tabs" aria-label="Geöffnete Seiten">
    <button className={"lu-tab" + (!st.aktiv ? " aktiv" : "")} onClick={() => tun(lu.tabZeigen(null))}>RESCOOL</button>
    {st.tabs.map((t) => <span key={t.id} className={"lu-tab" + (st.aktiv === t.id ? " aktiv" : "")}>
      <button onClick={() => tun(lu.tabZeigen(t.id))} title={t.url}>{name(t.url)}</button>
      <button className="lu-tab-zu" aria-label={`${name(t.url)} schliessen`} onClick={() => tun(lu.tabSchliessen(t.id))}>×</button>
    </span>)}
  </nav>;
}

// Gesperrte Lernumgebung (Prüfung oder Lektion mit Sperre): Es gibt keinen Knopf zum Verlassen.
// Die App fragt alle paar Sekunden den Server, ob sie gesperrt bleiben muss. Erst wenn die Prüfung abgegeben ist,
// die Lektion endet oder die Lehrperson die Person entlässt, kehrt die App von selbst in den normalen Modus zurück.
// Während einer Prüfung führt sie immer zur Prüfung zurück.
function LernumgebungWache() {
  const lu = typeof window !== "undefined" ? window.trimezLernumgebung : undefined;
  const [fertig, setFertig] = useState(null);
  useEffect(() => {
    if (!lu) return;
    let aus = false, gesehen = false, beendet = false;
    const start = Date.now();
    const pruefen = async () => {
      const m = /^\/s\/([^/]+)/.exec(location.pathname);
      if (!m || /\/anmelden$/.test(location.pathname)) return; // noch nicht angemeldet: nichts ändern
      try {
        const p = await api("/api/lernumgebung/pflicht");
        if (aus || beendet) return;
        await lu.status(!!p.pflicht).catch(() => {});
        if (p.pflicht) {
          gesehen = true;
          if (p.grund === "pruefung" && !location.pathname.endsWith(p.ziel)) location.assign(`/s/${m[1]}${p.ziel}`);
        } else if (gesehen || Date.now() - start > 60000) {
          beendet = true;
          setFertig(gesehen ? "Fertig. RESCOOL kehrt in den normalen Modus zurück …" : "RESCOOL kehrt in den normalen Modus zurück …");
          setTimeout(() => lu.beenden().catch(() => { beendet = false; setFertig(null); }), 2500);
        }
      } catch { /* abgemeldet oder offline: gesperrt bleiben, nächster Versuch gleich */ }
    };
    pruefen(); const t = setInterval(pruefen, 4000);
    return () => { aus = true; clearInterval(t); };
  }, []);
  if (!fertig) return null;
  return <div className="lu-fertig" role="status"><b>{fertig}</b></div>;
}

export default function App() {
  return (
    <MeldungAnbieter>
      <BrowserRouter>
        <RahmenWaechter />
        {!IM_FENSTER && <LernumgebungTabs />}
        {!IM_FENSTER && <LernumgebungWache />}
        <Routes>
          <Route path="/" element={<Start />} />
          <Route path="/s/:kurz/anmelden" element={<Anmelden />} />
          <Route path="/s/:kurz/pruefung/:vid" element={<Pruefungsmodus />} />
          <Route path="/f/:token" element={<FormularOeffentlich />} />
          <Route path="/s/:kurz" element={<Bereich />}>
            <Route index element={<StartSeite />} />
            <Route path="mitteilungen" element={<Mitteilungen />} />
            <Route path="auftraege" element={<Auftraege />} />
            <Route path="auftraege/:id" element={<AuftragDetail />} />
            <Route path="raum" element={<Raeume />} />
            <Route path="raum/:uid" element={<Raum />} />
            <Route path="formulare" element={<Formulare />} />
            <Route path="formulare/:id" element={<Formular />} />
            <Route path="kalender" element={<Kalender />} />
            <Route path="gespraeche" element={<Gespraeche />} />
            <Route path="absenzen" element={<Absenzen />} />
            <Route path="absenzen/schueler/:sid" element={<SchuelerAbsenzen />} />
            <Route path="ablage" element={<Ablage />} />
            <Route path="ablage/:lw" element={<Laufwerk />} />
            <Route path="zeugnisse" element={<Zeugnisse />} />
            <Route path="matura" element={<Matura />} />
            <Route path="matura/:id" element={<MaturaDetail />} />
            <Route path="eltern" element={<Eltern />} />
            <Route path="pulse" element={<Pulse />} />
            <Route path="pulse/:gid" element={<Pulse />} />
            <Route path="core" element={<Core />} />
            <Route path="core/:bereich" element={<Core />} />
            <Route path="luma" element={<Luma />} />
            <Route path="luma/stapel/:sid" element={<LumaStapel />} />
            <Route path="luma/stapel/:sid/lernen" element={<LumaLernen />} />
            <Route path="luma/plan/:pid" element={<LumaPlan />} />
            <Route path="zweiter-faktor" element={<ZweiterFaktor />} />
            <Route path="schuljahre" element={<Schuljahre />} />
            <Route path="faecher" element={<Faecher />} />
            <Route path="klassen" element={<Klassen />} />
            <Route path="klassen/:id" element={<KlasseDetail />} />
            <Route path="personen" element={<Personen />} />
            <Route path="unterricht" element={<UnterrichtSeite />} />
            <Route path="unterricht/:uid/noten" element={<Notenbuch />} />
            <Route path="unterricht/:uid/semesterplan" element={<Semesterplan />} />
            <Route path="unterricht/:uid/muendlich" element={<Muendlich />} />
            <Route path="meine-noten" element={<MeineNoten />} />
            <Route path="feedback" element={<Feedback />} />
            <Route path="wahlen" element={<Wahlen />} />
            <Route path="anlaesse" element={<Anlaesse />} />
            <Route path="material" element={<MaterialStart />} />
            <Route path="unterricht/:uid/material" element={<UnterrichtMaterial />} />
            <Route path="unterricht/:uid/lektion" element={<Lektion />} />
            <Route path="lektion/:lid" element={<LektionSchueler />} />
            <Route path="pruefungen" element={<Pruefungen />} />
            <Route path="pruefungen/:pid" element={<PruefungEditor />} />
            <Route path="pruefungen/:pid/vorschau" element={<PruefungVorschau />} />
            <Route path="pruefungen/:pid/umwandlung/:uid" element={<Umwandlung />} />
            <Route path="pruefungen/:pid/aufsicht" element={<Aufsicht />} />
            <Route path="pruefungen/:pid/korrektur" element={<Korrektur />} />
            <Route path="ergebnis/:vid" element={<Ergebnis />} />
            <Route path="lernumgebung" element={<LernumgebungSeite />} />
            <Route path="notizbuch" element={<Spaeter><Notizbuecher /></Spaeter>} />
            <Route path="notizbuch/:uid" element={<Spaeter><NotizbuchSeite /></Spaeter>} />
            <Route path="import" element={<Import />} />
            <Route path="protokoll" element={<Protokoll />} />
            <Route path="konto" element={<Konto />} />
            <Route path="*" element={<div className="leer"><b>Diese Seite gibt es nicht.</b></div>} />
          </Route>
          <Route path="*" element={<Start />} />
        </Routes>
      </BrowserRouter>
    </MeldungAnbieter>
  );
}

// Eltern (ohne andere Rolle) starten bei ihren Kindern
function StartSeite() {
  const ich = useIch();
  return ich.rollen.length === 1 && ich.rollen[0] === "eltern" ? <Eltern /> : <Uebersicht />;
}

// Lehrpersonen: Ablage. Schülerinnen und Schüler: freigegebenes Material.
function MaterialStart() {
  const ich = useIch();
  return ich.rechte["material.erstellen"] ? <Material /> : <MeinMaterial />;
}

// Ohne Schule in der Adresse: Kurzname eingeben
function Start() {
  const nav = useNavigate();
  const [k, setK] = useState("");
  return (
    <div className="anmelde-seite">
      <AnmeldeTafel />
      <div className="anmelde-papier">
        <form className="anmelde-karte" onSubmit={(e) => { e.preventDefault(); if (k.trim()) nav(`/s/${k.trim().toLowerCase()}/anmelden`); }}>
          <h1 style={{ fontSize: "1.5rem" }}>Zu Ihrer Schule</h1>
          <p className="leise">Geben Sie den Kurznamen Ihrer Schule ein. Er steht in der Einladung.</p>
          <label className="feld">Kurzname der Schule<input value={k} onChange={(e) => setK(e.target.value)} placeholder="z. B. seeufer" autoCapitalize="none" autoFocus /></label>
          <button className="knopf haupt-knopf breit">Weiter</button>
        </form>
      </div>
    </div>
  );
}

export function AnmeldeTafel({ schule }) {
  return (
    <aside className="anmelde-tafel">
      <div className="reihe" style={{ gap: 12, color: "#fff" }}><span className="wortmarke" style={{ color: "#fff" }}><Marke />RESCOOL</span></div>
      <div className="stapel" style={{ gap: 18 }}>
        <p className="gross">Notizen, Material, Noten und Prüfungen. <em>An einem Ort.</em></p>
        <p>{schule ? `${schule.name.replace(/ \(Testschule\)$/, "")}.` : "Für Gymnasien in der Schweiz."} Daten in der Schweiz, Zugriff nur für Berechtigte, jede Änderung nachvollziehbar.</p>
      </div>
      <p className="unten klein" style={{ color: "#97A2CC" }}>RESCOOL</p>
    </aside>
  );
}
