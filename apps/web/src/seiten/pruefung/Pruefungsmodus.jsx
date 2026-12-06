// Prüfungsmodus für Schülerinnen und Schüler: ohne Menü, mit Zeit, laufendem Speichern und Abgabe mit Quittung.
// Antworten gehen sofort in eine Warteschlange (auch im Browser gespeichert) und werden gesendet, sobald das Netz da ist.
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { Dialog, Marke } from "../../ui.jsx";
import Pruefungsblatt from "./Pruefungsblatt.jsx";
import Taschenrechner from "./Taschenrechner.jsx";
import { t as tr, locale } from "../../sprache/index.js";

const LU = typeof window !== "undefined" ? window.trimezLernumgebung : undefined; // nur in der App vorhanden

const ablage = { lesen: (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }, schreiben: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, weg: (k) => { try { localStorage.removeItem(k); } catch {} } };
const istOffline = (e) => e && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504);
const uhr = (t) => new Date(t).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const istBeantwortet = (w) => w !== undefined && w !== null && w !== "" && !(Array.isArray(w) && !w.some((x) => x !== "" && x != null)) && !(typeof w === "object" && !Array.isArray(w) && !Object.values(w).some(Boolean));

export default function Pruefungsmodus() {
  const { kurz, vid } = useParams(); const nav = useNavigate();
  const [d, setD] = useState(null); const [fehler, setFehler] = useState(null);
  const laden = useCallback(async () => {
    try { const n = await api(`/api/versuche/${vid}`); if (n.status !== "abgegeben") ablage.schreiben(`versuch:${vid}:blatt`, n); else ablage.weg(`versuch:${vid}:blatt`); setFehler(null); setD(n); }
    catch (e) {
      if (e.status === 401) nav(`/s/${kurz}/anmelden`);
      // Ohne Netz: mit der zuletzt geladenen Prüfung weiterschreiben (Antworten bleiben auf dem Gerät)
      else if (istOffline(e) && ablage.lesen(`versuch:${vid}:blatt`)) setD({ ...ablage.lesen(`versuch:${vid}:blatt`), offlineGeladen: true });
      else setFehler(e);
    }
  }, [vid, kurz, nav]);
  useEffect(() => { laden(); }, [laden]);
  if (fehler && fehler.feld === "lernumgebung") return <LernumgebungNoetig text={fehler.message} kurz={kurz} />;
  if (fehler) return <div className="pm-voll"><div className="hinweis fehler">{fehler.message}</div></div>;
  if (!d) return <div className="pm-voll"><p className="leise">{tr("Prüfung wird geladen …")}</p></div>;
  if (d.status === "abgegeben") return <Quittung d={d} kurz={kurz} vid={vid} />;
  return <Schreiben d={d} vid={vid} neuLaden={laden} />;
}

