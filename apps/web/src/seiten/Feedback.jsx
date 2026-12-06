// Unterrichtsfeedback: Schüler/innen beantworten offene Umfragen; Lehrpersonen erstellen sie und sehen die Ergebnisse.
import { useState } from "react";
import { api } from "../api.js";
import { useLaden, Laden, Dialog, useMeldung, kursName, useKurse } from "../ui.jsx";
import { useIch } from "../App.jsx";
import { t, locale } from "../sprache/index.js";
import "./mitwirkung.css";

const SKALA = () => [t("trifft nicht zu"), t("trifft eher nicht zu"), t("trifft eher zu"), t("trifft zu")];

export default function Feedback() {
  const ich = useIch();
  const schueler = ich.rollen.includes("schueler");
  return <div className="seite schmal">
    <div className="kopf"><div><h1>{t("Rückmeldung zum Unterricht")}</h1>
      <p className="leise">{schueler ? t("Anonym: Ihre Lehrperson sieht nur, wie alle zusammen geantwortet haben, und erst ab fünf Antworten.") : t("Kurze, anonyme Umfrage in Ihrem Unterricht. Die Ergebnisse sehen nur Sie, und erst ab fünf Antworten.")}</p></div></div>
    {schueler ? <Beantworten /> : <Lehrperson />}
  </div>;
}

function Beantworten() {
  const z = useLaden("/api/meine-umfragen");
  return <Laden zustand={z}>{(l) => {
    const offen = l.filter((u) => !u.beantwortet);
    return offen.length ? <div className="stapel">{offen.map((u) => <Umfrage key={u.id} u={u} fertig={z.neu} />)}</div>
      : <div className="leer"><b>{t("Keine offenen Umfragen.")}</b><span>{l.length ? t("Danke für Ihre Antworten.") : t("Wenn eine Lehrperson eine Umfrage startet, erscheint sie hier.")}</span></div>;
  }}</Laden>;
}

function Umfrage({ u, fertig }) {
  const [a, setA] = useState({}); const [busy, setBusy] = useState(false); const meld = useMeldung();
  const senden = async () => {
    setBusy(true);
    try { await api(`/api/umfragen/${u.id}/antworten`, { methode: "POST", daten: { antworten: a } }); meld(t("Danke, Ihre Antworten sind gespeichert.")); fertig(); }
    catch (x) { meld(x.message, true); }
    setBusy(false);
  };
  return <section className="karte stapel umfrage">
    <div><h2>{u.fach}</h2><p className="leise klein">{t("Offen bis {datum}", { datum: new Date(u.offen_bis + "T12:00:00").toLocaleDateString(locale()) })}</p></div>
    {u.fragen.map((f) => <fieldset key={f.id} className="umfrage-frage">
      <legend>{t(f.text)}</legend>
      {f.art === "skala" ? <div className="skala" role="radiogroup">{SKALA().map((s, i) => <label key={i} className={a[f.id] === i + 1 ? "an" : ""}>
        <input type="radio" name={u.id + f.id} checked={a[f.id] === i + 1} onChange={() => setA({ ...a, [f.id]: i + 1 })} />{s}</label>)}</div>
        : <textarea rows={3} maxLength={1000} value={a[f.id] || ""} onChange={(e) => setA({ ...a, [f.id]: e.target.value })} />}
    </fieldset>)}
    <button className="knopf haupt-knopf" style={{ justifySelf: "start" }} disabled={busy || !Object.keys(a).length} onClick={senden}>{t("Antworten senden")}</button>
  </section>;
}

function Lehrperson() {
  const kurse = useKurse();
  const [uid, setUid] = useState("");
  const liste = (kurse.daten || []);
  const u = uid || (liste[0] && liste[0].id) || "";
  return <Laden zustand={kurse}>{() => !liste.length ? <div className="leer"><b>{t("Kein Unterricht.")}</b></div> : <div className="stapel">
    <label className="feld" style={{ maxWidth: 360 }}>{t("Unterricht")}<select value={u} onChange={(e) => setUid(e.target.value)}>{liste.map((k) => <option key={k.id} value={k.id}>{kursName(k)}</option>)}</select></label>
    {u && <Umfragen uid={u} />}
  </div>}</Laden>;
}

