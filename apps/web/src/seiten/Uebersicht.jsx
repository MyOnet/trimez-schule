import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useIch } from "../App.jsx";
import { useLaden, Laden, Note, Verteilung, Symbol } from "../ui.jsx";
import { LernumgebungNoetig, onyxApp } from "./pruefung/Pruefungsmodus.jsx";
import { EinrichtungHinweis, Uebungsklasse } from "./Uebungsklasse.jsx";
import { t as tr, locale } from "../sprache/index.js";

const datumLang = () => new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });

export default function Uebersicht() {
  const ich = useIch(); const { kurz } = useParams();
  const z = useLaden("/api/uebersicht");
  const h = new Date().getHours();
  const gruss = h < 11 ? tr("Guten Morgen") : h < 18 ? tr("Guten Tag") : tr("Guten Abend");
  const schueler = ich.rollen.includes("schueler") && ich.rollen.length === 1;
  return (
    <Laden zustand={z}>{(d) => {
      const lehrt = d.meinUnterricht.filter((u) => u.lehrt);
      const entwuerfe = lehrt.reduce((a, u) => a + (u.entwuerfe || 0), 0);
      return (
        <div>
          <div className="kopf"><div><p className="pfad" style={{ textTransform: "none" }}>{datumLang()}{d.schuljahr ? ", " + tr("Schuljahr {jahr}", { jahr: d.schuljahr.bezeichnung }) : ""}</p><h1>{gruss}, {ich.person.vorname}.</h1></div></div>

          {!d.schuljahr && ich.rechte["schuljahr.verwalten"] && <div className="hinweis" style={{ marginBottom: 24 }}>{tr("Legen Sie zuerst ein Schuljahr an und markieren Sie es als aktiv.")} <Link to={`/s/${kurz}/schuljahre`}>{tr("Zu den Schuljahren")}</Link></div>}
          {ich.rechte["schule.einstellungen"] && <EinrichtungHinweis kurz={kurz} />}
          {lehrt.length > 0 && <SperreJetzt />}
          {schueler && <MeineLektionen kurz={kurz} />}
          {schueler && <MeinePruefungen kurz={kurz} />}
          {d.materialNeu > 0 && <div className="hinweis" style={{ marginBottom: 24 }}><span><b>{d.materialNeu === 1 ? tr("Neues Material") : tr("{n} neue Materialien", { n: d.materialNeu })}</b> {tr("von Ihren Lehrpersonen.")} <Link to={`/s/${kurz}/material`}>{tr("Zum Material")}</Link></span></div>}
          {entwuerfe > 0 && <div className="hinweis" style={{ marginBottom: 24 }}><span><b>{entwuerfe === 1 ? "Eine Bewertung ist" : `${entwuerfe} Bewertungen sind`} {tr("noch nicht freigegeben.")}</b> {tr("Die Schülerinnen und Schüler sehen diese Noten erst nach der Freigabe.")}</span></div>}

          {lehrt.length > 0 && <section className="abschnitt" aria-labelledby="h-mein">
            <div className="abschnitt-kopf"><h2 id="h-mein">{tr("Mein Unterricht")}</h2><p>{tr("Schnitt der Klasse im laufenden Semester")}</p></div>
            <div className="regal">
              {lehrt.map((u) => (
                <div key={u.id} className="heft">
                  <Link to={`/s/${kurz}/notizbuch/${u.id}`} className="ukarte" style={{ "--farbe": u.farbe }} title={`Kursnotizbuch ${u.fach} ${u.klasse}`}>
                    <div className="etikett-heft">
                      <div className="oben">
                        <div><div className="klasse">{u.klasse}{u.gruppe ? <span style={{ fontSize: ".9rem", color: "#6C7690" }}> {u.gruppe}</span> : null}</div><div className="fach">{u.fach}</div></div>
                        <Note wert={u.klassenschnitt} gross titel={tr("Schnitt der Klasse")} />
                      </div>
                      <Verteilung v={u.verteilung} />
                    </div>
                    <div className="unten"><span>{u.schueler} {tr("Lernende")}</span><span>{u.bewertungen ? `${u.bewertungen} Bewertungen` : "noch keine Noten"}{u.entwuerfe ? `, ${u.entwuerfe} Entwurf` : ""}</span></div>
                  </Link>
                  <div className="heft-links">
                    <Link to={`/s/${kurz}/notizbuch/${u.id}`}>{tr("Notizbuch")}</Link>
                    <Link to={`/s/${kurz}/unterricht/${u.id}/noten`}>{tr("Noten")}</Link>
                    <Link to={`/s/${kurz}/unterricht/${u.id}/material`}>{tr("Material")}</Link>
                    <Link to={`/s/${kurz}/unterricht/${u.id}/lektion`}>{tr("Lektion")}</Link>
                  </div>
                </div>))}
            </div>
          </section>}

          {ich.rollen.includes("lehrperson") && <Uebungsklasse kurz={kurz} />}

          {schueler && <section className="abschnitt">
            <div className="abschnitt-kopf"><h2>{tr("Meine Fächer")}</h2><p>{tr("Ein Klick öffnet das Kursnotizbuch")}</p></div>
            <div className="regal">{d.meinUnterricht.map((u) => <div key={u.id} className="heft">
              <Link to={`/s/${kurz}/notizbuch/${u.id}`} className="ukarte" style={{ "--farbe": u.farbe }}>
                <div className="etikett-heft"><div className="klasse">{u.fach}</div><div className="fach">{tr("Klasse")} {u.klasse}</div></div>
                <div className="unten"><span>{tr("Kursnotizbuch")}</span></div>
              </Link>
              <div className="heft-links"><Link to={`/s/${kurz}/material`}>{tr("Material")}</Link><Link to={`/s/${kurz}/meine-noten`}>{tr("Noten")}</Link></div>
            </div>)}</div>
          </section>}

          {d.zahlen && <section className="abschnitt" aria-labelledby="h-zahlen">
            <div className="abschnitt-kopf"><h2 id="h-zahlen">{tr("Schule")}</h2></div>
            <div className="kennzahlen">
              {[["klassen", "Klassen", "klassen"], ["schueler", "Schülerinnen und Schüler", "personen"], ["lehrpersonen", "Lehrpersonen", "personen"], ["unterricht", "Fächer in Klassen", "unterricht"]].map(([k, t, l]) =>
                <Link key={k} to={`/s/${kurz}/${l}`} className="kennzahl"><b>{d.zahlen[k]}</b><span>{t}</span></Link>)}
            </div>
            {d.zahlen.ohne_lp > 0 && <div className="hinweis">{d.zahlen.ohne_lp === 1 ? "Einem Fach" : `${d.zahlen.ohne_lp} Fächern`} {tr("in Klassen ist noch keine Lehrperson zugeteilt.")} <Link to={`/s/${kurz}/unterricht`}>{tr("Jetzt zuteilen")}</Link></div>}
          </section>}

          {!lehrt.length && !schueler && !d.zahlen && <div className="leer"><b>{tr("Noch kein Unterricht")}</b><span>{tr("Sobald Ihnen die Administration Fächer zuteilt, erscheinen sie hier.")}</span></div>}
        </div>
      );
    }}</Laden>
  );
}

