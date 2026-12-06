// Ähnliche Abgaben finden: Texte in Wortfolgen (5 Wörter) zerlegen und paarweise vergleichen.
// Ergebnis ist ein Hinweis für die Lehrperson, kein Urteil: gemeinsame Zitate, Vorlagen oder Aufgabenstellung erhöhen den Wert.
const woerter = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9äöüß]+/gi, " ").trim().split(" ").filter(Boolean);
function schindeln(w, n = 5) { const s = new Set(); for (let i = 0; i + n <= w.length; i++) s.add(w.slice(i, i + n).join(" ")); return s; }

/** Längste gemeinsame Wortfolge (für die Anzeige), höchstens 40 Wörter */
function gemeinsam(a, b) {
  let best = [0, 0]; const pos = new Map();
  b.forEach((w, j) => { if (!pos.has(w)) pos.set(w, []); pos.get(w).push(j); });
  for (let i = 0; i < a.length; i++) for (const j of pos.get(a[i]) || []) {
    let k = 0; while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k] && k < 200) k++;
    if (k > best[1]) best = [i, k];
  }
  return best[1] >= 6 ? a.slice(best[0], best[0] + Math.min(best[1], 40)).join(" ") + (best[1] > 40 ? " …" : "") : "";
}

/**
 * texte: [{ id, text }], ausnahme: Text, dessen Wortfolgen nicht zählen (z. B. die Aufgabenstellung).
 * Liefert Paare ab schwelle (Anteil gemeinsamer Wortfolgen am kürzeren Text), absteigend.
 */
export function aehnlichePaare(texte, { schwelle = 0.25, ausnahme = "", minWoerter = 40 } = {}) {
  const weg = schindeln(woerter(ausnahme));
  const d = texte.map((t) => { const w = woerter(t.text); const s = schindeln(w); for (const x of weg) s.delete(x); return { id: t.id, w, s }; }).filter((x) => x.w.length >= minWoerter);
  const out = [];
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
    const a = d[i], b = d[j]; const [k, g] = a.s.size < b.s.size ? [a.s, b.s] : [b.s, a.s];
    if (!k.size) continue;
    let n = 0; for (const x of k) if (g.has(x)) n++;
    const wert = n / k.size;
    if (wert >= schwelle) out.push({ a: a.id, b: b.id, wert: Math.round(wert * 100) / 100, stelle: gemeinsam(a.w, b.w) });
  }
  return out.sort((x, y) => y.wert - x.wert);
}
