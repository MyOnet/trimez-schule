// RESCOOL – CORE: Stundenpläne, Räume, Personal, Absenzen und Verwaltung.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { useLaden, Laden, Dialog, Symbol, useMeldung, tagCH, initialen } from "../../ui.jsx";
import { AppLogo } from "../../desktop/logos.jsx";
import { APPS } from "../../desktop/apps.js";
import Anmeldung from "./Anmeldung.jsx";
import Export from "./Export.jsx";
import Datenschutz from "./Datenschutz.jsx";
import Vertretungen from "./Vertretungen.jsx";
import Lernumgebung from "./Lernumgebung.jsx";
import { Einrichtung, Fruehwarnung, Auswertungen, Ausgleich } from "./Einstieg.jsx";
import { Jahreswechsel, Notenexport } from "./Jahr.jsx";
import "./core.css";

const TAGE = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const TAGE_KURZ = ["", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const RAUM_ART = { zimmer: "Schulzimmer", labor: "Labor", informatik: "Informatik", turnhalle: "Turnhalle", aula: "Aula", musik: "Musik", gestalten: "Gestalten", andere: "Anderer Raum" };
const AENDERUNG = { ausfall: "fällt aus", raum: "Raumwechsel", vertretung: "Vertretung", zusatz: "Zusatzlektion" };
const KONFLIKT = { raum: "Raum doppelt belegt", lehrperson: "Lehrperson doppelt eingeteilt", klasse: "Klasse doppelt eingeteilt" };
const BEREICHE = [["", "Heute"], ["einrichtung", "Einrichtung"], ["stundenplan", "Stundenplan"], ["raeume", "Räume"], ["personal", "Personal"], ["vertretungen", "Vertretungen"], ["absenzen", "Absenzen"],
  ["fruehwarnung", "Frühwarnung"], ["ausgleich", "Nachteilsausgleich"], ["auswertungen", "Auswertungen"], ["notenexport", "Notenexport"], ["jahreswechsel", "Schuljahreswechsel"], ["verwaltung", "Verwaltung"]];
// Wer sieht welchen Bereich (die Rechte prüft der Server)
const SICHTBAR = { absenzen: (d) => d.absenzen, einrichtung: (d) => d.einstellungen, fruehwarnung: (d) => d.leitung || d.klp, ausgleich: (d) => d.leitung || d.lehrperson, auswertungen: (d) => d.leitung, notenexport: (d) => d.leitung || d.klp, jahreswechsel: (d) => d.einstellungen };
const plusTag = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

export const CoreZeichen = ({ groesse = 30 }) => <AppLogo id="core" farbe={APPS.core.farbe} groesse={groesse} rund={groesse * .26} />;

export default function Core() {
  const { kurz, bereich = "" } = useParams();
  const b = `/s/${kurz}/core`;
  const heute = useLaden("/api/core");
  return <div className="core">
    <header className="core-kopf">
      <div className="core-marke"><CoreZeichen /><span>CORE</span></div>
      <nav className="core-reiter" aria-label="Bereiche von CORE">
        {BEREICHE.filter(([k]) => !SICHTBAR[k] || (heute.daten && SICHTBAR[k](heute.daten.darf))).map(([k, t]) =>
          <Link key={k} to={k ? `${b}/${k}` : b} aria-current={bereich === k ? "page" : undefined}>{t}</Link>)}
      </nav>
    </header>
    {bereich === "" && <Heute zustand={heute} b={b} />}
    {bereich === "stundenplan" && <Stundenplan />}
    {bereich === "raeume" && <Raeume />}
    {bereich === "personal" && <Personal />}
    {bereich === "vertretungen" && heute.daten && <Vertretungen darf={heute.daten.darf} />}
    {bereich === "absenzen" && <Absenzen kurz={kurz} />}
    {bereich === "verwaltung" && <Verwaltung zustand={heute} kurz={kurz} />}
    {bereich === "einrichtung" && <div className="core-seite"><Einrichtung kurz={kurz} /></div>}
    {bereich === "fruehwarnung" && <div className="core-seite"><Fruehwarnung kurz={kurz} /></div>}
    {bereich === "auswertungen" && <div className="core-seite"><Auswertungen /></div>}
    {bereich === "ausgleich" && <div className="core-seite"><Ausgleich /></div>}
    {bereich === "notenexport" && <div className="core-seite"><Notenexport /></div>}
    {bereich === "jahreswechsel" && <div className="core-seite"><Jahreswechsel /></div>}
  </div>;
}

/* ---------- Heute ---------- */
function Heute({ zustand, b }) {
  return <Laden zustand={zustand}>{(d) => {
    const z = d.lektionen.find((l) => l.nr === (d.zeit.laeuft || d.zeit.naechste));
    return <div className="core-heute">
      <section className="core-jetzt">
        <p className="core-datum">{new Date(d.datum + "T12:00:00").toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })}</p>
        <div className="core-uhr">{d.zeit.jetzt}</div>
        <p className="core-lektion">{d.zeit.laeuft ? <>Jetzt läuft die <b>{d.zeit.laeuft}. Lektion</b> bis {z.bis}</> : z ? <>Als Nächstes: <b>{z.nr}. Lektion</b> um {z.von}</> : "Für heute ist der Unterricht vorbei."}</p>
        <div className="core-zahlen">
          <Link to={`${b}/stundenplan`}><b>{d.zahlen.lektionenHeute}</b><span>Lektionen heute</span></Link>
          <Link to={`${b}/raeume`}><b>{d.zahlen.raeume}</b><span>Räume</span></Link>
          <Link to={`${b}/personal`}><b>{d.zahlen.personal}</b><span>Personen im Personal</span></Link>
          <Link to={`${b}/stundenplan`} className={d.zahlen.konflikte ? "warn" : ""}><b>{d.zahlen.konflikte}</b><span>{d.zahlen.konflikte === 1 ? "Konflikt" : "Konflikte"} im Stundenplan</span></Link>
        </div>
      </section>
      <section className="core-karte">
        <h2>Änderungen heute</h2>
        {d.aenderungen.length ? <ul className="core-liste">{d.aenderungen.map((a) => <li key={a.id}>
          <span className="core-nr">{a.lektion}.</span>
          <span className="core-fach" style={{ "--f": a.farbe }}>{a.fach} {a.klasse}</span>
          <span className={"chip " + (a.art === "ausfall" ? "rot" : "gelb")}>{AENDERUNG[a.art]}{a.art === "raum" && a.raum ? ` → ${a.raum}` : ""}{a.vertretung ? ` (${a.vertretung})` : ""}</span>
        </li>)}</ul> : <p className="leise">Heute läuft alles nach Stundenplan.</p>}
      </section>
      <section className="core-karte">
        <h2>{d.freiIn ? `Frei in der ${d.freiIn}. Lektion` : "Freie Räume"}</h2>
        {d.freiIn ? (d.freieRaeume.length ? <div className="core-frei">{d.freieRaeume.map((r) => <Link key={r.id} to={`${b}/raeume`} className="core-raum-chip"><RaumZeichen art={r.art} />{r.name}{r.plaetze ? <small>{r.plaetze}</small> : null}</Link>)}</div>
          : <p className="leise">Gerade ist kein Raum frei.</p>) : <p className="leise">Nach Schulschluss sind alle Räume frei.</p>}
      </section>
      {d.absenzen && <section className="core-karte">
        <h2>Absenzen heute</h2>
        <div className="core-paar"><div><b>{d.absenzen.personen}</b><span>Schülerinnen und Schüler fehlen</span></div><div><b>{d.absenzen.verspaetet}</b><span>Verspätungen</span></div><div><b>{d.absenzen.offeneEntschuldigungen}</b><span>Entschuldigungen offen</span></div></div>
        <Link className="knopf klein-knopf" to={`${b}/absenzen`}>Zur Übersicht</Link>
      </section>}
    </div>;
  }}</Laden>;
}

