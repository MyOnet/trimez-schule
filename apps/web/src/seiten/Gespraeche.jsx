// Gespräche: Sprechstunden freigeben (Lehrpersonen), Termine buchen (Eltern für ihr Kind, Schülerinnen und Schüler für sich)
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useIch } from "../App.jsx";
import { useLaden, Laden, Dialog, useMeldung } from "../ui.jsx";

const ARTEN = { vor_ort: "Vor Ort", online: "Online", telefon: "Telefon" };
const tz = { timeZone: "Europe/Zurich" };
const uhr = (t) => new Date(t).toLocaleTimeString("de-CH", { ...tz, hour: "2-digit", minute: "2-digit" });
const tagLang = (t) => new Date(t).toLocaleDateString("de-CH", { ...tz, weekday: "long", day: "numeric", month: "long" });
const tagKey = (t) => new Date(t).toLocaleDateString("sv-SE", tz);
const heuteISO = () => new Date().toLocaleDateString("sv-SE", tz);
const gruppiert = (liste, f = (x) => x) => { const m = new Map(); for (const x of liste) { const k = tagKey(f(x)); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.entries()]; };

export default function Gespraeche() {
  const ich = useIch();
  const lp = ich.rollen.includes("lehrperson");
  const bucht = ich.rollen.includes("eltern") || ich.rollen.includes("schueler");
  return <div className="gs">
    <div className="kopf"><div><h1>Gespräche</h1>
      <p className="leise" style={{ marginTop: 6 }}>{lp && !bucht ? "Zeitfenster freigeben, in denen Eltern oder Schülerinnen und Schüler ein Gespräch buchen können." : "Einen Termin bei einer Lehrperson buchen, vor Ort, online oder am Telefon."}</p></div></div>
    {bucht && <Buchen />}
    {lp && <Sprechstunden />}
  </div>;
}

