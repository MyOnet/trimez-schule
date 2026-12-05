// CORE: Einrichtung der Schule, Frühwarnung, Auswertungen und Nachteilsausgleich
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api.js";
import { useLaden, Laden, Dialog, useMeldung, datumCH } from "../../ui.jsx";

/* ---------- Einrichtung ---------- */
export function Einrichtung({ kurz }) {
  const z = useLaden("/api/einrichtung");
  const meld = useMeldung();
  const markieren = async (schritt, status) => {
    try { await api("/api/einrichtung", { methode: "PATCH", daten: { schritt, status } }); z.neu(); }
    catch (x) { meld(x.message, true); }
  };
  return <Laden zustand={z}>{(d) => <div className="ein">
    <header className="ein-kopf">
      <div>
        <h2>Einrichtung</h2>
        <p className="leise">Was RESCOOL für den Start braucht. Erledigtes erkennt RESCOOL meist selbst; alles andere lässt sich abhaken oder auf später legen.</p>
      </div>
      <div className="ein-stand" role="img" aria-label={`${d.fertig} von ${d.total} erledigt`}>
        <svg viewBox="0 0 36 36" width="64" height="64" aria-hidden="true"><circle cx="18" cy="18" r="15.5" className="ein-ring-bg" /><circle cx="18" cy="18" r="15.5" className="ein-ring" style={{ strokeDasharray: `${(d.fertig / d.total) * 97.4} 97.4` }} /></svg>
        <span><b>{d.fertig}</b> von {d.total}</span>
      </div>
    </header>
    <ol className="ein-liste">
      {d.schritte.map((s, i) => <li key={s.id} className={`ein-schritt ein-${s.status}${d.naechster === s.id ? " ein-naechster" : ""}`}>
        <span className="ein-nr" aria-hidden="true">{s.status === "erledigt" ? "✓" : i + 1}</span>
        <div className="ein-text">
          <b>{s.titel}</b>
          <span>{s.text}</span>
          {s.detail && <small>{s.detail}</small>}
        </div>
        <div className="ein-aktionen">
          <Link className={"knopf klein-knopf" + (d.naechster === s.id ? " haupt-knopf" : "")} to={`/s/${kurz}/${s.pfad}`}>{s.status === "erledigt" ? "Ansehen" : "Öffnen"}</Link>
          {s.status !== "erledigt" && <button className="knopf klein-knopf leise-knopf" onClick={() => markieren(s.id, "erledigt")}>Erledigt</button>}
          {s.status === "offen" && <button className="knopf klein-knopf leise-knopf" onClick={() => markieren(s.id, "spaeter")}>Später</button>}
          {s.status !== "offen" && !s.automatisch && <button className="knopf klein-knopf leise-knopf" onClick={() => markieren(s.id, null)}>Zurücksetzen</button>}
        </div>
      </li>)}
    </ol>
  </div>}</Laden>;
}

