import { useState } from "react";
import { api } from "../api.js";
import { useLaden, useMeldung } from "../ui.jsx";
import { TEXTE } from "@schule/shared";

export default function Import() {
  const meld = useMeldung();
  const jahre = useLaden("/api/schuljahre");
  const [austritte, setAustritte] = useState(false);
  const [vorschau, setVorschau] = useState(null); const [fehler, setFehler] = useState(""); const [jahr, setJahr] = useState(""); const [busy, setBusy] = useState(false); const [fertig, setFertig] = useState(null);
  const datei = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    setFehler(""); setVorschau(null); setFertig(null); setBusy(true);
    try { setVorschau(await api("/api/import/vorschau", { methode: "POST", datei: f })); const a = (jahre.daten || []).find((j) => j.aktiv); if (a) setJahr(a.id); }
    catch (x) { setFehler(x.message); }
    setBusy(false); e.target.value = "";
  };
  const ausfuehren = async () => {
    setBusy(true);
    try { const d = await api("/api/import/ausfuehren", { methode: "POST", daten: { schuljahr_id: jahr, zeilen: vorschau.zeilen, austritte } }); setFertig(d); setVorschau(null); meld("Import abgeschlossen."); }
    catch (x) { setFehler(x.message); }
    setBusy(false);
  };
  return (
    <div className="stapel" style={{ gap: 24 }}>
      <div className="kopf"><div><h1>Import</h1><p>Stundenplan aus Untis und Klassenlisten aus schulNetz, Evento oder einer anderen Schulverwaltung übernehmen. Sie sehen zuerst eine Vorschau; geändert wird erst beim Bestätigen.</p></div></div>
      <UntisImport jahre={jahre.daten || []} />
      <section className="karte stapel">
        <h2>Klassenlisten (schulNetz, Evento, Excel)</h2>
        <p className="klein leise">Erste Zeile = Überschriften. Erkannt werden: Nachname, Vorname, E-Mail, Klasse, Rolle, Nummer, Kürzel. Ohne Spalte «Rolle» gelten alle als Schülerinnen und Schüler. Vorhandene Personen werden über Nummer oder E-Mail erkannt und aktualisiert, nicht doppelt angelegt.</p>
        <div><label className="knopf haupt-knopf">{busy ? "Wird gelesen …" : "Datei wählen"}<input type="file" accept=".csv,.txt,.xlsx" onChange={datei} className="sr" /></label></div>
        {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
        {fertig && <div className="hinweis ok" role="status">Fertig: {fertig.neu} neu angelegt, {fertig.aktualisiert} aktualisiert, {fertig.neueKlassen} neue Klassen{fertig.ausgetreten ? `, ${fertig.ausgetreten} als ausgetreten markiert` : ""}.</div>}
      </section>
      {vorschau && <section className="stapel">
        <h2>Vorschau prüfen</h2>
        <div className="reihe"><span className="chip gruen">{vorschau.zusammenfassung.neu} neu</span><span className="chip">{vorschau.zusammenfassung.aktualisieren} aktualisieren</span>{vorschau.zusammenfassung.fehler > 0 && <span className="chip gelb">{vorschau.zusammenfassung.fehler} mit Fehler (werden übersprungen)</span>}</div>
        {vorschau.klassen.length > 0 && <p className="klein">Klassen in der Datei: {vorschau.klassen.join(", ")}. Fehlende Klassen werden im gewählten Schuljahr angelegt.</p>}
        <div className="tabelle-huelle" style={{ maxHeight: 420 }}><table>
          <thead><tr><th>Zeile</th><th>Name</th><th>E-Mail</th><th>Klasse</th><th>Rolle</th><th>Nummer</th><th>Aktion</th></tr></thead>
          <tbody>{vorschau.zeilen.slice(0, 300).map((z) => <tr key={z.zeile}>
            <td className="leise">{z.zeile}</td><td>{z.nachname} {z.vorname}</td><td className="klein">{z.email}</td><td>{z.klasse}</td><td>{TEXTE.rollen[z.rolle]}</td><td className="klein">{z.nummer}</td>
            <td>{z.fehler ? <span className="chip gelb">{z.fehler}</span> : z.aktion === "neu" ? <span className="chip gruen">neu</span> : <span className="chip">aktualisieren</span>}</td>
          </tr>)}</tbody>
        </table></div>
        {vorschau.zeilen.length > 300 && <p className="leise klein">Die Vorschau zeigt die ersten 300 von {vorschau.zeilen.length} Zeilen; importiert werden alle.</p>}
        <div className="karte reihe" style={{ justifyContent: "space-between" }}>
          <label className="feld" style={{ minWidth: 220 }}>Schuljahr für die Klassen<select value={jahr} onChange={(e) => setJahr(e.target.value)} required><option value="">Bitte wählen</option>{(jahre.daten || []).map((j) => <option key={j.id} value={j.id}>{j.bezeichnung}{j.aktiv ? " (aktiv)" : ""}</option>)}</select></label>
          <label className="reihe klein" style={{ gap: 8 }}><input type="checkbox" checked={austritte} onChange={(e) => setAustritte(e.target.checked)} />Vollständige Liste: Schülerinnen und Schüler mit Nummer, die fehlen, als ausgetreten markieren</label>
          <div className="reihe"><button className="knopf leise-knopf" onClick={() => setVorschau(null)}>Abbrechen</button><button className="knopf haupt-knopf" disabled={!jahr || busy} onClick={ausfuehren}>{busy ? "Wird importiert …" : `${vorschau.zeilen.length - vorschau.zusammenfassung.fehler} Personen importieren`}</button></div>
        </div>
      </section>}
    </div>
  );
}

