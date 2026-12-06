// RESCOOL als eigener Desktop: Landeskarte als Hintergrund, Menüleiste, Wegweiser zur nächsten Lektion, Dock und echte Fenster.
// Jedes Fenster zeigt eine App der Plattform in einem eigenen Rahmen (iframe, Name «rescool-fenster-…»).
// Die Seiten im Fenster melden ihre Adresse und öffnen Links zu anderen Apps in deren Fenster (siehe FensterBruecke in App.jsx).
// Auf dem Handy: Startbildschirm mit App-Symbolen, jede App im Vollbild.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { Symbol, Marke, initialen } from "../ui.jsx";
import { TEXTE } from "@schule/shared";
import { t as tr, locale } from "../sprache/index.js";
import { APPS, appIdVon, appsFuer, dockFuer } from "./apps.js";
import { AppLogo } from "./logos.jsx";
import { Karte, Wegweiser, useNacht } from "./Karte.jsx";
import "./desktop.css";

const OBEN = 38;           // Höhe der Menüleiste
const DOCK = 96;           // Platz für das Dock
const MIN_B = 440, MIN_H = 320;
const KARTEN = [
  { id: "auto", get name() { return tr("Wie das Gerät"); } },
  { id: "tag", get name() { return tr("Tag"); } },
  { id: "nacht", get name() { return tr("Nacht"); } },
];
const HANDY = "(max-width: 760px)";

const lesen = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const schreiben = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat */ } };
const grenzen = (v, a, b) => Math.max(a, Math.min(b, v));

function useFenstergroesse() {
  const [g, setG] = useState({ b: innerWidth, h: innerHeight });
  useEffect(() => { const f = () => setG({ b: innerWidth, h: innerHeight }); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return g;
}
function useHandy() {
  const [h, setH] = useState(() => matchMedia(HANDY).matches);
  useEffect(() => { const m = matchMedia(HANDY); const f = () => setH(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return h;
}
function useUhr() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 15000); return () => clearInterval(i); }, []);
  return t;
}
function useZahl(pfad, feld, takt, ereignis, aktiv = true) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!aktiv) return;
    let aus = false;
    const laden = () => api(pfad).then((d) => !aus && setN(feld(d))).catch(() => {});
    laden(); const t = setInterval(laden, takt);
    addEventListener(ereignis, laden);
    return () => { aus = true; clearInterval(t); removeEventListener(ereignis, laden); };
  }, [aktiv]);
  return n;
}

export function AppSymbol({ app, gross }) {
  return <span className={"app-sym logo" + (gross ? " gross" : "")} aria-hidden="true"><AppLogo id={app.id} farbe={app.farbe} groesse={64} /></span>;
}

const Zeichen = {
  min: () => <svg viewBox="0 0 24 24"><path d="M6 12h12" /></svg>,
  max: () => <svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg>,
  zurueck: () => <svg viewBox="0 0 24 24"><rect x="5" y="8.5" width="10.5" height="10.5" rx="2.2" /><path d="M8.5 5.5h7.5A2.5 2.5 0 0 1 18.5 8v7.5" /></svg>,
  zu: () => <svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17" /></svg>,
  alle: () => <svg viewBox="0 0 24 24">{[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={x + "-" + y} cx={x} cy={y} r="1.9" />))}</svg>,
  links: () => <svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6" /></svg>,
};

