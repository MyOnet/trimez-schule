// CORE › Vertretungen: Abwesenheit melden (Lehrperson) bzw. Vertretungen organisieren (Schulleitung)
import { useState } from "react";
import { api } from "../../api.js";
import { useLaden, Laden, Dialog, useMeldung } from "../../ui.jsx";

const GRUENDE = [["krank", "Krankheit"], ["weiterbildung", "Weiterbildung"], ["urlaub", "Urlaub"], ["anlass", "Schulanlass"], ["andere", "Anderes"]];
const STAND = { offen: ["offen", "rot"], mitlehrperson: ["Mitlehrperson da", "gelb"], vertreten: ["vertreten", "gruen"], ausfall: ["fällt aus", ""] };
const plusTag = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const heuteISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
const tagLang = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
const tagKurz = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "numeric" });
const zeitraum = (a) => `${tagKurz(a.von)}${a.bis !== a.von ? ` bis ${tagKurz(a.bis)}` : ""}${a.von_lektion ? `, ${a.von_lektion}.${a.bis_lektion !== a.von_lektion ? `–${a.bis_lektion}.` : ""} Lektion` : ""}`;

export default function Vertretungen({ darf }) {
  return darf.aendern ? <Planung /> : <Meine />;
}

/* ---------- Lehrperson: eigene Abwesenheit ---------- */
function Meine() {
  const z = useLaden("/api/core/abwesenheiten/meine");
  const zeige = useMeldung();
  const loeschen = async (id) => { try { await api(`/api/core/abwesenheiten/${id}`, { methode: "DELETE" }); zeige("Abwesenheit gelöscht"); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <div className="core-vertretung">
    <section className="core-karte">
      <h2>Abwesenheit melden</h2>
      <p className="leise" style={{ margin: 0 }}>Die Schulleitung sieht sofort, welche Lektionen betroffen sind, und organisiert die Vertretung. Den Grund bitte nur grob angeben.</p>
      <AbwesenheitForm onFertig={(n) => { zeige(`Gemeldet, ${n} ${n === 1 ? "Lektion" : "Lektionen"} betroffen`); z.neu(); }} />
    </section>
    <Laden zustand={z}>{(d) => <section className="core-karte">
      <h2>Gemeldet</h2>
      {d.abwesenheiten.length ? <ul className="core-liste">{d.abwesenheiten.map((a) => <li key={a.id}>
        <b>{zeitraum(a)}</b><span className="chip">{a.grund_text}</span>
        <span className="leise">{d.lektionen.filter((l) => l.abwesend.id === a.person_id && l.datum >= a.von && l.datum <= a.bis).map((l) => l.stand === "vertreten" ? `${l.lektion}. ${l.vertretung.kuerzel}` : null).filter(Boolean).join(", ") || ""}</span>
        <button className="knopf klein-knopf leise-knopf" style={{ marginLeft: "auto" }} onClick={() => loeschen(a.id)}>Zurückziehen</button>
      </li>)}</ul> : <p className="leise">Keine Abwesenheit in den nächsten zwei Monaten.</p>}
      {d.lektionen.length > 0 && <>
        <h3 className="core-unter">Ihre Lektionen in dieser Zeit</h3>
        <ul className="core-liste">{d.lektionen.map((l, i) => <Lektion key={i} l={l} />)}</ul>
      </>}
    </section>}</Laden>
  </div>;
}

function AbwesenheitForm({ personen, onFertig }) {
  const leer = { person_id: "", von: heuteISO(), bis: "", teil: false, von_lektion: "", bis_lektion: "", grund: "krank", notiz: "" };
  const [f, setF] = useState(leer);
  const [busy, setBusy] = useState(false);
  const zeige = useMeldung();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const senden = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api("/api/core/abwesenheiten", { methode: "POST", daten: { person_id: f.person_id || undefined, von: f.von, bis: f.bis || f.von, grund: f.grund, notiz: f.notiz,
        von_lektion: f.teil ? f.von_lektion : "", bis_lektion: f.teil ? f.bis_lektion || f.von_lektion : "" } });
      setF(leer); onFertig(r.lektionen);
    } catch (x) { zeige(x.message, true); }
    setBusy(false);
  };
  return <form className="core-abw-form" onSubmit={senden}>
    {personen && <label className="feld">Lehrperson<select required value={f.person_id} onChange={set("person_id")}><option value="">wählen …</option>
      {personen.map((p) => <option key={p.id} value={p.id}>{p.nachname} {p.vorname}{p.kuerzel ? ` (${p.kuerzel})` : ""}</option>)}</select></label>}
    <div className="reihe">
      <label className="feld" style={{ flex: 1 }}>Von<input type="date" required value={f.von} onChange={set("von")} /></label>
      <label className="feld" style={{ flex: 1 }}>Bis<input type="date" min={f.von} value={f.bis} onChange={set("bis")} placeholder="gleicher Tag" /></label>
      <label className="feld" style={{ flex: 1 }}>Grund<select value={f.grund} onChange={set("grund")}>{GRUENDE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
    </div>
    <label className="core-schalter"><input type="checkbox" checked={f.teil} onChange={set("teil")} />Nur einzelne Lektionen</label>
    {f.teil && <div className="reihe">
      <label className="feld" style={{ flex: 1 }}>Ab Lektion<input type="number" min="1" max="16" required value={f.von_lektion} onChange={set("von_lektion")} /></label>
      <label className="feld" style={{ flex: 1 }}>Bis Lektion<input type="number" min={f.von_lektion || 1} max="16" value={f.bis_lektion} onChange={set("bis_lektion")} /></label>
    </div>}
    <label className="feld">Notiz für die Schulleitung<input maxLength={200} value={f.notiz} onChange={set("notiz")} placeholder="z. B. Material liegt im Fach" /></label>
    <div><button className="knopf haupt-knopf" disabled={busy}>Abwesenheit melden</button></div>
  </form>;
}

function Lektion({ l, onWaehlen }) {
  const [t, farbe] = STAND[l.stand] || [l.stand, ""];
  return <li className={"core-vlektion stand-" + l.stand}>
    <span className="core-nr">{l.lektion}.</span>
    <span className="leise core-vzeit">{l.zeit}</span>
    <span className="core-fach" style={{ "--f": l.farbe }}>{l.fach} {l.klasse}</span>
    {l.raum && <span className="leise">{l.raum}</span>}
    <span className="core-vwer">für <b>{l.abwesend.kuerzel || l.abwesend.name}</b></span>
    <span className={"chip " + farbe}>{t}{l.vertretung ? `: ${l.vertretung.kuerzel || l.vertretung.name}` : ""}</span>
    {onWaehlen && <button className="knopf klein-knopf" style={{ marginLeft: "auto" }} onClick={() => onWaehlen(l)}>{l.stand === "offen" || l.stand === "mitlehrperson" ? "Vertretung wählen" : "Ändern"}</button>}
  </li>;
}

/* ---------- Schulleitung: Planung ---------- */
function Planung() {
  const [von, setVon] = useState(heuteISO());
  const bis = plusTag(von, 13);
  const z = useLaden(`/api/core/vertretungen?von=${von}&bis=${bis}`);
  const personal = useLaden("/api/core/personal");
  const zeige = useMeldung();
  const [wahl, setWahl] = useState(null);
  const [neu, setNeu] = useState(false);
  const abwLoeschen = async (id) => { try { await api(`/api/core/abwesenheiten/${id}`, { methode: "DELETE" }); zeige("Abwesenheit gelöscht"); z.neu(); } catch (x) { zeige(x.message, true); } };
  const restAusfall = async (tag) => { try { const r = await api("/api/core/vertretungen/rest-ausfall", { methode: "POST", daten: { von: tag, bis: tag } }); zeige(`${r.ausfall} ${r.ausfall === 1 ? "Lektion fällt" : "Lektionen fallen"} aus`); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <div className="core-vertretung">
    <div className="core-leiste">
      <div className="reihe" style={{ alignItems: "center" }}>
        <button className="knopf klein-knopf leise-knopf" onClick={() => setVon(plusTag(von, -7))} aria-label="Eine Woche zurück">‹</button>
        <input type="date" value={von} onChange={(e) => e.target.value && setVon(e.target.value)} aria-label="Ab Datum" />
        <button className="knopf klein-knopf leise-knopf" onClick={() => setVon(plusTag(von, 7))} aria-label="Eine Woche vor">›</button>
        {von !== heuteISO() && <button className="knopf klein-knopf leise-knopf" onClick={() => setVon(heuteISO())}>Heute</button>}
      </div>
      <button className="knopf haupt-knopf" onClick={() => setNeu(true)}>Abwesenheit erfassen</button>
    </div>
    <Laden zustand={z}>{(d) => {
      const tage = [...new Set(d.lektionen.map((l) => l.datum))];
      return <>
        <section className="core-karte">
          <h2>{d.offen ? `${d.offen} ${d.offen === 1 ? "Lektion" : "Lektionen"} ohne Vertretung` : "Alle Lektionen sind geregelt"}</h2>
          {d.abwesenheiten.length ? <ul className="core-liste">{d.abwesenheiten.map((a) => <li key={a.id}>
            <b>{a.kuerzel || `${a.vorname} ${a.nachname}`}</b><span>{a.vorname} {a.nachname}</span><span className="leise">{zeitraum(a)}</span><span className="chip">{a.grund_text}</span>
            {a.notiz && <span className="leise">«{a.notiz}»</span>}
            <button className="knopf klein-knopf leise-knopf" style={{ marginLeft: "auto" }} onClick={() => abwLoeschen(a.id)}>Löschen</button>
          </li>)}</ul> : <p className="leise">In den nächsten zwei Wochen ist niemand abwesend gemeldet.</p>}
        </section>
        {tage.map((t) => {
          const ls = d.lektionen.filter((l) => l.datum === t);
          const offen = ls.filter((l) => l.stand === "offen").length;
          return <section key={t} className="core-karte">
            <div className="core-vtag"><h2>{tagLang(t)}</h2>{offen > 0 && <button className="knopf klein-knopf leise-knopf" onClick={() => restAusfall(t)}>{offen === 1 ? "Ausfallen lassen" : `Alle ${offen} ausfallen lassen`}</button>}</div>
            <ul className="core-liste">{ls.map((l, i) => <Lektion key={i} l={l} onWaehlen={setWahl} />)}</ul>
          </section>;
        })}
      </>;
    }}</Laden>
    <Dialog offen={neu} titel="Abwesenheit erfassen" onZu={() => setNeu(false)}>
      {personal.daten && <AbwesenheitForm personen={personal.daten.personal} onFertig={(n) => { zeige(`Erfasst, ${n} ${n === 1 ? "Lektion" : "Lektionen"} betroffen`); setNeu(false); z.neu(); }} />}
    </Dialog>
    {wahl && <Waehlen l={wahl} onZu={() => setWahl(null)} onFertig={() => { setWahl(null); z.neu(); }} />}
  </div>;
}

function Waehlen({ l, onZu, onFertig }) {
  const z = useLaden(`/api/core/vertretungen/vorschlaege?datum=${l.datum}&lektion=${l.lektion}&unterricht_id=${l.unterricht_id}`);
  const zeige = useMeldung();
  const [text, setText] = useState(l.text || "");
  const [busy, setBusy] = useState(false);
  const tun = async (daten, meldung) => {
    setBusy(true);
    try { await api("/api/core/vertretungen", { methode: "POST", daten: { datum: l.datum, lektion: l.lektion, unterricht_id: l.unterricht_id, raum: l.raum, text, ...daten } }); zeige(meldung); onFertig(); }
    catch (x) { zeige(x.message, true); setBusy(false); }
  };
  const aufheben = async () => { setBusy(true); try { await api(`/api/core/vertretungen/${l.aenderung_id}`, { methode: "DELETE" }); zeige("Wieder offen"); onFertig(); } catch (x) { zeige(x.message, true); setBusy(false); } };
  return <Dialog offen titel={`${l.fach} ${l.klasse}, ${tagKurz(l.datum)}, ${l.lektion}. Lektion`} onZu={onZu}
    fuss={<>{l.aenderung_id && <button className="knopf leise-knopf" disabled={busy} onClick={aufheben}>Wieder offen</button>}
      <button className="knopf" disabled={busy} onClick={() => tun({ art: "ausfall" }, "Lektion fällt aus")}>Fällt aus</button>
      <button className="knopf leise-knopf" onClick={onZu}>Schliessen</button></>}>
    <label className="feld">Auftrag oder Hinweis für die Klasse<input maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. Lesen S. 40–52, Arbeitsblatt im Material" /></label>
    <Laden zustand={z}>{(v) => v.length ? <ul className="core-vorschlaege">{v.map((p, i) => <li key={p.id}>
      <div><b>{p.name}</b>{p.kuerzel && <span className="leise"> {p.kuerzel}</span>}{i === 0 && <span className="chip gruen">passt am besten</span>}
        <div className="core-gruende">{p.gruende.length ? p.gruende.map((g) => <span key={g}>{g}</span>) : <span>frei</span>}</div></div>
      <button className="knopf klein-knopf haupt-knopf" disabled={busy} onClick={() => tun({ art: "vertretung", vertretung_id: p.id }, `${p.kuerzel || p.name} vertritt`)}>Einteilen</button>
    </li>)}</ul> : <p className="leise">In dieser Lektion ist keine Lehrperson frei.</p>}</Laden>
  </Dialog>;
}
