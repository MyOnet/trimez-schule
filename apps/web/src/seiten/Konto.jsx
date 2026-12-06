import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useIch } from "../App.jsx";
import { useMeldung } from "../ui.jsx";
import { TEXTE } from "@schule/shared";
import PushEinstellungen from "./PushEinstellungen.jsx";
import { t, SPRACHEN } from "../sprache/index.js";

export default function Konto() {
  const ich = useIch(); const { kurz } = useParams(); const meld = useMeldung();
  const [f, setF] = useState({ alt: "", neu: "", neu2: "" }); const [fehler, setFehler] = useState("");
  const pw = async (e) => {
    e.preventDefault(); setFehler("");
    if (f.neu !== f.neu2) return setFehler(t("Die beiden neuen Passwörter sind nicht gleich."));
    try { await api("/api/konto/passwort", { methode: "POST", daten: { alt: f.alt, neu: f.neu } }); setF({ alt: "", neu: "", neu2: "" }); meld(t("Passwort geändert. Andere Geräte wurden abgemeldet.")); } catch (x) { setFehler(x.message); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const wie = { lokal: t("eigenes Konto (Passwort)"), ms: "Microsoft 365", eduid: "edu-ID", edulog: "Edulog" }[ich.via];
  return (
    <div className="stapel" style={{ maxWidth: 640, gap: 20 }}>
      <div className="kopf"><div><h1>{t("Mein Konto")}</h1><p>{ich.person.vorname} {ich.person.nachname}, {ich.rollen.map((r) => t(TEXTE.rollen[r])).join(", ")}</p></div></div>
      <section className="karte stapel"><h2>{t("Anmeldung")}</h2><p>{t("Sie sind angemeldet über:")} <b>{wie}</b>.</p>
        {ich.zweiterFaktor.lokalesKonto && <p>{t("Zwei-Faktor-Anmeldung:")} {ich.zweiterFaktor.aktiv ? <span className="chip gruen">{t("eingerichtet")}</span> : <><span className="chip gelb">{t("nicht eingerichtet")}</span> <Link to={`/s/${kurz}/zweiter-faktor`}>{t("Jetzt einrichten")}</Link></>}</p>}
      </section>
      {ich.zweiterFaktor.lokalesKonto && <form className="karte formular" onSubmit={pw}>
        <h2>{t("Passwort ändern")}</h2>
        {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
        <label className="feld">{t("Bisheriges Passwort")}<input type="password" autoComplete="current-password" value={f.alt} onChange={set("alt")} required /></label>
        <label className="feld">{t("Neues Passwort")}<small>{t("Mindestens 12 Zeichen. Ein Satz ist gut zu merken und sicher.")}</small><input type="password" autoComplete="new-password" value={f.neu} onChange={set("neu")} required minLength={12} /></label>
        <label className="feld">{t("Neues Passwort wiederholen")}<input type="password" autoComplete="new-password" value={f.neu2} onChange={set("neu2")} required minLength={12} /></label>
        <div><button className="knopf haupt-knopf">{t("Passwort ändern")}</button></div>
      </form>}
      <section className="karte stapel"><h2>{t("Sprache")}</h2>
        <label className="feld">{t("Sprache der Oberfläche")}
          <select value={ich.person.sprache || ""} onChange={async (e) => { await api("/api/konto/sprache", { methode: "PATCH", daten: { sprache: e.target.value || null } }); window.top.location.reload(); }}>
            <option value="">{t("Wie die Schule")} ({SPRACHEN[ich.schule.sprache || "de"]})</option>
            {Object.entries(SPRACHEN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select></label>
        {ich.rechte["schule.einstellungen"] && <label className="feld">{t("Standardsprache der Schule")}
          <select value={ich.schule.sprache || "de"} onChange={async (e) => { await api("/api/schule/sprache", { methode: "PATCH", daten: { sprache: e.target.value } }); window.top.location.reload(); }}>
            {Object.entries(SPRACHEN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select></label>}
      </section>
      <PushEinstellungen />
      <section className="karte stapel"><h2>{t("Meine Daten")}</h2>
        <p>{t("Alles, was RESCOOL über Sie gespeichert hat, als Datei (JSON). Passwörter und Schlüssel sind nicht dabei. Fragen zum Datenschutz beantwortet die Schulleitung.")}</p>
        <div><a className="knopf" href="/api/konto/meine-daten" download>{t("Meine Daten herunterladen")}</a></div>
      </section>
    </div>
  );
}
