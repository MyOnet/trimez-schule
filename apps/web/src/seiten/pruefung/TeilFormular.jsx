// Eingabe einer Aufgabe je nach Typ. Gesteuert: teil rein, setTeil(neu) raus. Speichern macht der Aufrufer.
import { useId } from "react";
import { lueckenLesen, formelGleich, rasterMax } from "@schule/shared";
import { FormelVorschau } from "./FormelEingabe.jsx";
import Formatiert, { hatFormat } from "./Formatiert.jsx";
import { Symbol } from "../../ui.jsx";

const ids = "abcdefghijklmnopqrstuvwxyz";
const naechsteId = (liste) => ids.split("").find((c) => !liste.some((x) => x.id === c)) || "z" + liste.length;

export function TextFeld({ label, hilfe, value, onChange, rows = 2, placeholder, vorschau = true, autoFocus }) {
  return (
    <label className="feld">{label}{hilfe && <small>{hilfe}</small>}
      <textarea value={value || ""} onChange={(e) => onChange(e.target.value)} rows={rows} placeholder={placeholder} autoFocus={autoFocus} style={{ minHeight: rows * 24 + 22 }} />
      {vorschau && hatFormat(value) && <Formatiert text={value} className="formel-vorschau" />}
    </label>);
}

export default function TeilFormular({ teil, setTeil }) {
  const i = teil.inhalt || {}, l = teil.loesung || {};
  const inhalt = (x) => setTeil({ ...teil, inhalt: { ...i, ...x } });
  const loesung = (x) => setTeil({ ...teil, loesung: { ...l, ...x } });
  const name = useId();
  const frage = <TextFeld label="Aufgabe" hilfe="**fett**, *kursiv*, Formeln in $…$, z. B. $\sqrt{2}$" value={i.frage} onChange={(v) => inhalt({ frage: v })} rows={2} />;

  switch (teil.typ) {
    case "abschnitt": return <div className="formular">
      <label className="feld">Überschrift<input value={i.titel || ""} onChange={(e) => inhalt({ titel: e.target.value })} placeholder="z. B. Teil A: Grammatik" /></label>
      <TextFeld label="Text" hilfe="Lesetext, Material oder Hinweise zu den folgenden Aufgaben" value={i.text} onChange={(v) => inhalt({ text: v })} rows={4} />
    </div>;

    case "einfach": case "mehrfach": {
      const o = i.optionen || [];
      const richtig = teil.typ === "einfach" ? [l.richtig] : l.richtig || [];
      const setRichtig = (id, an) => teil.typ === "einfach" ? loesung({ richtig: id }) : loesung({ richtig: an ? [...new Set([...richtig, id])] : richtig.filter((x) => x !== id) });
      return <div className="formular">
        {frage}
        <div className="feld" role="group" aria-label="Antworten"><span>Antworten <small>{teil.typ === "einfach" ? "Die richtige markieren" : "Alle richtigen markieren"}</small></span>
          <div className="optionen-edit">
            {o.map((x, k) => <div key={x.id} className={"option-edit" + (richtig.includes(x.id) ? " richtig" : "")}>
              <input type={teil.typ === "einfach" ? "radio" : "checkbox"} name={name} checked={richtig.includes(x.id)} onChange={(e) => setRichtig(x.id, e.target.checked)} aria-label={`Antwort ${k + 1} ist richtig`} />
              <input value={x.text} onChange={(e) => inhalt({ optionen: o.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)) })} placeholder={`Antwort ${k + 1}`} aria-label={`Antwort ${k + 1}`} />
              {o.length > 2 && <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => { inhalt({ optionen: o.filter((y) => y.id !== x.id) }); }} aria-label={`Antwort ${k + 1} entfernen`}><Symbol.schliessen /></button>}
            </div>)}
          </div>
          {o.length < 12 && <button type="button" className="knopf leise-knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => inhalt({ optionen: [...o, { id: naechsteId(o), text: "" }] })}><Symbol.plus />Antwort</button>}
        </div>
        {teil.typ === "mehrfach" && <label className="check"><input type="checkbox" checked={l.teilpunkte !== false} onChange={(e) => loesung({ teilpunkte: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />Teilpunkte (falsche Kreuze ziehen ab, nie unter 0)</label>}
      </div>;
    }

    case "kurz": return <div className="formular">
      {frage}
      <label className="feld">Richtige Antworten<small>Eine pro Zeile. Andere Antworten prüfen Sie bei der Korrektur.</small>
        <textarea value={(l.antworten || []).join("\n")} onChange={(e) => loesung({ antworten: e.target.value.split("\n") })} rows={3} placeholder={"Gottfried Keller\nKeller"} /></label>
      <label className="check"><input type="checkbox" checked={!!l.gross_klein} onChange={(e) => loesung({ gross_klein: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />Gross- und Kleinschreibung beachten</label>
    </div>;

    case "zahl": return <div className="formular">
      {frage}
      <div className="drei">
        <label className="feld">Ergebnis<input inputMode="decimal" value={l.wert ?? ""} onChange={(e) => loesung({ wert: e.target.value })} placeholder="z. B. 5.74" /></label>
        <label className="feld">Toleranz ±<input inputMode="decimal" value={l.toleranz ?? ""} onChange={(e) => loesung({ toleranz: e.target.value })} placeholder="0" /></label>
        <label className="feld">Einheit<input value={i.einheit || ""} onChange={(e) => inhalt({ einheit: e.target.value })} placeholder="z. B. cm" /></label>
      </div>
    </div>;

    case "luecken": {
      const { luecken } = lueckenLesen(i.text);
      return <div className="formular">
        <TextFeld label="Anweisung" value={i.frage} onChange={(v) => inhalt({ frage: v })} rows={1} />
        <TextFeld label="Text mit Lücken" hilfe="Lücke mit Lösung: [[Antwort]]. Mehrere richtige: [[Antwort|Alternative]]" value={i.text} onChange={(v) => inhalt({ text: v })} rows={4} vorschau={false} />
        {luecken.length > 0 && <p className="leise klein">{luecken.length} {luecken.length === 1 ? "Lücke" : "Lücken"}: {luecken.map((a) => a.join(" / ")).join(", ")}</p>}
        <label className="check"><input type="checkbox" checked={!!l.gross_klein} onChange={(e) => loesung({ gross_klein: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />Gross- und Kleinschreibung beachten</label>
      </div>;
    }

    case "zuordnung": {
      const p = i.paare || [];
      return <div className="formular">
        {frage}
        <div className="feld"><span>Paare <small>So eingeben, wie sie richtig zusammengehören. Die rechte Seite wird gemischt.</small></span>
          <div className="optionen-edit">
            {p.map((x, k) => <div key={x.id} className="option-edit paar">
              <input value={x.links} onChange={(e) => inhalt({ paare: p.map((y) => (y.id === x.id ? { ...y, links: e.target.value } : y)) })} placeholder={`Links ${k + 1}`} aria-label={`Links ${k + 1}`} />
              <span aria-hidden="true" className="leise">gehört zu</span>
              <input value={x.rechts} onChange={(e) => inhalt({ paare: p.map((y) => (y.id === x.id ? { ...y, rechts: e.target.value } : y)) })} placeholder={`Rechts ${k + 1}`} aria-label={`Rechts ${k + 1}`} />
              {p.length > 2 && <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => inhalt({ paare: p.filter((y) => y.id !== x.id) })} aria-label={`Paar ${k + 1} entfernen`}><Symbol.schliessen /></button>}
            </div>)}
          </div>
          {p.length < 12 && <button type="button" className="knopf leise-knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => inhalt({ paare: [...p, { id: naechsteId(p), links: "", rechts: "" }] })}><Symbol.plus />Paar</button>}
        </div>
      </div>;
    }

    case "reihenfolge": {
      const e = i.elemente || [];
      const tausch = (k, d) => { const n = [...e]; [n[k], n[k + d]] = [n[k + d], n[k]]; inhalt({ elemente: n }); };
      return <div className="formular">
        {frage}
        <div className="feld"><span>Elemente <small>In der richtigen Reihenfolge eingeben. Die Klasse sieht sie gemischt.</small></span>
          <div className="optionen-edit">
            {e.map((x, k) => <div key={x.id} className="option-edit">
              <span className="nr-kreis">{k + 1}</span>
              <input value={x.text} onChange={(ev) => inhalt({ elemente: e.map((y) => (y.id === x.id ? { ...y, text: ev.target.value } : y)) })} placeholder={`Element ${k + 1}`} aria-label={`Element ${k + 1}`} />
              <span className="reihe" style={{ gap: 0, flexWrap: "nowrap" }}>
                <button type="button" className="knopf leise-knopf klein-knopf" disabled={!k} onClick={() => tausch(k, -1)} aria-label="nach oben">↑</button>
                <button type="button" className="knopf leise-knopf klein-knopf" disabled={k === e.length - 1} onClick={() => tausch(k, 1)} aria-label="nach unten">↓</button>
                {e.length > 2 && <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => inhalt({ elemente: e.filter((y) => y.id !== x.id) })} aria-label={`Element ${k + 1} entfernen`}><Symbol.schliessen /></button>}
              </span>
            </div>)}
          </div>
          {e.length < 12 && <button type="button" className="knopf leise-knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => inhalt({ elemente: [...e, { id: naechsteId(e), text: "" }] })}><Symbol.plus />Element</button>}
        </div>
      </div>;
    }

    case "freitext": return <div className="formular">
      <TextFeld label="Aufgabe" hilfe="**fett**, *kursiv*, Formeln in $…$" value={i.frage} onChange={(v) => inhalt({ frage: v })} rows={3} />
      <div className="zwei">
        <label className="feld">Platz für die Antwort<select value={i.zeilen || 8} onChange={(e) => inhalt({ zeilen: Number(e.target.value) })}>{[3, 5, 8, 12, 20, 30].map((n) => <option key={n} value={n}>{n} Zeilen</option>)}</select></label>
      </div>
      <RasterEdit raster={i.raster} onChange={(r) => setTeil({ ...teil, inhalt: { ...i, raster: r }, ...(r && r.length ? { punkte: rasterMax(r.filter((k) => k.kriterium && k.stufen.length >= 2)) } : {}) })} />
      <TextFeld label="Erwartung" hilfe="Nur für Sie, hilft bei der Korrektur" value={l.erwartung} onChange={(v) => loesung({ erwartung: v })} rows={3} />
    </div>;

    case "formel": {
      const loes = (l.ausdruecke && l.ausdruecke.length ? l.ausdruecke : [l.ausdruck || ""]);
      let probe = null;
      try { if (loes[0] && l.probe) probe = formelGleich(l.probe, loes[0]); } catch { probe = null; }
      return <div className="formular">
        {frage}
        <label className="feld">Richtige Lösung<small>Wie auf dem Taschenrechner: 2x^2 + 3x, (a+b)/2, sqrt(x), 3π. Jede gleichwertige Schreibweise gilt als richtig.</small>
          <input value={loes[0]} onChange={(e) => loesung({ ausdruck: e.target.value, ausdruecke: [e.target.value, ...loes.slice(1)] })} spellCheck={false} placeholder="z. B. x^2 + 2x" /></label>
        <FormelVorschau eingabe={loes[0]} />
        <div className="zwei">
          <label className="feld">Variablen<small>Nur für die Hilfe der Schüler/innen</small><input value={i.variablen || ""} onChange={(e) => inhalt({ variablen: e.target.value })} placeholder="x" /></label>
          <label className="feld">Verlangte Form<select value={l.form || "gleichwertig"} onChange={(e) => loesung({ form: e.target.value })}>
            <option value="gleichwertig">Jede gleichwertige Form</option><option value="ausmultipliziert">Ausmultipliziert (sonst Lehrperson entscheidet)</option></select></label>
        </div>
        <label className="feld">Probe<small>Eine mögliche Antwort eintippen und sehen, ob sie als richtig gilt</small><input value={l.probe || ""} onChange={(e) => loesung({ probe: e.target.value })} spellCheck={false} placeholder="z. B. x(x+2)" /></label>
        {l.probe && <p className={"klein " + (probe ? "gut" : "leise")}>{probe === null ? "Probe oder Lösung ist nicht lesbar." : probe ? "Gilt als richtig." : "Gilt als falsch."}</p>}
      </div>;
    }
  }
  return null;
}

// Bewertungsraster: Kriterien mit Stufen (Punkte und Beschreibung). Die Punkte der Aufgabe ergeben sich daraus.
function RasterEdit({ raster, onChange }) {
  const r = raster || [];
  if (!r.length) return <div className="raster-leer"><button type="button" className="knopf klein-knopf" onClick={() => onChange([{ kriterium: "Inhalt", stufen: [{ punkte: 0, text: "fehlt" }, { punkte: 1, text: "teilweise" }, { punkte: 2, text: "vollständig" }] }])}><Symbol.plus />Bewertungsraster</button><small className="leise">Kriterien und Stufen; bei der Korrektur genügt ein Klick pro Kriterium.</small></div>;
  const setK = (k, x) => onChange(r.map((y, j) => (j === k ? { ...y, ...x } : y)));
  return <div className="raster-edit feld"><span>Bewertungsraster <small>{rasterMax(r.filter((k) => k.kriterium && k.stufen.length >= 2))} Punkte. Schüler/innen sehen das Raster in der Prüfung.</small></span>
    {r.map((k, ki) => <div key={ki} className="raster-kriterium">
      <div className="reihe"><input value={k.kriterium} onChange={(e) => setK(ki, { kriterium: e.target.value })} placeholder="Kriterium, z. B. Argumentation" aria-label={`Kriterium ${ki + 1}`} />
        <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => onChange(r.filter((_, j) => j !== ki))} aria-label={`Kriterium ${ki + 1} entfernen`}><Symbol.schliessen /></button></div>
      <div className="raster-stufen">{k.stufen.map((st, si) => <div key={si} className="raster-stufe">
        <input inputMode="decimal" value={st.punkte} onChange={(e) => setK(ki, { stufen: k.stufen.map((x, j) => (j === si ? { ...x, punkte: e.target.value } : x)) })} aria-label="Punkte" className="raster-p" />
        <input value={st.text} onChange={(e) => setK(ki, { stufen: k.stufen.map((x, j) => (j === si ? { ...x, text: e.target.value } : x)) })} placeholder="Beschreibung" aria-label="Beschreibung der Stufe" />
        {k.stufen.length > 2 && <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => setK(ki, { stufen: k.stufen.filter((_, j) => j !== si) })} aria-label="Stufe entfernen"><Symbol.schliessen /></button>}
      </div>)}
        {k.stufen.length < 6 && <button type="button" className="knopf leise-knopf klein-knopf" onClick={() => setK(ki, { stufen: [...k.stufen, { punkte: (Number(k.stufen[k.stufen.length - 1]?.punkte) || 0) + 1, text: "" }] })}><Symbol.plus />Stufe</button>}
      </div>
    </div>)}
    {r.length < 10 && <button type="button" className="knopf leise-knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => onChange([...r, { kriterium: "", stufen: [{ punkte: 0, text: "" }, { punkte: 1, text: "" }] }])}><Symbol.plus />Kriterium</button>}
  </div>;
}
