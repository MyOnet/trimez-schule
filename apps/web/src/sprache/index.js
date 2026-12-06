// Sprache der Oberfläche: Deutsch (Quelle), Französisch, Italienisch.
// t("Deutscher Text", { name }) sucht die Übersetzung mit dem deutschen Text als Schlüssel; fehlt sie, bleibt es Deutsch.
// Platzhalter in geschweiften Klammern: t("Guten Morgen, {name}.", { name: "Lea" }).
import fr from "./fr.js";
import it from "./it.js";

export const SPRACHEN = { de: "Deutsch", fr: "Français", it: "Italiano" };
const WOERTER = { fr, it };
let aktuell = "de";

export function setzeSprache(s) {
  aktuell = SPRACHEN[s] ? s : "de";
  if (typeof document !== "undefined") document.documentElement.lang = aktuell === "de" ? "de-CH" : `${aktuell}-CH`;
}
export const sprache = () => aktuell;
/** Gebietsschema für Datum und Zahlen */
export const locale = () => (aktuell === "de" ? "de-CH" : `${aktuell}-CH`);

export function t(de, werte) {
  let s = (aktuell !== "de" && WOERTER[aktuell][de]) || de;
  if (werte) s = s.replace(/\{(\w+)\}/g, (m, k) => (werte[k] ?? m));
  return s;
}
/** Sprache, die das Gerät bevorzugt (für die Anmeldung, bevor die Person bekannt ist) */
export function geraeteSprache() {
  const l = (typeof navigator !== "undefined" && (navigator.languages || [navigator.language])) || [];
  for (const x of l) { const k = String(x).slice(0, 2).toLowerCase(); if (SPRACHEN[k]) return k; }
  return "de";
}
