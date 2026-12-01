// CORE › Verwaltung › Export für die Schulverwaltung (schulNetz, Evento …): Zeugnisnoten und Absenzen
import { useEffect, useState } from "react";
import { useLaden, Laden, useMeldung } from "../../ui.jsx";

async function herunterladen(antwort, fallback) {
  if (!antwort.ok) { const d = await antwort.json().catch(() => ({})); throw new Error(d.fehler || "Das hat nicht geklappt."); }
  const name = /filename="([^"]+)"/.exec(antwort.headers.get("content-disposition") || "")?.[1] || fallback;
  const url = URL.createObjectURL(await antwort.blob());
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return antwort;
}

export default function Export() {
  const z = useLaden("/api/export/optionen");
  const zeige = useMeldung();
  const [w, setW] = useState({ klasse: "", semester: "", art: "noten" });
  const [bericht, setBericht] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (z.daten && !w.klasse) setW((x) => ({ ...x, klasse: z.daten.klassen[0]?.id || "", semester: z.daten.aktuell || "" })); }, [z.daten]);
  const holen = async (format, layout) => {
    setBusy(true);
    try { await herunterladen(await fetch(`/api/export/klassen/${w.klasse}?art=${w.art}&format=${format}&layout=${layout || "lang"}&semester=${w.semester}`, { credentials: "same-origin" }), `export.${format}`); zeige("Heruntergeladen"); }
    catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  const vorlage = async (datei) => {
    if (!datei) return;
    setBusy(true); setBericht(null);
    try {
      const f = new FormData(); f.append("art", w.art); f.append("semester", w.semester); f.append("datei", datei);
      const r = await herunterladen(await fetch(`/api/export/klassen/${w.klasse}/vorlage`, { method: "POST", body: f, headers: { "x-schule": "1" }, credentials: "same-origin" }), "vorlage.xlsx");
      setBericht(JSON.parse(decodeURIComponent(r.headers.get("x-bericht") || "%7B%7D")));
    } catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  return <Laden zustand={z}>{(d) => <section className="core-karte">
    <h2>Export für die Schulverwaltung</h2>
    <p className="leise" style={{ margin: 0 }}>Zeugnisnoten und Absenzen für schulNetz, Evento oder eine andere Schulverwaltung. Am sichersten: die Import-Vorlage Ihrer Schulverwaltung herunterladen und hier ausfüllen lassen.</p>
    <div className="reihe">
      <label className="feld" style={{ flex: 1 }}>Klasse<select value={w.klasse} onChange={(e) => setW({ ...w, klasse: e.target.value })}>{d.klassen.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
      <label className="feld" style={{ flex: 1 }}>Semester<select value={w.semester} onChange={(e) => setW({ ...w, semester: e.target.value })}>{d.semester.map((s) => <option key={s.id} value={s.id}>{s.bezeichnung}, {s.nr}. Semester</option>)}</select></label>
      <label className="feld" style={{ flex: 1 }}>Was<select value={w.art} onChange={(e) => setW({ ...w, art: e.target.value })}><option value="noten">Zeugnisnoten</option><option value="absenzen">Absenzen</option></select></label>
    </div>
    <div className="reihe" style={{ flexWrap: "wrap" }}>
      <label className={"knopf haupt-knopf" + (busy ? " deaktiviert" : "")}>Vorlage ausfüllen …<input type="file" accept=".xlsx" hidden disabled={busy} onChange={(e) => { vorlage(e.target.files[0]); e.target.value = ""; }} /></label>
      {w.art === "noten" ? <>
        <button className="knopf" disabled={busy} onClick={() => holen("xlsx", "lang")}>Excel: eine Zeile pro Note</button>
        <button className="knopf" disabled={busy} onClick={() => holen("xlsx", "breit")}>Excel: Fächer als Spalten</button>
      </> : <button className="knopf" disabled={busy} onClick={() => holen("xlsx")}>Excel</button>}
      <button className="knopf leise-knopf" disabled={busy} onClick={() => holen("csv", "lang")}>CSV</button>
    </div>
    {bericht && <div className="hinweis">
      <b>{bericht.gefuellt} {w.art === "noten" ? "Noten" : "Personen"} eingetragen.</b> Erkannte Spalten: {[...(bericht.spalten || []), bericht.faecher ? `${bericht.faecher} Fächer` : null].filter(Boolean).join(", ")}.
      {bericht.unbekannt?.length > 0 && <> In der Vorlage, aber nicht in der Klasse: {bericht.unbekannt.join(", ")}.</>}
      {bericht.fehlen?.length > 0 && bericht.fehlen.length < 40 && <> Nicht in der Vorlage: {bericht.fehlen.join(", ")}.</>}
    </div>}
    <p className="leise core-tipp">Erkannte Spaltentitel: Nummer (oder Personen-Nr.), Name, Vorname, Klasse, Fach, Note, Entschuldigt, Unentschuldigt, Offen, Verspätungen, oder Fächer als Spalten (Kürzel oder Name). Personen werden über die Nummer aus der Schulverwaltung gefunden, sonst über Name und Vorname. Die übrigen Spalten bleiben unverändert.</p>
  </section>}</Laden>;
}
