// LUMA: Lernkarten, Lernpläne, Fortschritt und Prüfungsvorbereitung.
// Übersicht, Stapel (ansehen und bearbeiten), Lernrunde mit Karteikarten, Lernplan.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../api.js";
import { useLaden, Laden, Dialog, Symbol, useMeldung, tagCH } from "../../ui.jsx";
import "./luma.css";

const TAG_MS = 864e5;
const tageBis = (von, bis) => Math.round((new Date(bis + "T12:00:00") - new Date(von + "T12:00:00")) / TAG_MS);
const inTagen = (n) => (n <= 0 ? "heute" : n === 1 ? "morgen" : `in ${n} Tagen`);
const gruss = () => { const h = new Date().getHours(); return h < 11 ? "Guten Morgen" : h < 17 ? "Hallo" : "Guten Abend"; };

/* ---------- Kleine Bausteine ---------- */
export const LumaZeichen = ({ gross }) => (
  <span className={"luma-zeichen" + (gross ? " gross" : "")} aria-hidden="true">
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="currentColor" /><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></svg>
  </span>
);

function Ring({ wert, gesamt, farbe = "var(--gruen)", groesse = 56 }) {
  const r = 22, u = 2 * Math.PI * r, anteil = gesamt ? wert / gesamt : 0;
  return <svg className="luma-ring" width={groesse} height={groesse} viewBox="0 0 56 56" role="img" aria-label={`${wert} von ${gesamt} sicher`}>
    <circle cx="28" cy="28" r={r} fill="none" stroke="var(--flaeche3)" strokeWidth="6" />
    <circle cx="28" cy="28" r={r} fill="none" stroke={farbe} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${u * anteil} ${u}`} transform="rotate(-90 28 28)" />
    <text x="28" y="32" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text)">{gesamt ? Math.round(anteil * 100) : 0}%</text>
  </svg>;
}

/** Vier Wochen als Kästchen: je dunkler, desto mehr gelernt */
function Wochen({ tage, heute }) {
  const map = Object.fromEntries(tage.map((t) => [t.datum, t.karten + t.schritte * 3]));
  const liste = Array.from({ length: 28 }, (_, i) => { const d = new Date(new Date(heute + "T12:00:00").getTime() - (27 - i) * TAG_MS).toISOString().slice(0, 10); return { d, n: map[d] || 0 }; });
  const stufe = (n) => (n === 0 ? 0 : n < 6 ? 1 : n < 12 ? 2 : n < 20 ? 3 : 4);
  return <div className="luma-wochen" role="img" aria-label="Lernaktivität der letzten vier Wochen">
    {liste.map((x) => <i key={x.d} className={`s${stufe(x.n)}${x.d === heute ? " heute" : ""}`} title={`${tagCH(x.d)}: ${x.n ? `${map[x.d]} Punkte` : "nichts gelernt"}`} />)}
  </div>;
}

function Fortschritt({ neu, lernend, sicher }) {
  const g = neu + lernend + sicher || 1;
  return <div className="luma-balken" role="img" aria-label={`${sicher} sicher, ${lernend} in Arbeit, ${neu} neu`}>
    <span className="sicher" style={{ width: `${(sicher / g) * 100}%` }} />
    <span className="lernend" style={{ width: `${(lernend / g) * 100}%` }} />
  </div>;
}

/* ---------- Übersicht ---------- */
export default function Luma() {
  const z = useLaden("/api/luma");
  const { kurz } = useParams();
  const nav = useNavigate();
  const melde = useMeldung();
  const [neuStapel, setNeuStapel] = useState(false);
  const [neuPlan, setNeuPlan] = useState(null);

  return <Laden zustand={z}>{(d) => {
    const faellig = d.stapel.reduce((a, s) => a + s.faellig, 0);
    const neu = d.stapel.reduce((a, s) => a + s.neu, 0);
    const bester = [...d.stapel].sort((a, b) => b.faellig - a.faellig || b.neu - a.neu)[0];
    const heuteSchritte = d.plaene.flatMap((p) => (p.heute || []).map((s) => ({ ...s, plan: p })));
    const lehrperson = d.kurse.length > 0;
    const haken = async (s) => {
      try { await api(`/api/luma/schritte/${s.id}/erledigt`, { methode: "POST", daten: { erledigt: !s.erledigt } }); z.neu(); }
      catch (e) { melde(e.message, true); }
    };
    return <div className="luma">
      <header className="luma-kopf">
        <div className="luma-marke"><LumaZeichen />LUMA</div>
        <h1>{gruss()}, {d.vorname}.</h1>
        <p>{lehrperson ? "Lernkarten für Ihre Klassen und Ihre eigenen Lernpläne." : "Lernkarten, Lernpläne und Prüfungsvorbereitung an einem Ort."}</p>
      </header>

      <section className="luma-heute">
        <div className="luma-jetzt">
          <div className="gross-zahl">{faellig}<small>{faellig === 1 ? "Karte" : "Karten"} fällig</small></div>
          <p>{faellig ? "Kurz wiederholen, was sonst wieder verblasst." : neu ? `${neu} neue Karten warten auf Sie.` : "Alles wiederholt. Legen Sie einen Stapel an oder nehmen Sie einen aus Ihrer Klasse."}</p>
          {bester && (bester.faellig || bester.neu) ? <Link className="knopf luma-los" to={`/s/${kurz}/luma/stapel/${bester.id}/lernen`}>Jetzt lernen<span className="leise-text">{bester.titel}</span></Link>
            : <button className="knopf luma-los" onClick={() => setNeuStapel(true)}>Ersten Stapel anlegen</button>}
        </div>
        <div className="luma-serie">
          <div className="reihe" style={{ justifyContent: "space-between" }}>
            <div><b className="serie-zahl">{d.serie}</b> <span>{d.serie === 1 ? "Tag" : "Tage"} in Folge</span></div>
            <span className="chip gelb">{d.summe.sicher} {d.summe.sicher === 1 ? "Karte" : "Karten"} sicher</span>
          </div>
          <Wochen tage={d.tage} heute={d.heute} />
          <div className="luma-legende"><span>vor 4 Wochen</span><span>heute</span></div>
        </div>
      </section>

      {d.pruefungen.length > 0 && <section className="luma-block">
        <h2>Nächste Prüfungen</h2>
        <div className="luma-pruefungen">
          {d.pruefungen.slice(0, 6).map((p) => {
            const n = tageBis(d.heute, p.datum);
            return <article key={(p.termin_id || "") + (p.pruefung_id || "")} className="luma-pruefung" style={{ "--fach": p.farbe || "var(--gruen)" }}>
              <div className="countdown"><b>{n <= 0 ? "heute" : n}</b><span>{n <= 0 ? "" : n === 1 ? "Tag" : "Tage"}</span></div>
              <div className="was"><span className="fach">{p.fach} {p.klasse}</span><b>{p.titel}</b><span className="leise klein">{tagCH(p.datum)}</span></div>
              {p.plan_id ? <Link className="knopf klein-knopf" to={`/s/${kurz}/luma/plan/${p.plan_id}`}>Lernplan</Link>
                : <button className="knopf klein-knopf haupt-knopf" onClick={() => setNeuPlan({ pruefung: p })}>Plan erstellen</button>}
            </article>;
          })}
        </div>
      </section>}

      {(heuteSchritte.length > 0 || d.plaene.length > 0) && <section className="luma-block luma-zwei">
        <div>
          <h2>Heute im Lernplan</h2>
          {heuteSchritte.length ? <ul className="luma-schritte">{heuteSchritte.map((s) => <li key={s.id}>
            <label className={s.erledigt ? "erledigt" : ""}><input type="checkbox" checked={s.erledigt} onChange={() => haken(s)} /><span>{s.text}<small>{s.plan.titel}</small></span></label>
          </li>)}</ul> : <p className="leise">Für heute ist nichts geplant.</p>}
        </div>
        <div>
          <div className="reihe" style={{ justifyContent: "space-between", alignItems: "baseline" }}><h2>Lernpläne</h2><button className="knopf leise-knopf klein-knopf" onClick={() => setNeuPlan({})}><Symbol.plus />Neuer Plan</button></div>
          <div className="luma-plaene">{d.plaene.map((p) => {
            const n = tageBis(d.heute, p.ziel_datum);
            return <Link key={p.id} to={`/s/${kurz}/luma/plan/${p.id}`} className="luma-plan" style={{ "--fach": p.farbe || "var(--gruen)" }}>
              <b>{p.titel}</b>
              <span className="leise klein">{n < 0 ? "vorbei" : inTagen(n)} · {p.erledigt} von {p.schritte} erledigt</span>
              <span className="luma-mini"><i style={{ width: `${p.schritte ? (p.erledigt / p.schritte) * 100 : 0}%` }} /></span>
            </Link>;
          })}{!d.plaene.length && <p className="leise">Noch kein Lernplan. Am schnellsten geht es über eine Prüfung oben.</p>}</div>
        </div>
      </section>}

      <section className="luma-block">
        <div className="reihe" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>{lehrperson ? "Stapel" : "Ihre Stapel"}</h2>
          <button className="knopf haupt-knopf klein-knopf" onClick={() => setNeuStapel(true)}><Symbol.plus />Neuer Stapel</button>
        </div>
        {d.stapel.length ? <div className="luma-stapel">{d.stapel.map((s) => {
          const lernend = s.karten - s.neu - s.sicher;
          return <Link key={s.id} to={`/s/${kurz}/luma/stapel/${s.id}`} className="luma-karte" style={{ "--fach": s.farbe || "var(--gelb)" }}>
            <div className="oben">
              <Ring wert={s.sicher} gesamt={s.karten} farbe={s.farbe || "var(--gruen)"} />
              <div className="chips">{s.faellig > 0 && <span className="chip gelb">{s.faellig} fällig</span>}{s.neu > 0 && <span className="chip">{s.neu} neu</span>}</div>
            </div>
            <b className="titel">{s.titel}</b>
            <span className="leise klein">{s.karten} {s.karten === 1 ? "Karte" : "Karten"}{s.geteilt ? ` · ${s.fach} ${s.klasse}` : ""}{!s.eigen ? ` · von ${s.von}` : s.geteilt ? " · mit der Klasse geteilt" : ""}</span>
            <Fortschritt neu={s.neu} lernend={Math.max(0, lernend)} sicher={s.sicher} />
          </Link>;
        })}</div> : <div className="leer"><b>Noch keine Stapel</b><span>Ein Stapel ist eine Sammlung von Lernkarten: vorne die Frage oder der Begriff, hinten die Antwort.</span></div>}
      </section>

      <NeuerStapel offen={neuStapel} onZu={() => setNeuStapel(false)} kurse={d.kurse} onFertig={(id) => nav(`/s/${kurz}/luma/stapel/${id}?bearbeiten=1`)} />
      <NeuerPlan offen={!!neuPlan} vorgabe={neuPlan || {}} stapel={d.stapel} heute={d.heute} onZu={() => setNeuPlan(null)} onFertig={(id) => nav(`/s/${kurz}/luma/plan/${id}`)} />
    </div>;
  }}</Laden>;
}

function NeuerStapel({ offen, onZu, kurse, onFertig }) {
  const [titel, setTitel] = useState(""); const [uid, setUid] = useState(""); const [fehler, setFehler] = useState(null);
  const melde = useMeldung();
  useEffect(() => { if (offen) { setTitel(""); setUid(""); setFehler(null); } }, [offen]);
  const los = async () => {
    try { const r = await api("/api/luma/stapel", { methode: "POST", daten: { titel, unterricht_id: uid || null } }); onFertig(r.id); }
    catch (e) { if (e.feld) setFehler(e.message); else melde(e.message, true); }
  };
  return <Dialog offen={offen} titel="Neuer Stapel" onZu={onZu} fuss={<><button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" onClick={los}>Anlegen</button></>}>
    <label className="feld">Name<input autoFocus value={titel} onChange={(e) => setTitel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && los()} placeholder="z. B. Französisch: Unité 4" aria-invalid={!!fehler} />{fehler && <span className="feld-fehler">{fehler}</span>}</label>
    {kurse.length > 0 && <label className="feld" style={{ marginTop: 14 }}>Für wen?<select value={uid} onChange={(e) => setUid(e.target.value)}>
      <option value="">Nur für mich</option>{kurse.map((u) => <option key={u.id} value={u.id}>Mit {u.fach} {u.klasse}{u.gruppe ? ` (${u.gruppe})` : ""} teilen</option>)}
    </select><small>Geteilte Stapel sieht die Klasse. Wer wie weit ist, sehen Sie nicht.</small></label>}
  </Dialog>;
}

function NeuerPlan({ offen, onZu, vorgabe, stapel, heute, onFertig }) {
  const p = vorgabe.pruefung;
  const [titel, setTitel] = useState(""); const [ziel, setZiel] = useState(""); const [sid, setSid] = useState(""); const [fehler, setFehler] = useState({});
  const melde = useMeldung();
  useEffect(() => { if (offen) { setTitel(p ? `${p.fach}: ${p.titel}` : ""); setZiel(p ? p.datum : ""); setSid(""); setFehler({}); } }, [offen]);
  const los = async () => {
    try {
      const r = await api("/api/luma/plaene", { methode: "POST", daten: { titel, ziel_datum: ziel || null, stapel_id: sid || null, termin_id: p && p.termin_id, pruefung_id: p && p.pruefung_id } });
      onFertig(r.id);
    } catch (e) { if (e.feld) setFehler({ [e.feld]: e.message }); else melde(e.message, true); }
  };
  const n = ziel ? tageBis(heute, ziel) : null;
  return <Dialog offen={offen} titel={p ? "Lernplan für die Prüfung" : "Neuer Lernplan"} onZu={onZu} fuss={<><button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" onClick={los}>Plan erstellen</button></>}>
    <div className="stapel" style={{ gap: 14 }}>
      <label className="feld">Name<input value={titel} onChange={(e) => setTitel(e.target.value)} aria-invalid={!!fehler.titel} />{fehler.titel && <span className="feld-fehler">{fehler.titel}</span>}</label>
      <label className="feld">Datum der Prüfung<input type="date" min={heute} value={ziel} disabled={!!p} onChange={(e) => setZiel(e.target.value)} aria-invalid={!!fehler.ziel_datum} />{fehler.ziel_datum && <span className="feld-fehler">{fehler.ziel_datum}</span>}</label>
      {stapel.length > 0 && <label className="feld">Lernkarten dazu (freiwillig)<select value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Keine</option>{stapel.map((s) => <option key={s.id} value={s.id}>{s.titel}</option>)}</select></label>}
      {n !== null && n >= 0 && <p className="hinweis" style={{ margin: 0 }}>LUMA verteilt {Math.min(Math.max(n, 1), 21)} Lernschritte auf die Tage bis zur Prüfung: sammeln, Karten lernen, üben, Probeprüfung, am Schluss kurz wiederholen. Sie können alles anpassen.</p>}
    </div>
  </Dialog>;
}

/* ---------- Stapel ---------- */
export function Stapel() {
  const { kurz, sid } = useParams();
  const [such, setSuch] = useSearchParams();
  const z = useLaden(`/api/luma/stapel/${sid}`, [sid]);
  const nav = useNavigate();
  const melde = useMeldung();
  const [loeschen, setLoeschen] = useState(false);
  const bearbeiten = such.get("bearbeiten") === "1";
  return <Laden zustand={z}>{(s) => {
    if (bearbeiten && s.bearbeiten) return <KartenEditor s={s} onFertig={() => { setSuch({}); z.neu(); }} />;
    const lernend = s.zahlen.karten - s.zahlen.neu - s.zahlen.sicher;
    const kopieren = async () => { try { const r = await api(`/api/luma/stapel/${s.id}/kopieren`, { methode: "POST" }); melde("Kopie angelegt."); nav(`/s/${kurz}/luma/stapel/${r.id}`); } catch (e) { melde(e.message, true); } };
    const weg = async () => { try { await api(`/api/luma/stapel/${s.id}`, { methode: "DELETE" }); nav(`/s/${kurz}/luma`); } catch (e) { melde(e.message, true); } };
    return <div className="luma" style={{ "--fach": s.farbe || "var(--gelb)" }}>
      <div className="pfad"><Link to={`/s/${kurz}/luma`}>LUMA</Link></div>
      <header className="luma-stapelkopf">
        <div>
          <h1>{s.titel}</h1>
          <p className="leise">{s.zahlen.karten} Karten{s.fach ? ` · ${s.fach} ${s.klasse}` : ""}{!s.eigen ? ` · von ${s.von}` : s.unterricht_id ? " · mit der Klasse geteilt" : " · nur für Sie"}</p>
          {s.beschreibung && <p>{s.beschreibung}</p>}
        </div>
        <div className="reihe">
          {s.bearbeiten ? <button className="knopf" onClick={() => setSuch({ bearbeiten: "1" })}>Karten bearbeiten</button> : <button className="knopf" onClick={kopieren}>Als eigenen Stapel kopieren</button>}
          {s.bearbeiten && <button className="knopf leise-knopf gefahr" onClick={() => setLoeschen(true)}><Symbol.papierkorb />Löschen</button>}
        </div>
      </header>

      <section className="luma-stand">
        <div className="zahl sicher"><b>{s.zahlen.sicher}</b><span>sicher</span></div>
        <div className="zahl lernend"><b>{Math.max(0, lernend)}</b><span>in Arbeit</span></div>
        <div className="zahl"><b>{s.zahlen.neu}</b><span>neu</span></div>
        <div className="luma-stand-balken"><Fortschritt neu={s.zahlen.neu} lernend={Math.max(0, lernend)} sicher={s.zahlen.sicher} /></div>
        <div className="reihe luma-stand-knoepfe">
          <Link className={"knopf" + (s.zahlen.faellig + s.zahlen.neu ? " haupt-knopf" : "")} to={`/s/${kurz}/luma/stapel/${s.id}/lernen`}>{s.zahlen.faellig + s.zahlen.neu ? `Lernen (${Math.min(40, s.zahlen.faellig + Math.min(20, s.zahlen.neu))})` : "Nichts fällig"}</Link>
          {s.zahlen.karten > 0 && <Link className="knopf" to={`/s/${kurz}/luma/stapel/${s.id}/lernen?modus=alle`}>Alle Karten üben</Link>}
        </div>
      </section>

      {s.karten.length ? <ol className="luma-liste">{s.karten.map((k) => <li key={k.id}>
        <span className="punkte" aria-label={k.fach == null ? "neu" : `Fach ${k.fach} von 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={k.fach != null && k.fach >= i ? "an" : ""} />)}</span>
        <b>{k.vorne}</b><span>{k.hinten}</span>
      </li>)}</ol> : <div className="leer"><b>Noch keine Karten</b><span>{s.bearbeiten ? "Mit «Karten bearbeiten» fügen Sie die ersten hinzu." : "Die Lehrperson hat noch keine Karten eingetragen."}</span></div>}

      <Dialog offen={loeschen} titel="Stapel löschen?" onZu={() => setLoeschen(false)} fuss={<><button className="knopf leise-knopf" onClick={() => setLoeschen(false)}>Abbrechen</button><button className="knopf gefahr" onClick={weg}>Endgültig löschen</button></>}>
        <p>«{s.titel}» und alle {s.zahlen.karten} Karten werden gelöscht{s.unterricht_id ? ", auch für die Klasse" : ""}. Das lässt sich nicht rückgängig machen.</p>
      </Dialog>
    </div>;
  }}</Laden>;
}