function Umfragen({ uid }) {
  const z = useLaden(`/api/unterricht/${uid}/umfragen`, [uid]);
  const meld = useMeldung();
  const [neu, setNeu] = useState(null); const [ergebnis, setErgebnis] = useState(null);
  const erstellen = async () => {
    try { await api(`/api/unterricht/${uid}/umfragen`, { methode: "POST", daten: neu }); setNeu(null); z.neu(); meld(t("Umfrage gestartet. Die Klasse bekommt eine Mitteilung.")); } catch (x) { meld(x.message, true); }
  };
  return <Laden zustand={z}>{(d) => <>
    <div className="reihe"><button className="knopf haupt-knopf" onClick={() => setNeu({ titel: "", offen_bis: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), fragen: d.standard.map((f) => ({ ...f })) })}>{t("Neue Umfrage")}</button></div>
    {d.umfragen.length ? <ul className="liste-einfach">{d.umfragen.map((u) => <li key={u.id}>
      <div><b>{u.titel}</b><span className="leise klein">{t("{n} von {total} haben geantwortet", { n: u.antworten, total: d.schueler })} · {t("offen bis {datum}", { datum: new Date(u.offen_bis + "T12:00:00").toLocaleDateString(locale()) })}</span></div>
      <button className="knopf klein-knopf" onClick={async () => setErgebnis(await api(`/api/umfragen/${u.id}/ergebnis`))}>{t("Ergebnis")}</button>
    </li>)}</ul> : <p className="leise">{t("Noch keine Umfrage in diesem Unterricht.")}</p>}
    <Dialog offen={!!neu} titel={t("Neue Umfrage")} onZu={() => setNeu(null)} fuss={<><button className="knopf" onClick={() => setNeu(null)}>{t("Abbrechen")}</button><button className="knopf haupt-knopf" onClick={erstellen}>{t("Starten")}</button></>}>
      {neu && <div className="stapel">
        <label className="feld">{t("Titel (optional)")}<input value={neu.titel} onChange={(e) => setNeu({ ...neu, titel: e.target.value })} /></label>
        <label className="feld">{t("Offen bis")}<input type="date" value={neu.offen_bis} onChange={(e) => setNeu({ ...neu, offen_bis: e.target.value })} /></label>
        {neu.fragen.map((f, i) => <div key={i} className="reihe">
          <input style={{ flex: 1 }} value={f.text} onChange={(e) => setNeu({ ...neu, fragen: neu.fragen.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} aria-label={t("Frage {n}", { n: i + 1 })} />
          <select value={f.art} onChange={(e) => setNeu({ ...neu, fragen: neu.fragen.map((x, j) => (j === i ? { ...x, art: e.target.value } : x)) })} aria-label={t("Art")}><option value="skala">{t("Skala")}</option><option value="text">{t("Text")}</option></select>
          <button className="knopf leise-knopf klein-knopf" onClick={() => setNeu({ ...neu, fragen: neu.fragen.filter((_, j) => j !== i) })} aria-label={t("Frage entfernen")}>×</button>
        </div>)}
        {neu.fragen.length < 8 && <button className="knopf leise-knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => setNeu({ ...neu, fragen: [...neu.fragen, { art: "skala", text: "" }] })}>{t("Frage hinzufügen")}</button>}
      </div>}
    </Dialog>
    <Dialog offen={!!ergebnis} titel={ergebnis ? ergebnis.titel : ""} onZu={() => setErgebnis(null)} fuss={<button className="knopf haupt-knopf" onClick={() => setErgebnis(null)}>{t("Schliessen")}</button>}>
      {ergebnis && (ergebnis.zuWenig ? <p>{t("Erst {n} Antworten. Das Ergebnis erscheint ab {min} Antworten, damit niemand erkennbar ist.", { n: ergebnis.antworten, min: ergebnis.minimum })}</p>
        : <div className="stapel">{ergebnis.fragen.map((f) => <div key={f.id} className="ergebnis-frage">
          <b>{t(f.text)}</b>
          {f.art === "skala" ? <div className="skala-ergebnis" role="img" aria-label={SKALA().map((s, i) => `${s}: ${f.verteilung[i]}`).join(", ")}>
            {f.verteilung.map((n, i) => <div key={i}><span style={{ width: `${f.anzahl ? (n / f.anzahl) * 100 : 0}%` }} /><small>{SKALA()[i]} <b>{n}</b></small></div>)}
          </div> : <ul className="freitexte">{f.texte.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        </div>)}</div>)}
    </Dialog>
  </>}</Laden>;
}