export default function Desktop({ ich, rechte, kurz, startPfad, abmelden, Lektion }) {
  const handy = useHandy();
  const gr = useFenstergroesse();
  // In der RESCOOL-App: «Onyx» öffnet den Browser der App (statt der Seite «Lernumgebung»)
  // (ältere Versionen der App haben noch keinen eigenen Desktop-Modus: dort bleibt «Lernumgebung» wie bisher)
  const onyx = typeof window !== "undefined" && window.rescoolOnyx && typeof window.rescoolOnyx.browser === "function" ? window.rescoolOnyx : null;
  const apps = useMemo(() => {
    const a = appsFuer(ich, rechte);
    if (!onyx) return a;
    const ohne = a.filter((x) => x.id !== "lernumgebung");
    ohne.splice(Math.min(3, ohne.length), 0, { id: "lernumgebung", ...APPS.lernumgebung, titel: "Onyx", onyx: true });
    return ohne;
  }, [ich, rechte]);
  const dock = useMemo(() => { const d = dockFuer(apps); const o = apps.find((x) => x.onyx); return o ? [...d.slice(0, 2), o, ...d.slice(2, 8)] : d; }, [apps]);
  const starte = (a) => { if (a.onyx) { onyx.browser("").catch(() => {}); return; } oeffnen(a.id === "start" ? "/" : "/" + a.id, true); };
  const SP = `rescool-desktop:${ich.person.id}`;
  // Karte: wie das Gerät (hell/dunkel), immer Tag oder immer Nacht
  const [hg, setHg] = useState(() => { const v = lesen(SP + ":karte", "auto"); return KARTEN.some((k) => k.id === v) ? v : "auto"; });
  useEffect(() => schreiben(SP + ":karte", hg), [hg]);
  const geraetNacht = useNacht();
  const nacht = hg === "nacht" || (hg === "auto" && geraetNacht);
  const hell = !nacht;

  // Fenster: Reihenfolge = Stapel (letztes liegt oben). lage: null | "max" | "l" | "r"
  const [st, setSt] = useState(() => {
    const alt = lesen(SP, null);
    const wins = (alt?.wins || []).filter((w) => APPS[w.id]).map((w) => ({ ...w, start: w.pfad, nr: 0 }));
    return { wins, fokus: alt?.fokus && wins.some((w) => w.id === alt.fokus) ? alt.fokus : null };
  });
  const rahmen = useRef({});
  const zaehler = useRef(1);
  useEffect(() => { schreiben(SP, { wins: st.wins.map(({ start, nr, neu, ...w }) => w), fokus: st.fokus }); }, [st]);

  const flaeche = useCallback(() => ({ b: innerWidth, h: innerHeight - OBEN }), []);
  const neuesFenster = (id, pfad, n) => {
    const a = APPS[id], f = flaeche();
    // Links bleiben Gruss und Wegweiser frei, solange das Fenster daneben gut Platz hat
    const platz = f.b - 400 - 40;
    const w = platz >= 640 ? Math.min(a.gr[0], platz) : Math.min(a.gr[0], f.b - 48), h = Math.min(a.gr[1], f.h - DOCK - 24);
    // Rechts beginnen, damit der Gruss links sichtbar bleibt; weitere Fenster leicht versetzt
    const versatz = (n % 6) * 32;
    const rechts = f.b - w - 40 >= 380;
    const x = rechts ? f.b - w - 40 - versatz : Math.round((f.b - w) / 2) - 40 + versatz;
    return { id, pfad, start: pfad, nr: zaehler.current++, neu: true, lage: null, min: false,
      w, h, x: Math.max(16, x), y: Math.max(14, 24 + versatz) };
  };

  const oeffnen = useCallback((pfad, nurFokus) => {
    pfad = pfad || "/";
    if (/^\/(pruefung|anmelden)(\/|$)/.test(pfad)) { location.assign(`/s/${kurz}${pfad}`); return; }
    const id = appIdVon(pfad);
    setSt((s) => {
      const da = s.wins.find((w) => w.id === id);
      if (da) {
        if (!nurFokus && pfad !== da.pfad) rahmen.current[id]?.contentWindow?.postMessage({ rescool: "gehe", pfad }, location.origin);
        return { fokus: id, wins: [...s.wins.filter((w) => w.id !== id), { ...da, min: false, pfad: nurFokus ? da.pfad : pfad }] };
      }
      return { fokus: id, wins: [...s.wins, neuesFenster(id, pfad, s.wins.length)] };
    });
  }, [kurz]);
  const vorne = (id) => setSt((s) => s.fokus === id && s.wins.at(-1)?.id === id ? s : { fokus: id, wins: [...s.wins.filter((w) => w.id !== id), { ...s.wins.find((w) => w.id === id), min: false }] });
  const aendern = (id, f) => setSt((s) => ({ ...s, wins: s.wins.map((w) => w.id === id ? { ...w, ...(typeof f === "function" ? f(w) : f) } : w) }));
  const schliessen = (id) => setSt((s) => { const wins = s.wins.filter((w) => w.id !== id); const oben = [...wins].reverse().find((w) => !w.min); return { wins, fokus: s.fokus === id ? oben?.id || null : s.fokus }; });
  const minimieren = (id) => setSt((s) => { const wins = s.wins.map((w) => w.id === id ? { ...w, min: true } : w); const oben = [...wins].reverse().find((w) => !w.min); return { wins, fokus: oben?.id || null }; });

  // Beim Start: Adresse aus der URL öffnen, sonst beim ersten Mal die Übersicht
  useEffect(() => {
    if (startPfad && startPfad !== "/") oeffnen(startPfad);
    else if (!st.wins.length && !handy) oeffnen(apps[0]?.id === "eltern" ? "/eltern" : "/");
  }, []);
  // Neu angelegte Fenster nach dem ersten Bild nicht mehr animieren
  useEffect(() => { if (st.wins.some((w) => w.neu)) { const t = setTimeout(() => setSt((s) => ({ ...s, wins: s.wins.map((w) => w.neu ? { ...w, neu: false } : w) })), 400); return () => clearTimeout(t); } }, [st.wins]);

  const fokusWin = st.wins.find((w) => w.id === st.fokus && !w.min) || null;
  // Adresse oben mitführen: Neu laden öffnet dasselbe, Links lassen sich teilen
  useEffect(() => { const ziel = `/s/${kurz}${fokusWin ? fokusWin.pfad : "/"}`; if (location.pathname + location.search !== ziel) history.replaceState(history.state, "", ziel); }, [fokusWin?.id, fokusWin?.pfad]);
  useEffect(() => { document.title = fokusWin ? `${APPS[fokusWin.id].titel} – RESCOOL` : "RESCOOL"; }, [fokusWin?.id]);

  // Nachrichten aus den Fenstern
  useEffect(() => {
    const an = (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.rescool) return;
      const id = Object.keys(rahmen.current).find((k) => rahmen.current[k]?.contentWindow === e.source);
      const d = e.data;
      if (d.rescool === "oeffnen") oeffnen(d.pfad);
      else if (d.rescool === "event") dispatchEvent(new Event(d.name));
      else if (!id) return;
      else if (d.rescool === "pfad") setSt((s) => ({ ...s, wins: s.wins.map((w) => w.id === id && w.pfad !== d.pfad ? { ...w, pfad: d.pfad } : w) }));
      else if (d.rescool === "fokus") vorne(id);
    };
    addEventListener("message", an);
    return () => removeEventListener("message", an);
  }, [oeffnen]);

  // Fenster bleiben sichtbar, wenn der Bildschirm kleiner wird
  useEffect(() => { setSt((s) => ({ ...s, wins: s.wins.map((w) => {
    const f = flaeche(); const b = Math.min(w.w, f.b - 16), h = Math.min(w.h, f.h - 16);
    return { ...w, w: Math.max(MIN_B, b), h: Math.max(MIN_H, h), x: grenzen(w.x, -b + 120, f.b - 120), y: grenzen(w.y, 0, f.h - 60) };
  }) })); }, [gr.b, gr.h]);

  const pulse = useZahl("/api/pulse/ungelesen", (d) => d.ungelesen, 30000, "rescool-pulse", apps.some((a) => a.id === "pulse"));
  const glocke = useZahl("/api/mitteilungen", (d) => d.ungelesen + d.schulmitteilungen, 60000, "rescool-mitteilungen");
  const zahlen = { pulse, mitteilungen: glocke };

  const [starter, setStarter] = useState(false);
  const [menue, setMenue] = useState(false);
  const [zieht, setZieht] = useState(false);
  const [vorschau, setVorschau] = useState(null);
  const [dockHer, setDockHer] = useState(false);
  const dockWeg = !handy && !!fokusWin?.lage && !dockHer;

  const lageRechteck = (lage) => {
    const f = flaeche();
    if (lage === "max") return { x: 0, y: 0, w: f.b, h: f.h };
    if (lage === "l") return { x: 0, y: 0, w: Math.round(f.b / 2), h: f.h };
    if (lage === "r") return { x: Math.round(f.b / 2), y: 0, w: f.b - Math.round(f.b / 2), h: f.h };
    return null;
  };

  const props = { rahmen, vorne, aendern, schliessen, minimieren, setZieht, setVorschau, lageRechteck, flaeche };
  const stunde = new Date().getHours();
  const gruss = stunde < 11 ? tr("Guten Morgen") : stunde < 17 ? tr("Guten Tag") : tr("Guten Abend");
  const schule = ich.schule.name.replace(/ \(Testschule\)$/, "");

  const lehrt = ich.rollen.includes("lehrperson");
  if (handy) return <Handy {...{ ich, apps, dock, st, oeffnen, starte, minimieren, rahmen, kurz, hg, hell, nacht, gruss, schule, zahlen, abmelden, Lektion, setHg, lehrt }} />;

  return (
    <div className={"desk" + (hell ? " hell" : " dunkel") + (zieht ? " zieht" : "")}>
      <Karte nacht={nacht} />
      <Menueleiste {...{ ich, fokusWin, setStarter, menue, setMenue, glocke, oeffnen, abmelden, hg, setHg, Lektion, schule }} />

      <div className="desk-flaeche" onPointerDown={(e) => { if (e.target === e.currentTarget) setSt((s) => ({ ...s, fokus: null })); }}>
        <div className="gruss" aria-hidden={st.wins.some((w) => !w.min && w.lage === "max")}>
          <p className="gruss-datum">{new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</p>
          <h1>{gruss}, {ich.person.vorname}.</h1>
          <p className="gruss-schule">{schule}</p>
          <Wegweiser oeffnen={oeffnen} lehrt={lehrt} />
        </div>
        {st.wins.map((w, i) => <Fenster key={w.id + ":" + w.nr} w={w} z={10 + i} aktiv={st.fokus === w.id} app={apps.find((a) => a.id === w.id) || { id: w.id, ...APPS[w.id] }} kurz={kurz} {...props} />)}
        {vorschau && <div className="einrasten" style={{ left: vorschau.x, top: vorschau.y, width: vorschau.w, height: vorschau.h }} />}
      </div>

      {dockWeg && <div className="dock-rand" onPointerEnter={() => setDockHer(true)} />}
      <nav className={"dock" + (dockWeg ? " weg" : "")} aria-label="Dock" onPointerLeave={() => setDockHer(false)}>
        {dock.map((a) => <DockKnopf key={a.id} app={a} laeuft={st.wins.some((w) => w.id === a.id)} zahl={zahlen[a.id]} onClick={() => starte(a)} />)}
        {st.wins.filter((w) => !dock.some((a) => a.id === w.id)).map((w) => { const a = apps.find((x) => x.id === w.id) || { id: w.id, ...APPS[w.id] }; return <DockKnopf key={w.id} app={a} laeuft zahl={zahlen[a.id]} onClick={() => vorne(w.id)} />; })}
        <span className="dock-trenner" />
        <button className="dock-knopf alle" onClick={() => setStarter(true)} aria-label={tr("Alle Apps")}><span className="app-sym alle-sym"><Zeichen.alle /></span><span className="dock-name">{tr("Alle Apps")}</span></button>
      </nav>

      {starter && <Starter apps={apps} zahlen={zahlen} onWahl={(a) => { setStarter(false); starte(a); }} onZu={() => setStarter(false)} hell={hell} />}
    </div>
  );
}