/** Eingefügten Text in Karten aufteilen: pro Zeile «Vorderseite ; Rückseite» (auch Tab oder « – ») */
export function zeilenZuKarten(text) {
  return String(text || "").split(/\r?\n/).map((z) => z.trim()).filter(Boolean).map((z) => {
    const m = z.split(/\t|\s*;\s*|\s+[–—-]\s+/);
    return m.length >= 2 ? { vorne: m[0].trim(), hinten: m.slice(1).join(" ").trim() } : null;
  }).filter(Boolean);
}

function KartenEditor({ s, onFertig }) {
  const [titel, setTitel] = useState(s.titel);
  const [karten, setKarten] = useState(() => (s.karten.length ? s.karten.map((k) => ({ id: k.id, vorne: k.vorne, hinten: k.hinten, schluessel: k.id })) : [{ vorne: "", hinten: "", schluessel: "n0" }]));
  const [einfuegen, setEinfuegen] = useState(false); const [roh, setRoh] = useState("");
  const [fehler, setFehler] = useState(null); const [speichert, setSpeichert] = useState(false);
  const melde = useMeldung();
  const zaehler = useRef(1);
  const letzte = useRef(null);
  const neu = () => { setKarten((k) => [...k, { vorne: "", hinten: "", schluessel: `n${zaehler.current++}` }]); setTimeout(() => letzte.current && letzte.current.focus(), 0); };
  const setze = (i, feld, wert) => setKarten((k) => k.map((x, j) => (j === i ? { ...x, [feld]: wert } : x)));
  const speichern = async () => {
    setSpeichert(true); setFehler(null);
    try {
      if (titel !== s.titel) await api(`/api/luma/stapel/${s.id}`, { methode: "PATCH", daten: { titel } });
      await api(`/api/luma/stapel/${s.id}/karten`, { methode: "PUT", daten: { karten: karten.map(({ id, vorne, hinten }) => ({ id, vorne, hinten })) } });
      melde("Gespeichert."); onFertig();
    } catch (e) { setFehler(e.message); } finally { setSpeichert(false); }
  };
  const uebernehmen = () => {
    const neue = zeilenZuKarten(roh);
    if (!neue.length) { melde("Keine Karten erkannt. Pro Zeile: Vorderseite ; Rückseite", true); return; }
    setKarten((k) => [...k.filter((x) => x.vorne || x.hinten), ...neue.map((x) => ({ ...x, schluessel: `n${zaehler.current++}` }))]);
    setRoh(""); setEinfuegen(false); melde(`${neue.length} Karten eingefügt.`);
  };
  const voll = karten.filter((k) => k.vorne.trim() || k.hinten.trim()).length;
  return <div className="luma">
    <header className="luma-stapelkopf">
      <div style={{ flex: 1 }}><label className="feld luma-titelfeld">Name des Stapels<input value={titel} onChange={(e) => setTitel(e.target.value)} /></label></div>
      <div className="reihe"><button className="knopf leise-knopf" onClick={onFertig}>Abbrechen</button><button className="knopf haupt-knopf" disabled={speichert} onClick={speichern}>{speichert ? "Wird gespeichert …" : `Speichern (${voll})`}</button></div>
    </header>
    {fehler && <div className="hinweis fehler" role="alert" style={{ marginBottom: 14 }}>{fehler}</div>}
    <div className="luma-editor">
      <div className="luma-editor-kopf"><span>Vorderseite</span><span>Rückseite</span></div>
      {karten.map((k, i) => <div key={k.schluessel} className="luma-editor-zeile">
        <span className="nr">{i + 1}</span>
        <textarea rows={2} value={k.vorne} placeholder="Begriff oder Frage" aria-label={`Karte ${i + 1}, Vorderseite`} ref={i === karten.length - 1 ? letzte : null} onChange={(e) => setze(i, "vorne", e.target.value)} />
        <textarea rows={2} value={k.hinten} placeholder="Erklärung oder Antwort" aria-label={`Karte ${i + 1}, Rückseite`} onChange={(e) => setze(i, "hinten", e.target.value)}
          onKeyDown={(e) => { if (e.key === "Tab" && !e.shiftKey && i === karten.length - 1) { e.preventDefault(); neu(); } }} />
        <button className="knopf leise-knopf klein-knopf" aria-label={`Karte ${i + 1} entfernen`} onClick={() => setKarten((x) => x.filter((_, j) => j !== i))}><Symbol.schliessen /></button>
      </div>)}
      <div className="reihe" style={{ marginTop: 12 }}>
        <button className="knopf" onClick={neu}><Symbol.plus />Karte hinzufügen</button>
        <button className="knopf leise-knopf" onClick={() => setEinfuegen(true)}>Mehrere auf einmal einfügen</button>
        <span className="leise klein">Tipp: Tab in der letzten Rückseite legt die nächste Karte an.</span>
      </div>
    </div>
    <Dialog offen={einfuegen} titel="Mehrere Karten einfügen" onZu={() => setEinfuegen(false)} fuss={<><button className="knopf leise-knopf" onClick={() => setEinfuegen(false)}>Abbrechen</button><button className="knopf haupt-knopf" onClick={uebernehmen}>Einfügen</button></>}>
      <p className="leise" style={{ marginTop: 0 }}>Pro Zeile eine Karte, Vorder- und Rückseite getrennt durch Semikolon, Tabulator oder Gedankenstrich. Auch Listen aus Tabellen funktionieren.</p>
      <textarea rows={8} value={roh} onChange={(e) => setRoh(e.target.value)} placeholder={"la maison ; das Haus\nle jardin ; der Garten"} />
      {roh && <p className="klein leise">{zeilenZuKarten(roh).length} Karten erkannt</p>}
    </Dialog>
  </div>;
}