const ZAHL_TEXT = {
  faecher: ["Fächer", (z) => `${z.neu} neu, ${z.gleich} vorhanden`],
  lehrer: ["Lehrpersonen", (z) => `${z.neu} neu, ${z.aktualisiert} erkannt`],
  klassen: ["Klassen", (z) => `${z.neu} neu, ${z.gleich} vorhanden`],
  schueler: ["Schülerinnen und Schüler", (z) => `${z.neu} neu, ${z.aktualisiert} erkannt${z.klassenwechsel ? `, ${z.klassenwechsel} wechseln die Klasse` : ""}`],
  unterricht: ["Unterrichte", (z) => `${z.neu} neu, ${z.gleich} vorhanden`],
  stundenplan: ["Lektionen im Stundenplan", (z) => `${z.lektionen} übernommen${z.offen ? `, ${z.offen} ohne passenden Unterricht` : ""}`],
};

function UntisImport({ jahre }) {
  const meld = useMeldung();
  const [dateien, setDateien] = useState([]); const [jahr, setJahr] = useState("");
  const [vorschau, setVorschau] = useState(null); const [fehler, setFehler] = useState(""); const [busy, setBusy] = useState(false); const [fertig, setFertig] = useState(null);
  const senden = async (liste, nurVorschau) => {
    const f = new FormData();
    if (nurVorschau) f.append("vorschau", "1");
    const j = jahr || (jahre.find((x) => x.aktiv) || {}).id; if (j) f.append("schuljahr_id", j);
    for (const d of liste) f.append("datei", d, d.name);
    return api("/api/import/untis", { methode: "POST", formular: f });
  };
  const waehlen = async (e) => {
    const liste = [...e.target.files]; e.target.value = ""; if (!liste.length) return;
    setDateien(liste); setFehler(""); setFertig(null); setVorschau(null); setBusy(true);
    try { setVorschau(await senden(liste, true)); } catch (x) { setFehler(x.message); }
    setBusy(false);
  };
  const uebernehmen = async () => {
    setBusy(true); setFehler("");
    try { setFertig(await senden(dateien, false)); setVorschau(null); meld("Untis-Daten übernommen."); } catch (x) { setFehler(x.message); }
    setBusy(false);
  };
  const zeige = vorschau || fertig;
  return (
    <section className="karte stapel">
      <h2>Untis</h2>
      <p className="klein leise">In Untis «Datei › Import/Export › Untis › Schnittstelle (DIF)» wählen und exportieren. Hier dann alle GPU-Dateien auf einmal wählen (oder ein ZIP mit ihnen): GPU001 Stundenplan, GPU002 Unterricht, GPU003 Klassen, GPU004 Lehrpersonen, GPU006 Fächer, GPU010 Schülerinnen und Schüler. Vorhandenes wird erkannt und nicht doppelt angelegt. Der Stundenplan ersetzt die früher aus Untis übernommenen Lektionen.</p>
      <div className="reihe">
        <label className="knopf haupt-knopf">{busy && !vorschau ? "Wird gelesen …" : "Untis-Dateien wählen"}<input type="file" multiple accept=".txt,.csv,.zip,.TXT" onChange={waehlen} className="sr" /></label>
        {jahre.length > 1 && <label className="feld" style={{ minWidth: 200 }}>Schuljahr<select value={jahr} onChange={(e) => setJahr(e.target.value)}><option value="">Aktives Schuljahr</option>{jahre.map((j) => <option key={j.id} value={j.id}>{j.bezeichnung}</option>)}</select></label>}
      </div>
      {fehler && <div className="hinweis fehler" role="alert">{fehler}</div>}
      {zeige && <div className="stapel">
        <p className="klein">{fertig ? "Übernommen" : "Vorschau"} für {zeige.schuljahr} aus {zeige.dateien.map((d) => d.name).join(", ")}:</p>
        <table className="kompakt"><tbody>{Object.entries(ZAHL_TEXT).map(([k, [titel, text]]) => <tr key={k}><th scope="row">{titel}</th><td>{text(zeige.zahlen[k])}</td></tr>)}</tbody></table>
        {zeige.hinweise.map((h) => <div key={h} className="hinweis">{h}</div>)}
        {vorschau && <div className="reihe"><button className="knopf leise-knopf" onClick={() => setVorschau(null)}>Abbrechen</button><button className="knopf haupt-knopf" disabled={busy} onClick={uebernehmen}>{busy ? "Wird übernommen …" : "Übernehmen"}</button></div>}
      </div>}
    </section>
  );
}
