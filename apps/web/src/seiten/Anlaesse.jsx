// Sonderwochen, Lager, Exkursionen: Schüler/innen und Eltern sehen Programm und Kosten und bestätigen die Teilnahme;
// Klassenlehrpersonen und Leitung erfassen Anlässe und sehen Antworten, Notfallkontakte und Zahlungen.
import { useState } from "react";
import { api } from "../api.js";
import { useLaden, Laden, Dialog, useMeldung, Absaetze } from "../ui.jsx";
import { useIch } from "../App.jsx";
import { t, locale } from "../sprache/index.js";
import "./mitwirkung.css";

const ARTEN = () => ({ sonderwoche: t("Sonderwoche"), lager: t("Lager"), exkursion: t("Exkursion") });
const d = (x) => (x ? new Date(String(x).slice(0, 10) + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "");
const zeitraum = (a) => (a.von === a.bis ? d(a.von) : `${d(a.von)} – ${d(a.bis)}`);
const chf = (x) => (x == null ? "" : `CHF ${Number(x).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

export default function Anlaesse() {
  const ich = useIch();
  const personal = ich.rollen.some((r) => ["lehrperson", "admin", "schulleitung"].includes(r));
  return <div className="seite">
    <div className="kopf"><div><h1>{t("Sonderwochen und Lager")}</h1><p className="leise">{t("Programm, Kosten, Teilnahme und Notfallkontakte an einem Ort.")}</p></div></div>
    {(ich.rollen.includes("schueler") || ich.rollen.includes("eltern")) && <Meine />}
    {personal && <Personal />}
  </div>;
}

function Meine() {
  const z = useLaden("/api/meine-anlaesse");
  return <Laden zustand={z}>{(l) => l.length ? <div className="stapel">{l.map((a) => <AnlassKarte key={a.id + a.person_id} a={a} fertig={z.neu} />)}</div>
    : <div className="leer"><b>{t("Keine Anlässe geplant.")}</b></div>}</Laden>;
}

function AnlassKarte({ a, fertig }) {
  const meld = useMeldung();
  const [f, setF] = useState({ notfallkontakt: a.notfallkontakt || "", hinweis: a.hinweis || "" });
  const antworten = async (einwilligung) => {
    try { await api(`/api/anlaesse/${a.id}/antwort`, { methode: "POST", daten: { person_id: a.person_id, einwilligung, ...f } }); meld(einwilligung === "ja" ? t("Teilnahme bestätigt.") : t("Abmeldung gespeichert.")); fertig(); }
    catch (x) { meld(x.message, true); }
  };
  const stand = { offen: t("Antwort offen"), ja: t("Teilnahme bestätigt"), nein: t("Abgemeldet") }[a.einwilligung];
  return <section className="karte anlass">
    <div className="anlass-kopf">
      <div><span className="chip">{ARTEN()[a.art]}</span><h2>{a.titel}{a.fuer ? ` · ${a.fuer}` : ""}</h2><p className="leise">{zeitraum(a)}{a.ort ? `, ${a.ort}` : ""}</p></div>
      {a.einwilligung_noetig && <span className={"anlass-stand " + a.einwilligung}>{stand}</span>}
    </div>
    <dl className="anlass-fakten">
      {a.kosten != null && <><dt>{t("Kosten")}</dt><dd>{chf(a.kosten)}{a.zahlbar_bis ? `, ${t("zahlbar bis {datum}", { datum: d(a.zahlbar_bis) })}` : ""}{a.bezahlt ? ` · ${t("bezahlt")}` : ""}</dd></>}
      {a.verantwortlich && <><dt>{t("Leitung")}</dt><dd>{a.verantwortlich}{a.begleitung ? `, ${a.begleitung}` : ""}</dd></>}
      {a.notfallnummer && <><dt>{t("Notfallnummer vor Ort")}</dt><dd><a href={`tel:${a.notfallnummer.replace(/\s/g, "")}`}>{a.notfallnummer}</a></dd></>}
      {a.antwort_bis && <><dt>{t("Antwort bis")}</dt><dd>{d(a.antwort_bis)}</dd></>}
    </dl>
    {a.programm && <details className="anlass-programm"><summary>{t("Programm")}</summary><Absaetze text={a.programm} /></details>}
    {a.einwilligung_noetig && (a.darf_antworten ? <div className="stapel anlass-antwort">
      <label className="feld">{t("Notfallkontakt während des Anlasses (Name und Telefon)")}<input value={f.notfallkontakt} onChange={(e) => setF({ ...f, notfallkontakt: e.target.value })} maxLength={200} /></label>
      <label className="feld">{t("Hinweis für die Leitung (optional)")}<textarea rows={2} maxLength={500} value={f.hinweis} onChange={(e) => setF({ ...f, hinweis: e.target.value })} /></label>
      <div className="reihe"><button className="knopf haupt-knopf" onClick={() => antworten("ja")}>{a.fuer ? t("Teilnahme von {name} bestätigen", { name: a.fuer }) : t("Teilnahme bestätigen")}</button>
        <button className="knopf" onClick={() => antworten("nein")}>{t("Abmelden")}</button></div>
    </div> : <p className="leise klein">{t("Die Teilnahme bestätigen Ihre Eltern.")}</p>)}
  </section>;
}

/* ---------- Lehrpersonen und Leitung ---------- */
function Personal() {
  const ich = useIch();
  const z = useLaden("/api/anlaesse");
  const klassen = useLaden("/api/klassen");
  const [neu, setNeu] = useState(null); const [offen, setOffen] = useState(null); const meld = useMeldung();
  const leitung = ich.rollen.includes("admin") || ich.rollen.includes("schulleitung");
  const meineKlassen = (klassen.daten || []).filter((k) => leitung || k.klassenlehrperson_id === ich.person.id);
  const speichern = async () => { try { const r = await api("/api/anlaesse", { methode: "POST", daten: neu }); setNeu(null); z.neu(); meld(t("Erfasst. {n} Schüler/innen und ihre Eltern bekommen eine Mitteilung.", { n: r.teilnehmende })); } catch (x) { meld(x.message, true); } };
  return <section className="stapel">
    <div className="reihe"><h2 style={{ margin: 0, flex: 1 }}>{t("Geplante Anlässe")}</h2>{meineKlassen.length > 0 && <button className="knopf haupt-knopf" onClick={() => setNeu({ art: "lager", titel: "", ort: "", von: "", bis: "", programm: "", kosten: "", zahlbar_bis: "", antwort_bis: "", begleitung: "", notfallnummer: "", einwilligung: true, klassen: [] })}>{t("Neuer Anlass")}</button>}</div>
    <Laden zustand={z}>{(l) => l.length ? <ul className="liste-einfach">{l.map((a) => <li key={a.id}>
      <div><b>{a.titel}</b><span className="leise klein">{ARTEN()[a.art]} · {zeitraum(a)} · {a.klassen_namen}</span></div>
      <span className="klein">{a.einwilligung ? t("{ja} ja, {nein} nein, {offen} offen", { ja: a.ja, nein: a.nein, offen: a.teilnehmende - a.ja - a.nein }) : t("{n} Teilnehmende", { n: a.teilnehmende })}</span>
      <button className="knopf klein-knopf" onClick={() => setOffen(a.id)}>{t("Öffnen")}</button>
    </li>)}</ul> : <p className="leise">{t("Noch keine Anlässe.")}</p>}</Laden>
    <Dialog offen={!!neu} titel={t("Neuer Anlass")} onZu={() => setNeu(null)} fuss={<><button className="knopf" onClick={() => setNeu(null)}>{t("Abbrechen")}</button><button className="knopf haupt-knopf" onClick={speichern}>{t("Erfassen")}</button></>}>
      {neu && <AnlassFormular f={neu} setF={setNeu} klassen={meineKlassen} />}
    </Dialog>
    {offen && <AnlassDetail id={offen} zu={() => { setOffen(null); z.neu(); }} />}
  </section>;
}

function AnlassFormular({ f, setF, klassen }) {
  const s = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return <div className="stapel">
    <div className="zwei">
      <label className="feld">{t("Art")}<select value={f.art} onChange={s("art")}>{Object.entries(ARTEN()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="feld">{t("Titel")}<input value={f.titel} onChange={s("titel")} placeholder={t("z. B. Skilager Lenk")} /></label>
    </div>
    <div className="zwei">
      <label className="feld">{t("Von")}<input type="date" value={f.von} onChange={s("von")} /></label>
      <label className="feld">{t("Bis")}<input type="date" value={f.bis} onChange={s("bis")} /></label>
    </div>
    <label className="feld">{t("Ort")}<input value={f.ort} onChange={s("ort")} /></label>
    <label className="feld">{t("Programm")}<textarea rows={4} value={f.programm} onChange={s("programm")} /></label>
    <div className="zwei">
      <label className="feld">{t("Kosten in Franken")}<input inputMode="decimal" value={f.kosten ?? ""} onChange={s("kosten")} /></label>
      <label className="feld">{t("Zahlbar bis")}<input type="date" value={f.zahlbar_bis || ""} onChange={s("zahlbar_bis")} /></label>
    </div>
    <div className="zwei">
      <label className="feld">{t("Begleitung")}<input value={f.begleitung} onChange={s("begleitung")} /></label>
      <label className="feld">{t("Notfallnummer vor Ort")}<input value={f.notfallnummer} onChange={s("notfallnummer")} /></label>
    </div>
    <label className="check"><input type="checkbox" checked={f.einwilligung} onChange={s("einwilligung")} style={{ width: "auto", minHeight: 0 }} />{t("Einwilligung der Eltern nötig (Volljährige bestätigen selbst)")}</label>
    {f.einwilligung && <label className="feld">{t("Antwort bis")}<input type="date" value={f.antwort_bis || ""} onChange={s("antwort_bis")} /></label>}
    {klassen && <fieldset className="na-mass"><legend>{t("Klassen")}</legend>{klassen.map((k) => <label key={k.id}><input type="checkbox" checked={f.klassen.includes(k.id)} onChange={(e) => setF({ ...f, klassen: e.target.checked ? [...f.klassen, k.id] : f.klassen.filter((x) => x !== k.id) })} />{k.name}</label>)}</fieldset>}
  </div>;
}

function AnlassDetail({ id, zu }) {
  const z = useLaden(`/api/anlaesse/${id}`, [id]);
  const meld = useMeldung();
  const [bearb, setBearb] = useState(null); const [weg, setWeg] = useState(false);
  const setze = async (pid, daten) => { try { await api(`/api/anlaesse/${id}/teilnahme/${pid}`, { methode: "PATCH", daten }); z.neu(); } catch (x) { meld(x.message, true); } };
  return <Dialog offen titel={z.daten ? z.daten.titel : ""} onZu={zu} fuss={<>
    <button className="knopf leise-knopf" onClick={() => setWeg(true)}>{t("Löschen")}</button>
    <a className="knopf" href={`/api/anlaesse/${id}/notfallliste.csv`}>{t("Notfallliste (CSV)")}</a>
    {z.daten && <button className="knopf" onClick={() => setBearb({ ...z.daten, kosten: z.daten.kosten ?? "" })}>{t("Bearbeiten")}</button>}
    <button className="knopf haupt-knopf" onClick={zu}>{t("Schliessen")}</button></>}>
    <Laden zustand={z}>{(a) => <div className="stapel">
      <p className="leise">{ARTEN()[a.art]} · {zeitraum(a)}{a.ort ? `, ${a.ort}` : ""}{a.kosten != null ? ` · ${chf(a.kosten)}` : ""}</p>
      <div className="tabelle-huelle"><table className="aw-tabelle">
        <thead><tr><th>{t("Name")}</th><th>{t("Klasse")}</th>{a.einwilligung && <th>{t("Teilnahme")}</th>}<th>{t("Notfallkontakt")}</th><th>{t("Hinweis")}</th>{a.kosten != null && <th>{t("Bezahlt")}</th>}</tr></thead>
        <tbody>{a.teilnehmende.map((p) => <tr key={p.person_id}>
          <th scope="row">{p.nachname} {p.vorname}</th><td>{p.klasse}</td>
          {a.einwilligung && <td><select value={p.einwilligung} onChange={(e) => setze(p.person_id, { einwilligung: e.target.value })} aria-label={t("Teilnahme")}>
            <option value="offen">{t("offen")}</option><option value="ja">{t("ja")}</option><option value="nein">{t("nein")}</option></select>
            {p.bestaetigt_durch && <small className="leise" style={{ display: "block" }}>{p.bestaetigt_durch}</small>}</td>}
          <td>{p.notfallkontakt}</td><td className="klein">{p.hinweis}</td>
          {a.kosten != null && <td><input type="checkbox" checked={p.bezahlt} onChange={(e) => setze(p.person_id, { bezahlt: e.target.checked })} aria-label={t("Bezahlt")} /></td>}
        </tr>)}</tbody>
      </table></div>
    </div>}</Laden>
    <Dialog offen={!!bearb} titel={t("Anlass bearbeiten")} onZu={() => setBearb(null)} fuss={<><button className="knopf" onClick={() => setBearb(null)}>{t("Abbrechen")}</button>
      <button className="knopf haupt-knopf" onClick={async () => { try { await api(`/api/anlaesse/${id}`, { methode: "PUT", daten: bearb }); setBearb(null); z.neu(); meld(t("Gespeichert")); } catch (x) { meld(x.message, true); } }}>{t("Speichern")}</button></>}>
      {bearb && <AnlassFormular f={bearb} setF={setBearb} />}
    </Dialog>
    <Dialog offen={weg} titel={t("Anlass löschen?")} onZu={() => setWeg(false)} fuss={<><button className="knopf" onClick={() => setWeg(false)}>{t("Abbrechen")}</button>
      <button className="knopf haupt-knopf" onClick={async () => { try { await api(`/api/anlaesse/${id}`, { methode: "DELETE" }); setWeg(false); zu(); } catch (x) { meld(x.message, true); } }}>{t("Löschen")}</button></>}>
      <p>{t("Antworten, Notfallkontakte und die Termine im Kalender werden mitgelöscht.")}</p>
    </Dialog>
  </Dialog>;
}