/* ---------- Stundenplan ---------- */
function Stundenplan() {
  const [sicht, setSicht] = useState("klasse");
  const [wahl, setWahl] = useState({});
  const pfad = `/api/core/stundenplan?sicht=${sicht}${wahl[sicht] ? `&id=${encodeURIComponent(wahl[sicht])}` : ""}`;
  const z = useLaden(pfad);
  const zeige = useMeldung();
  const [ziehe, setZiehe] = useState(null);
  const [ueber, setUeber] = useState(null);
  const [dlg, setDlg] = useState(null);
  const verschieben = async (e, wt, l) => {
    setUeber(null);
    if (!e || (e.wochentag === wt && e.lektion === l)) return;
    try { await api(`/api/core/stundenplan/${e.id}`, { methode: "PATCH", daten: { wochentag: wt, lektion: l } }); zeige(`${e.fach} ${e.klasse} auf ${TAGE[wt]}, ${l}. Lektion verschoben`); z.neu(); }
    catch (x) { zeige(x.message, true); }
  };
  return <Laden zustand={z}>{(d) => {
    const tage = d.eintraege.some((e) => e.wochentag === 6) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    const maxL = Math.max(9, ...d.eintraege.map((e) => e.lektion));
    const zeilen = d.lektionen.filter((l) => l.nr <= maxL);
    const konfliktIds = new Set(d.konflikte.flatMap((k) => k.ids));
    const optionen = sicht === "klasse" ? d.klassen.map((k) => [k.id, k.name]) : sicht === "lehrperson" ? d.lehrpersonen.map((p) => [p.id, `${p.name}${p.kuerzel ? ` (${p.kuerzel})` : ""}`]) : d.raeume.map((r) => [r, r]);
    const zelle = (wt, l) => d.eintraege.filter((e) => e.wochentag === wt && e.lektion === l);
    const verwalten = d.darf.verwalten;
    return <>
      <div className="core-leiste">
        <div className="core-segment" role="tablist" aria-label="Stundenplan zeigen nach">
          {[["klasse", "Klasse"], ["lehrperson", "Lehrperson"], ["raum", "Raum"]].map(([k, t]) => <button key={k} role="tab" aria-selected={sicht === k} onClick={() => setSicht(k)}>{t}</button>)}
        </div>
        <select className="core-wahl" value={d.wahl || ""} onChange={(e) => setWahl({ ...wahl, [sicht]: e.target.value })} aria-label="Auswahl">{optionen.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        <span className="leise core-summe">{d.eintraege.length} Lektionen pro Woche</span>
      </div>
      {d.konflikte.length > 0 && <div className="core-konflikte" role="status">
        <b>{d.konflikte.length === 1 ? "Ein Konflikt" : `${d.konflikte.length} Konflikte`}</b>
        <ul>{d.konflikte.map((k, i) => <li key={i}>{TAGE[k.wochentag]}, {k.lektion}. Lektion: {KONFLIKT[k.art]} ({k.wer}): {k.text}</li>)}</ul>
        {verwalten && <p>Ziehen Sie eine Lektion in ein anderes Feld oder ändern Sie den Raum mit einem Klick auf die Lektion.</p>}
      </div>}
      <div className="core-raster-huelle">
        <div className="core-raster" style={{ gridTemplateColumns: `72px repeat(${tage.length}, minmax(120px, 1fr))` }}>
          <div className="core-ecke" />
          {tage.map((t) => <div key={t} className="core-tag">{TAGE[t]}</div>)}
          {zeilen.map((l) => <div key={l.nr} style={{ display: "contents" }}>
            <div className="core-zeit"><b>{l.nr}</b><span>{l.von}</span></div>
            {tage.map((t) => {
              const da = zelle(t, l.nr);
              const istZiel = ueber === `${t}:${l.nr}`;
              return <div key={t} className={"core-zelle" + (istZiel ? " ziel" : "") + (!da.length && verwalten && sicht === "klasse" ? " leer-klick" : "")}
                onDragOver={verwalten ? (e) => { e.preventDefault(); setUeber(`${t}:${l.nr}`); } : undefined}
                onDragLeave={verwalten ? () => setUeber((u) => u === `${t}:${l.nr}` ? null : u) : undefined}
                onDrop={verwalten ? (e) => { e.preventDefault(); verschieben(ziehe, t, l.nr); setZiehe(null); } : undefined}
                onClick={!da.length && verwalten && sicht === "klasse" ? () => setDlg({ neu: true, wochentag: t, lektion: l.nr }) : undefined}>
                {da.map((e) => <button key={e.id} className={"core-lek" + (konfliktIds.has(e.id) ? " konflikt" : "")} style={{ "--f": e.farbe }}
                  draggable={verwalten} onDragStart={() => setZiehe(e)} onDragEnd={() => { setZiehe(null); setUeber(null); }}
                  onClick={(ev) => { ev.stopPropagation(); setDlg({ eintrag: e }); }}
                  title={`${e.fach}${e.gruppe ? ` (${e.gruppe})` : ""} · ${e.klasse} · ${e.lp || "ohne Lehrperson"} · ${e.raum || "ohne Raum"}`}>
                  <b>{e.kuerzel}{e.gruppe ? <small> {e.gruppe}</small> : null}</b>
                  <span>{sicht === "klasse" ? e.lp : e.klasse}{sicht !== "raum" && e.raum ? ` · ${e.raum}` : sicht === "raum" ? ` · ${e.lp}` : ""}</span>
                  {e.woche !== "alle" && <i>{e.woche}-Woche</i>}
                </button>)}
              </div>;
            })}
          </div>)}
        </div>
      </div>
      {verwalten && <p className="leise core-tipp">Lektionen lassen sich mit der Maus in ein anderes Feld ziehen. Ein Klick auf ein leeres Feld trägt eine neue Lektion ein (Sicht «Klasse»).</p>}
      <LektionDialog dlg={dlg} d={d} onZu={() => setDlg(null)} onFertig={() => { setDlg(null); z.neu(); }} />
    </>;
  }}</Laden>;
}

function LektionDialog({ dlg, d, onZu, onFertig }) {
  const zeige = useMeldung();
  const [f, setF] = useState({});
  const e = dlg?.eintrag;
  const offen = !!dlg;
  const verwalten = d.darf.verwalten;
  const raumListe = d.raeume;
  const speichern = async () => {
    try {
      if (dlg.neu) await api("/api/stundenplan", { methode: "POST", daten: { unterricht_id: f.unterricht_id || d.unterricht[0]?.id, wochentag: dlg.wochentag, lektion: dlg.lektion, raum: f.raum || "" } });
      else await api(`/api/core/stundenplan/${e.id}`, { methode: "PATCH", daten: { raum: f.raum ?? e.raum } });
      zeige("Gespeichert"); setF({}); onFertig();
    } catch (x) { zeige(x.message, true); }
  };
  const loeschen = async () => { try { await api(`/api/stundenplan/${e.id}`, { methode: "DELETE" }); zeige(`${e.fach} ${e.klasse} ausgetragen`); setF({}); onFertig(); } catch (x) { zeige(x.message, true); } };
  const titel = !dlg ? "" : dlg.neu ? `Neue Lektion: ${TAGE[dlg.wochentag]}, ${dlg.lektion}. Lektion` : `${e.fach} ${e.klasse}`;
  return <Dialog offen={offen} titel={titel} onZu={() => { setF({}); onZu(); }}
    fuss={verwalten ? <>{e && <button className="knopf gefahr leise-knopf" onClick={loeschen}>Austragen</button>}<span style={{ flex: 1 }} /><button className="knopf" onClick={() => { setF({}); onZu(); }}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></>
      : <button className="knopf" onClick={onZu}>Schliessen</button>}>
    {e && <dl className="core-dl">
      <dt>Zeit</dt><dd>{TAGE[e.wochentag]}, {e.lektion}. Lektion{e.woche !== "alle" ? ` (${e.woche}-Woche)` : ""}</dd>
      <dt>Klasse</dt><dd>{e.klasse}{e.gruppe ? `, ${e.gruppe}` : ""}</dd>
      <dt>Lehrperson</dt><dd>{e.lp || "–"}</dd>
      {!verwalten && <><dt>Raum</dt><dd>{e.raum || "–"}</dd></>}
    </dl>}
    {verwalten && <div className="stapel" style={{ gap: 14 }}>
      {dlg?.neu && <label className="feld">Unterricht<select value={f.unterricht_id || d.unterricht[0]?.id || ""} onChange={(x) => setF({ ...f, unterricht_id: x.target.value })}>
        {d.unterricht.map((u) => <option key={u.id} value={u.id}>{u.fach}{u.gruppe ? ` (${u.gruppe})` : ""}{u.lp ? `, ${u.lp}` : ""}</option>)}</select></label>}
      <label className="feld">Raum<select value={f.raum ?? e?.raum ?? ""} onChange={(x) => setF({ ...f, raum: x.target.value })}>
        <option value="">ohne Raum</option>{raumListe.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
    </div>}
  </Dialog>;
}

/* ---------- Räume ---------- */
const RaumZeichen = ({ art }) => {
  const p = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const z = {
    labor: <svg {...p}><path d="M9 3h6M10 3v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L14 9V3" /><path d="M7.5 15h9" /></svg>,
    informatik: <svg {...p}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>,
    turnhalle: <svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17" /></svg>,
    aula: <svg {...p}><path d="M3 20h18M5 20V10l7-5 7 5v10M9 20v-5h6v5" /></svg>,
    musik: <svg {...p}><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></svg>,
    gestalten: <svg {...p}><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></svg>,
  }[art];
  return z || <svg {...p}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 10h16M10 10v10" /></svg>;
};

function Raeume() {
  const [tag, setTag] = useState(heuteISO());
  const [art, setArt] = useState("");
  const [nurFrei, setNurFrei] = useState(false);
  const z = useLaden(`/api/core/raeume?datum=${tag}`);
  const zeige = useMeldung();
  const [res, setRes] = useState(null);
  const [bearb, setBearb] = useState(null);
  return <Laden zustand={z}>{(d) => {
    const L = d.lektionen.filter((l) => l.nr <= 9);
    const jetzt = d.zeit ? d.zeit.laeuft || d.zeit.naechste : null;
    const frei = (r, nr) => !r.belegung.some((b) => b.von <= nr && b.bis >= nr);
    const liste = d.raeume.filter((r) => r.aktiv && (!art || r.art === art) && (!nurFrei || (jetzt && frei(r, jetzt))));
    const loeschen = async (id) => { try { await api(`/api/core/reservationen/${id}`, { methode: "DELETE" }); zeige("Reservation gelöscht"); z.neu(); } catch (x) { zeige(x.message, true); } };
    return <>
      <div className="core-leiste">
        <div className="core-tagwahl">
          <button className="knopf leise-knopf klein-knopf" onClick={() => setTag(plusTag(tag, -1))} aria-label="Vorheriger Tag">‹</button>
          <input type="date" value={tag} onChange={(e) => e.target.value && setTag(e.target.value)} aria-label="Datum" />
          <button className="knopf leise-knopf klein-knopf" onClick={() => setTag(plusTag(tag, 1))} aria-label="Nächster Tag">›</button>
          {tag !== heuteISO() && <button className="knopf klein-knopf" onClick={() => setTag(heuteISO())}>Heute</button>}
        </div>
        <select className="core-wahl" value={art} onChange={(e) => setArt(e.target.value)} aria-label="Art des Raums"><option value="">Alle Räume</option>{d.arten.map((a) => <option key={a} value={a}>{RAUM_ART[a]}</option>)}</select>
        {jetzt && <label className="core-schalter"><input type="checkbox" checked={nurFrei} onChange={(e) => setNurFrei(e.target.checked)} />Nur frei in der {jetzt}. Lektion</label>}
        <span style={{ flex: 1 }} />
        {d.darf.verwalten && <button className="knopf klein-knopf" onClick={() => setBearb({ name: "", art: "zimmer", gebaeude: "", plaetze: "", ausstattung: "" })}><Symbol.plus />Raum erfassen</button>}
      </div>
      {d.unbekannt.length > 0 && d.darf.verwalten && <div className="hinweis">Im Stundenplan, aber noch nicht erfasst: {d.unbekannt.map((n) => <button key={n} className="knopf klein-knopf" onClick={() => setBearb({ name: n, art: "zimmer", gebaeude: "", plaetze: "", ausstattung: "" })}>{n}</button>)}</div>}
      <div className="core-raeume" style={{ "--n": L.length }}>
        <div className="core-r-kopf"><span>Raum</span>{L.map((l) => <span key={l.nr} className={l.nr === jetzt ? "jetzt" : ""} title={`${l.von}–${l.bis}`}>{l.nr}</span>)}</div>
        {liste.map((r) => <div key={r.id} className="core-r-zeile">
          <button className="core-r-name" onClick={() => d.darf.verwalten && setBearb(r)} disabled={!d.darf.verwalten}>
            <span className={"core-r-art art-" + r.art}><RaumZeichen art={r.art} /></span>
            <span><b>{r.name}</b><small>{[RAUM_ART[r.art], r.plaetze ? `${r.plaetze} Plätze` : "", r.gebaeude].filter(Boolean).join(" · ")}</small></span>
          </button>
          {L.map((l) => {
            const b = r.belegung.find((x) => x.von <= l.nr && x.bis >= l.nr);
            if (b && b.von !== l.nr && l.nr !== L[0].nr) return null;
            const breite = b ? Math.min(b.bis, L.at(-1).nr) - Math.max(b.von, L[0].nr) + 1 : 1;
            if (b) return <div key={l.nr} className={"core-r-block " + b.art + (b.geaendert ? " geaendert" : "")} style={{ gridColumn: `span ${breite}`, "--f": b.farbe }} title={`${b.text}${b.wer ? ` · ${b.wer}` : ""}`}>
              <b>{b.text}</b>{b.wer && <span>{b.wer}</span>}
              {b.art === "reservation" && (b.eigene || d.darf.verwalten) && <button aria-label="Reservation löschen" onClick={() => loeschen(b.id)}>×</button>}
            </div>;
            return <button key={l.nr} className={"core-r-frei" + (l.nr === jetzt ? " jetzt" : "")} disabled={!d.darf.reservieren || !r.reservierbar || tag < heuteISO()}
              onClick={() => setRes({ raum: r, von: l.nr, bis: l.nr, zweck: "" })} aria-label={`${r.name}, ${l.nr}. Lektion reservieren`}><span>frei</span></button>;
          })}
        </div>)}
        {!liste.length && <p className="leer">Keine Räume für diese Auswahl.</p>}
      </div>
      <Dialog offen={!!res} titel={res ? `${res.raum.name} reservieren` : ""} onZu={() => setRes(null)}
        fuss={<><button className="knopf" onClick={() => setRes(null)}>Abbrechen</button><button className="knopf haupt-knopf" onClick={async () => {
          try { await api(`/api/core/raeume/${res.raum.id}/reservationen`, { methode: "POST", daten: { datum: tag, von: res.von, bis: res.bis, zweck: res.zweck } }); zeige(`${res.raum.name} reserviert`); setRes(null); z.neu(); }
          catch (x) { zeige(x.message, true); }
        }}>Reservieren</button></>}>
        {res && <div className="stapel" style={{ gap: 14 }}>
          <p className="leise" style={{ margin: 0 }}>{tagCH(tag)}</p>
          <div className="reihe">
            <label className="feld" style={{ flex: 1 }}>Von<select value={res.von} onChange={(e) => setRes({ ...res, von: +e.target.value, bis: Math.max(res.bis, +e.target.value) })}>{d.lektionen.map((l) => <option key={l.nr} value={l.nr}>{l.nr}. Lektion ({l.von})</option>)}</select></label>
            <label className="feld" style={{ flex: 1 }}>Bis<select value={res.bis} onChange={(e) => setRes({ ...res, bis: +e.target.value })}>{d.lektionen.filter((l) => l.nr >= res.von).map((l) => <option key={l.nr} value={l.nr}>{l.nr}. Lektion (bis {l.bis})</option>)}</select></label>
          </div>
          <label className="feld">Wofür?<input autoFocus value={res.zweck} maxLength={120} onChange={(e) => setRes({ ...res, zweck: e.target.value })} placeholder="z. B. Nachprüfung, Elterngespräch, Projektarbeit" /></label>
        </div>}
      </Dialog>
      <RaumDialog raum={bearb} arten={d.arten} onZu={() => setBearb(null)} onFertig={() => { setBearb(null); z.neu(); }} />
    </>;
  }}</Laden>;
}

function RaumDialog({ raum, arten, onZu, onFertig }) {
  const zeige = useMeldung();
  const [f, setF] = useState(null);
  const r = f && f.__von === raum ? f : raum ? { ...raum, __von: raum } : null;
  const set = (k, v) => setF({ ...r, [k]: v });
  const speichern = async () => {
    const daten = { name: r.name, gebaeude: r.gebaeude, art: r.art, plaetze: r.plaetze, ausstattung: r.ausstattung, reservierbar: r.reservierbar !== false, aktiv: r.aktiv !== false };
    try { await api(r.id ? `/api/core/raeume/${r.id}` : "/api/core/raeume", { methode: r.id ? "PATCH" : "POST", daten }); zeige(`${r.name} gespeichert`); setF(null); onFertig(); } catch (x) { zeige(x.message, true); }
  };
  const loeschen = async () => { try { await api(`/api/core/raeume/${r.id}`, { methode: "DELETE" }); zeige(`${r.name} gelöscht`); setF(null); onFertig(); } catch (x) { zeige(x.message, true); } };
  return <Dialog offen={!!raum} titel={r?.id ? `Raum ${raum.name}` : "Raum erfassen"} onZu={() => { setF(null); onZu(); }}
    fuss={<>{r?.id && <button className="knopf gefahr leise-knopf" onClick={loeschen}>Löschen</button>}<span style={{ flex: 1 }} /><button className="knopf" onClick={() => { setF(null); onZu(); }}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></>}>
    {r && <div className="stapel" style={{ gap: 14 }}>
      <div className="reihe">
        <label className="feld" style={{ flex: 1 }}>Name<input value={r.name} maxLength={30} onChange={(e) => set("name", e.target.value)} placeholder="z. B. A12" /></label>
        <label className="feld" style={{ flex: 1 }}>Art<select value={r.art} onChange={(e) => set("art", e.target.value)}>{arten.map((a) => <option key={a} value={a}>{RAUM_ART[a]}</option>)}</select></label>
      </div>
      <div className="reihe">
        <label className="feld" style={{ flex: 2 }}>Gebäude<input value={r.gebaeude || ""} maxLength={40} onChange={(e) => set("gebaeude", e.target.value)} /></label>
        <label className="feld" style={{ flex: 1 }}>Plätze<input type="number" min="0" max="2000" value={r.plaetze ?? ""} onChange={(e) => set("plaetze", e.target.value)} /></label>
      </div>
      <label className="feld">Ausstattung<input value={r.ausstattung || ""} maxLength={300} onChange={(e) => set("ausstattung", e.target.value)} placeholder="z. B. Beamer, Abzug, 24 Rechner" /></label>
      <label className="core-schalter"><input type="checkbox" checked={r.reservierbar !== false} onChange={(e) => set("reservierbar", e.target.checked)} />Das Personal kann den Raum reservieren</label>
      {r.id && <label className="core-schalter"><input type="checkbox" checked={r.aktiv !== false} onChange={(e) => set("aktiv", e.target.checked)} />Aktiv (inaktive Räume erscheinen nicht mehr)</label>}
    </div>}
  </Dialog>;
}

/* ---------- Personal ---------- */
const FARBEN = ["#2C3FC4", "#0F8578", "#B4651A", "#6A3FB5", "#C23A76", "#1C86CF", "#2F7A55", "#B83B26"];
const farbeVon = (s) => FARBEN[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % FARBEN.length];
const ROLLE = { admin: "Administration", schulleitung: "Schulleitung", lehrperson: "Lehrperson" };

function Personal() {
  const z = useLaden("/api/core/personal");
  const [s, setS] = useState("");
  const [rolle, setRolle] = useState("");
  const [offen, setOffen] = useState(null);
  return <Laden zustand={z}>{(d) => {
    const q = s.trim().toLowerCase();
    const liste = d.personal.filter((p) => (!rolle || p.rollen.includes(rolle)) && (!q || [p.vorname, p.nachname, p.kuerzel, p.funktion, ...p.faecher].join(" ").toLowerCase().includes(q)));
    return <>
      <div className="core-leiste">
        <label className="core-suche"><Symbol.suche /><input value={s} onChange={(e) => setS(e.target.value)} placeholder="Name, Kürzel, Fach oder Funktion" aria-label="Personal durchsuchen" /></label>
        <div className="core-segment">{[["", "Alle"], ["lehrperson", "Lehrpersonen"], ["schulleitung", "Schulleitung"], ["admin", "Administration"]].map(([k, t]) => <button key={k} aria-selected={rolle === k} onClick={() => setRolle(k)}>{t}</button>)}</div>
        <span className="leise core-summe">{liste.length} von {d.personal.length}</span>
      </div>
      <div className="core-personen">
        {liste.map((p) => <button key={p.id} className="core-person" onClick={() => setOffen(p.id)}>
          <span className="core-ava" style={{ background: farbeVon(p.kuerzel || p.nachname) }}>{p.kuerzel || initialen(p)}</span>
          <span className="core-p-text">
            <b>{p.vorname} {p.nachname}</b>
            <span>{p.funktion || p.rollen.map((r) => ROLLE[r]).join(", ")}</span>
            <span className="chips">{p.faecher.map((f) => <span key={f} className="chip">{f}</span>)}{p.klp.map((k) => <span key={k} className="chip gelb">KLP {k}</span>)}</span>
          </span>
          <span className="core-p-zahl">{p.lektionen ? <><b>{p.lektionen}</b><small>Lekt./Woche</small></> : null}{p.pensum != null && <small>{p.pensum} %</small>}</span>
        </button>)}
      </div>
      <PersonDialog id={offen} onZu={() => setOffen(null)} onGeaendert={z.neu} />
    </>;
  }}</Laden>;
}

function PersonDialog({ id, onZu, onGeaendert }) {
  const z = useLaden(id ? `/api/core/personal/${id}` : null, [id]);
  const zeige = useMeldung();
  const [f, setF] = useState(null);
  const p = z.daten && z.daten.id === id ? z.daten : null;
  const w = f && f.id === id ? f : p ? { id, funktion: p.funktion, pensum: p.pensum ?? "", telefon: p.telefon, buero: p.buero, eintritt: p.eintritt || "" } : null;
  const speichern = async () => { try { await api(`/api/core/personal/${id}`, { methode: "PATCH", daten: w }); zeige("Gespeichert"); setF(null); z.neu(); onGeaendert(); } catch (x) { zeige(x.message, true); } };
  return <Dialog offen={!!id} titel={p ? `${p.vorname} ${p.nachname}` : "Wird geladen …"} onZu={() => { setF(null); onZu(); }}
    fuss={p?.darf.verwalten ? <><button className="knopf" onClick={() => { setF(null); onZu(); }}>Abbrechen</button><button className="knopf haupt-knopf" onClick={speichern}>Speichern</button></> : <button className="knopf" onClick={onZu}>Schliessen</button>}>
    {p && <div className="stapel" style={{ gap: 18 }}>
      <dl className="core-dl">
        <dt>Kürzel</dt><dd>{p.kuerzel || "–"}</dd>
        <dt>Rolle</dt><dd>{p.rollen.map((r) => ROLLE[r]).join(", ")}</dd>
        {p.email && <><dt>E-Mail</dt><dd><a href={`mailto:${p.email}`}>{p.email}</a></dd></>}
        {!p.darf.verwalten && p.funktion && <><dt>Funktion</dt><dd>{p.funktion}</dd></>}
        {!p.darf.verwalten && p.telefon && <><dt>Telefon</dt><dd>{p.telefon}</dd></>}
        {!p.darf.verwalten && p.buero && <><dt>Büro</dt><dd>{p.buero}</dd></>}
        {p.faecher.length > 0 && <><dt>Fächer</dt><dd>{p.faecher.join(", ")}</dd></>}
        {p.klp.length > 0 && <><dt>Klassenlehrperson</dt><dd>{p.klp.join(", ")}</dd></>}
      </dl>
      {p.stundenplan.length > 0 && <MiniPlan eintraege={p.stundenplan} lektionen={p.lektionenZeiten} />}
      {p.darf.verwalten && w && <div className="stapel" style={{ gap: 12 }}>
        <label className="feld">Funktion<input value={w.funktion} maxLength={80} onChange={(e) => setF({ ...w, funktion: e.target.value })} placeholder="z. B. Lehrperson, Prorektor, Sekretariat" /></label>
        <div className="reihe">
          <label className="feld" style={{ flex: 1 }}>Pensum in %<input type="number" min="0" max="100" value={w.pensum} onChange={(e) => setF({ ...w, pensum: e.target.value })} /></label>
          <label className="feld" style={{ flex: 1 }}>Eintritt<input type="date" value={w.eintritt} onChange={(e) => setF({ ...w, eintritt: e.target.value })} /></label>
        </div>
        <div className="reihe">
          <label className="feld" style={{ flex: 1 }}>Telefon<input value={w.telefon} maxLength={30} onChange={(e) => setF({ ...w, telefon: e.target.value })} /></label>
          <label className="feld" style={{ flex: 1 }}>Büro<input value={w.buero} maxLength={40} onChange={(e) => setF({ ...w, buero: e.target.value })} /></label>
        </div>
      </div>}
    </div>}
  </Dialog>;
}

function MiniPlan({ eintraege, lektionen }) {
  const maxL = Math.max(...eintraege.map((e) => e.lektion));
  return <div className="core-mini" style={{ gridTemplateColumns: `28px repeat(5, 1fr)` }}>
    <span />{[1, 2, 3, 4, 5].map((t) => <span key={t} className="core-mini-tag">{TAGE_KURZ[t]}</span>)}
    {lektionen.filter((l) => l.nr <= maxL).map((l) => <div key={l.nr} style={{ display: "contents" }}>
      <span className="core-mini-nr">{l.nr}</span>
      {[1, 2, 3, 4, 5].map((t) => { const e = eintraege.find((x) => x.wochentag === t && x.lektion === l.nr);
        return <span key={t} className={"core-mini-zelle" + (e ? " belegt" : "")} style={e ? { "--f": e.farbe } : undefined} title={e ? `${e.fach} ${e.klasse} · ${e.raum}` : undefined}>{e ? `${e.kuerzel} ${e.klasse}` : ""}</span>; })}
    </div>)}
  </div>;
}

/* ---------- Absenzen ---------- */
function Absenzen({ kurz }) {
  const [tag, setTag] = useState(heuteISO());
  const z = useLaden(`/api/core/absenzen?datum=${tag}`);
  return <Laden zustand={z}>{(d) => <>
    <div className="core-leiste">
      <div className="core-tagwahl">
        <button className="knopf leise-knopf klein-knopf" onClick={() => setTag(plusTag(tag, -1))} aria-label="Vorheriger Tag">‹</button>
        <input type="date" value={tag} onChange={(e) => e.target.value && setTag(e.target.value)} aria-label="Datum" />
        <button className="knopf leise-knopf klein-knopf" onClick={() => setTag(plusTag(tag, 1))} aria-label="Nächster Tag">›</button>
      </div>
      <span style={{ flex: 1 }} />
      <Link className="knopf klein-knopf" to={`/s/${kurz}/absenzen`}>Absenzen erfassen und entscheiden</Link>
    </div>
    <div className="core-tabelle-huelle"><table className="core-tabelle">
      <thead><tr><th>Klasse</th><th>KLP</th><th>Fehlen</th><th>Verspätet</th><th>Diese Woche</th><th>Offen</th><th>Unentschuldigt</th><th>Entschuldigungen</th></tr></thead>
      <tbody>{d.klassen.map((k) => <tr key={k.id}>
        <th>{k.name}<small>{k.schueler} SuS</small></th><td>{k.klp}</td>
        <td><Balken wert={k.heute} max={k.schueler} /></td><td>{k.verspaetet || "–"}</td><td>{k.woche || "–"}</td>
        <td>{k.offen ? <span className="chip gelb">{k.offen}</span> : "–"}</td><td>{k.unentschuldigt ? <span className="chip rot">{k.unentschuldigt}</span> : "–"}</td>
        <td>{k.entschuldigungen ? <span className="chip gruen">{k.entschuldigungen} zu prüfen</span> : "–"}</td>
      </tr>)}</tbody>
    </table></div>
    <section className="core-karte" style={{ marginTop: 18 }}>
      <h2>Wer fehlt am {tagCH(tag)}?</h2>
      {d.fehlen.length ? <ul className="core-liste">{d.fehlen.map((p) => <li key={p.id}><span className="core-nr">{p.klasse}</span><b>{p.vorname} {p.nachname}</b>
        <span className="leise">{p.lektionen?.length ? `Lektionen ${p.lektionen.join(", ")}` : "ganzer Tag"}</span>{p.entschuldigt && <span className="chip gruen">entschuldigt</span>}</li>)}</ul>
        : <p className="leise">Niemand als abwesend erfasst.</p>}
    </section>
  </>}</Laden>;
}
const Balken = ({ wert, max }) => <span className="core-balken"><span className="spur"><i style={{ width: `${max ? Math.min(100, (wert / max) * 100) : 0}%` }} /></span><b>{wert || "–"}</b></span>;

/* ---------- Verwaltung ---------- */
function Verwaltung({ zustand, kurz }) {
  return <Laden zustand={zustand}>{(d) => {
    const s = `/s/${kurz}`;
    const kacheln = [
      ["klassen", "Klassen", "Klassen, Schülerinnen und Schüler, Klassenlehrpersonen", true],
      ["unterricht", "Unterricht", "Wer welches Fach in welcher Klasse erteilt", true],
      ["kalender", "Kalender", "Termine, Prüfungsplan, Ferien und Lektionszeiten", true],
      ["personen", "Personen", "Konten, Rollen und Zugänge", d.darf.verwalten],
      ["faecher", "Fächer", "Fächer, Kürzel und Farben", d.darf.verwalten],
      ["schuljahre", "Schuljahre", "Schuljahre und Semester", d.darf.verwalten],
      ["import", "Import", "Daten aus der Schulverwaltung übernehmen", d.darf.verwalten],
      ["zeugnisse", "Zeugnisse", "Zeugnisnoten und Promotion", d.darf.zeugnisse],
      ["protokoll", "Protokoll", "Wer hat wann was geändert", d.darf.protokoll],
    ].filter((k) => k[3]);
    return <div className="core-kacheln">
      {kacheln.map(([id, t, txt]) => <Link key={id} to={`${s}/${id}`} className="core-kachel">
        <AppLogo id={id} farbe={(APPS[id] || APPS.core).farbe} groesse={46} rund={13} />
        <span><b>{t}</b><small>{txt}</small></span>
      </Link>)}
      {!d.darf.verwalten && <p className="leise core-tipp">Personen, Fächer, Schuljahre und den Import verwaltet die Administration.</p>}
      {d.darf.zeugnisse && <div style={{ gridColumn: "1 / -1" }}><Export /></div>}
      {d.darf.einstellungen && <div style={{ gridColumn: "1 / -1" }}><Anmeldung /></div>}
      {d.darf.einstellungen && <div style={{ gridColumn: "1 / -1" }}><Lernumgebung /></div>}
      {d.darf.einstellungen && <div style={{ gridColumn: "1 / -1" }}><Datenschutz /></div>}
    </div>;
  }}</Laden>;
}
