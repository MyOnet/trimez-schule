// CORE: Schuljahreswechsel und Notenexport für die Schulverwaltung
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { useLaden, Laden, Dialog, useMeldung } from "../../ui.jsx";
import { t } from "../../sprache/index.js";
import "../mitwirkung.css";

const AKTION = () => ({ weiter: t("steigt auf"), repetieren: t("repetiert"), austritt: t("tritt aus") });
const ERGEBNIS = () => ({ promoviert: t("promoviert"), provisorisch: t("provisorisch promoviert"), nicht_promoviert: t("nicht promoviert") });

export function Jahreswechsel() {
  const [ziel, setZiel] = useState("");
  const z = useLaden(`/api/jahreswechsel${ziel ? `?ziel_id=${ziel}` : ""}`, [ziel]);
  const [aktionen, setAktionen] = useState({}); const [namen, setNamen] = useState({});
  const [opt, setOpt] = useState({ unterricht: true, stundenplan: false, klp_mitnehmen: true, aktivieren: false });
  const [neuJahr, setNeuJahr] = useState(null); const [frage, setFrage] = useState(false); const [fertig, setFertig] = useState(null); const meld = useMeldung();
  useEffect(() => { setAktionen({}); setNamen({}); }, [ziel]);
  const jahrAnlegen = async () => {
    try {
      const j = await api("/api/schuljahre", { methode: "POST", daten: { bezeichnung: neuJahr.bezeichnung, von: neuJahr.von, bis: neuJahr.bis,
        semester: [{ nr: 1, von: neuJahr.von, bis: neuJahr.s1bis }, { nr: 2, von: neuJahr.s2von, bis: neuJahr.bis }] } });
      setNeuJahr(null); setZiel(j.id); z.neu();
    } catch (x) { meld(x.message, true); }
  };
  const ausfuehren = async () => {
    try { const r = await api("/api/jahreswechsel", { methode: "POST", daten: { ziel_id: z.daten.ziel.id, aktionen, namen, ...opt } }); setFrage(false); setFertig(r); z.neu(); }
    catch (x) { setFrage(false); meld(x.message, true); }
  };
  return <Laden zustand={z}>{(d) => {
    const alle = d.klassen.flatMap((k) => k.schueler.map((s) => ({ ...s, aktion: aktionen[s.id] || s.aktion })));
    const zahl = (a) => alle.filter((s) => s.aktion === a).length;
    return <div className="stapel jw">
      <header className="fw-kopf"><div><h2>{t("Schuljahreswechsel")}</h2>
        <p className="leise">{t("Aus {jahr} ins nächste Schuljahr: Klassen steigen auf, wer nicht promoviert ist, repetiert, Abschlussklassen treten aus. Erst prüfen, dann ausführen.", { jahr: d.quelle.bezeichnung })}</p></div>
        <div className="reihe">
          {d.jahre.length > 0 && <label className="feld" style={{ minWidth: 160 }}>{t("Neues Schuljahr")}<select value={ziel || (d.ziel && d.ziel.id) || ""} onChange={(e) => setZiel(e.target.value)}>{d.jahre.map((j) => <option key={j.id} value={j.id}>{j.bezeichnung}</option>)}</select></label>}
          <button className="knopf" onClick={() => { const y = Number(d.quelle.bis.slice(0, 4)); setNeuJahr({ bezeichnung: `${y}/${String(y + 1).slice(2)}`, von: `${y}-08-17`, s1bis: `${y + 1}-01-29`, s2von: `${y + 1}-02-01`, bis: `${y + 1}-07-09` }); }}>{t("Schuljahr anlegen")}</button>
        </div>
      </header>
      {fertig && <div className="hinweis" role="status">{t("Erledigt: {k} Klassen angelegt, {w} steigen auf, {r} repetieren, {a} ausgetreten, {u} Unterrichte übernommen.", { k: fertig.klassen, w: fertig.weiter, r: fertig.repetieren, a: fertig.austritt, u: fertig.unterricht })}{fertig.aktiviert ? " " + t("{j} ist jetzt aktiv.", { j: fertig.ziel }) : ""}</div>}
      {!d.ziel ? <div className="leer"><b>{t("Noch kein nächstes Schuljahr.")}</b><span>{t("Bitte zuerst das neue Schuljahr mit seinen Semestern anlegen.")}</span></div> : <>
        <div className="fw-summe">
          <div><b>{zahl("weiter")}</b><span>{t("steigen auf")}</span></div>
          <div><b>{zahl("repetieren")}</b><span>{t("repetieren")}</span></div>
          <div><b>{zahl("austritt")}</b><span>{t("treten aus")}</span></div>
          <div><b>{d.klassen.filter((k) => (namen[k.id] ?? k.neu_name)).length}</b><span>{t("Klassen in {j}", { j: d.ziel.bezeichnung })}</span></div>
        </div>
        {!d.semester && <div className="hinweis">{t("Für das aktuelle Schuljahr sind keine Promotionsentscheide erfasst. Alle steigen auf, ausser Sie ändern es hier.")}</div>}
        <div className="jw-klassen">{d.klassen.map((k) => <section key={k.id} className="core-karte jw-klasse">
          <div className="jw-kopf"><b>{k.name}</b><span aria-hidden="true">→</span>
            {k.abschluss ? <span className="chip">{t("Abschluss")}</span> : <input value={namen[k.id] ?? k.neu_name ?? ""} onChange={(e) => setNamen({ ...namen, [k.id]: e.target.value })} aria-label={t("Name von {k} im neuen Jahr", { k: k.name })} maxLength={12} />}
            <small className="leise">{k.klp || ""}</small></div>
          <ul className="jw-liste">{k.schueler.map((s) => { const a = aktionen[s.id] || s.aktion; return <li key={s.id} className={"jw-" + a}>
            <span>{s.nachname} {s.vorname}{s.ergebnis && <small className="leise"> · {ERGEBNIS()[s.ergebnis]}</small>}</span>
            <select value={a} onChange={(e) => setAktionen({ ...aktionen, [s.id]: e.target.value })} aria-label={t("Was mit {n} geschieht", { n: s.vorname })}>
              {Object.entries(AKTION()).filter(([x]) => !(k.abschluss && x === "weiter")).map(([x, v]) => <option key={x} value={x}>{v}</option>)}</select>
          </li>; })}</ul>
        </section>)}</div>
        <div className="core-karte stapel">
          <label className="check"><input type="checkbox" checked={opt.unterricht} onChange={(e) => setOpt({ ...opt, unterricht: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />{t("Unterricht mit Lehrpersonen übernehmen")}</label>
          <label className="check"><input type="checkbox" checked={opt.stundenplan} disabled={!opt.unterricht} onChange={(e) => setOpt({ ...opt, stundenplan: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />{t("Stundenplan übernehmen (sonst später aus Untis einlesen)")}</label>
          <label className="check"><input type="checkbox" checked={opt.klp_mitnehmen} onChange={(e) => setOpt({ ...opt, klp_mitnehmen: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />{t("Klassenlehrpersonen behalten")}</label>
          <label className="check"><input type="checkbox" checked={opt.aktivieren} onChange={(e) => setOpt({ ...opt, aktivieren: e.target.checked })} style={{ width: "auto", minHeight: 0 }} />{t("{j} gleich als aktives Schuljahr setzen", { j: d.ziel.bezeichnung })}</label>
          <button className="knopf haupt-knopf" style={{ justifySelf: "start" }} onClick={() => setFrage(true)}>{t("Schuljahreswechsel ausführen")}</button>
        </div>
      </>}
      <Dialog offen={frage} titel={t("Schuljahreswechsel ausführen?")} onZu={() => setFrage(false)} fuss={<><button className="knopf" onClick={() => setFrage(false)}>{t("Abbrechen")}</button><button className="knopf haupt-knopf" onClick={ausfuehren}>{t("Ausführen")}</button></>}>
        <p>{t("{w} Schüler/innen steigen auf, {r} repetieren, {a} treten aus (ihre Konten werden als ausgetreten markiert und nach der Löschfrist gelöscht).", { w: zahl("weiter"), r: zahl("repetieren"), a: zahl("austritt") })}</p>
      </Dialog>
      <Dialog offen={!!neuJahr} titel={t("Schuljahr anlegen")} onZu={() => setNeuJahr(null)} fuss={<><button className="knopf" onClick={() => setNeuJahr(null)}>{t("Abbrechen")}</button><button className="knopf haupt-knopf" onClick={jahrAnlegen}>{t("Anlegen")}</button></>}>
        {neuJahr && <div className="stapel">
          <label className="feld">{t("Bezeichnung")}<input value={neuJahr.bezeichnung} onChange={(e) => setNeuJahr({ ...neuJahr, bezeichnung: e.target.value })} /></label>
          <div className="zwei"><label className="feld">{t("1. Semester von")}<input type="date" value={neuJahr.von} onChange={(e) => setNeuJahr({ ...neuJahr, von: e.target.value })} /></label>
            <label className="feld">{t("bis")}<input type="date" value={neuJahr.s1bis} onChange={(e) => setNeuJahr({ ...neuJahr, s1bis: e.target.value })} /></label></div>
          <div className="zwei"><label className="feld">{t("2. Semester von")}<input type="date" value={neuJahr.s2von} onChange={(e) => setNeuJahr({ ...neuJahr, s2von: e.target.value })} /></label>
            <label className="feld">{t("bis")}<input type="date" value={neuJahr.bis} onChange={(e) => setNeuJahr({ ...neuJahr, bis: e.target.value })} /></label></div>
        </div>}
      </Dialog>
    </div>;
  }}</Laden>;
}

export function Notenexport() {
  const [f, setF] = useState({ semester_id: "", klassen: [], format: "lang", dezimal: "punkt" });
  const qs = (x = {}) => new URLSearchParams(Object.entries({ semester_id: f.semester_id, klassen: f.klassen.join(","), format: f.format, dezimal: f.dezimal, ...x }).filter(([, v]) => v)).toString();
  const z = useLaden(`/api/notenexport?${qs()}`, [f.semester_id, f.klassen.join(",")]);
  const faecher = useLaden("/api/faecher");
  const meld = useMeldung();
  const [kuerzel, setKuerzel] = useState({});
  const externSpeichern = async (fid, v) => { try { await api(`/api/faecher/${fid}/extern`, { methode: "PATCH", daten: { extern_kuerzel: v } }); faecher.neu(); z.neu(); } catch (x) { meld(x.message, true); } };
  return <Laden zustand={z}>{(d) => <div className="stapel">
    <header><h2>{t("Notenexport für die Schulverwaltung")}</h2>
      <p className="leise">{t("Zeugnisnoten als Datei für den Import in schulNetz oder Evento. Abgeglichen wird über die Personennummer der Schulverwaltung; die Spalten ordnen Sie in der Importmaske einmal zu.")}</p></header>
    <div className="core-karte stapel">
      <div className="zwei">
        <label className="feld">{t("Semester")}<select value={f.semester_id || (d.semester && d.semester.id) || ""} onChange={(e) => setF({ ...f, semester_id: e.target.value })}>{d.semesterListe.map((s) => <option key={s.id} value={s.id}>{t("{n}. Semester", { n: s.nr })} {d.schuljahr}</option>)}</select></label>
        <label className="feld">{t("Aufbau")}<select value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}><option value="lang">{t("Eine Zeile pro Note")}</option><option value="breit">{t("Eine Zeile pro Person, Fächer als Spalten")}</option></select></label>
      </div>
      <div className="zwei">
        <label className="feld">{t("Dezimalzeichen")}<select value={f.dezimal} onChange={(e) => setF({ ...f, dezimal: e.target.value })}><option value="punkt">5.5</option><option value="komma">5,5</option></select></label>
        <fieldset className="na-mass"><legend>{t("Klassen")}</legend>{d.klassen.map((k) => <label key={k.id}><input type="checkbox" checked={!f.klassen.length || f.klassen.includes(k.id)}
          onChange={(e) => { const alle = f.klassen.length ? f.klassen : d.klassen.map((x) => x.id); setF({ ...f, klassen: e.target.checked ? [...alle, k.id] : alle.filter((x) => x !== k.id) }); }} />{k.name}</label>)}</fieldset>
      </div>
      <div className="fw-summe">
        <div><b>{d.pruefung.personen}</b><span>{t("Personen")}</span></div>
        <div><b>{d.pruefung.zeilen}</b><span>{t("Fachnoten")}</span></div>
        <div className={d.pruefung.ohneNummer ? "jw-warn" : ""}><b>{d.pruefung.ohneNummer}</b><span>{t("ohne Personennummer")}</span></div>
        <div className={d.pruefung.ohneNote || d.pruefung.nichtFrei ? "jw-warn" : ""}><b>{d.pruefung.ohneNote + d.pruefung.nichtFrei}</b><span>{t("Noten fehlen oder sind nicht freigegeben")}</span></div>
      </div>
      {d.pruefung.ohneNummer > 0 && <p className="klein leise">{t("Personen ohne Nummer lassen sich in der Schulverwaltung nicht zuordnen. Die Nummern kommen mit dem Import aus schulNetz oder Evento.")}</p>}
      <div className="reihe">
        <a className="knopf haupt-knopf" href={`/api/notenexport?${qs({ datei: "xlsx" })}`}>{t("Excel herunterladen")}</a>
        <a className="knopf" href={`/api/notenexport?${qs({ datei: "csv" })}`}>{t("CSV herunterladen")}</a>
      </div>
    </div>
    <div className="core-karte stapel">
      <h3>{t("Fachkürzel in der Schulverwaltung")}</h3>
      <p className="leise klein">{t("Nur ausfüllen, wenn ein Fach dort anders heisst als in RESCOOL.")}</p>
      <Laden zustand={faecher}>{(l) => <div className="jw-kuerzel">{l.map((x) => <label key={x.id} className="feld">{x.name} <small className="leise">({x.kuerzel})</small>
        <input value={kuerzel[x.id] ?? x.extern_kuerzel ?? ""} placeholder={x.kuerzel} onChange={(e) => setKuerzel({ ...kuerzel, [x.id]: e.target.value })} onBlur={(e) => { if ((e.target.value || null) !== (x.extern_kuerzel || null)) externSpeichern(x.id, e.target.value); }} /></label>)}</div>}</Laden>
    </div>
  </div>}</Laden>;
}
