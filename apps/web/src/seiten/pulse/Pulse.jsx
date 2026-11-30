// PULSE: Nachrichten, Klassenchats, Gruppen und Zusammenarbeit.
// Links die Gespräche, rechts der Verlauf (auf dem Handy nacheinander). Neue Nachrichten holt die Seite alle paar Sekunden.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { Dialog, Symbol, useMeldung, initialen } from "../../ui.jsx";
import "./pulse.css";

const ART = { klasse: "Klasse", gruppe: "Gruppe", direkt: "Direkt" };
const zeitKurz = (iso) => {
  if (!iso) return "";
  const d = new Date(iso), heute = new Date();
  if (d.toDateString() === heute.toDateString()) return d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  const gestern = new Date(heute.getTime() - 864e5);
  if (d.toDateString() === gestern.toDateString()) return "gestern";
  return d.toLocaleDateString("de-CH", { day: "numeric", month: "short" });
};
const tagTitel = (iso) => {
  const d = new Date(iso), heute = new Date();
  if (d.toDateString() === heute.toDateString()) return "Heute";
  if (d.toDateString() === new Date(heute.getTime() - 864e5).toDateString()) return "Gestern";
  return d.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
};
const farbe = (s) => `hsl(${[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 46%)`;

/** Zahl ungelesener Nachrichten für die Navigation */
export function PulseLink({ kurz }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let aus = false;
    const laden = () => api("/api/pulse/ungelesen").then((d) => !aus && setN(d.ungelesen)).catch(() => {});
    laden(); const t = setInterval(laden, 30000);
    window.addEventListener("rescool-pulse", laden);
    return () => { aus = true; clearInterval(t); window.removeEventListener("rescool-pulse", laden); };
  }, []);
  return <NavLink className="nav-link" to={`/s/${kurz}/pulse`}><Symbol.pulse />PULSE{n > 0 && <span className="nav-zahl" aria-label={`${n} ungelesen`}>{n > 99 ? "99+" : n}</span>}</NavLink>;
}

function Avatar({ name, art, klein }) {
  if (art === "klasse") return <span className={"p-ava klasse" + (klein ? " klein" : "")} aria-hidden="true"><Symbol.klasse /></span>;
  if (art === "gruppe") return <span className={"p-ava gruppe" + (klein ? " klein" : "")} aria-hidden="true"><Symbol.gruppe /></span>;
  const [v, n] = String(name || "?").split(" ");
  return <span className={"p-ava" + (klein ? " klein" : "")} style={{ background: farbe(name) }} aria-hidden="true">{initialen({ vorname: v, nachname: n || "" })}</span>;
}

