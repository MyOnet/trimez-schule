// Mathe-Eingabe: Ausdrücke lesen, als LaTeX darstellen und auf Gleichwertigkeit prüfen.
//   Schreibweise wie auf dem Taschenrechner: 2x^2 + 3x - 1, (a+b)/2, sqrt(x), x^(1/3), 3·π, sin(x), ln(x), |x|
//   Gleichwertig heisst: an vielen zufälligen Stellen gleicher Wert (z. B. 2(x+1) und 2x+2).
//   Keine Auswertung von Code: eigener, kleiner Parser.

const FUNKTIONEN = { sqrt: Math.sqrt, wurzel: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, lg: Math.log10, exp: Math.exp, abs: Math.abs, betrag: Math.abs };
const KONSTANTEN = { pi: Math.PI, "π": Math.PI, e: Math.E };

export class FormelFehler extends Error { constructor(msg, pos) { super(msg); this.pos = pos; } }

/** Eingabe vereinheitlichen: Komma, Mal- und Geteilt-Zeichen, Wurzelzeichen, hochgestellte Ziffern */
export function formelNorm(s) {
  const hoch = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  return String(s ?? "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => "^" + [...m].map((c) => hoch[c]).join(""))
    .replace(/[·×∙*]/g, "*").replace(/[÷:]/g, "/").replace(/[−–]/g, "-").replace(/√/g, "sqrt")
    .replace(/(\d),(\d)/g, "$1.$2").replace(/\*\*/g, "^").trim();
}

/** In Zeichen zerlegen */
function zeichen(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const zahl = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (zahl) { out.push({ t: "zahl", v: Number(zahl[1]), pos: i }); i += zahl[1].length; continue; }
    const wort = /^[a-zA-Zα-ωπ]+/.exec(s.slice(i));
    if (wort) {
      // Funktionen und Konstanten zuerst, sonst einzelne Buchstaben (xy = x·y)
      let w = wort[0], k = 0;
      while (k < w.length) {
        const rest = w.slice(k).toLowerCase();
        const f = Object.keys(FUNKTIONEN).sort((a, b) => b.length - a.length).find((n) => rest.startsWith(n));
        if (f) { out.push({ t: "fn", v: f, pos: i + k }); k += f.length; continue; }
        if (rest.startsWith("pi")) { out.push({ t: "konst", v: "pi", pos: i + k }); k += 2; continue; }
        const ch = w[k];
        out.push(ch === "π" ? { t: "konst", v: "pi", pos: i + k } : ch === "e" ? { t: "konst", v: "e", pos: i + k } : { t: "var", v: ch, pos: i + k }); k++;
      }
      i += w.length; continue;
    }
    if ("+-*/^()|".includes(c)) { out.push({ t: c, pos: i }); i++; continue; }
    if (c === "[" || c === "{") { out.push({ t: "(", pos: i }); i++; continue; }
    if (c === "]" || c === "}") { out.push({ t: ")", pos: i }); i++; continue; }
    throw new FormelFehler(`Das Zeichen «${c}» ist hier nicht erlaubt.`, i);
  }
  return out;
}

/** Ausdruck → Baum. Wirft FormelFehler mit verständlicher Meldung. */
export function formelLesen(eingabe) {
  const s = formelNorm(eingabe);
  if (!s) throw new FormelFehler("Bitte einen Ausdruck eingeben.", 0);
  if (s.length > 500) throw new FormelFehler("Der Ausdruck ist zu lang.", 500);
  const z = zeichen(s); let i = 0, betragTiefe = 0;
  const sieh = () => z[i];
  const nimm = (t) => { const x = z[i]; if (!x || (t && x.t !== t)) throw new FormelFehler(t === ")" ? "Eine Klammer wird nicht geschlossen." : "Der Ausdruck ist unvollständig.", x ? x.pos : s.length); i++; return x; };
  const beginntFaktor = (x) => x && (x.t === "zahl" || x.t === "var" || x.t === "konst" || x.t === "fn" || x.t === "(" || (x.t === "|" && betragTiefe === 0));
  function summe() {
    let l = produkt();
    while (sieh() && (sieh().t === "+" || sieh().t === "-")) { const op = nimm().t; l = { op, l, r: produkt() }; }
    return l;
  }
  function produkt() {
    let l = vorzeichen();
    for (;;) {
      const x = sieh();
      if (x && (x.t === "*" || x.t === "/")) { nimm(); l = { op: x.t, l, r: vorzeichen() }; }
      else if (beginntFaktor(x)) l = { op: "*", l, r: potenz(), implizit: true }; // 2x, 3(x+1), (a)(b)
      else return l;
    }
  }
  function vorzeichen() {
    if (sieh() && sieh().t === "-") { nimm(); return { op: "neg", a: vorzeichen() }; }
    if (sieh() && sieh().t === "+") { nimm(); return vorzeichen(); }
    return potenz();
  }
  function potenz() {
    const b = atom();
    if (sieh() && sieh().t === "^") { nimm(); return { op: "^", l: b, r: vorzeichen() }; } // rechtsassoziativ, 2^-1 erlaubt
    return b;
  }
  function atom() {
    const x = sieh();
    if (!x) throw new FormelFehler("Der Ausdruck ist unvollständig.", s.length);
    if (x.t === "zahl") { nimm(); return { zahl: x.v }; }
    if (x.t === "var") { nimm(); return { var: x.v }; }
    if (x.t === "konst") { nimm(); return { konst: x.v }; }
    if (x.t === "(") { nimm(); const e = summe(); nimm(")"); return { op: "()", a: e }; }
    if (x.t === "|") { nimm(); betragTiefe++; const e = summe(); betragTiefe--; nimm("|"); return { fn: "abs", a: e }; }
    if (x.t === "fn") {
      nimm();
      if (sieh() && sieh().t === "(") { nimm(); const e = summe(); nimm(")"); return { fn: x.v, a: e }; }
      return { fn: x.v, a: potenz() }; // sin x, sqrt 2
    }
    throw new FormelFehler(x.t === ")" ? "Hier fehlt etwas vor der Klammer." : `«${x.t}» steht an der falschen Stelle.`, x.pos);
  }
  const baum = summe();
  if (i < z.length) throw new FormelFehler(z[i].t === ")" ? "Zu viele schliessende Klammern." : "Der Ausdruck ist so nicht lesbar.", z[i].pos);
  return baum;
}

