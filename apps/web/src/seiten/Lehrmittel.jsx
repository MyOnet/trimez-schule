// Material aus Moodle (Kurssicherung .mbz) und aus OneDrive übernehmen
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Dialog, useMeldung, groesse, kursName } from "../ui.jsx";

const ART = { dateien: "Dateien", link: "Link", text: "Textseite", test: "Test" };

export function MoodleDialog({ offen, zu, meinUnterricht = [], faecher = [], fertig }) {
  const meld = useMeldung();
  const [datei, setDatei] = useState(null); const [vorschau, setVorschau] = useState(null); const [busy, setBusy] = useState(false); const [fehler, setFehler] = useState("");
  const [uid, setUid] = useState(""); const [freigeben, setFreigeben] = useState(false); const [fach, setFach] = useState("");
  useEffect(() => { if (offen) { setDatei(null); setVorschau(null); setFehler(""); setUid(""); setFreigeben(false); setFach(""); } }, [offen]);
  const senden = async (f, nurVorschau) => {
    const fd = new FormData();
    if (nurVorschau) fd.append("vorschau", "1");
    if (uid) { fd.append("unterricht_id", uid); if (freigeben) fd.append("freigeben", "1"); }
    const fachId = fach || (meinUnterricht.find((u) => u.id === uid) || {}).fach_id; if (fachId) fd.append("fach_id", fachId);
    fd.append("datei", f, f.name);
    return api("/api/lehrmittel/moodle", { methode: "POST", formular: fd });
  };
  const waehlen = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    setDatei(f); setFehler(""); setBusy(true);
    try { setVorschau(await senden(f, true)); } catch (x) { setFehler(x.message); setVorschau(null); }
    setBusy(false);
  };
  const uebernehmen = async () => {
    setBusy(true);
    try { const r = await senden(datei, false); meld(`Übernommen: ${r.material} Materialien und ${r.aufgaben} Aufgaben${r.freigegeben ? ", für die Klasse freigegeben" : ""}.`); zu(); fertig && fertig(r); }
    catch (x) { setFehler(x.message); }
    setBusy(false);
  };
  return <Dialog offen={offen} titel="Aus Moodle übernehmen" onZu={zu}
    fuss={vorschau ? <><button className="knopf" onClick={zu}>Abbrechen</button><button className="knopf haupt-knopf" disabled={busy} onClick={uebernehmen}>{busy ? "Wird übernommen …" : "Übernehmen"}</button></> : null}>
    <div className="stapel lm">
      <p className="leise">In Moodle im Kurs «Sicherung» wählen, ohne Nutzerdaten, und die .mbz-Datei herunterladen. RESCOOL legt für jeden Abschnitt einen Ordner an; Fragen aus Tests kommen in Ihre Aufgabenbank.</p>
      <label className="knopf haupt-knopf" style={{ justifySelf: "start" }}>{busy && !vorschau ? "Wird gelesen …" : datei ? "Andere Datei wählen" : "Kurssicherung wählen"}<input type="file" accept=".mbz,.zip" onChange={waehlen} className="sr" /></label>
      {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
      {vorschau && <>
        <div className="lm-kurs"><b>{vorschau.kurs}</b><span className="leise">{[vorschau.zahlen.dateien && `${vorschau.zahlen.dateien} Dateien`, vorschau.zahlen.texte && `${vorschau.zahlen.texte} Textseiten`, vorschau.zahlen.links && `${vorschau.zahlen.links} Links`, vorschau.zahlen.fragen && `${vorschau.zahlen.fragen} Fragen`].filter(Boolean).join(", ") || "Keine übernehmbaren Inhalte"}</span></div>
        <ol className="lm-abschnitte">{vorschau.abschnitte.map((a, i) => <li key={i}><b>{a.titel}</b><span>{a.aktivitaeten.map((x) => `${x.titel} (${ART[x.art]}${x.dateien > 1 ? `, ${x.dateien}` : ""})`).join(" · ") || "nur Beschreibung"}</span></li>)}</ol>
        {vorschau.hinweise.map((h) => <p key={h} className="klein leise">{h}</p>)}
        <div className="zwei">
          <label className="feld">Für Unterricht (optional)<select value={uid} onChange={(e) => setUid(e.target.value)}><option value="">nur in meine Ablage</option>{meinUnterricht.map((u) => <option key={u.id} value={u.id}>{kursName(u)}</option>)}</select></label>
          {!uid && <label className="feld">Fach<select value={fach} onChange={(e) => setFach(e.target.value)}><option value="">ohne</option>{faecher.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
        </div>
        {uid && <label className="check"><input type="checkbox" checked={freigeben} onChange={(e) => setFreigeben(e.target.checked)} style={{ width: "auto", minHeight: 0 }} />Alles gleich für die Klasse freigeben</label>}
      </>}
    </div>
  </Dialog>;
}

export function OneDriveDialog({ offen, zu, meinUnterricht = [], ordner = "", fertig }) {
  const meld = useMeldung();
  const [status, setStatus] = useState(null); const [pfad, setPfad] = useState([{ id: "", name: "OneDrive" }]); const [liste, setListe] = useState(null);
  const [wahl, setWahl] = useState([]); const [art, setArt] = useState("kopie"); const [uid, setUid] = useState(""); const [busy, setBusy] = useState(false); const [fehler, setFehler] = useState("");
  useEffect(() => { if (offen) { setWahl([]); setFehler(""); setPfad([{ id: "", name: "OneDrive" }]); api("/api/onedrive/status").then(setStatus).catch(() => setStatus({ verbunden: false, moeglich: false })); } }, [offen]);
  const ort = pfad[pfad.length - 1].id;
  useEffect(() => {
    if (!offen || !status || !status.verbunden) return;
    setListe(null);
    api(`/api/onedrive/ordner${ort ? `?id=${encodeURIComponent(ort)}` : ""}`).then((d) => setListe(d.eintraege)).catch((x) => { setFehler(x.message); setListe([]); });
  }, [offen, status, ort]);
  const verbinden = () => { location.href = `/api/onenote/verbinden?umfang=dateien&zurueck=${encodeURIComponent(location.pathname + location.search)}`; };
  const uebernehmen = async () => {
    setBusy(true);
    try { const r = await api("/api/onedrive/uebernehmen", { methode: "POST", daten: { ids: wahl, art, ordner_id: ordner || null, unterricht_id: uid || null } }); meld(`${r.anzahl === 1 ? "Eine Datei" : r.anzahl + " Dateien"} übernommen.`); zu(); fertig && fertig(); }
    catch (x) { setFehler(x.message); }
    setBusy(false);
  };
  return <Dialog offen={offen} titel="Aus OneDrive" onZu={zu}
    fuss={status && status.verbunden ? <><button className="knopf" onClick={zu}>Abbrechen</button><button className="knopf haupt-knopf" disabled={!wahl.length || busy} onClick={uebernehmen}>{busy ? "Wird übernommen …" : wahl.length > 1 ? `${wahl.length} übernehmen` : "Übernehmen"}</button></> : null}>
    {!status ? <p className="leise">Wird geladen …</p> : !status.verbunden ? <div className="stapel">
      <p>{status.moeglich ? "Einmal mit Microsoft verbinden. RESCOOL liest dann nur die Dateien, die Sie hier wählen; die Verbindung gilt für diese Sitzung." : "Microsoft 365 ist für diese Schule noch nicht verbunden. Die Administration richtet das unter CORE › Verwaltung › Anmeldung ein."}</p>
      {status.moeglich && <button className="knopf haupt-knopf" style={{ justifySelf: "start" }} onClick={verbinden}>Mit OneDrive verbinden</button>}
    </div> : <div className="stapel lm">
      <nav className="lm-pfad" aria-label="Ordner">{pfad.map((p, i) => <span key={p.id || "root"}>{i > 0 && <span aria-hidden="true"> / </span>}{i < pfad.length - 1 ? <button type="button" className="link-knopf" onClick={() => setPfad(pfad.slice(0, i + 1))}>{p.name}</button> : <b>{p.name}</b>}</span>)}</nav>
      {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
      <div className="mliste lm-liste">{liste === null ? <p className="leise" style={{ padding: 14 }}>Wird geladen …</p> : !liste.length ? <p className="leise" style={{ padding: 14 }}>Dieser Ordner ist leer.</p> :
        liste.map((x) => x.ordner
          ? <button key={x.id} type="button" className="lm-zeile lm-ordner" onClick={() => setPfad([...pfad, { id: x.id, name: x.name }])}><span className="lm-zeichen" aria-hidden="true">▸</span><span>{x.name}</span><small className="leise">{x.anzahl} Einträge</small></button>
          : <label key={x.id} className={"lm-zeile" + (x.erlaubt ? "" : " aus")}>
            <input type="checkbox" disabled={!x.erlaubt} checked={wahl.includes(x.id)} onChange={(e) => setWahl(e.target.checked ? [...wahl, x.id] : wahl.filter((y) => y !== x.id))} style={{ width: 18, minHeight: 0 }} />
            <span>{x.name}</span><small className="leise">{x.erlaubt ? groesse(x.groesse) : "nicht erlaubt"}</small></label>)}</div>
      <div className="zwei">
        <label className="feld">Übernehmen als<select value={art} onChange={(e) => setArt(e.target.value)}><option value="kopie">Kopie (später aktualisierbar)</option><option value="link">Link auf OneDrive</option></select></label>
        <label className="feld">Für Unterricht freigeben<select value={uid} onChange={(e) => setUid(e.target.value)}><option value="">nicht freigeben</option>{meinUnterricht.map((u) => <option key={u.id} value={u.id}>{kursName(u)}</option>)}</select></label>
      </div>
      {art === "link" && <p className="klein leise">Bei einem Link brauchen die Schülerinnen und Schüler in OneDrive selbst Zugriff auf die Datei.</p>}
    </div>}
  </Dialog>;
}