function Schreiben({ d, vid, neuLaden }) {
  const SCHL = `versuch:${vid}`;
  const gemerkt = ablage.lesen(SCHL);
  const [antworten, setAntworten] = useState(() => ({ ...d.antworten, ...(gemerkt && gemerkt.antworten) }));
  const warte = useRef((gemerkt && gemerkt.warte) || []);
  const seq = useRef(Math.max(d.seq, gemerkt ? gemerkt.seq : 0));
  const [zustand, setZustand] = useState({ art: d.offlineGeladen ? "offline" : "ok", zeit: null }); // ok | sendet | offline
  const offlineSeit = useRef(d.offlineGeladen ? Date.now() : null);
  const [vorgemerkt, setVorgemerkt] = useState(() => !!ablage.lesen(`${SCHL}:abgabe`));
  const [endet, setEndet] = useState(d.endet_am ? new Date(d.endet_am).getTime() : null);
  const versatz = useRef(new Date(d.jetzt).getTime() - Date.now());
  const [jetzt, setJetzt] = useState(Date.now());
  const [abgeben, setAbgeben] = useState(false);
  const [verlassen, setVerlassen] = useState(false);
  const [pos, setPos] = useState(d.position || 0);
  const [rechner, setRechner] = useState(false); const [hilfe, setHilfe] = useState(false); const [notiz, setNotiz] = useState(false);
  const e = d.pruefung.einstellungen;
  const seiteOeffnen = (url) => { setHilfe(false); if (LU) LU.seiteOeffnen(url).catch((x) => alert(String(x))); else window.open(url, "_blank", "noopener"); };
  const einzeln = d.pruefung.einstellungen.rueckwaerts === false;
  const aufgaben = d.teile.filter((t) => t.typ !== "abschnitt");

  const merken = () => ablage.schreiben(SCHL, { seq: seq.current, warte: warte.current, antworten });
  const senden = useCallback(async () => {
    if (!warte.current.length) return;
    const paket = warte.current.slice(0, 100);
    setZustand((z) => ({ ...z, art: "sendet" }));
    try {
      const r = await api(`/api/versuche/${vid}/antworten`, { methode: "POST", daten: { eintraege: paket } });
      warte.current = warte.current.filter((e) => e.seq > r.seq);
      if (r.endet_am) setEndet(new Date(r.endet_am).getTime());
      versatz.current = new Date(r.jetzt).getTime() - Date.now();
      setZustand({ art: warte.current.length ? "sendet" : "ok", zeit: new Date() });
      wiederDa();
    } catch (e) {
      if (e.status === 409 && e.feld === "konfig") { neuLaden(); return; } // Einstellungen geändert: neu laden, Antworten bleiben in der Warteschlange
      if (e.status === 409) { ablage.weg(SCHL); neuLaden(); return; } // abgegeben (Zeit oder Lehrperson)
      if (e.status === 403 && e.feld === "lernumgebung") { neuLaden(); return; }
      if (istOffline(e)) { if (!offlineSeit.current) offlineSeit.current = Date.now(); setZustand((z) => ({ ...z, art: "offline" })); }
      else setZustand((z) => ({ ...z, art: "fehler", text: e.message }));
    }
  }, [vid, neuLaden]);
  // Verbindung zurück: der Aufsicht melden, wie lange sie weg war
  const wiederDa = () => {
    if (!offlineSeit.current) return;
    const von = offlineSeit.current, bis = Date.now(); offlineSeit.current = null;
    const min = Math.max(1, Math.round((bis - von) / 60000));
    api(`/api/versuche/${vid}/warnung`, { methode: "POST", daten: { art: "offline", detail: `Ohne Verbindung von ${uhr(von)} bis ${uhr(bis)} (etwa ${min} Min.)` } }).catch(() => {});
  };
  // Abgabe ohne Netz: vorgemerkt, wird gesendet, sobald die Verbindung zurück ist
  useEffect(() => {
    if (!vorgemerkt) return;
    let aus = false;
    const versuchen = async () => {
      await senden();
      if (aus || warte.current.length) return;
      try { await api(`/api/versuche/${vid}/abgeben`, { methode: "POST" }); ablage.weg(`${SCHL}:abgabe`); ablage.weg(SCHL); wiederDa(); neuLaden(); }
      catch (e) { if (e.status === 409) { ablage.weg(`${SCHL}:abgabe`); neuLaden(); } }
    };
    versuchen(); const t = setInterval(versuchen, 3000);
    return () => { aus = true; clearInterval(t); };
  }, [vorgemerkt, senden]);
  useEffect(() => { merken(); }, [antworten]);
  useEffect(() => { const t = setInterval(senden, 2500); return () => clearInterval(t); }, [senden]);
  useEffect(() => { const t = setInterval(() => setJetzt(Date.now()), 1000); return () => clearInterval(t); }, []);
  // Zeit und Status regelmässig abgleichen (Zuschlag, Ende durch die Lehrperson)
  useEffect(() => {
    const t = setInterval(async () => {
      try { const n = await api(`/api/versuche/${vid}`); wiederDa(); if (n.status === "abgegeben") { if (!warte.current.length) { ablage.weg(SCHL); neuLaden(); } else senden(); } else { setEndet(n.endet_am ? new Date(n.endet_am).getTime() : null); versatz.current = new Date(n.jetzt).getTime() - Date.now(); } }
      catch (e) { if (istOffline(e)) { if (!offlineSeit.current) offlineSeit.current = Date.now(); setZustand((z) => ({ ...z, art: "offline" })); } }
    }, 10000);
    return () => clearInterval(t);
  }, [vid]);
  // Fenster verlassen wird gemeldet (höchstens alle 5 Sekunden)
  useEffect(() => {
    let zuletzt = 0;
    const melden = (art) => { if (Date.now() - zuletzt < 5000) return; zuletzt = Date.now(); setVerlassen(true); api(`/api/versuche/${vid}/warnung`, { methode: "POST", daten: { art } }).catch(() => {}); };
    const sicht = () => { if (document.visibilityState === "hidden") melden("fokus"); };
    // Wechsel ins eingebettete Notizbuch ist kein Verlassen
    const blur = () => setTimeout(() => { const a = document.activeElement; if (a && a.tagName === "IFRAME" && a.closest(".pm-notizbuch")) return; melden("fokus"); }, 0);
    const online = () => { senden(); };
    const weg = (e) => { if (warte.current.length) { e.preventDefault(); e.returnValue = ""; } };
    document.addEventListener("visibilitychange", sicht); window.addEventListener("blur", blur); window.addEventListener("online", online); window.addEventListener("beforeunload", weg);
    return () => { document.removeEventListener("visibilitychange", sicht); window.removeEventListener("blur", blur); window.removeEventListener("online", online); window.removeEventListener("beforeunload", weg); };
  }, [vid, senden]);

  const setAntwort = (tid, wert) => {
    setAntworten((a) => ({ ...a, [tid]: wert }));
    seq.current += 1;
    // pro Aufgabe nur die neueste Eingabe in der Warteschlange behalten
    warte.current = [...warte.current.filter((e) => e.teil_id !== tid), { seq: seq.current, teil_id: tid, wert, zeit: new Date().toISOString() }].sort((a, b) => a.seq - b.seq);
    clearTimeout(setAntwort.t); setAntwort.t = setTimeout(senden, 700);
  };
  const rest = endet ? Math.max(0, endet - (jetzt + versatz.current)) : null;
  const min = rest != null ? Math.floor(rest / 60000) : null, sek = rest != null ? Math.floor((rest % 60000) / 1000) : null;
  const beantwortet = aufgaben.filter((t) => istBeantwortet(antworten[t.id])).length;

  // Ohne Zurückblättern: eine Aufgabe nach der anderen (mit dem Abschnitt davor)
  let sichtbar = d.teile;
  if (einzeln) {
    const ziel = aufgaben[Math.min(pos, aufgaben.length - 1)];
    const k = d.teile.indexOf(ziel); let start = k; while (start > 0 && d.teile[start - 1].typ === "abschnitt") start--;
    sichtbar = d.teile.slice(start, k + 1);
  }
  const weiter = async () => { await senden(); const n = pos + 1; setPos(n); api(`/api/versuche/${vid}/weiter`, { methode: "POST", daten: { position: n } }).catch(() => {}); window.scrollTo(0, 0); };

  return (
    <div className={"pm" + (d.pruefung.ausgleich?.gross ? " pm-gross" : "")}>
      <header className="pm-leiste">
        <div className="pm-titel"><span className="wappen klein"><Marke /></span><div><b>{d.pruefung.titel}</b><span>{d.pruefung.fach} {d.pruefung.klasse}</span></div></div>
        {rest != null && <div className={"pm-zeit" + (rest < 5 * 60000 ? " knapp" : "")} role="timer" aria-live={rest < 60000 ? "assertive" : "off"} aria-label={`Noch ${min} Minuten`}>{String(min).padStart(2, "0")}:{String(sek).padStart(2, "0")}<small>{tr("verbleibend")}</small></div>}
        <div className="pm-status" aria-live="polite">{zustand.art === "offline" ? <span className="offline">{tr("Keine Verbindung. Ihre Antworten sind auf diesem Gerät gesichert und werden gesendet, sobald das Netz zurück ist.")}</span>
          : zustand.art === "fehler" ? <span className="offline">{zustand.text}</span> : zustand.art === "sendet" ? "Wird gespeichert …" : zustand.zeit ? `Gespeichert ${zustand.zeit.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "Bereit"}</div>
        {(e.rechner || e.notizbuch || (e.seiten && e.seiten.length > 0)) && <div className="pm-hilfe">
          {e.rechner && <button className="knopf klein-knopf" onClick={() => setRechner(!rechner)} aria-pressed={rechner}>{tr("Taschenrechner")}</button>}
          {e.notizbuch && <button className="knopf klein-knopf" onClick={() => setNotiz(!notiz)} aria-pressed={notiz}>{tr("Notizbuch")}</button>}
          {e.seiten && e.seiten.length > 0 && <><button className="knopf klein-knopf" onClick={() => setHilfe(!hilfe)} aria-expanded={hilfe}>{tr("Erlaubte Seiten")}</button>
            {hilfe && <div className="pm-seiten" role="menu">{e.seiten.map((x) => <button key={x.url} role="menuitem" onClick={() => seiteOeffnen(x.url)}><b>{x.titel}</b><span>{x.url.replace(/^https:\/\//, "")}</span></button>)}</div>}</>}
        </div>}
        {d.pruefung.ausgleich?.zeit_min > 0 && <span className="pm-ausgleich" title={tr("Nachteilsausgleich: mehr Zeit ist in der Uhr schon eingerechnet")}>+{d.pruefung.ausgleich.zeit_min} {tr("Min.")}</span>}
        {LU && <span className="pm-lu" title={`Lernumgebung ${LU.version}`}>{tr("gesperrt")}</span>}
        <button className="knopf haupt-knopf" onClick={() => { senden(); setAbgeben(true); }}>{tr("Abgeben")}</button>
      </header>
      {rechner && <Taschenrechner zu={() => setRechner(false)} />}
      {notiz && e.notizbuch && <div className="pm-notizbuch" role="dialog" aria-label={tr("Kursnotizbuch")}>
        <div className="pm-notizbuch-kopf"><b>{tr("Kursnotizbuch")}</b><button className="knopf klein-knopf" onClick={() => setNotiz(false)}>{tr("Schliessen")}</button></div>
        <iframe src={`/s/${kurz}/notizbuch/${e.unterricht_id}?eingebettet=1`} title={tr("Kursnotizbuch")} />
      </div>}
      {verlassen && <div className="pm-warnung" role="alert"><span>{tr("Sie haben das Prüfungsfenster verlassen. Das wird der Lehrperson angezeigt.")}</span><button className="knopf klein-knopf" onClick={() => setVerlassen(false)}>{tr("Verstanden")}</button></div>}
      <div className="pm-koerper">
        {!einzeln && <nav className="pm-navi" aria-label={tr("Aufgaben")}>
          {aufgaben.map((t, k) => <button key={t.id} className={istBeantwortet(antworten[t.id]) ? "ja" : ""} onClick={() => document.getElementById("blatt-" + t.id)?.scrollIntoView({ behavior: "smooth", block: "start" })} aria-label={`Aufgabe ${k + 1}${istBeantwortet(antworten[t.id]) ? ", beantwortet" : ""}`}>{k + 1}</button>)}
          <span className="pm-navi-zahl">{beantwortet} {tr("von")} {aufgaben.length}</span>
        </nav>}
        <main className="pm-blatt">
          <Pruefungsblatt p={{ ...d.pruefung, einstellungen: { ...d.pruefung.einstellungen, mischen: false } }} teile={sichtbar} alleTeile={d.teile} antworten={antworten} setAntwort={setAntwort} schluessel={vid} vorlesen={!!d.pruefung.ausgleich?.vorlesen}
            kopf={einzeln ? <p className="leise klein" style={{ marginTop: 12 }}>{tr("Aufgabe")} {Math.min(pos + 1, aufgaben.length)} {tr("von")} {aufgaben.length}{tr(". Zurückblättern ist bei dieser Prüfung nicht möglich.")}</p> : null} />
          {einzeln && <div className="reihe" style={{ justifyContent: "flex-end", maxWidth: 860, margin: "18px auto" }}>
            {pos < aufgaben.length - 1 ? <button className="knopf haupt-knopf" onClick={() => { if (confirm("Zur nächsten Aufgabe? Sie können danach nicht mehr zurück.")) weiter(); }}>{tr("Nächste Aufgabe")}</button>
              : <button className="knopf haupt-knopf" onClick={() => { senden(); setAbgeben(true); }}>{tr("Prüfung abgeben")}</button>}
          </div>}
        </main>
      </div>
      <AbgabeDialog offen={abgeben} zu={() => setAbgeben(false)} aufgaben={aufgaben} antworten={antworten} vid={vid} senden={senden} warte={warte} fertig={() => { ablage.weg(SCHL); neuLaden(); }}
        vormerken={() => { ablage.schreiben(`${SCHL}:abgabe`, { zeit: Date.now() }); setAbgeben(false); setVorgemerkt(true); }} />
      {vorgemerkt && <div className="pm-vorgemerkt" role="status"><div><b>{tr("Abgabe vorgemerkt")}</b><p>{tr("Gerade gibt es keine Verbindung. Ihre Antworten sind auf diesem Gerät gesichert und die Abgabe wird gesendet, sobald das Netz zurück ist. Bitte lassen Sie den Computer offen und an.")}</p></div></div>}
    </div>);
}

function AbgabeDialog({ offen, zu, aufgaben, antworten, vid, senden, warte, fertig, vormerken }) {
  const [laeuft, setLaeuft] = useState(false); const [fehler, setFehler] = useState("");
  const offenListe = aufgaben.map((t, k) => (istBeantwortet(antworten[t.id]) ? null : k + 1)).filter(Boolean);
  const los = async () => {
    setLaeuft(true); setFehler("");
    try {
      await senden();
      if (warte.current.length) { setLaeuft(false); vormerken(); return; } // ohne Netz: Abgabe vormerken
      await api(`/api/versuche/${vid}/abgeben`, { methode: "POST" }); fertig();
    } catch (e) { if (istOffline(e)) { setLaeuft(false); vormerken(); return; } setFehler(e.message); setLaeuft(false); }
  };
  return <Dialog offen={offen} titel={tr("Prüfung abgeben?")} onZu={zu}>
    <div className="stapel" style={{ gap: 14 }}>
      {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
      <p>{tr("Sie haben")} <b>{aufgaben.length - offenListe.length} {tr("von")} {aufgaben.length}</b> {tr("Aufgaben beantwortet.")}</p>
      {offenListe.length > 0 && <p className="hinweis">{tr("Noch ohne Antwort: Aufgabe")} {offenListe.join(", ")}</p>}
      <p className="leise klein">{tr("Nach der Abgabe können Sie nichts mehr ändern. Sie erhalten eine Quittung.")}</p>
      <div className="reihe" style={{ justifyContent: "flex-end" }}><button className="knopf leise-knopf" onClick={zu}>{tr("Weiterschreiben")}</button><button className="knopf haupt-knopf" onClick={los} disabled={laeuft}>{laeuft ? "Wird abgegeben …" : "Jetzt abgeben"}</button></div>
    </div>
  </Dialog>;
}

function Quittung({ d, kurz }) {
  const q = d.quittung, nav = useNavigate();
  const teile = (q.hash || "").slice(0, 16).match(/.{4}/g) || [];
  return (
    <div className="pm-voll">
      <div className="quittung">
        <div className="quittung-haken" aria-hidden="true"><svg viewBox="0 0 48 48" width="48" height="48"><path d="M12 25l8 8 16-18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <h1>{tr("Abgegeben")}</h1>
        <p className="leise">{d.pruefung.titel}, {d.pruefung.fach} {d.pruefung.klasse}</p>
        <dl>
          <div><dt>{tr("Zeit")}</dt><dd>{new Date(q.abgegeben_am).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "medium" })}</dd></div>
          <div><dt>{tr("Beantwortet")}</dt><dd>{q.beantwortet} {tr("von")} {q.aufgaben} {tr("Aufgaben")}</dd></div>
          <div><dt>{tr("Art")}</dt><dd>{q.abgabe_art === "zeit" ? "automatisch bei Zeitablauf" : q.abgabe_art === "lehrperson" ? "von der Lehrperson eingezogen" : "selbst abgegeben"}</dd></div>
          <div><dt>{tr("Prüfnummer")}</dt><dd className="quittung-hash">{teile.join(" ")}</dd></div>
        </dl>
        <p className="leise klein">{tr("Mit der Prüfnummer lässt sich nachweisen, dass genau diese Antworten angekommen sind.")}</p>
        <button className="knopf" onClick={() => nav(`/s/${kurz}/`)}>{tr("Zur Übersicht")}</button>
      </div>
    </div>);
}

// Prüfung verlangt die Lernumgebung, die Seite läuft aber im normalen Browser (oder in einer veralteten App)
// Die RESCOOL-App (normaler Modus) stellt rescoolOnyx im obersten Fenster bereit; Seiten laufen oft in einem Fenster des Desktops (iframe)
export function onyxApp() {
  if (typeof window === "undefined") return undefined;
  if (window.rescoolOnyx) return window.rescoolOnyx;
  try { return window.top !== window && window.top.rescoolOnyx ? window.top.rescoolOnyx : undefined; } catch { return undefined; }
}
export function LernumgebungNoetig({ text, kurz }) {
  const nav = useNavigate();
  const onyx = onyxApp(); // in der RESCOOL-App (normaler Modus)
  const [onyxFehler, setOnyxFehler] = useState(null);
  const [gestartet, setGestartet] = useState(false);
  const [countdown, setCountdown] = useState(onyx ? 3 : null); // die App wechselt nach 3 Sekunden selbst in den Prüfungsmodus
  const oeffnen = () => { setCountdown(null); setOnyxFehler(null); onyx.pruefung().then(() => setGestartet(true)).catch((x) => setOnyxFehler(String(x))); };
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { oeffnen(); return; }
    const t = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);
  if (onyx) return (
    <div className="pm-voll">
      <div className="quittung" style={{ textAlign: "left", justifyItems: "start" }}>
        <span className="wappen"><Marke /></span>
        <h1 style={{ fontSize: "1.5rem" }}>{tr("RESCOOL wechselt in den Prüfungsmodus")}</h1>
        <p>{tr("Der Computer wird für die Prüfung gesperrt. Melde dich danach nochmals an und gib den Code von der Tafel ein. Nach der Abgabe geht RESCOOL normal weiter.")}</p>
        {onyxFehler && <div className="hinweis fehler">{onyxFehler}</div>}
        {countdown !== null && <div className="hinweis">{tr("Der Prüfungsmodus startet in")} {countdown} {tr("Sekunde")}{countdown === 1 ? "" : "n"}.</div>}
        {gestartet && !onyxFehler && <div className="hinweis">{tr("Der Prüfungsmodus startet. Das kann ein paar Sekunden dauern.")}</div>}
        <div className="reihe"><button className="knopf haupt-knopf" onClick={oeffnen}>{countdown !== null ? "Jetzt starten" : "Prüfungsmodus starten"}</button>{countdown !== null ? <button className="knopf" onClick={() => setCountdown(null)}>{tr("Abbrechen")}</button> : null}</div>
      </div>
    </div>);
  return (
    <div className="pm-voll">
      <div className="quittung" style={{ textAlign: "left", justifyItems: "start" }}>
        <span className="wappen"><Marke /></span>
        <h1 style={{ fontSize: "1.5rem" }}>{tr("Diese Prüfung braucht die Lernumgebung")}</h1>
        <p>{text}</p>
        <ol className="schritte">
          <li>RESCOOL Lernumgebung installieren (einmalig, ohne Administratorrechte).</li>
          <li>{tr("Lernumgebung öffnen und mit Ihrem Konto anmelden.")}</li>
          <li>{tr("Auf der Übersicht den Code von der Tafel eingeben.")}</li>
        </ol>
        <div className="reihe"><button className="knopf haupt-knopf" onClick={() => nav(`/s/${kurz}/lernumgebung`)}>{tr("Zur Lernumgebung")}</button><button className="knopf" onClick={() => nav(`/s/${kurz}/`)}>{tr("Zur Übersicht")}</button></div>
      </div>
    </div>);
}