function Menueleiste({ ich, fokusWin, setStarter, menue, setMenue, glocke, oeffnen, abmelden, hg, setHg, Lektion, schule }) {
  const t = useUhr();
  const menueRef = useRef(null);
  useEffect(() => {
    if (!menue) return;
    const zu = (e) => { if (!menueRef.current?.contains(e.target)) setMenue(false); };
    const esc = (e) => e.key === "Escape" && setMenue(false);
    addEventListener("pointerdown", zu); addEventListener("keydown", esc); addEventListener("blur", () => setMenue(false));
    return () => { removeEventListener("pointerdown", zu); removeEventListener("keydown", esc); };
  }, [menue]);
  return <header className="menueleiste">
    <button className="ml-marke" onClick={() => setStarter(true)} aria-label={tr("Alle Apps öffnen")}><Marke /><b>RESCOOL</b></button>
    <span className="ml-app">{fokusWin ? APPS[fokusWin.id].titel : schule}</span>
    <span className="ml-luft" />
    {Lektion && <Lektion oeffnen={oeffnen} />}
    <button className="ml-knopf" onClick={() => oeffnen("/mitteilungen", true)} aria-label={glocke ? tr("Mitteilungen, {n} neu", { n: glocke }) : tr("Mitteilungen")}>
      <Symbol.glocke />{glocke > 0 && <span className="ml-zahl">{glocke > 99 ? "99+" : glocke}</span>}
    </button>
    <time className="ml-zeit" dateTime={t.toISOString()}>
      <span>{new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(t)}</span>
      <b>{t.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</b>
    </time>
    <div className="ml-ich" ref={menueRef}>
      <button className="ml-avatar" onClick={() => setMenue(!menue)} aria-expanded={menue} aria-label={tr("Konto und Einstellungen")}>{initialen(ich.person)}</button>
      {menue && <div className="ml-menue" role="menu">
        <div className="ml-wer"><span className="ml-avatar gross" aria-hidden="true">{initialen(ich.person)}</span><div><b>{ich.person.vorname} {ich.person.nachname}</b><span>{ich.rollen.map((r) => tr(TEXTE.rollen[r])).join(", ")}</span></div></div>
        <p className="ml-titel">{tr("Karte")}</p>
        <div className="ml-hg" role="group" aria-label={tr("Karte")}>{KARTEN.map((h) => <button key={h.id} role="menuitemradio" aria-checked={hg === h.id} className={"ml-hg-wahl karte-" + h.id} onClick={() => setHg(h.id)}><span className="wp-mini" aria-hidden="true" /><span>{h.name}</span></button>)}</div>
        <button role="menuitem" className="ml-eintrag" onClick={() => { setMenue(false); oeffnen("/konto", true); }}><Symbol.konto />{tr("Mein Konto")}</button>
        <button role="menuitem" className="ml-eintrag" onClick={abmelden}><Symbol.aus />{tr("Abmelden")}</button>
      </div>}
    </div>
  </header>;
}

function DockKnopf({ app, laeuft, zahl, onClick }) {
  return <button className={"dock-knopf" + (laeuft ? " laeuft" : "")} onClick={onClick} aria-label={app.titel + (zahl ? `, ${tr("{n} neu", { n: zahl })}` : "")}>
    <AppSymbol app={app} />
    {zahl > 0 && <span className="app-zahl">{zahl > 99 ? "99+" : zahl}</span>}
    <span className="dock-name">{app.titel}</span>
  </button>;
}

function Fenster({ w, z, aktiv, app, kurz, rahmen, vorne, aendern, schliessen, minimieren, setZieht, setVorschau, lageRechteck, flaeche }) {
  const r = lageRechteck(w.lage) || w;
  const ziehen = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault(); vorne(w.id);
    const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const s = { px: e.clientX, py: e.clientY, x: r.x, y: r.y, lage: w.lage, ww: w.w, bewegt: false };
    let neu = null, ziel = null;
    const bewegen = (ev) => {
      const dx = ev.clientX - s.px, dy = ev.clientY - s.py;
      if (!s.bewegt && Math.hypot(dx, dy) < 4) return;
      if (!s.bewegt) { s.bewegt = true; setZieht(true); if (s.lage) { const anteil = (s.px - r.x) / r.w; s.x = s.px - anteil * s.ww; s.y = 0; aendern(w.id, { lage: null }); } }
      const f = flaeche();
      neu = { x: Math.round(s.x + dx), y: Math.round(grenzen(s.y + dy, 0, f.h - 40)) };
      aendern(w.id, neu);
      const py = ev.clientY - OBEN;
      ziel = py <= 2 ? "max" : ev.clientX <= 3 ? "l" : ev.clientX >= innerWidth - 4 ? "r" : null;
      setVorschau(ziel ? lageRechteck(ziel) : null);
    };
    const los = () => {
      el.removeEventListener("pointermove", bewegen); el.removeEventListener("pointerup", los); el.removeEventListener("pointercancel", los);
      setZieht(false); setVorschau(null);
      if (ziel) aendern(w.id, { lage: ziel });
    };
    el.addEventListener("pointermove", bewegen); el.addEventListener("pointerup", los); el.addEventListener("pointercancel", los);
  };
  const ziehGroesse = (richtung) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); vorne(w.id);
    const el = e.currentTarget; el.setPointerCapture(e.pointerId); setZieht(true);
    const s = { px: e.clientX, py: e.clientY, ...r };
    if (w.lage) aendern(w.id, { ...r, lage: null });
    const bewegen = (ev) => {
      const dx = ev.clientX - s.px, dy = ev.clientY - s.py; const f = flaeche(); const n = {};
      if (richtung.includes("e")) n.w = grenzen(s.w + dx, MIN_B, f.b - s.x);
      if (richtung.includes("s")) n.h = grenzen(s.h + dy, MIN_H, f.h - s.y);
      if (richtung.includes("w")) { const b = grenzen(s.w - dx, MIN_B, s.x + s.w); n.w = b; n.x = s.x + s.w - b; }
      if (richtung.includes("n")) { const h = grenzen(s.h - dy, MIN_H, s.y + s.h); n.h = h; n.y = s.y + s.h - h; }
      aendern(w.id, n);
    };
    const los = () => { el.removeEventListener("pointermove", bewegen); el.removeEventListener("pointerup", los); el.removeEventListener("pointercancel", los); setZieht(false); };
    el.addEventListener("pointermove", bewegen); el.addEventListener("pointerup", los); el.addEventListener("pointercancel", los);
  };
  const max = () => aendern(w.id, (x) => ({ lage: x.lage === "max" ? null : "max" }));
  return (
    <section className={"fenster" + (aktiv ? " aktiv" : "") + (w.min ? " min" : "") + (w.lage ? " lage-" + w.lage : "") + (w.neu ? " neu" : "")}
      style={{ left: r.x, top: r.y, width: r.w, height: r.h, zIndex: z }} aria-label={app.titel} inert={w.min ? "" : undefined}
      onPointerDown={() => !aktiv && vorne(w.id)}>
      <div className="f-leiste" onPointerDown={ziehen} onDoubleClick={(e) => !e.target.closest("button") && max()}>
        <AppSymbol app={app} />
        <b className="f-titel">{app.titel}</b>
        <div className="f-knoepfe">
          <button onClick={() => minimieren(w.id)} aria-label={tr("{app} ins Dock", { app: app.titel })}><Zeichen.min /></button>
          <button onClick={max} aria-label={w.lage === "max" ? tr("Verkleinern") : tr("Maximieren")}>{w.lage === "max" ? <Zeichen.zurueck /> : <Zeichen.max />}</button>
          <button className="f-zu" onClick={() => schliessen(w.id)} aria-label={tr("{app} schliessen", { app: app.titel })}><Zeichen.zu /></button>
        </div>
      </div>
      <iframe ref={(el) => { if (el) rahmen.current[w.id] = el; else delete rahmen.current[w.id]; }} name={"rescool-fenster-" + w.id} title={app.titel} src={`/s/${kurz}${w.start}`} />
      {!w.lage && ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => <span key={d} className={"f-rand " + d} onPointerDown={ziehGroesse(d)} aria-hidden="true" />)}
    </section>
  );
}