/* ---------- Lernrunde ---------- */
const BEWERTUNG = [
  { k: "nochmal", text: "Nochmal", taste: "1", hilfe: "gleich wieder" },
  { k: "schwer", text: "Schwer", taste: "2", hilfe: "morgen" },
  { k: "gewusst", text: "Gewusst", taste: "3", hilfe: null },
];
const naechsterText = (fach) => { const t = [0, 1, 2, 4, 8, 16][Math.min(5, (fach ?? 0) + 1)]; return t === 1 ? "morgen" : `in ${t} Tagen`; };

export function Lernen() {
  const { kurz, sid } = useParams();
  const [such] = useSearchParams();
  const modus = such.get("modus") === "alle" ? "alle" : "faellig";
  const z = useLaden(`/api/luma/stapel/${sid}/lernen?modus=${modus}`, [sid, modus]);
  return <Laden zustand={z}>{(d) => <Runde key={d.id + modus} d={d} kurz={kurz} />}</Laden>;
}

function Runde({ d, kurz }) {
  const [warte, setWarte] = useState(() => d.karten.map((k) => ({ ...k })));
  const [offen, setOffen] = useState(false);
  const [zahlen, setZahlen] = useState({ gewusst: 0, schwer: 0, nochmal: 0 });
  const [gesehen, setGesehen] = useState(new Set());
  const melde = useMeldung();
  const gesamt = d.karten.length;
  const karte = warte[0];
  const fertig = !karte;

  const antworten = async (k) => {
    if (!karte || !offen) return;
    const jetzt = karte;
    setOffen(false);
    setZahlen((z) => ({ ...z, [k]: z[k] + 1 }));
    setGesehen((g) => new Set(g).add(jetzt.id));
    // «Nochmal»: kommt in dieser Runde nach ein paar Karten wieder
    setWarte((w) => { const rest = w.slice(1); if (k !== "nochmal") return rest; const pos = Math.min(rest.length, 3); return [...rest.slice(0, pos), { ...jetzt, fach: 0 }, ...rest.slice(pos)]; });
    try { await api(`/api/luma/karten/${jetzt.id}/antwort`, { methode: "POST", daten: { bewertung: k } }); }
    catch (e) { melde(e.message, true); }
  };
  useEffect(() => {
    const t = (e) => {
      if (e.target.closest && e.target.closest("input, textarea, select")) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!offen) setOffen(true); }
      if (offen && ["1", "2", "3"].includes(e.key)) antworten(BEWERTUNG[Number(e.key) - 1].k);
    };
    window.addEventListener("keydown", t); return () => window.removeEventListener("keydown", t);
  });

  if (!gesamt) return <div className="luma luma-runde"><div className="luma-ende">
    <LumaZeichen gross /><h1>Alles wiederholt.</h1>
    <p>{d.naechste ? `Die nächsten Karten sind ${inTagen(tageBis(new Date().toLocaleDateString("sv-SE"), d.naechste))} wieder dran.` : "In diesem Stapel ist gerade nichts fällig."}</p>
    <div className="reihe" style={{ justifyContent: "center" }}><Link className="knopf" to={`/s/${kurz}/luma/stapel/${d.id}/lernen?modus=alle`}>Trotzdem alle üben</Link><Link className="knopf haupt-knopf" to={`/s/${kurz}/luma`}>Zur Übersicht</Link></div>
  </div></div>;

  if (fertig) {
    const r = zahlen.gewusst + zahlen.schwer + zahlen.nochmal;
    return <div className="luma luma-runde"><div className="luma-ende">
      <LumaZeichen gross /><h1>Geschafft.</h1>
      <p>{gesehen.size} Karten in {r} Antworten. {zahlen.gewusst} gewusst, {zahlen.schwer} schwer, {zahlen.nochmal}× nochmal.</p>
      <div className="luma-ergebnis"><span className="g" style={{ flex: zahlen.gewusst || 0.001 }} /><span className="s" style={{ flex: zahlen.schwer || 0.001 }} /><span className="n" style={{ flex: zahlen.nochmal || 0.001 }} /></div>
      <div className="reihe" style={{ justifyContent: "center" }}><Link className="knopf" to={`/s/${kurz}/luma/stapel/${d.id}`}>Zum Stapel</Link><Link className="knopf haupt-knopf" to={`/s/${kurz}/luma`}>Zur Übersicht</Link></div>
    </div></div>;
  }

  const erledigt = gesehen.size;
  return <div className="luma luma-runde" style={{ "--fach": d.farbe || "var(--gelb)" }}>
    <div className="luma-runde-kopf">
      <Link to={`/s/${kurz}/luma/stapel/${d.id}`} className="knopf leise-knopf klein-knopf" aria-label="Lernrunde beenden"><Symbol.schliessen /></Link>
      <div className="luma-runde-balken" role="progressbar" aria-valuemin={0} aria-valuemax={gesamt} aria-valuenow={erledigt}><i style={{ width: `${(erledigt / gesamt) * 100}%` }} /></div>
      <span className="leise klein">{erledigt} / {gesamt}</span>
    </div>
    <p className="luma-runde-titel">{d.titel}</p>
    <button className={"luma-flip" + (offen ? " offen" : "")} onClick={() => setOffen(true)} aria-live="polite" aria-label={offen ? `${karte.vorne}: ${karte.hinten}` : `${karte.vorne}. Antwort zeigen`}>
      <span className="seite vorne"><span className="luma-et">{karte.fach == null ? "Neu" : `Fach ${karte.fach}`}</span><b>{karte.vorne}</b><small>Leertaste oder Klick: Antwort zeigen</small></span>
      <span className="seite hinten"><span className="luma-et">{karte.vorne}</span><span className="antwort">{karte.hinten}</span></span>
    </button>
    <div className="luma-bewertung" aria-hidden={!offen}>
      {offen ? BEWERTUNG.map((b) => <button key={b.k} className={`knopf luma-b ${b.k}`} onClick={() => antworten(b.k)}>
        <b>{b.text}</b><small>{b.hilfe || naechsterText(karte.fach)} · Taste {b.taste}</small>
      </button>) : <button className="knopf haupt-knopf luma-zeigen" onClick={() => setOffen(true)}>Antwort zeigen</button>}
    </div>
  </div>;
}