/** Wert an einer Stelle (Variablen: { x: 2 }) */
export function formelWert(b, w = {}) {
  if ("zahl" in b) return b.zahl;
  if ("konst" in b) return KONSTANTEN[b.konst];
  if ("var" in b) { if (!(b.var in w)) throw new FormelFehler(`Unbekannte Variable ${b.var}.`); return w[b.var]; }
  if (b.fn) return FUNKTIONEN[b.fn](formelWert(b.a, w));
  switch (b.op) {
    case "()": return formelWert(b.a, w);
    case "neg": return -formelWert(b.a, w);
    case "+": return formelWert(b.l, w) + formelWert(b.r, w);
    case "-": return formelWert(b.l, w) - formelWert(b.r, w);
    case "*": return formelWert(b.l, w) * formelWert(b.r, w);
    case "/": return formelWert(b.l, w) / formelWert(b.r, w);
    case "^": return Math.pow(formelWert(b.l, w), formelWert(b.r, w));
  }
  return NaN;
}
export function formelVariablen(b, set = new Set()) {
  if ("var" in b) set.add(b.var);
  for (const k of ["a", "l", "r"]) if (b[k]) formelVariablen(b[k], set);
  return set;
}

/** Baum → LaTeX (für die Vorschau unter dem Eingabefeld) */
export function formelLatex(b) {
  const L = formelLatex;
  if ("zahl" in b) return String(b.zahl).replace(".", "{,}");
  if ("konst" in b) return b.konst === "pi" ? "\\pi" : "e";
  if ("var" in b) return b.var;
  if (b.fn === "sqrt") return `\\sqrt{${L(b.a.op === "()" ? b.a.a : b.a)}}`;
  if (b.fn === "abs") return `\\left|${L(b.a)}\\right|`;
  if (b.fn) { const n = { ln: "\\ln", log: "\\log", lg: "\\lg", exp: "\\exp", sin: "\\sin", cos: "\\cos", tan: "\\tan", asin: "\\arcsin", acos: "\\arccos", atan: "\\arctan", wurzel: "\\sqrt", betrag: "" }[b.fn] ?? b.fn; return `${n}\\left(${L(b.a.op === "()" ? b.a.a : b.a)}\\right)`; }
  switch (b.op) {
    case "()": return `\\left(${L(b.a)}\\right)`;
    case "neg": return `-${L(b.a)}`;
    case "+": return `${L(b.l)}+${L(b.r)}`;
    case "-": return `${L(b.l)}-${L(b.r)}`;
    case "*": {
      const l = L(b.l), r = L(b.r);
      return b.implizit && !("zahl" in b.r) ? `${l}${r}` : `${l}\\cdot ${r}`;
    }
    case "/": return `\\frac{${L(b.l.op === "()" ? b.l.a : b.l)}}{${L(b.r.op === "()" ? b.r.a : b.r)}}`;
    case "^": return `{${L(b.l)}}^{${L(b.r.op === "()" ? b.r.a : b.r)}}`;
  }
  return "";
}

/** Vorschau für die Oberfläche: { latex } oder { fehler } */
export function formelVorschau(eingabe) {
  try { return { latex: formelLatex(formelLesen(eingabe)) }; } catch (e) { return { fehler: e.message }; }
}

// Fester Zufall (gleiche Stellen bei jedem Aufruf, damit die Bewertung reproduzierbar ist)
function zufall(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * Sind zwei Ausdrücke gleichwertig? An 24 Stellen auswerten (Variablen zwischen 0.5 und 3.5, auch negative),
 * Stellen, an denen ein Ausdruck nicht definiert ist, überspringen. Mindestens 8 gültige Vergleiche verlangt.
 */
export function formelGleich(a, b, { toleranz = 1e-6 } = {}) {
  const A = typeof a === "string" ? formelLesen(a) : a, B = typeof b === "string" ? formelLesen(b) : b;
  const vars = [...new Set([...formelVariablen(A), ...formelVariablen(B)])];
  const r = zufall(97); let gueltig = 0;
  for (let k = 0; k < 24; k++) {
    const w = {}; for (const v of vars) w[v] = (0.5 + r() * 3) * (k % 3 === 2 ? -1 : 1);
    const x = formelWert(A, w), y = formelWert(B, w);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    gueltig++;
    if (Math.abs(x - y) > toleranz * Math.max(1, Math.abs(x), Math.abs(y))) return false;
  }
  return gueltig >= 8;
}

/** Steht der Ausdruck schon in «vereinfachter» Form? Grob: keine Klammern mit + oder - darin, die ausmultipliziert werden könnten */
export function formelAusmultipliziert(b) {
  if (b.op === "*" || b.op === "^") { const k = [b.l, b.r].find((x) => x && x.op === "()" && (x.a.op === "+" || x.a.op === "-")); if (k) return false; }
  return ["a", "l", "r"].every((k) => !b[k] || formelAusmultipliziert(b[k]));
}