function Starter({ apps, zahlen, onWahl, onZu, hell }) {
  const [s, setS] = useState("");
  const treffer = apps.filter((a) => a.titel.toLowerCase().includes(s.trim().toLowerCase()));
  useEffect(() => { const esc = (e) => e.key === "Escape" && onZu(); addEventListener("keydown", esc); return () => removeEventListener("keydown", esc); }, []);
  return <div className={"starter" + (hell ? " hell" : "")} role="dialog" aria-label={tr("Alle Apps")} onPointerDown={(e) => e.target === e.currentTarget && onZu()}>
    <div className="st-innen">
      <label className="st-suche"><Symbol.suche /><input autoFocus value={s} onChange={(e) => setS(e.target.value)} placeholder={tr("App suchen")} aria-label={tr("App suchen")}
        onKeyDown={(e) => { if (e.key === "Enter" && treffer[0]) onWahl(treffer[0]); }} /></label>
      <div className="st-raster">
        {treffer.map((a, i) => <button key={a.id} className="st-app" style={{ "--i": i }} onClick={() => onWahl(a)}>
          <span className="st-sym"><AppSymbol app={a} gross />{zahlen[a.id] > 0 && <span className="app-zahl">{zahlen[a.id]}</span>}</span><span>{a.titel}</span>
        </button>)}
        {!treffer.length && <p className="st-leer">{tr("Keine App heisst so.")}</p>}
      </div>
    </div>
  </div>;
}