/* ---------- Lernplan ---------- */
export function Plan() {
  const { kurz, pid } = useParams();
  const z = useLaden(`/api/luma/plaene/${pid}`, [pid]);
  const melde = useMeldung();
  const nav = useNavigate();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [loeschen, setLoeschen] = useState(false);
  return <Laden zustand={z}>{(p) => {
    if (bearbeiten) return <PlanEditor p={p} onFertig={() => { setBearbeiten(false); z.neu(); }} />;
    const n = tageBis(p.heute, p.ziel_datum);
    const erledigt = p.schritte.filter((s) => s.erledigt).length;
    const tage = [...new Set(p.schritte.map((s) => s.datum))];
    const haken = async (s) => { try { await api(`/api/luma/schritte/${s.id}/erledigt`, { methode: "POST", daten: { erledigt: !s.erledigt } }); z.neu(); } catch (e) { melde(e.message, true); } };
    const weg = async () => { try { await api(`/api/luma/plaene/${p.id}`, { methode: "DELETE" }); nav(`/s/${kurz}/luma`); } catch (e) { melde(e.message, true); } };
    return <div className="luma" style={{ "--fach": p.farbe || "var(--gruen)" }}>
      <div className="pfad"><Link to={`/s/${kurz}/luma`}>LUMA</Link></div>
      <header className="luma-plankopf">
        <div className="countdown gross"><b>{n < 0 ? "–" : n === 0 ? "heute" : n}</b><span>{n > 0 ? (n === 1 ? "Tag bis zur Prüfung" : "Tage bis zur Prüfung") : n === 0 ? "ist Prüfung" : "Prüfung vorbei"}</span></div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1>{p.titel}</h1>
          <p className="leise">{tagCH(p.ziel_datum)}{p.fach ? ` · ${p.fach} ${p.klasse}` : ""} · {erledigt} von {p.schritte.length} Schritten erledigt</p>
          <span className="luma-mini gross"><i style={{ width: `${p.schritte.length ? (erledigt / p.schritte.length) * 100 : 0}%` }} /></span>
        </div>
        <div className="reihe">
          {p.stapel && <Link className="knopf haupt-knopf" to={`/s/${kurz}/luma/stapel/${p.stapel.id}/lernen`}>Karten lernen</Link>}
          <button className="knopf" onClick={() => setBearbeiten(true)}>Bearbeiten</button>
          <button className="knopf leise-knopf gefahr" onClick={() => setLoeschen(true)} aria-label="Lernplan löschen"><Symbol.papierkorb /></button>
        </div>
      </header>
      {p.schritte.length ? <ol className="luma-zeitleiste">{tage.map((d) => {
        const vor = d < p.heute, heute = d === p.heute;
        return <li key={d} className={heute ? "heute" : vor ? "vorbei" : ""}>
          <div className="tag"><b>{heute ? "Heute" : tagCH(d)}</b></div>
          <ul>{p.schritte.filter((s) => s.datum === d).map((s) => <li key={s.id}>
            <label className={s.erledigt ? "erledigt" : vor ? "verpasst" : ""}><input type="checkbox" checked={s.erledigt} onChange={() => haken(s)} /><span>{s.text}</span></label>
          </li>)}</ul>
        </li>;
      })}<li className="ziel"><div className="tag"><b>{tagCH(p.ziel_datum)}</b></div><ul><li><span className="ziel-text">Prüfung</span></li></ul></li></ol>
        : <div className="leer"><b>Noch keine Schritte</b><span>Mit «Bearbeiten» planen Sie, was Sie an welchem Tag lernen.</span></div>}
      <Dialog offen={loeschen} titel="Lernplan löschen?" onZu={() => setLoeschen(false)} fuss={<><button className="knopf leise-knopf" onClick={() => setLoeschen(false)}>Abbrechen</button><button className="knopf gefahr" onClick={weg}>Löschen</button></>}>
        <p>«{p.titel}» mit allen Schritten wird gelöscht.</p>
      </Dialog>
    </div>;
  }}</Laden>;
}