/* ---------- Frühwarnung ---------- */
const GRUND = { promotion: "Promotion", ungenuegend: "Noten", abfall: "Abfall", absenzen: "Absenzen", unentschuldigt: "Unentschuldigt" };
export function Fruehwarnung({ kurz }) {
  const [klasse, setKlasse] = useState("");
  const z = useLaden(`/api/fruehwarnung${klasse ? `?klasse_id=${klasse}` : ""}`, [klasse]);
  const [schwellen, setSchwellen] = useState(false);
  return <Laden zustand={z}>{(d) => <div className="fw">
    <header className="fw-kopf">
      <div>
        <h2>Frühwarnung</h2>
        <p className="leise">{d.semester ? `${d.semester.jahr}, ${d.semester.nr}. Semester. ` : ""}Nur freigegebene Noten. Hinweise für ein Gespräch, keine Urteile.</p>
      </div>
      <div className="reihe">
        {d.klassen.length > 1 && <label className="feld" style={{ minWidth: 140 }}>Klasse<select value={klasse} onChange={(e) => setKlasse(e.target.value)}><option value="">Alle</option>{d.klassen.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>}
        {d.leitung && <button className="knopf klein-knopf" onClick={() => setSchwellen(true)}>Schwellen</button>}
      </div>
    </header>
    <div className="fw-summe">
      <div><b>{d.schueler.filter((s) => s.stufe === "hoch").length}</b><span>brauchen Aufmerksamkeit</span></div>
      <div><b>{d.schueler.filter((s) => s.stufe === "beobachten").length}</b><span>beobachten</span></div>
      <div><b>{(d.gesamt || 0) - d.schueler.length}</b><span>ohne Hinweis</span></div>
    </div>
    {d.schueler.length ? <ul className="fw-liste">{d.schueler.map((s) => <li key={s.id} className={`fw-person fw-${s.stufe}`}>
      <div className="fw-name">
        <b>{s.nachname} {s.vorname}</b>
        <span className="leise">{s.klasse}{s.schnitt != null ? ` · Schnitt ${s.schnitt.toFixed(2)}` : ""}</span>
      </div>
      <ul className="fw-gruende">{s.gruende.map((g, i) => <li key={i}><span className={`fw-art fw-art-${g.art}`}>{GRUND[g.art]}</span>{g.text}</li>)}</ul>
      <div className="fw-faecher" aria-label="Fachschnitte">{s.fachnoten.filter((f) => f.schnitt != null).map((f) => <span key={f.fach} className={f.note < 4 ? "unter" : ""} title={`${f.fach}: ${f.schnitt.toFixed(2)} (${f.anzahl} Noten)`}>{f.fach.slice(0, 3)} <b>{f.schnitt.toFixed(1)}</b></span>)}</div>
      <Link className="knopf klein-knopf" to={`/s/${kurz}/absenzen/schueler/${s.id}`}>Absenzen</Link>
    </li>)}</ul> : <div className="leer"><b>Keine Hinweise.</b><span>Niemand fällt nach den aktuellen Schwellen auf.</span></div>}
    <Schwellen offen={schwellen} werte={d.schwellen} onZu={(neu) => { setSchwellen(false); if (neu) z.neu(); }} />
  </div>}</Laden>;
}
function Schwellen({ offen, werte, onZu }) {
  const [f, setF] = useState(werte); const meld = useMeldung();
  useEffect(() => setF(werte), [werte, offen]);
  const speichern = async () => { try { await api("/api/fruehwarnung/schwellen", { methode: "PATCH", daten: f }); meld("Schwellen gespeichert"); onZu(true); } catch (x) { meld(x.message, true); } };
  const feld = (k, label, step = 1) => <label className="feld">{label}<input type="number" step={step} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <Dialog offen={offen} titel="Schwellen der Frühwarnung" onZu={() => onZu(false)} fuss={<><button className="knopf" onClick={() => onZu(false)}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></>}>
    <div className="stapel">
      {feld("ungenuegend", "Ungenügende Fächer (ab)")}
      {feld("absenzen_30", "Gefehlte Lektionen in 30 Tagen (ab)")}
      {feld("unentschuldigt", "Unentschuldigte Absenzen im Semester (ab)")}
      {feld("abfall", "Abfall der letzten Note unter den Schnitt (Noten)", 0.25)}
    </div>
  </Dialog>;
}

/* ---------- Auswertungen ---------- */
const prozent = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
export function Auswertungen() {
  const z = useLaden("/api/auswertungen");
  return <Laden zustand={z}>{(d) => {
    const wochen = [...new Set(d.belastung.map((b) => b.woche))].sort();
    const klassenB = [...new Set(d.belastung.map((b) => b.klasse))].sort();
    const maxSchnitt = 6;
    return <div className="aw">
      <header><h2>Auswertungen</h2><p className="leise">{d.semester ? `${d.semester.jahr}, ${d.semester.nr}. Semester. ` : ""}Freigegebene Noten, ohne Übungsklassen.</p></header>
      {d.nutzung && <div className="fw-summe">
        <div><b>{d.nutzung.pruefungen}</b><span>Prüfungen in RESCOOL (30 Tage)</span></div>
        <div><b>{d.nutzung.versuche}</b><span>geschriebene Prüfungen</span></div>
        <div><b>{d.nutzung.material}</b><span>neues Material</span></div>
        <div><b>{d.nutzung.lehrpersonen_aktiv}</b><span>aktive Lehrpersonen</span></div>
      </div>}
      <section className="core-karte">
        <h3>Klassen</h3>
        <div className="tabelle-huelle"><table className="aw-tabelle">
          <thead><tr><th>Klasse</th><th className="zahl">Schüler/innen</th><th>Schnitt der Fachnoten</th><th className="zahl">ungenügend</th><th className="zahl">Absenzen pro Kopf</th><th className="zahl">unentschuldigt</th></tr></thead>
          <tbody>{d.klassen.map((k) => <tr key={k.id}>
            <th scope="row">{k.name}</th><td className="zahl">{k.schueler}</td>
            <td>{k.schnitt != null ? <span className="aw-balken"><span style={{ width: `${((k.schnitt - 1) / (maxSchnitt - 1)) * 100}%` }} className={k.schnitt < 4.25 ? "tief" : ""} /><b>{k.schnitt.toFixed(2)}</b></span> : <span className="leise">noch keine Noten</span>}</td>
            <td className="zahl">{prozent(k.ungenuegend_anteil)}</td><td className="zahl">{k.absenzen_pro_kopf}</td><td className={"zahl" + (k.unentschuldigt ? " aw-warn" : "")}>{k.unentschuldigt}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <section className="core-karte">
        <h3>Fächer</h3>
        {d.faecher.length ? <div className="aw-faecher">{d.faecher.map((f) => {
          const max = Math.max(1, ...f.verteilung);
          return <div key={f.fach} className="aw-fach">
            <div className="aw-fach-kopf"><b>{f.fach}</b><span>Schnitt {f.schnitt.toFixed(2)} · {f.ungenuegend} von {f.anzahl} ungenügend</span></div>
            <div className="aw-vert" role="img" aria-label={`Verteilung der Fachnoten ${f.fach}: ` + f.verteilung.map((n, i) => `${n} mal ${i + 1}`).join(", ")}>
              {f.verteilung.map((n, i) => <div key={i} className={i < 3 ? "unter" : ""}><span style={{ height: `${(n / max) * 100}%` }} /><small>{i + 1}</small></div>)}
            </div>
          </div>;
        })}</div> : <p className="leise">Noch keine freigegebenen Noten in diesem Semester.</p>}
      </section>
      <section className="core-karte">
        <h3>Prüfungsbelastung, nächste acht Wochen</h3>
        {wochen.length ? <div className="tabelle-huelle"><table className="aw-tabelle aw-heat">
          <thead><tr><th>Klasse</th>{wochen.map((w) => <th key={w} className="zahl">{new Date(w + "T12:00:00").toLocaleDateString("de-CH", { day: "numeric", month: "numeric" })}</th>)}</tr></thead>
          <tbody>{klassenB.map((k) => <tr key={k}><th scope="row">{k}</th>{wochen.map((w) => { const n = (d.belastung.find((b) => b.klasse === k && b.woche === w) || {}).n || 0; return <td key={w} className={`zahl aw-n${Math.min(n, 4)}`}>{n || ""}</td>; })}</tr>)}</tbody>
        </table></div> : <p className="leise">In den nächsten acht Wochen sind keine Prüfungen angekündigt.</p>}
      </section>
    </div>;
  }}</Laden>;
}

/* ---------- Nachteilsausgleich ---------- */
const MASS = [["rechner", "Taschenrechner"], ["gross", "Grössere Schrift"], ["vorlesen", "Vorlesen"], ["pausen", "Pausen"], ["ruhig", "Separater Raum"]];
export function Ausgleich() {
  const [klasse, setKlasse] = useState("");
  const klassen = useLaden("/api/klassen");
  const z = useLaden(`/api/nachteilsausgleich${klasse ? `?klasse_id=${klasse}` : ""}`, [klasse]);
  const [edit, setEdit] = useState(null);
  return <div className="na">
    <header className="fw-kopf">
      <div>
        <h2>Nachteilsausgleich</h2>
        <p className="leise">Gilt in jeder Prüfung von selbst: mehr Zeit, Rechner, grössere Schrift, Vorlesen. Hier nur Massnahmen erfassen, keine Diagnosen.</p>
      </div>
      <label className="feld" style={{ minWidth: 160 }}>Klasse<select value={klasse} onChange={(e) => setKlasse(e.target.value)}><option value="">Alle mit Ausgleich</option>{(klassen.daten || []).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
    </header>
    <Laden zustand={z}>{(liste) => liste.length ? <div className="tabelle-huelle"><table className="aw-tabelle">
      <thead><tr><th>Name</th><th>Klasse</th><th className="zahl">Mehr Zeit</th><th>Massnahmen</th><th>Gültig bis</th><th /></tr></thead>
      <tbody>{liste.map((p) => <tr key={p.id}>
        <th scope="row">{p.nachname} {p.vorname}</th><td>{p.klasse}</td>
        <td className="zahl">{p.zeit_prozent ? `+${p.zeit_prozent} %` : "–"}</td>
        <td>{MASS.filter(([k]) => p[k]).map(([, t]) => <span key={t} className="chip">{t}</span>)}{p.bemerkung && <small className="leise na-bem">{p.bemerkung}</small>}</td>
        <td>{p.gueltig_bis ? datumCH(p.gueltig_bis) : "–"}</td>
        <td>{p.bearbeiten && <button className="knopf klein-knopf" onClick={() => setEdit(p)}>{p.aktiv ? "Ändern" : "Erfassen"}</button>}</td>
      </tr>)}</tbody>
    </table></div> : <div className="leer"><b>{klasse ? "Niemand in dieser Klasse." : "Noch kein Nachteilsausgleich erfasst."}</b><span>Klasse wählen, um für eine Person einen Ausgleich zu erfassen.</span></div>}</Laden>
    {edit && <AusgleichDialog p={edit} onZu={(neu) => { setEdit(null); if (neu) z.neu(); }} />}
  </div>;
}
function AusgleichDialog({ p, onZu }) {
  const [f, setF] = useState({ zeit_prozent: p.zeit_prozent || 0, bemerkung: p.bemerkung || "", gueltig_bis: p.gueltig_bis ? String(p.gueltig_bis).slice(0, 10) : "", ...Object.fromEntries(MASS.map(([k]) => [k, !!p[k]])) });
  const meld = useMeldung();
  const speichern = async () => { try { await api(`/api/nachteilsausgleich/${p.id}`, { methode: "PUT", daten: f }); meld("Gespeichert"); onZu(true); } catch (x) { meld(x.message, true); } };
  const entfernen = async () => { try { await api(`/api/nachteilsausgleich/${p.id}`, { methode: "DELETE" }); meld("Entfernt"); onZu(true); } catch (x) { meld(x.message, true); } };
  return <Dialog offen titel={`Nachteilsausgleich: ${p.vorname} ${p.nachname}`} onZu={() => onZu(false)}
    fuss={<>{p.aktiv && <button className="knopf leise-knopf" onClick={entfernen}>Entfernen</button>}<button className="knopf" onClick={() => onZu(false)}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></>}>
    <div className="stapel">
      <label className="feld">Mehr Zeit in Prozent<input type="number" min="0" max="100" step="5" value={f.zeit_prozent} onChange={(e) => setF({ ...f, zeit_prozent: e.target.value })} /><small className="leise">Bei 45 Minuten und 25 % sind es 12 Minuten mehr.</small></label>
      <fieldset className="na-mass"><legend>Massnahmen</legend>{MASS.map(([k, t]) => <label key={k}><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{t}</label>)}</fieldset>
      <label className="feld">Hinweis für Lehrpersonen<textarea rows={2} maxLength={500} value={f.bemerkung} onChange={(e) => setF({ ...f, bemerkung: e.target.value })} placeholder="z. B. Prüfung im Nebenraum möglich" /></label>
      <label className="feld">Gültig bis (leer = unbefristet)<input type="date" value={f.gueltig_bis} onChange={(e) => setF({ ...f, gueltig_bis: e.target.value })} /></label>
    </div>
  </Dialog>;
}
