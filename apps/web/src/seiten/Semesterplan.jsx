// Semesterplanung: Woche für Woche Thema, Ziele und eine private Notiz. Lektionen pro Woche (ohne Ferien und Ausfälle),
// dazu Prüfungen, Termine, Aufträge und Material der Woche. Prüfung ankündigen und Auftrag anlegen direkt aus der Woche.
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useLaden, Laden, Dialog, useMeldung } from "../ui.jsx";

const tag = (d, o = {}) => new Date(d + "T12:00:00Z").toLocaleDateString("de-CH", { day: "numeric", month: "numeric", ...o });
const plus = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

export default function Semesterplan() {
  const { kurz, uid } = useParams();
  const [such, setSuch] = useSearchParams();
  const sem = such.get("semester") || "";
  const z = useLaden(`/api/unterricht/${uid}/semesterplan${sem ? `?semester=${sem}` : ""}`);
  const zeige = useMeldung();
  const [neu, setNeu] = useState(null); // { art, woche }
  const [uebernehmen, setUebernehmen] = useState(false);
  const sichtbar = async (an) => { try { await api(`/api/unterricht/${uid}/semesterplan-einstellung`, { methode: "PUT", daten: { fuer_klasse: an } }); zeige(an ? "Die Klasse sieht Thema und Ziele" : "Nur für Sie sichtbar"); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <Laden zustand={z}>{(d) => {
    const jetzt = heuteISO();
    return <div className="sp">
      <div className="kopf sp-kopf"><div>
        <p className="leise sp-ueber"><span className="punkt" style={{ background: d.unterricht.farbe }} /> {d.unterricht.fach} {d.unterricht.klasse}{d.unterricht.gruppe ? `, ${d.unterricht.gruppe}` : ""}</p>
        <h1>Semesterplan</h1>
        <p className="leise" style={{ marginTop: 4 }}>{tag(d.semester.von, { year: "numeric" })} bis {tag(d.semester.bis, { year: "numeric" })} · {d.summe.schulwochen} Schulwochen · {d.summe.lektionen} Lektionen{d.bearbeiten ? ` · ${d.summe.geplant} Wochen geplant` : ""}</p>
      </div>
        <div className="sp-werkzeuge">
          {d.semesterListe.length > 1 && <div className="segment" role="group" aria-label="Semester">{d.semesterListe.map((s) => <button key={s.id} aria-pressed={s.id === d.semester.id} onClick={() => setSuch({ semester: s.id })}>{s.nr}. Semester</button>)}</div>}
          {d.bearbeiten && <>
            <label className="check"><input type="checkbox" checked={d.fuer_klasse} onChange={(e) => sichtbar(e.target.checked)} />Für die Klasse sichtbar</label>
            {d.quellen.length > 0 && <button className="knopf klein-knopf" onClick={() => setUebernehmen(true)}>Übernehmen aus …</button>}
          </>}
          <button className="knopf klein-knopf leise-knopf" onClick={() => window.print()}>Drucken</button>
        </div></div>
      <ol className="sp-wochen">{d.wochen.map((w) => w.ferien
        ? <li key={w.woche} className="sp-ferien"><span>KW {w.kw}</span><b>{w.ferien}</b><span className="leise">{tag(w.woche)}–{tag(plus(w.woche, 4))}</span></li>
        : <Woche key={`${w.woche}|${w.thema}|${w.ziele}`} w={w} d={d} kurz={kurz} aktuell={jetzt >= w.woche && jetzt <= plus(w.woche, 6)} onNeu={(art) => setNeu({ art, woche: w.woche })} />)}</ol>
      {neu && <NeuDialog neu={neu} uid={uid} onZu={() => setNeu(null)} onFertig={() => { setNeu(null); z.neu(); }} />}
      {uebernehmen && <UebernehmenDialog d={d} uid={uid} onZu={() => setUebernehmen(false)} onFertig={() => { setUebernehmen(false); z.neu(); }} />}
    </div>;
  }}</Laden>;
}

function Woche({ w, d, kurz, aktuell, onNeu }) {
  const [f, setF] = useState({ thema: w.thema, ziele: w.ziele, notiz: w.notiz || "" });
  const [stand, setStand] = useState("");
  const zuletzt = useRef(JSON.stringify({ thema: w.thema, ziele: w.ziele, notiz: w.notiz || "" }));
  const zeige = useMeldung();
  const ref = useRef(null);
  useEffect(() => { if (aktuell && ref.current) ref.current.scrollIntoView({ block: "center" }); }, []);
  const speichern = async () => {
    const s = JSON.stringify(f); if (s === zuletzt.current) return;
    setStand("speichert …");
    try { await api(`/api/unterricht/${d.unterricht.id}/semesterplan/${w.woche}`, { methode: "PUT", daten: f }); zuletzt.current = s; setStand("gespeichert"); setTimeout(() => setStand(""), 1500); }
    catch (x) { setStand(""); zeige(x.message, true); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const dinge = [
    ...w.pruefungen.map((p) => ({ k: "p" + p.id, art: "pruefung", t: p.titel, d: p.datum, to: d.bearbeiten ? `/s/${kurz}/pruefungen/${p.id}` : null })),
    ...w.termine.filter((t) => !w.pruefungen.some((p) => p.titel === t.titel && p.datum === t.datum)).map((t) => ({ k: "t" + t.id, art: t.art === "pruefung" ? "pruefung" : "termin", t: t.titel, d: t.datum })),
    ...w.auftraege.map((a) => ({ k: "a" + a.id, art: "auftrag", t: a.titel + (a.status === "entwurf" ? " (Entwurf)" : ""), d: a.datum, to: `/s/${kurz}/auftraege/${a.id}` })),
    ...w.material.map((m) => ({ k: "m" + m.id, art: "material", t: m.titel, d: m.datum })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  return <li ref={ref} className={"sp-woche" + (aktuell ? " aktuell" : "")}>
    <div className="sp-wann">
      <b>KW {w.kw}</b>
      <span>{tag(w.woche)}–{tag(plus(w.woche, 4))}</span>
      <span className="sp-lekt">{w.lektionen} {w.lektionen === 1 ? "Lektion" : "Lektionen"}{w.ferientage ? `, ${w.ferientage} ${w.ferientage === 1 ? "Ferientag" : "Ferientage"}` : ""}</span>
      {aktuell && <span className="chip gruen">diese Woche</span>}
    </div>
    <div className="sp-inhalt">
      {d.bearbeiten ? <>
        <input className="sp-thema" aria-label={`Thema KW ${w.kw}`} placeholder="Thema der Woche" maxLength={160} value={f.thema} onChange={set("thema")} onBlur={speichern} />
        <textarea className="sp-ziele" aria-label={`Ziele KW ${w.kw}`} placeholder="Ziele, Inhalte, Hausaufgaben" rows={Math.min(6, Math.max(2, f.ziele.split("\n").length))} maxLength={2000} value={f.ziele} onChange={set("ziele")} onBlur={speichern} />
        <textarea className="sp-notiz" aria-label={`Notiz KW ${w.kw}`} placeholder="Notiz nur für mich" rows={1} maxLength={2000} value={f.notiz} onChange={set("notiz")} onBlur={speichern} />
        {stand && <span className="sp-stand leise">{stand}</span>}
      </> : <>
        <p className="sp-thema-text">{w.thema || <span className="leise">noch offen</span>}</p>
        {w.ziele && <p className="sp-ziele-text">{w.ziele}</p>}
      </>}
    </div>
    <div className="sp-dinge">
      {dinge.map((x) => { const inhalt = <><i className={"sp-art " + x.art} />{tag(x.d, { weekday: "short" })} {x.t}</>;
        return x.to ? <Link key={x.k} to={x.to} className="sp-ding">{inhalt}</Link> : <span key={x.k} className="sp-ding">{inhalt}</span>; })}
      {d.bearbeiten && <div className="sp-neu">
        <button className="knopf klein-knopf leise-knopf" onClick={() => onNeu("pruefung")}>+ Prüfung</button>
        <button className="knopf klein-knopf leise-knopf" onClick={() => onNeu("auftrag")}>+ Auftrag</button>
      </div>}
    </div>
  </li>;
}

function NeuDialog({ neu, uid, onZu, onFertig }) {
  const pr = neu.art === "pruefung";
  const [f, setF] = useState({ titel: "", datum: plus(neu.woche, pr ? 3 : 4), zeit: "17:00", vorbereiten: pr });
  const [busy, setBusy] = useState(false);
  const zeige = useMeldung();
  const tagListe = [0, 1, 2, 3, 4].map((i) => plus(neu.woche, i));
  const los = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      if (pr) {
        await api("/api/termine", { methode: "POST", daten: { art: "pruefung", fuer: "unterricht", unterricht_id: uid, titel: f.titel, ganztag: true, datum: f.datum } });
        if (f.vorbereiten) await api("/api/pruefungen", { methode: "POST", daten: { unterricht_id: uid, titel: f.titel, datum: f.datum } });
        zeige("Prüfung angekündigt");
      } else {
        await api(`/api/unterricht/${uid}/auftraege`, { methode: "POST", daten: { titel: f.titel, faellig_am: new Date(`${f.datum}T${f.zeit}`).toISOString() } });
        zeige("Auftrag als Entwurf angelegt");
      }
      onFertig();
    } catch (x) { zeige(x.message, true); setBusy(false); }
  };
  return <Dialog offen titel={pr ? "Prüfung ankündigen" : "Auftrag anlegen"} onZu={onZu}>
    <form className="sp-form" onSubmit={los}>
      <label className="feld">Titel<input required maxLength={160} value={f.titel} onChange={(e) => setF({ ...f, titel: e.target.value })} placeholder={pr ? "z. B. Novelle, Lesetest" : "z. B. Zusammenfassung Kapitel 3"} autoFocus /></label>
      <div className="reihe">
        <label className="feld" style={{ flex: 2 }}>{pr ? "Tag" : "Abgabe bis"}<select value={f.datum} onChange={(e) => setF({ ...f, datum: e.target.value })}>{tagListe.map((t) => <option key={t} value={t}>{tag(t, { weekday: "long" })}</option>)}</select></label>
        {!pr && <label className="feld" style={{ flex: 1 }}>Uhrzeit<input type="time" value={f.zeit} onChange={(e) => setF({ ...f, zeit: e.target.value })} /></label>}
      </div>
      {pr ? <label className="check"><input type="checkbox" checked={f.vorbereiten} onChange={(e) => setF({ ...f, vorbereiten: e.target.checked })} />Gleich eine Prüfung in RESCOOL vorbereiten (Entwurf)</label>
        : <p className="leise" style={{ margin: 0 }}>Der Auftrag bleibt ein Entwurf, bis Sie ihn unter Aufträge veröffentlichen.</p>}
      {pr && <p className="leise" style={{ margin: 0 }}>Die Klasse sieht die Prüfung im Kalender. Das Prüfungslimit der Schule wird geprüft.</p>}
      <div className="dialog-fuss" style={{ padding: 0, border: 0 }}><button type="button" className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" disabled={busy}>{pr ? "Ankündigen" : "Anlegen"}</button></div>
    </form>
  </Dialog>;
}

function UebernehmenDialog({ d, uid, onZu, onFertig }) {
  const [von, setVon] = useState(d.quellen[0].id);
  const [notizen, setNotizen] = useState(false);
  const [busy, setBusy] = useState(false);
  const zeige = useMeldung();
  const los = async () => {
    setBusy(true);
    try { const r = await api(`/api/unterricht/${uid}/semesterplan/uebernehmen`, { methode: "POST", daten: { von_unterricht_id: von, semester: d.semester.id, mit_notizen: notizen } }); zeige(r.wochen ? `${r.wochen} ${r.wochen === 1 ? "Woche" : "Wochen"} übernommen` : "Nichts übernommen: die Wochen sind schon geplant"); onFertig(); }
    catch (x) { zeige(x.message, true); setBusy(false); }
  };
  return <Dialog offen titel="Plan übernehmen" onZu={onZu}
    fuss={<><button className="knopf leise-knopf" onClick={onZu}>Abbrechen</button><button className="knopf haupt-knopf" disabled={busy} onClick={los}>Übernehmen</button></>}>
    <p style={{ marginTop: 0 }}>Themen und Ziele werden Schulwoche für Schulwoche übernommen, Ferien übersprungen. Wochen, die hier schon geplant sind, bleiben unverändert.</p>
    <label className="feld">Aus<select value={von} onChange={(e) => setVon(e.target.value)}>{d.quellen.map((x) => <option key={x.id} value={x.id}>{x.fach} {x.klasse} ({x.schuljahr}), {x.wochen} Wochen geplant</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={notizen} onChange={(e) => setNotizen(e.target.checked)} />Auch meine Notizen übernehmen</label>
  </Dialog>;
}
