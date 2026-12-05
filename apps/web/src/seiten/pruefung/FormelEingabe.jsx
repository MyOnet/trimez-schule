// Mathe-Eingabe: Textfeld wie auf dem Taschenrechner, darunter die Formel so, wie RESCOOL sie liest (KaTeX).
// Tasten für Zeichen, die auf der Tastatur fehlen. Die Vorschau ist laut lesbar (MathML).
import { useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { formelVorschau } from "@schule/shared";

const TASTEN = [["^", "Hoch", "^"], ["²", "Quadrat", "^2"], ["√", "Wurzel", "sqrt()"], ["π", "Pi", "π"], ["·", "Mal", "·"], ["÷", "Geteilt", "/"], ["( )", "Klammern", "()"], ["|x|", "Betrag", "||"]];

export function FormelVorschau({ eingabe, leer = "" }) {
  if (!String(eingabe || "").trim()) return <div className="formel-lesart leise">{leer}</div>;
  const v = formelVorschau(eingabe);
  if (v.fehler) return <div className="formel-lesart formel-fehler" role="status">{v.fehler}</div>;
  const html = katex.renderToString(v.latex, { throwOnError: false, strict: "ignore", output: "htmlAndMathml" });
  return <div className="formel-lesart" role="status" aria-label="So liest RESCOOL die Eingabe" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function FormelEingabe({ wert, onChange, disabled, label = "Ihre Antwort", id }) {
  const ref = useRef(null);
  const einfuegen = (t) => {
    const el = ref.current; if (!el) return;
    const a = el.selectionStart ?? String(wert || "").length, b = el.selectionEnd ?? a;
    const s = String(wert || "");
    const neu = s.slice(0, a) + t + s.slice(b);
    onChange(neu);
    // Cursor in die Klammer setzen, wenn eine eingefügt wurde
    const pos = a + (t.endsWith("()") || t === "||" ? t.length - 1 : t.length);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
  };
  return <div className="formel-eingabe">
    <label className="feld" htmlFor={id}>{label}
      <input id={id} ref={ref} value={wert || ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="text" placeholder="z. B. 2x^2 + 3x - 1" className="formel-feld" />
    </label>
    {!disabled && <div className="formel-tasten" role="group" aria-label="Zeichen einfügen">{TASTEN.map(([z, name, t]) => <button key={name} type="button" className="formel-taste" onClick={() => einfuegen(t)} aria-label={name} title={name}>{z}</button>)}</div>}
    <FormelVorschau eingabe={wert} leer="Hier erscheint die Formel, wie sie gelesen wird." />
  </div>;
}