export default function Pulse() {
  const { kurz, gid } = useParams();
  const nav = useNavigate();
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState(null);
  const [filter, setFilter] = useState("alle");
  const [suche, setSuche] = useState("");
  const [neu, setNeu] = useState(false);
  const laden = () => api("/api/pulse").then((l) => { setListe(l); setFehler(null); }).catch((e) => setFehler(e));
  useEffect(() => { laden(); const t = setInterval(laden, 8000); return () => clearInterval(t); }, []);
  useEffect(() => { if (liste && !gid && liste.length && window.matchMedia("(min-width: 901px)").matches) nav(`/s/${kurz}/pulse/${liste[0].id}`, { replace: true }); }, [liste && liste.length, gid]);

  if (fehler && !liste) return <div className="hinweis fehler" role="alert">{fehler.message}</div>;
  const gefiltert = (liste || []).filter((g) => (filter === "alle" || g.art === filter) && (!suche || g.titel.toLowerCase().includes(suche.toLowerCase())));
  return <div className={"pulse" + (gid ? " mit-gespraech" : "")}>
    <aside className="p-liste" aria-label="Gespräche">
      <div className="p-liste-kopf">
        <div className="p-marke"><span className="p-zeichen" aria-hidden="true"><Symbol.pulse /></span>PULSE</div>
        <button className="knopf haupt-knopf klein-knopf" onClick={() => setNeu(true)}><Symbol.plus />Neu</button>
      </div>
      <label className="p-suche"><Symbol.suche /><input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen" aria-label="Gespräche durchsuchen" /></label>
      <div className="p-filter" role="tablist">{[["alle", "Alle"], ["klasse", "Klassen"], ["gruppe", "Gruppen"], ["direkt", "Direkt"]].map(([k, t]) =>
        <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{t}</button>)}</div>
      {!liste ? <p className="leise" style={{ padding: 16 }}>Wird geladen …</p> : <ul className="p-gespraeche">
        {gefiltert.map((g) => <li key={g.id}><Link to={`/s/${kurz}/pulse/${g.id}`} className={"p-eintrag" + (g.id === gid ? " aktiv" : "") + (g.ungelesen ? " neu" : "")} aria-current={g.id === gid ? "page" : undefined}>
          <Avatar name={g.titel} art={g.art} />
          <span className="p-mitte">
            <span className="p-zeile"><b>{g.titel}</b><time>{g.letzte ? zeitKurz(g.letzte.am) : ""}</time></span>
            <span className="p-zeile"><span className="p-vorschau">{g.letzte ? (g.letzte.geloescht ? "Nachricht gelöscht" : `${g.letzte.eigen ? "Du" : g.art !== "direkt" ? g.letzte.autor : ""}${g.letzte.eigen || g.art !== "direkt" ? ": " : ""}${g.letzte.text}`) : g.art === "klasse" ? "Noch keine Nachrichten in der Klasse" : "Noch keine Nachrichten"}</span>
              {g.ungelesen > 0 && <span className="p-zahl">{g.ungelesen}</span>}{g.stumm && <span className="p-stumm" title="stumm">●</span>}</span>
          </span>
        </Link></li>)}
        {!gefiltert.length && <li className="leise" style={{ padding: "18px 16px" }}>{liste.length ? "Nichts gefunden." : "Noch keine Gespräche. Mit «Neu» schreiben Sie jemandem."}</li>}
      </ul>}
    </aside>
    <section className="p-verlauf-bereich">
      {gid ? <Gespraech key={gid} gid={gid} kurz={kurz} onAenderung={laden} /> : <div className="p-leer"><span className="p-zeichen gross" aria-hidden="true"><Symbol.pulse /></span><b>Wählen Sie ein Gespräch</b><span className="leise">Klassenchats, Gruppen und Direktnachrichten an einem Ort.</span></div>}
    </section>
    <NeuesGespraech offen={neu} onZu={() => setNeu(false)} onFertig={(id) => { setNeu(false); laden(); nav(`/s/${kurz}/pulse/${id}`); }} />
  </div>;
}