function PlanEditor({ p, onFertig }) {
  const [titel, setTitel] = useState(p.titel);
  const [ziel, setZiel] = useState(p.ziel_datum);
  const [schritte, setSchritte] = useState(() => p.schritte.map((s) => ({ ...s, schluessel: s.id })));
  const [fehler, setFehler] = useState(null);
  const zaehler = useRef(1);
  const melde = useMeldung();
  const setze = (i, feld, wert) => setSchritte((x) => x.map((s, j) => (j === i ? { ...s, [feld]: wert } : s)));
  const speichern = async () => {
    setFehler(null);
    try {
      await api(`/api/luma/plaene/${p.id}`, { methode: "PATCH", daten: { titel, ziel_datum: ziel } });
      await api(`/api/luma/plaene/${p.id}/schritte`, { methode: "PUT", daten: { schritte: schritte.filter((s) => s.text.trim()).map(({ id, datum, text }) => ({ id, datum, text })) } });
      melde("Gespeichert."); onFertig();
    } catch (e) { setFehler(e.message); }
  };
  const sortiert = useMemo(() => schritte.map((s, i) => ({ s, i })).sort((a, b) => (a.s.datum < b.s.datum ? -1 : a.s.datum > b.s.datum ? 1 : a.i - b.i)), [schritte]);
  return <div className="luma">
    <header className="luma-stapelkopf">
      <div className="reihe" style={{ flex: 1, alignItems: "flex-end" }}>
        <label className="feld" style={{ flex: 2, minWidth: 220 }}>Name<input value={titel} onChange={(e) => setTitel(e.target.value)} /></label>
        <label className="feld" style={{ flex: 1, minWidth: 160 }}>Prüfung am<input type="date" value={ziel} onChange={(e) => setZiel(e.target.value)} /></label>
      </div>
      <div className="reihe"><button className="knopf leise-knopf" onClick={onFertig}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></div>
    </header>
    {fehler && <div className="hinweis fehler" role="alert" style={{ marginBottom: 14 }}>{fehler}</div>}
    <div className="luma-editor">
      {sortiert.map(({ s, i }) => <div key={s.schluessel} className="luma-editor-zeile plan">
        <input type="date" value={s.datum} aria-label="Tag" onChange={(e) => setze(i, "datum", e.target.value)} />
        <input value={s.text} aria-label="Was ist zu tun?" placeholder="Was ist zu tun?" onChange={(e) => setze(i, "text", e.target.value)} />
        <button className="knopf leise-knopf klein-knopf" aria-label="Schritt entfernen" onClick={() => setSchritte((x) => x.filter((_, j) => j !== i))}><Symbol.schliessen /></button>
      </div>)}
      <button className="knopf" style={{ marginTop: 12 }} onClick={() => setSchritte((x) => [...x, { datum: p.heute, text: "", schluessel: `n${zaehler.current++}` }])}><Symbol.plus />Schritt hinzufügen</button>
    </div>
  </div>;
}