/* ---------- Buchen ---------- */
function Buchen() {
  const [such, setSuch] = useSearchParams();
  const kind = such.get("kind") || "";
  const z = useLaden(`/api/sprechstunden/buchbar${kind ? `?kind_id=${kind}` : ""}`);
  const meine = useLaden("/api/sprechtermine/meine");
  const zeige = useMeldung();
  const [wahl, setWahl] = useState(null);
  const absagen = async (t) => { try { await api(`/api/sprechtermine/${t.id}`, { methode: "DELETE", daten: {} }); zeige("Abgesagt"); meine.neu(); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <>
    <Laden zustand={meine}>{(m) => m.length > 0 && <section className="gs-block">
      <h2>Ihre Termine</h2>
      <div className="gs-termine">{m.map((t) => <article key={t.id} className="gs-termin">
        <div className="gs-datum"><b>{new Date(t.beginn).toLocaleDateString("de-CH", { ...tz, day: "numeric" })}</b><span>{new Date(t.beginn).toLocaleDateString("de-CH", { ...tz, month: "short" })}</span></div>
        <div className="gs-termin-text">
          <b>{uhr(t.beginn)} bei {t.lehrperson}</b>
          <span>{ARTEN[t.art]}{t.art === "vor_ort" && t.ort ? `, ${t.ort}` : ""} · {t.dauer_min} Minuten{t.kind ? ` · für ${t.kind}` : ""}</span>
          {t.hinweis && <small className="leise">{t.hinweis}</small>}
        </div>
        {t.absagbar && <button className="knopf klein-knopf leise-knopf" onClick={() => absagen(t)}>Absagen</button>}
      </article>)}</div>
    </section>}</Laden>
    <Laden zustand={z}>{(d) => <section className="gs-block">
      <div className="gs-block-kopf"><h2>Termin buchen</h2>
        {d.kinder.length > 1 && <div className="segment" role="group" aria-label="Für wen">{d.kinder.map((k) => <button key={k.id} aria-pressed={k.id === d.kind_id} onClick={() => setSuch({ kind: k.id })}>{k.selbst ? "Für mich" : k.vorname}</button>)}</div>}</div>
      {!d.lehrpersonen.length ? <div className="leer"><b>Keine Lehrpersonen gefunden</b><span>Sobald eine Klasse zugeteilt ist, erscheinen hier die Lehrpersonen.</span></div>
        : <div className="gs-lps">{d.lehrpersonen.map((l) => <article key={l.id} className="gs-lp">
          <header><span className="gs-initialen">{(l.vorname[0] || "") + (l.nachname[0] || "")}</span>
            <div><b>{l.vorname} {l.nachname}</b><span className="leise">{[l.klassenlehrperson ? "Klassenlehrperson" : null, l.faecher].filter(Boolean).join(", ")}</span></div>
            {l.schon && <span className="chip gruen">gebucht</span>}</header>
          {l.fenster.length ? gruppiert(l.fenster.flatMap((f) => f.frei.map((b) => ({ b, f }))), (x) => x.b).slice(0, 4).map(([tag, liste]) => <div key={tag} className="gs-tag">
            <span className="gs-tag-name">{tagLang(liste[0].b)}</span>
            <div className="gs-zeiten">{liste.map(({ b, f }) => <button key={b} className="gs-zeit" disabled={l.schon} onClick={() => setWahl({ l, f, b })}>{uhr(b)}</button>)}</div>
          </div>) : <p className="leise gs-keine">Zurzeit keine freien Termine.</p>}
        </article>)}</div>}
      {wahl && <BuchenDialog wahl={wahl} kind={d.kinder.find((k) => k.id === d.kind_id)} onZu={() => setWahl(null)} onFertig={() => { setWahl(null); z.neu(); meine.neu(); }} />}
    </section>}</Laden>
  </>;
}

function BuchenDialog({ wahl, kind, onZu, onFertig }) {
  const { l, f, b } = wahl;
  const [art, setArt] = useState(f.arten[0]);
  const [anliegen, setAnliegen] = useState("");
  const [busy, setBusy] = useState(false);
  const zeige = useMeldung();
  const buchen = async () => {
    setBusy(true);
    try { await api("/api/sprechtermine", { methode: "POST", daten: { sprechstunde_id: f.id, beginn: b, kind_id: kind.id, art, anliegen } }); zeige("Gebucht. Der Termin steht im Kalender."); onFertig(); }
    catch (x) { zeige(x.message, true); setBusy(false); }
  };
  return <Dialog offen titel={`${tagLang(b)}, ${uhr(b)}`} onZu={onZu}
    fuss={<><button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" disabled={busy} onClick={buchen}>Gespräch buchen</button></>}>
    <p style={{ marginTop: 0 }}>Bei <b>{l.vorname} {l.nachname}</b>, {f.dauer_min} Minuten{kind && !kind.selbst ? <>, für {kind.vorname}</> : null}.{f.hinweis ? <><br /><span className="leise">{f.hinweis}</span></> : null}</p>
    {f.arten.length > 1 && <fieldset className="gs-arten"><legend>Wie?</legend>{f.arten.map((a) => <label key={a}><input type="radio" name="art" checked={art === a} onChange={() => setArt(a)} />{ARTEN[a]}{a === "vor_ort" && f.ort ? ` (${f.ort})` : ""}</label>)}</fieldset>}
    {f.arten.length === 1 && <p className="leise">{ARTEN[f.arten[0]]}{f.arten[0] === "vor_ort" && f.ort ? `, ${f.ort}` : ""}</p>}
    <label className="feld">Worum geht es? <small>freiwillig, hilft bei der Vorbereitung</small><textarea rows={3} maxLength={500} value={anliegen} onChange={(e) => setAnliegen(e.target.value)} /></label>
  </Dialog>;
}

/* ---------- Lehrperson: Sprechstunden ---------- */
function Sprechstunden() {
  const z = useLaden("/api/sprechstunden/meine");
  const zeige = useMeldung();
  const leer = { datum: heuteISO(), von: "16:00", bis: "17:30", dauer_min: 15, arten: ["vor_ort"], ort: "", fuer: "eltern", wochen: 1, hinweis: "" };
  const [f, setF] = useState(leer);
  const [neu, setNeu] = useState(false);
  const [detail, setDetail] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const art = (a) => (e) => setF({ ...f, arten: e.target.checked ? [...f.arten, a] : f.arten.filter((x) => x !== a) });
  const speichern = async (e) => {
    e.preventDefault();
    try { const r = await api("/api/sprechstunden", { methode: "POST", daten: { ...f, dauer_min: Number(f.dauer_min), wochen: Number(f.wochen) } }); zeige(r.ids.length > 1 ? `${r.ids.length} Sprechstunden freigegeben` : "Sprechstunde freigegeben"); setNeu(false); setF(leer); z.neu(); }
    catch (x) { zeige(x.message, true); }
  };
  const loeschen = async (s) => { try { const r = await api(`/api/sprechstunden/${s.id}`, { methode: "DELETE" }); zeige(r.abgesagt ? `Gelöscht, ${r.abgesagt} ${r.abgesagt === 1 ? "Termin" : "Termine"} abgesagt` : "Gelöscht"); z.neu(); } catch (x) { zeige(x.message, true); } };
  const absagen = async (t) => { try { await api(`/api/sprechtermine/${t.id}`, { methode: "DELETE", daten: {} }); zeige("Abgesagt"); setDetail(null); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <section className="gs-block">
    <div className="gs-block-kopf"><h2>Meine Sprechstunden</h2><button className="knopf haupt-knopf" onClick={() => setNeu(true)}>Zeitfenster freigeben</button></div>
    <Laden zustand={z}>{(d) => d.fenster.length ? <div className="gs-fenster-liste">{d.fenster.map((s) => {
      const gebucht = s.abschnitte.filter((a) => a.termin).length;
      return <article key={s.id} className="gs-fenster">
        <header><div><b>{tagLang(s.beginn)}</b><span className="leise"> {uhr(s.beginn)}–{uhr(s.ende)} · {s.arten.map((a) => ARTEN[a]).join(", ")}{s.ort ? ` · ${s.ort}` : ""} · {s.fuer === "eltern" ? "für Eltern" : s.fuer === "schueler" ? "für Schüler/innen" : "für Eltern und Schüler/innen"}</span></div>
          <span className="chip">{gebucht} von {s.abschnitte.length} gebucht</span>
          <button className="knopf klein-knopf leise-knopf" onClick={() => loeschen(s)}>Löschen</button></header>
        <div className="gs-zeiten">{s.abschnitte.map((a) => a.termin
          ? <button key={a.beginn} className="gs-zeit belegt" onClick={() => setDetail(a.termin)}><b>{uhr(a.beginn)}</b> {a.termin.kind}</button>
          : <span key={a.beginn} className="gs-zeit frei">{uhr(a.beginn)}</span>)}</div>
      </article>;
    })}</div> : <div className="leer"><b>Noch keine Sprechstunde</b><span>Ein Zeitfenster freigeben, zum Beispiel jeden Donnerstag von 16 bis 17.30 Uhr in Abschnitten zu 15 Minuten.</span></div>}</Laden>

    <Dialog offen={neu} titel="Zeitfenster freigeben" onZu={() => setNeu(false)}>
      <form className="gs-form" onSubmit={speichern} id="gs-neu">
        <div className="reihe">
          <label className="feld" style={{ flex: 1.3 }}>Tag<input type="date" required min={heuteISO()} value={f.datum} onChange={set("datum")} /></label>
          <label className="feld" style={{ flex: 1 }}>Von<input type="time" required value={f.von} onChange={set("von")} /></label>
          <label className="feld" style={{ flex: 1 }}>Bis<input type="time" required value={f.bis} onChange={set("bis")} /></label>
        </div>
        <div className="reihe">
          <label className="feld" style={{ flex: 1 }}>Pro Gespräch<select value={f.dauer_min} onChange={set("dauer_min")}>{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} Minuten</option>)}</select></label>
          <label className="feld" style={{ flex: 1 }}>Wiederholen<select value={f.wochen} onChange={set("wochen")}>{[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n === 1 ? "nur dieses Mal" : `${n} Wochen lang`}</option>)}</select></label>
          <label className="feld" style={{ flex: 1 }}>Für<select value={f.fuer} onChange={set("fuer")}><option value="eltern">Eltern</option><option value="schueler">Schüler/innen</option><option value="beide">beide</option></select></label>
        </div>
        <fieldset className="gs-arten"><legend>Wie</legend>{Object.entries(ARTEN).map(([k, t]) => <label key={k}><input type="checkbox" checked={f.arten.includes(k)} onChange={art(k)} />{t}</label>)}</fieldset>
        {f.arten.includes("vor_ort") && <label className="feld">Ort<input maxLength={80} value={f.ort} onChange={set("ort")} placeholder="z. B. Zimmer B12 oder Besprechungsraum" /></label>}
        <label className="feld">Hinweis <small>z. B. Link für online oder «Ich rufe Sie an»</small><input maxLength={300} value={f.hinweis} onChange={set("hinweis")} /></label>
        <div className="dialog-fuss" style={{ padding: 0, border: 0 }}><button type="button" className="knopf leise-knopf" onClick={() => setNeu(false)}>Abbrechen</button><button className="knopf haupt-knopf">Freigeben</button></div>
      </form>
    </Dialog>

    <Dialog offen={!!detail} titel={detail ? `${uhr(detail.beginn)}, ${detail.kind}` : ""} onZu={() => setDetail(null)}
      fuss={detail && <><button className="knopf leise-knopf" onClick={() => absagen(detail)}>Termin absagen</button><button className="knopf" onClick={() => setDetail(null)}>Schliessen</button></>}>
      {detail && <dl className="gs-dl">
        <dt>Gebucht von</dt><dd>{detail.gebucht_von_name}{detail.durch_eltern ? " (Eltern)" : ""}{detail.email && <> · <a href={`mailto:${detail.email}`}>{detail.email}</a></>}</dd>
        <dt>Kind</dt><dd>{detail.kind}{detail.klasse ? `, ${detail.klasse}` : ""}</dd>
        <dt>Wie</dt><dd>{ARTEN[detail.art]}</dd>
        {detail.anliegen && <><dt>Anliegen</dt><dd>{detail.anliegen}</dd></>}
      </dl>}
    </Dialog>
  </section>;
}