/* ---------- Handy: Startbildschirm, jede App im Vollbild ---------- */
function Handy({ ich, apps, dock, st, oeffnen, starte, minimieren, rahmen, kurz, hell, nacht, gruss, schule, zahlen, abmelden, Lektion, lehrt }) {
  const t = useUhr();
  const offen = st.wins.find((w) => w.id === st.fokus && !w.min);
  const unten = dock.slice(0, 4);
  const appVon = (id) => apps.find((a) => a.id === id) || { id, ...APPS[id] };
  return <div className={"handy" + (hell ? " hell" : " dunkel")}>
    <Karte nacht={nacht} />
    <div className="h-start" aria-hidden={!!offen} inert={offen ? "" : undefined}>
      <div className="h-kopf">
        <span>{schule}</span>
        <button className="ml-avatar" onClick={() => oeffnen("/konto", true)} aria-label={tr("Mein Konto")}>{initialen(ich.person)}</button>
      </div>
      <div className="h-gruss">
        <b>{t.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</b>
        <span>{new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(t)}</span>
        <p>{gruss}, {ich.person.vorname}.</p>
      </div>
      <div className="h-weg"><Wegweiser oeffnen={oeffnen} lehrt={lehrt} /></div>
      {Lektion && <div className="h-lektion"><Lektion oeffnen={oeffnen} /></div>}
      <div className="h-raster">
        {apps.filter((a) => !unten.some((u) => u.id === a.id)).map((a) => <button key={a.id} className="h-app" onClick={() => starte(a)}>
          <span className="st-sym"><AppSymbol app={a} gross />{zahlen[a.id] > 0 && <span className="app-zahl">{zahlen[a.id]}</span>}</span><span>{a.titel}</span>
        </button>)}
        <button className="h-app" onClick={abmelden}><span className="st-sym"><span className="app-sym gross alle-sym"><Symbol.aus /></span></span><span>{tr("Abmelden")}</span></button>
      </div>
      <nav className="h-dock" aria-label="Dock">
        {unten.map((a) => <button key={a.id} className="h-app" onClick={() => starte(a)} aria-label={a.titel}>
          <span className="st-sym"><AppSymbol app={a} gross />{zahlen[a.id] > 0 && <span className="app-zahl">{zahlen[a.id]}</span>}</span>
        </button>)}
      </nav>
    </div>
    {st.wins.map((w) => { const a = appVon(w.id); const da = offen?.id === w.id; return (
      <section key={w.id + ":" + w.nr} className={"h-fenster" + (da ? " da" : "")} aria-label={a.titel} aria-hidden={!da} inert={da ? undefined : ""}>
        <div className="h-leiste">
          <button className="h-zurueck" onClick={() => minimieren(w.id)}><Zeichen.links />{tr("Apps")}</button>
          <b>{a.titel}</b>
          <AppSymbol app={a} />
        </div>
        <iframe ref={(el) => { if (el) rahmen.current[w.id] = el; else delete rahmen.current[w.id]; }} name={"rescool-fenster-" + w.id} title={a.titel} src={`/s/${kurz}${w.start}`} />
      </section>); })}
  </div>;
}