function Gespraech({ gid, kurz, onAenderung }) {
  const [d, setD] = useState(null);
  const [fehler, setFehler] = useState(null);
  const [text, setText] = useState("");
  const [antwort, setAntwort] = useState(null);
  const [bearbeite, setBearbeite] = useState(null);
  const [leute, setLeute] = useState(false);
  const [sendet, setSendet] = useState(false);
  const [offenId, setOffenId] = useState(null);
  const melde = useMeldung();
  const unten = useRef(null), feld = useRef(null), stand = useRef(null), scroller = useRef(null);
  const nachUnten = (sanft) => setTimeout(() => unten.current && unten.current.scrollIntoView({ block: "end", behavior: sanft ? "smooth" : "auto" }), 0);

  const voll = async () => {
    try { const x = await api(`/api/pulse/${gid}`); setD(x); stand.current = x.jetzt; nachUnten(false); window.dispatchEvent(new Event("rescool-pulse")); onAenderung(); }
    catch (e) { setFehler(e); }
  };
  const neues = async () => {
    if (!stand.current) return;
    try {
      const x = await api(`/api/pulse/${gid}?nach=${encodeURIComponent(stand.current)}`);
      stand.current = x.jetzt;
      setD((alt) => {
        if (!alt) return x;
        const map = new Map(alt.nachrichten.map((n) => [n.id, n]));
        let neuDa = false;
        for (const n of x.nachrichten) { if (!map.has(n.id)) neuDa = true; map.set(n.id, n); }
        const el = scroller.current;
        if (neuDa && el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) nachUnten(true);
        return { ...x, nachrichten: [...map.values()].sort((a, b) => (a.erstellt_am < b.erstellt_am ? -1 : 1)) };
      });
      if (x.nachrichten.length) { window.dispatchEvent(new Event("rescool-pulse")); onAenderung(); }
    } catch { /* nächster Versuch */ }
  };
  useEffect(() => { voll(); const t = setInterval(neues, 4000); return () => clearInterval(t); }, [gid]);
  useEffect(() => { if (feld.current) { feld.current.style.height = "auto"; feld.current.style.height = Math.min(feld.current.scrollHeight, 160) + "px"; } }, [text]);

  if (fehler) return <div className="p-leer"><b>{fehler.message}</b><Link className="knopf" to={`/s/${kurz}/pulse`}>Zurück</Link></div>;
  if (!d) return <p className="leise" style={{ padding: 24 }}>Wird geladen …</p>;

  const senden = async () => {
    const t = text.trim(); if (!t || sendet) return;
    setSendet(true);
    try {
      if (bearbeite) await api(`/api/pulse/nachrichten/${bearbeite.id}`, { methode: "PATCH", daten: { text: t } });
      else await api(`/api/pulse/${gid}/nachrichten`, { methode: "POST", daten: { text: t, antwort_auf: antwort && antwort.id } });
      setText(""); setAntwort(null); setBearbeite(null);
      await neues(); nachUnten(true); onAenderung();
    } catch (e) { melde(e.message, true); } finally { setSendet(false); feld.current && feld.current.focus(); }
  };
  const loeschen = async (n) => { try { await api(`/api/pulse/nachrichten/${n.id}`, { methode: "DELETE" }); await neues(); } catch (e) { melde(e.message, true); } };
  const anheften = async (n) => { try { await api(`/api/pulse/${gid}`, { methode: "PATCH", daten: { angeheftet_id: n ? n.id : null } }); voll(); } catch (e) { melde(e.message, true); } };
  const nurLeitung = async () => { try { await api(`/api/pulse/${gid}`, { methode: "PATCH", daten: { nur_leitung: !d.nur_leitung } }); voll(); melde(d.nur_leitung ? "Alle können wieder schreiben." : d.art === "klasse" ? "Jetzt schreiben nur Lehrpersonen." : "Jetzt schreibt nur die Leitung."); } catch (e) { melde(e.message, true); } };

  const leitungIds = new Set(d.mitglieder.filter((m) => m.leitung).map((m) => m.id));
  const tage = [];
  d.nachrichten.forEach((n, i) => {
    const tag = new Date(n.erstellt_am).toDateString();
    if (!tage.length || tage.at(-1).tag !== tag) tage.push({ tag, iso: n.erstellt_am, liste: [] });
    const vorher = d.nachrichten[i - 1];
    const folge = vorher && vorher.autor_id === n.autor_id && new Date(n.erstellt_am) - new Date(vorher.erstellt_am) < 5 * 6e4 && new Date(vorher.erstellt_am).toDateString() === tag;
    tage.at(-1).liste.push({ ...n, folge });
  });
  const letzteEigene = [...d.nachrichten].reverse().find((n) => n.autor_id === d.ich && !n.geloescht);
  const gelesen = d.art === "direkt" && letzteEigene && d.gelesen_bis && d.gelesen_bis >= letzteEigene.erstellt_am;

  return <div className="p-gespraech">
    <header className="p-kopf">
      <Link to={`/s/${kurz}/pulse`} className="knopf leise-knopf klein-knopf p-zurueck" aria-label="Zurück zu den Gesprächen"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></Link>
      <Avatar name={d.titel} art={d.art} />
      <button className="p-titel" onClick={() => setLeute(true)}><b>{d.titel}</b><span className="leise klein">{d.art === "direkt" ? "Direktnachricht" : `${ART[d.art]} · ${d.mitglieder.length} Personen`}{d.nur_leitung ? (d.art === "klasse" ? " · nur Lehrpersonen schreiben" : " · nur die Leitung schreibt") : ""}</span></button>
      <div className="reihe" style={{ marginLeft: "auto" }}>
        {d.leitung && d.art !== "direkt" && <button className={"knopf klein-knopf" + (d.nur_leitung ? " aktiv-knopf" : "")} onClick={nurLeitung} aria-pressed={d.nur_leitung}>{d.art === "klasse" ? "Nur Lehrpersonen" : "Nur Leitung"}</button>}
        <button className="knopf leise-knopf klein-knopf" onClick={() => setLeute(true)} aria-label="Personen im Gespräch"><Symbol.gruppe /></button>
      </div>
    </header>
    {d.angeheftet && <div className="p-angeheftet"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" /></svg>
      <span><b>{d.angeheftet.autor}:</b> {d.angeheftet.text}</span>
      {d.leitung && <button className="knopf leise-knopf klein-knopf" onClick={() => anheften(null)} aria-label="Lösen"><Symbol.schliessen /></button>}</div>}

    <div className="p-verlauf" ref={scroller} aria-live="polite">
      {!d.nachrichten.length && <div className="p-leer klein-leer"><b>Noch keine Nachrichten</b><span className="leise">{d.art === "klasse" ? "Hier schreibt die ganze Klasse mit ihren Lehrpersonen." : "Schreiben Sie die erste Nachricht."}</span></div>}
      {tage.map((t) => <div key={t.tag}>
        <div className="p-tag"><span>{tagTitel(t.iso)}</span></div>
        {t.liste.map((n) => {
          const eigen = n.autor_id === d.ich;
          return <div key={n.id} className={"p-msg" + (eigen ? " eigen" : "") + (n.folge ? " folge" : "") + (n.geloescht ? " weg" : "")}>
            {!eigen && d.art !== "direkt" && <span className="p-msg-ava">{!n.folge && <Avatar name={n.autor} klein />}</span>}
            <div className={"p-blase-wrap" + (offenId === n.id ? " offen" : "")} onClick={() => setOffenId(offenId === n.id ? null : n.id)}>
              {!eigen && !n.folge && d.art !== "direkt" && <span className="p-autor" style={{ color: farbe(n.autor) }}>{n.autor}{leitungIds.has(n.autor_id) && d.art === "klasse" && <span className="p-lp">Lehrperson</span>}</span>}
              <div className="p-blase">
                {n.antwort && <span className="p-zitat"><b>{n.antwort.autor}</b>{n.antwort.text || "gelöschte Nachricht"}</span>}
                {n.geloescht ? <i>Nachricht gelöscht</i> : <span className="p-text">{n.text}</span>}
                <span className="p-zeit">{n.bearbeitet && !n.geloescht ? "bearbeitet · " : ""}{new Date(n.erstellt_am).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              {!n.geloescht && <div className="p-aktionen">
                <button onClick={() => { setAntwort(n); setBearbeite(null); feld.current && feld.current.focus(); }} disabled={!d.darf_schreiben}>Antworten</button>
                {eigen && <button onClick={() => { setBearbeite(n); setAntwort(null); setText(n.text); feld.current && feld.current.focus(); }}>Bearbeiten</button>}
                {d.leitung && d.art !== "direkt" && <button onClick={() => anheften(n)}>Anheften</button>}
                {(eigen || (d.leitung && d.art !== "direkt")) && <button className="gefahr" onClick={() => loeschen(n)}>Löschen</button>}
              </div>}
            </div>
          </div>;
        })}
      </div>)}
      {gelesen && <div className="p-gelesen">Gelesen</div>}
      <div ref={unten} />
    </div>

    {d.darf_schreiben ? <div className="p-eingabe">
      {(antwort || bearbeite) && <div className="p-bezug"><span><b>{bearbeite ? "Bearbeiten" : `Antwort an ${antwort.autor}`}</b>{(bearbeite || antwort).text.slice(0, 120)}</span>
        <button className="knopf leise-knopf klein-knopf" aria-label="Abbrechen" onClick={() => { setAntwort(null); if (bearbeite) setText(""); setBearbeite(null); }}><Symbol.schliessen /></button></div>}
      <div className="p-feld">
        <textarea ref={feld} rows={1} value={text} placeholder={d.art === "direkt" ? `Nachricht an ${d.titel}` : `Nachricht an ${d.titel}`} aria-label="Nachricht"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); senden(); } if (e.key === "Escape") { setAntwort(null); setBearbeite(null); } }} />
        <button className="p-senden" onClick={senden} disabled={!text.trim() || sendet} aria-label="Senden"><Symbol.senden /></button>
      </div>
    </div> : <div className="p-gesperrt">{d.art === "klasse" ? "Gerade schreiben nur die Lehrpersonen." : "Gerade schreibt nur die Leitung der Gruppe."}</div>}

    <Leute offen={leute} onZu={() => setLeute(false)} d={d} onAenderung={() => { voll(); onAenderung(); }} kurz={kurz} />
  </div>;
}

