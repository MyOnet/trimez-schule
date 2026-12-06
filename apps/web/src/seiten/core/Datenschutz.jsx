// CORE › Verwaltung › Datenschutz: Löschfristen, Aufräumen, Auskunft über eine Person (revDSG)
import { useEffect, useState } from "react";
import { api } from "../../api.js";
import { useLaden, Laden, useMeldung } from "../../ui.jsx";

const FRISTEN = [
  ["ausgetretene_monate", "Ausgetretene Personen löschen", "nach dem Austritt. Wer noch eigenes Material oder Prüfungen besitzt, wird anonymisiert statt gelöscht."],
  ["pruefungsprotokoll_monate", "Eingabeprotokolle von Prüfungen", "Jede einzelne Eingabe und Warnung. Die abgegebenen Antworten und Noten bleiben."],
  ["protokoll_monate", "Änderungsprotokoll", "Wer hat wann was geändert."],
  ["nachrichten_monate", "Nachrichten in PULSE", ""],
  ["mitteilungen_monate", "Mitteilungen (Glocke)", ""],
  ["anlass_notfall_monate", "Notfallkontakte und Hinweise zu Lagern", "nach dem Ende des Anlasses. Teilnahme und Bezahlung bleiben."],
  ["ausgleich_monate", "Nachteilsausgleich", "nach Ablauf der Gültigkeit. Ohne Ablaufdatum bleibt er bis zum Austritt."],
  ["beobachtungen_monate", "Beobachtungen für die mündliche Note", "nach dem Datum der Beobachtung. Die Noten bleiben."],
];
const ERGEBNIS = { personen_geloescht: "Personen gelöscht", personen_anonymisiert: "Personen anonymisiert", pruefungsprotokoll: "Prüfungseingaben", protokoll: "Protokolleinträge", nachrichten: "Nachrichten", mitteilungen: "Mitteilungen", notfalldaten: "Notfallangaben", nachteilsausgleich: "Nachteilsausgleiche", beobachtungen: "Beobachtungen", dateien: "Dateien im Speicher" };
const zusammenfassen = (e) => Object.entries(e || {}).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${ERGEBNIS[k] || k}`).join(", ") || "nichts";

export default function Datenschutz() {
  const z = useLaden("/api/verwaltung/datenschutz");
  const zeige = useMeldung();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [such, setSuch] = useState("");
  const [treffer, setTreffer] = useState([]);
  useEffect(() => { if (z.daten) setF(z.daten.fristen); }, [z.daten]);
  useEffect(() => {
    if (such.trim().length < 2) { setTreffer([]); return; }
    const t = setTimeout(() => api(`/api/verwaltung/datenschutz/personen?q=${encodeURIComponent(such.trim())}`).then(setTreffer).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [such]);
  const speichern = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api("/api/verwaltung/datenschutz", { methode: "PATCH", daten: f }); zeige("Fristen gespeichert"); z.neu(); } catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  const jetzt = async () => {
    setBusy(true);
    try { const r = await api("/api/verwaltung/datenschutz/aufraeumen", { methode: "POST", daten: {} }); zeige(`Aufgeräumt: ${zusammenfassen(r)}`); z.neu(); } catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  return <Laden zustand={z}>{(d) => <section className="core-karte">
    <h2>Datenschutz</h2>
    <p className="leise" style={{ margin: 0 }}>Daten werden nur so lange behalten wie nötig. RESCOOL löscht einmal am Tag, was älter ist als die Frist. 0 heisst: nie automatisch löschen. Zeugnisnoten vor dem Löschen in die Schulverwaltung übertragen (Export oben).</p>
    {f && <form className="core-fristen" onSubmit={speichern}>
      {FRISTEN.map(([k, titel, text]) => <label key={k} className="core-frist">
        <span><b>{titel}</b>{text && <small className="leise">{text}</small>}</span>
        <span className="core-frist-zahl"><input type="number" min="0" max="240" value={f[k] ?? 0} onChange={(e) => setF({ ...f, [k]: e.target.value === "" ? "" : Number(e.target.value) })} /> Monate</span>
      </label>)}
      <div className="reihe" style={{ flexWrap: "wrap" }}>
        <button className="knopf haupt-knopf" disabled={busy}>Fristen speichern</button>
        <button type="button" className="knopf" disabled={busy} onClick={jetzt}>Jetzt aufräumen</button>
      </div>
    </form>}
    <p className="leise core-tipp">Fällig nach den gespeicherten Fristen: {zusammenfassen(d.vorschau)}. {d.zuletzt ? <>Zuletzt aufgeräumt {new Date(d.zuletzt).toLocaleString("de-CH")}: {zusammenfassen(d.ergebnis)}.</> : "Noch nie aufgeräumt."} Ausgetreten (noch gespeichert): {d.ausgetreten}.</p>

    <div className="core-weg">
      <div className="core-weg-kopf"><b>KI beim Umwandeln von Prüfungen</b></div>
      <p>Lehrpersonen können eine bestehende Prüfung (Word oder PDF) in Aufgaben umwandeln lassen. Mit KI geht dafür nur der Text der Prüfung an einen KI-Dienst in den USA, nie Daten von Schülerinnen und Schülern. Ohne KI wandelt RESCOOL mit festen Regeln um, alles bleibt in der Schweiz.</p>
      <label className="check"><input type="checkbox" checked={d.ki.erlaubt} disabled={busy}
        onChange={async (e) => { setBusy(true); try { await api("/api/verwaltung/datenschutz/ki", { methode: "PUT", daten: { erlaubt: e.target.checked } }); zeige(e.target.checked ? "KI erlaubt" : "KI gesperrt"); z.neu(); } catch (x) { zeige(x.message, true); } setBusy(false); }} />
        KI für die ganze Schule erlauben</label>
      {!d.ki.eingerichtet && <p className="leise">Auf diesem Server ist keine KI eingerichtet. Die Einstellung gilt, sobald sie eingerichtet ist.</p>}
    </div>

    <div className="core-weg">
      <div className="core-weg-kopf"><b>Zugriffe durch RESCOOL</b></div>
      <p>Muss das RESCOOL-Team für den Betrieb oder auf Ihre Anfrage hin Daten Ihrer Schule ansehen, steht es hier: wann, wer, warum und welche Daten. Die Liste kann niemand an der Schule ändern.</p>
      {d.zugriffe.length === 0 ? <p className="leise">Bisher keine Zugriffe.</p> :
        <ul className="core-zugriffe">{d.zugriffe.map((z, i) => <li key={i}>
          <b>{new Date(z.zeit).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" })}, {z.person}</b>
          <span>{z.grund}{z.anfrage_von ? ` (Anfrage von ${z.anfrage_von})` : ""}</span>
          {z.umfang && <small className="leise">{z.umfang}</small>}
        </li>)}</ul>}
    </div>

    <div className="core-weg">
      <div className="core-weg-kopf"><b>Auskunft über eine Person</b></div>
      <p>Wer wissen will, welche Daten RESCOOL über sie oder ihr Kind speichert, bekommt sie hier als Datei. Jede Person kann ihre eigenen Daten auch selbst unter «Mein Konto» herunterladen.</p>
      <label className="feld">Person suchen<input value={such} onChange={(e) => setSuch(e.target.value)} placeholder="Name, E-Mail oder Nummer" /></label>
      {treffer.length > 0 && <ul className="core-treffer">{treffer.map((p) => <li key={p.id}>
        <span>{p.nachname} {p.vorname}{p.status === "ausgetreten" && <span className="chip">ausgetreten</span>} <small className="leise">{p.email}</small></span>
        <a className="knopf klein-knopf" href={`/api/verwaltung/datenschutz/personen/${p.id}/daten`} download>Daten herunterladen</a>
      </li>)}</ul>}
    </div>
    <p className="leise core-tipp">Vorlagen für Auftragsbearbeitungsvertrag, technische und organisatorische Massnahmen und Verzeichnis der Bearbeitungstätigkeiten: beim RESCOOL-Team anfragen.</p>
  </section>}</Laden>;
}
