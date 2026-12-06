// Landeskarte als Hintergrund und Wegweiser zur nächsten Lektion
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { B, H, FARBEN, hoehen, relief, linienSvg } from "./karte.js";
import { t as tr, locale } from "../sprache/index.js";

/** Dunkles Thema des Geräts (respektiert die Einstellung «hell» der App) */
export function useNacht() {
  const abfrage = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.thema !== "hell";
  const [n, setN] = useState(abfrage);
  useEffect(() => { const m = matchMedia("(prefers-color-scheme: dark)"); const f = () => setN(abfrage()); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return n;
}

let hoehenCache = null;
export function Karte({ nacht }) {
  const canvas = useRef(null);
  const h = useMemo(() => (hoehenCache ||= hoehen(11)), []);
  const farben = FARBEN[nacht ? "nacht" : "tag"];
  useEffect(() => { if (canvas.current) relief(canvas.current, h, farben); }, [nacht]);
  const linien = useMemo(() => linienSvg(h, farben), [nacht]);
  return <div className="landkarte" aria-hidden="true">
    <canvas ref={canvas} />
    <svg viewBox={`0 0 ${B} ${H}`} preserveAspectRatio="xMidYMid slice" dangerouslySetInnerHTML={{ __html: linien }} />
  </div>;
}

/* ---------- Wegweiser ---------- */
const tagISO = (d) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
const hm = (d) => new Date(d).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
// Gehzeit wie auf dem Wanderwegweiser: «12 min», «1 h 05 min»
function gehzeit(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
// Doppellektionen zusammenfassen
function zusammenfassen(liste) {
  const out = [];
  for (const e of liste) {
    const v = out[out.length - 1];
    if (v && v.datum === e.datum && v.unterricht_id === e.unterricht_id && v.lektion_bis + 1 === e.lektion && (v.aenderung?.art || "") === (e.aenderung?.art || "")) { v.bis = e.bis; v.lektion_bis = e.lektion; }
    else out.push({ ...e, lektion_bis: e.lektion });
  }
  return out;
}
const AENDERUNG = { get raum() { return tr("Raumwechsel"); }, get vertretung() { return tr("Vertretung"); }, get zusatz() { return tr("Zusatzlektion"); } };

export function Wegweiser({ oeffnen, lehrt }) {
  const [liste, setListe] = useState(null);
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    let aus = false;
    const laden = () => {
      const von = new Date(), bis = new Date(Date.now() + 7 * 864e5);
      api(`/api/kalender?von=${tagISO(von)}&bis=${tagISO(bis)}`).then((d) => {
        if (aus) return;
        setListe(zusammenfassen((d.eintraege || []).filter((e) => e.typ === "lektion").sort((a, b) => new Date(a.von) - new Date(b.von))));
      }).catch(() => !aus && setListe([]));
    };
    laden();
    const t = setInterval(() => setJetzt(Date.now()), 30000);
    const n = setInterval(laden, 10 * 60000);
    return () => { aus = true; clearInterval(t); clearInterval(n); };
  }, []);
  if (!liste || !liste.length) return null;
  const laeuft = liste.find((e) => new Date(e.von) <= jetzt && new Date(e.bis) > jetzt && !(e.aenderung && e.aenderung.art === "ausfall"));
  const heute = tagISO(new Date(jetzt));
  const kommend = liste.filter((e) => new Date(e.von) > jetzt);
  const ziele = kommend.filter((e) => e.datum === heute).slice(0, 3);
  // Heute nichts mehr: der nächste Schultag
  const naechsterTag = !ziele.length && kommend[0] ? kommend.filter((e) => e.datum === kommend[0].datum).slice(0, 2) : [];
  const zeigen = ziele.length ? ziele : naechsterTag;
  if (!laeuft && !zeigen.length) return null;
  const ziel = (e) => (lehrt ? `/unterricht/${e.unterricht_id}/lektion` : `/notizbuch/${e.unterricht_id}`);
  const name = (e) => `${lehrt ? e.klasse + " " : ""}${e.fach}${e.gruppe ? ` (${e.gruppe})` : ""}`;
  const tagName = (d) => new Date(d + "T12:00:00").toLocaleDateString(locale(), { weekday: "long" });
  return <nav className="wegweiser" aria-label={tr("Nächste Lektionen")}>
    {laeuft && <button type="button" className="wegweiser-standort" onClick={() => oeffnen(ziel(laeuft))}>
      <span className="wegweiser-ort">{name(laeuft)}</span>
      <span className="wegweiser-detail">{tr("Jetzt")}{laeuft.raum ? `, ${tr("Zimmer")} ${laeuft.raum}` : ""}{tr(", bis")} {hm(laeuft.bis)}</span>
    </button>}
    {!ziele.length && naechsterTag.length > 0 && <p className="wegweiser-tag">{tagName(naechsterTag[0].datum)}</p>}
    {zeigen.map((e) => {
      const aus = e.aenderung && e.aenderung.art === "ausfall";
      const achtung = e.aenderung && !aus;
      const raum = (e.aenderung && e.aenderung.raum) || e.raum;
      return <button key={e.datum + e.lektion + e.unterricht_id} type="button" className={"wegweiser-blatt" + (aus ? " aus" : "") + (achtung ? " achtung" : "")} onClick={() => oeffnen(ziel(e))}
        aria-label={`${name(e)}${raum ? `, ${tr("Zimmer")} ${raum}` : ""}, ${aus ? tr("fällt aus") : e.datum === heute ? tr("in {zeit}", { zeit: gehzeit(new Date(e.von) - jetzt) }) : tr("um {zeit}", { zeit: hm(e.von) })}`}>
        <span className="wegweiser-ziel"><b>{name(e)}</b><span>{aus ? tr("fällt aus") : [raum && `${tr("Zimmer")} ${raum}`, achtung && AENDERUNG[e.aenderung.art]].filter(Boolean).join(", ") || hm(e.von)}</span></span>
        <span className="wegweiser-zeit">{aus ? hm(e.von) : e.datum === heute ? gehzeit(new Date(e.von) - jetzt) : hm(e.von)}</span>
      </button>;
    })}
  </nav>;
}