function Leute({ offen, onZu, d, onAenderung, kurz }) {
  const melde = useMeldung();
  const nav = useNavigate();
  const [kontakte, setKontakte] = useState([]);
  const [neu, setNeu] = useState("");
  useEffect(() => { if (offen && d.art === "gruppe" && d.leitung) api("/api/pulse/kontakte").then(setKontakte).catch(() => {}); }, [offen]);
  const drin = new Set(d.mitglieder.map((m) => m.id));
  const aufnehmen = async () => { if (!neu) return; try { await api(`/api/pulse/${d.id}/mitglieder`, { methode: "POST", daten: { person_id: neu } }); setNeu(""); onAenderung(); } catch (e) { melde(e.message, true); } };
  const entfernen = async (pid) => { try { await api(`/api/pulse/${d.id}/mitglieder/${pid}`, { methode: "DELETE" }); if (pid === d.ich) { onZu(); nav(`/s/${kurz}/pulse`); } else onAenderung(); } catch (e) { melde(e.message, true); } };
  const stumm = async () => { try { await api(`/api/pulse/${d.id}`, { methode: "PATCH", daten: { stumm: true } }); melde("Stumm geschaltet: zählt nicht mehr in der Navigation."); onZu(); } catch (e) { melde(e.message, true); } };
  return <Dialog offen={offen} titel={d.titel} onZu={onZu} fuss={<>
    {d.art !== "direkt" && <button className="knopf leise-knopf" onClick={stumm}>Stumm schalten</button>}
    {d.art === "gruppe" && <button className="knopf gefahr" onClick={() => entfernen(d.ich)}>Gruppe verlassen</button>}
    <button className="knopf" onClick={onZu}>Schliessen</button></>}>
    <ul className="p-leute">{d.mitglieder.map((m) => <li key={m.id}>
      <Avatar name={`${m.vorname} ${m.nachname}`} klein /><span className="p-name">{m.vorname} {m.nachname}{m.id === d.ich ? " (Sie)" : ""}</span>
      {m.leitung && <span className="chip">{d.art === "klasse" ? "Lehrperson" : "Leitung"}</span>}
      {d.art === "gruppe" && d.leitung && m.id !== d.ich && <button className="knopf leise-knopf klein-knopf" onClick={() => entfernen(m.id)} aria-label={`${m.vorname} entfernen`}><Symbol.schliessen /></button>}
    </li>)}</ul>
    {d.art === "gruppe" && d.leitung && <div className="reihe" style={{ marginTop: 14 }}>
      <select value={neu} onChange={(e) => setNeu(e.target.value)} style={{ flex: 1 }}><option value="">Person hinzufügen …</option>{kontakte.filter((k) => !drin.has(k.id)).map((k) => <option key={k.id} value={k.id}>{k.vorname} {k.nachname}{k.klasse ? ` (${k.klasse})` : ""}</option>)}</select>
      <button className="knopf" onClick={aufnehmen} disabled={!neu}>Hinzufügen</button>
    </div>}
    {d.art === "klasse" && <p className="leise klein" style={{ marginBottom: 0 }}>Zum Klassenchat gehören alle Schüler/innen der Klasse und ihre Lehrpersonen. Lehrpersonen können Nachrichten löschen und anheften.</p>}
  </Dialog>;
}