// Laufende Prüfung: Code eingeben. Zurückgegebene Prüfungen: Ergebnis ansehen.
// Laufende Lektion: direkt hinein
// Lehrperson: Sperre nach Stundenplan. Wer ist in der laufenden Lektion gesperrt, wer nicht, wer hat RESCOOL nicht offen?
function SperreJetzt() {
  const [d, setD] = useState(null);
  useEffect(() => {
    let aus = false;
    const laden = () => api("/api/stundenplan-sperre/jetzt").then((x) => { if (!aus) setD(x); }).catch(() => {});
    laden(); const t = setInterval(laden, 10000);
    return () => { aus = true; clearInterval(t); };
  }, []);
  if (!d || !d.lektionen.length) return null;
  const TEXT = { gesperrt: "gesperrt", nicht_gesperrt: "nicht gesperrt", keine_verbindung: "RESCOOL nicht offen" };
  return d.lektionen.map((l) => {
    const zahl = (st) => l.schueler.filter((x) => x.stand === st).length;
    const auffaellig = l.schueler.filter((x) => x.stand !== "gesperrt");
    return <section key={l.unterricht_id} className="sperre-jetzt" aria-label={`Sperre ${l.fach} ${l.klasse}`}>
      <div className="sperre-jetzt-kopf"><b>{l.fach} {l.klasse}, {l.lektion}{tr(". Lektion")}</b><span className="leise">{tr("gesperrt bis")} {l.bis}</span>
        <span className="chip gruen">{zahl("gesperrt")} {tr("gesperrt")}</span>
        {zahl("nicht_gesperrt") > 0 && <span className="chip gelb">{zahl("nicht_gesperrt")} {tr("nicht gesperrt")}</span>}
        {zahl("keine_verbindung") > 0 && <span className="chip rot">{zahl("keine_verbindung")} {tr("ohne RESCOOL")}</span>}</div>
      {auffaellig.length > 0 && <ul className="sperre-jetzt-liste">{auffaellig.map((x) => <li key={x.id} className={"st-" + x.stand}>
        {x.vorname} {x.nachname}<span>{TEXT[x.stand]}{x.stand === "keine_verbindung" && x.zuletzt ? `, zuletzt ${new Date(x.zuletzt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
      </li>)}</ul>}
    </section>;
  });
}

function MeineLektionen({ kurz }) {
  const z = useLaden("/api/meine-lektionen");
  if (!z.daten || !z.daten.laufend.length) return null;
  return z.daten.laufend.map((l) => (
    <div key={l.id} className="pruefung-jetzt lektion-jetzt">
      <div><span>{tr("Lektion läuft")}</span><b>{l.fach} {tr("bei")} {l.lp_vorname} {l.lp_nachname}</b>{l.lernumgebung && <small>{tr("Mit der Lernumgebung")}</small>}</div>
      <Link className="knopf haupt-knopf" to={`/s/${kurz}/lektion/${l.id}`}>{tr("Zur Lektion")}</Link>
    </div>));
}

function MeinePruefungen({ kurz }) {
  const z = useLaden("/api/meine-pruefungen"); const nav = useNavigate();
  const [code, setCode] = useState(""); const [fehler, setFehler] = useState(""); const [laeuft, setLaeuft] = useState(false);
  const [sperre, setSperre] = useState(null); // in der RESCOOL-App: in den Prüfungsmodus wechseln
  if (!z.daten) return null;
  if (sperre) return <LernumgebungNoetig text={sperre} kurz={kurz} />;
  const { laufend, zurueck } = z.daten;
  const beitreten = async (e) => {
    e.preventDefault(); setFehler(""); setLaeuft(true);
    try { const r = await api("/api/pruefungen/beitreten", { methode: "POST", daten: { code } }); nav(`/s/${kurz}/pruefung/${r.versuch_id}`); }
    catch (x) {
      if (x.feld === "lernumgebung" && onyxApp()) { setSperre(x.message); setLaeuft(false); return; }
      setFehler(x.feld === "lernumgebung" ? <>{x.message} <Link to={`/s/${kurz}/lernumgebung`} style={{ color: "inherit" }}>{tr("So geht es")}</Link></> : x.message); setLaeuft(false); }
  };
  return <>
    {laufend.map((p) => p.versuch_id && p.versuch_status === "laeuft"
      ? <div key={p.id} className="pruefung-jetzt"><div><span>{tr("Prüfung läuft")}</span><b>{p.fach}: {p.titel}</b></div><Link className="knopf haupt-knopf" to={`/s/${kurz}/pruefung/${p.versuch_id}`}>{tr("Weiterschreiben")}</Link></div>
      : p.versuch_status === "abgegeben" ? null
      : <form key={p.id} className="pruefung-jetzt" onSubmit={beitreten}>
          <div><span>{tr("Prüfung läuft")}</span><b>{p.fach}: {p.titel}</b></div>
          <label className="code-feld"><span>{tr("Code von der Tafel")}</span><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder={tr("ABC123")} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={!!fehler} /></label>
          <button className="knopf haupt-knopf" disabled={code.length !== 6 || laeuft}>{tr("Beginnen")}</button>
          {fehler && <p className="feld-fehler" role="alert" style={{ gridColumn: "1 / -1" }}>{fehler}</p>}
        </form>)}
    {zurueck.length > 0 && <section className="abschnitt" style={{ marginBottom: 28 }}><div className="abschnitt-kopf"><h2>{tr("Korrigierte Prüfungen")}</h2></div>
      <div className="mliste">{zurueck.slice(0, 5).map((p) => <Link key={p.id} to={`/s/${kurz}/ergebnis/${p.versuch_id}`} className="pzeile" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
        <div><div className="titel"><span className="punkt" style={{ background: p.farbe }} />{p.titel}</div><div className="meta"><span>{p.fach}</span><span>{tr("zurückgegeben")} {new Date(p.zurueckgegeben_am).toLocaleDateString(locale())}</span></div></div><span className="leise klein">{tr("Ansehen")}</span></Link>)}</div></section>}
  </>;
}