function NeuesGespraech({ offen, onZu, onFertig }) {
  const [art, setArt] = useState("direkt");
  const [kontakte, setKontakte] = useState(null);
  const [suche, setSuche] = useState("");
  const [titel, setTitel] = useState("");
  const [wahl, setWahl] = useState(new Set());
  const [fehler, setFehler] = useState(null);
  const melde = useMeldung();
  useEffect(() => { if (offen) { setSuche(""); setTitel(""); setWahl(new Set()); setFehler(null); api("/api/pulse/kontakte").then(setKontakte).catch((e) => melde(e.message, true)); } }, [offen]);
  const sichtbar = useMemo(() => (kontakte || []).filter((k) => !suche || `${k.vorname} ${k.nachname} ${k.klasse || ""}`.toLowerCase().includes(suche.toLowerCase())), [kontakte, suche]);
  const direkt = async (k) => { try { const r = await api("/api/pulse/direkt", { methode: "POST", daten: { person_id: k.id } }); onFertig(r.id); } catch (e) { melde(e.message, true); } };
  const gruppe = async () => { try { const r = await api("/api/pulse/gruppen", { methode: "POST", daten: { titel, mitglieder: [...wahl] } }); onFertig(r.id); } catch (e) { setFehler(e.message); } };
  const umschalten = (id) => setWahl((w) => { const n = new Set(w); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return <Dialog offen={offen} titel="Neues Gespräch" onZu={onZu} fuss={art === "gruppe" ? <><button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" onClick={gruppe} disabled={!wahl.size}>Gruppe erstellen ({wahl.size})</button></> : <button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button>}>
    <div className="p-filter" style={{ margin: "0 0 14px", padding: 0 }}>
      <button aria-selected={art === "direkt"} onClick={() => setArt("direkt")}>Direktnachricht</button>
      <button aria-selected={art === "gruppe"} onClick={() => setArt("gruppe")}>Gruppe</button>
    </div>
    {art === "gruppe" && <label className="feld" style={{ marginBottom: 12 }}>Name der Gruppe<input value={titel} onChange={(e) => setTitel(e.target.value)} placeholder="z. B. Projekt Wasser" aria-invalid={!!fehler} />{fehler && <span className="feld-fehler">{fehler}</span>}</label>}
    <label className="p-suche" style={{ margin: "0 0 10px" }}><Symbol.suche /><input autoFocus value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name oder Klasse" aria-label="Personen suchen" /></label>
    {!kontakte ? <p className="leise">Wird geladen …</p> : <ul className="p-leute waehlbar">{sichtbar.map((k) => <li key={k.id}>
      {art === "gruppe" ? <label><input type="checkbox" checked={wahl.has(k.id)} onChange={() => umschalten(k.id)} /><Avatar name={`${k.vorname} ${k.nachname}`} klein /><span className="p-name">{k.vorname} {k.nachname}</span><span className="leise klein">{k.rolle === "lehrperson" ? "Lehrperson" : k.klasse}</span></label>
        : <button onClick={() => direkt(k)}><Avatar name={`${k.vorname} ${k.nachname}`} klein /><span className="p-name">{k.vorname} {k.nachname}</span><span className="leise klein">{k.rolle === "lehrperson" ? "Lehrperson" : k.klasse}</span></button>}
    </li>)}{!sichtbar.length && <li className="leise">Niemand gefunden.</li>}</ul>}
    <p className="leise klein" style={{ marginBottom: 0 }}>Hier stehen alle, denen Sie in RESCOOL schreiben dürfen.</p>
  </Dialog>;
}
