// Wahl- und Freifächer: Schüler/innen geben Wünsche in Reihenfolge an; die Administration verwaltet Runden, teilt zu, bildet Kurse.
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useLaden, Laden, Dialog, useMeldung } from "../ui.jsx";
import { useIch } from "../App.jsx";
import { t, locale } from "../sprache/index.js";
import "./mitwirkung.css";

const TAGE = () => ["", t("Mo"), t("Di"), t("Mi"), t("Do"), t("Fr"), t("Sa")];
const zeitText = (z) => (z || []).map((x) => `${TAGE()[x.tag]} ${x.lektion}.`).join(", ");
const datum = (d) => (d ? new Date(d + "T12:00:00").toLocaleDateString(locale()) : "");

export default function Wahlen() {
  const ich = useIch();
  const verwalten = ich.rechte["schuljahr.verwalten"];
  return <div className="seite">
    <div className="kopf"><div><h1>{t("Wahl- und Freifächer")}</h1>
      <p className="leise">{verwalten ? t("Runden anlegen, Angebote erfassen, Wahl öffnen, zuteilen und Kurse bilden.") : t("Geben Sie Ihre Wünsche in der Reihenfolge an, die Ihnen am liebsten ist.")}</p></div></div>
    {ich.rollen.includes("schueler") && <Meine />}
    {verwalten && <Verwaltung />}
    {!verwalten && !ich.rollen.includes("schueler") && <div className="leer"><b>{t("Gerade ist keine Wahl offen.")}</b></div>}
  </div>;
}

function Meine() {
  const z = useLaden("/api/meine-wahlen");
  return <Laden zustand={z}>{(l) => l.length ? <div className="stapel">{l.map((r) => <Runde key={r.id} r={r} fertig={z.neu} />)}</div>
    : <div className="leer"><b>{t("Gerade ist keine Wahl offen.")}</b></div>}</Laden>;
}

function Runde({ r, fertig }) {
  const [w, setW] = useState(r.wuensche); const meld = useMeldung();
  useEffect(() => setW(r.wuensche), [r]);
  const name = (id) => (r.angebote.find((a) => a.id === id) || {}).titel;
  const umschalten = (id) => setW(w.includes(id) ? w.filter((x) => x !== id) : w.length < r.prioritaeten ? [...w, id] : w);
  const verschieben = (i, d) => { const n = [...w]; [n[i], n[i + d]] = [n[i + d], n[i]]; setW(n); };
  const speichern = async () => { try { await api(`/api/wahlrunden/${r.id}/meine-wahl`, { methode: "PUT", daten: { wuensche: w } }); meld(t("Ihre Wünsche sind gespeichert.")); fertig(); } catch (x) { meld(x.message, true); } };
  return <section className="karte stapel">
    <div><h2>{r.titel}</h2><p className="leise klein">{r.art === "frei" ? t("Freifach") : t("Wahlfach")} · {t("Schuljahr {jahr}", { jahr: r.schuljahr })}{r.offen_bis ? ` · ${t("Wahl bis {datum}", { datum: datum(r.offen_bis) })}` : ""}</p></div>
    {r.status !== "offen" ? <div className="hinweis">{r.zugeteilt.length ? t("Zugeteilt: {kurse}", { kurse: r.zugeteilt.map(name).join(", ") }) : r.status === "zugeteilt" || r.status === "abgeschlossen" ? t("Sie haben keinen Platz bekommen. Bitte melden Sie sich bei der Administration.") : t("Die Wahl ist geschlossen.")}</div> : <>
      <p className="klein">{t("Wählen Sie bis zu {n} Angebote; die Reihenfolge der Auswahl ist Ihre Rangfolge.", { n: r.prioritaeten })}</p>
      <div className="wahl-angebote">{r.angebote.map((a) => { const p = w.indexOf(a.id);
        return <button key={a.id} type="button" className={"wahl-angebot" + (p >= 0 ? " an" : "")} aria-pressed={p >= 0} onClick={() => umschalten(a.id)} disabled={!r.offen}>
          <span className="wahl-rang" aria-hidden="true">{p >= 0 ? p + 1 : ""}</span>
          <span><b>{a.titel}</b>{a.beschreibung && <small>{a.beschreibung}</small>}{a.zeiten && a.zeiten.length > 0 && <small>{zeitText(a.zeiten)}</small>}</span>
        </button>; })}</div>
      {w.length > 0 && <ol className="wahl-reihe">{w.map((id, i) => <li key={id}><span>{name(id)}</span>
        <button className="knopf leise-knopf klein-knopf" disabled={i === 0} onClick={() => verschieben(i, -1)} aria-label={t("Nach oben")}>↑</button>
        <button className="knopf leise-knopf klein-knopf" disabled={i === w.length - 1} onClick={() => verschieben(i, 1)} aria-label={t("Nach unten")}>↓</button></li>)}</ol>}
      <button className="knopf haupt-knopf" style={{ justifySelf: "start" }} disabled={!r.offen} onClick={speichern}>{t("Wünsche speichern")}</button>
    </>}
  </section>;
}

/* ---------- Administration ---------- */
const STATUS = () => ({ entwurf: t("Entwurf"), offen: t("Wahl offen"), zugeteilt: t("Zugeteilt"), abgeschlossen: t("Kurse gebildet") });
function Verwaltung() {
  const z = useLaden("/api/wahlrunden");
  const jahre = useLaden("/api/schuljahre");
  const [neu, setNeu] = useState(null); const [offen, setOffen] = useState(null); const meld = useMeldung();
  const anlegen = async () => { try { const r = await api("/api/wahlrunden", { methode: "POST", daten: { ...neu, stufen: String(neu.stufen || "").split(/[ ,]+/).filter(Boolean).map(Number) } }); setNeu(null); z.neu(); setOffen(r.id); } catch (x) { meld(x.message, true); } };
  return <section className="stapel">
    <div className="reihe"><h2 style={{ margin: 0, flex: 1 }}>{t("Wahlrunden")}</h2><button className="knopf haupt-knopf" onClick={() => setNeu({ titel: "", art: "wahl", anzahl: 1, prioritaeten: 3, stufen: "", schuljahr_id: "" })}>{t("Neue Runde")}</button></div>
    <Laden zustand={z}>{(l) => l.length ? <ul className="liste-einfach">{l.map((r) => <li key={r.id}>
      <div><b>{r.titel}</b><span className="leise klein">{r.art === "frei" ? t("Freifach") : t("Wahlfach")} · {r.schuljahr} · {t("{n} Angebote", { n: r.angebote })} · {t("{n} haben gewählt", { n: r.gewaehlt })}</span></div>
      <span className="chip">{STATUS()[r.status]}</span><button className="knopf klein-knopf" onClick={() => setOffen(r.id)}>{t("Öffnen")}</button>
    </li>)}</ul> : <p className="leise">{t("Noch keine Wahlrunde.")}</p>}</Laden>
    <Dialog offen={!!neu} titel={t("Neue Wahlrunde")} onZu={() => setNeu(null)} fuss={<><button className="knopf" onClick={() => setNeu(null)}>{t("Abbrechen")}</button><button className="knopf haupt-knopf" onClick={anlegen}>{t("Anlegen")}</button></>}>
      {neu && <div className="stapel">
        <label className="feld">{t("Titel")}<input value={neu.titel} onChange={(e) => setNeu({ ...neu, titel: e.target.value })} placeholder={t("z. B. Freifächer 2027/28")} /></label>
        <div className="zwei">
          <label className="feld">{t("Art")}<select value={neu.art} onChange={(e) => setNeu({ ...neu, art: e.target.value })}><option value="wahl">{t("Wahlfach (Pflicht)")}</option><option value="frei">{t("Freifach (freiwillig)")}</option></select></label>
          <label className="feld">{t("Kurse finden statt im Schuljahr")}<select value={neu.schuljahr_id} onChange={(e) => setNeu({ ...neu, schuljahr_id: e.target.value })}><option value="">–</option>{(jahre.daten || []).map((j) => <option key={j.id} value={j.id}>{j.bezeichnung}</option>)}</select></label>
        </div>
        <div className="zwei">
          <label className="feld">{t("Wer wählt (Stufe heute, z. B. 3 4)")}<input value={neu.stufen} onChange={(e) => setNeu({ ...neu, stufen: e.target.value })} placeholder={t("leer = alle")} /></label>
          <label className="feld">{t("Kurse pro Person")}<input type="number" min="1" max="6" value={neu.anzahl} onChange={(e) => setNeu({ ...neu, anzahl: e.target.value })} /></label>
        </div>
        <label className="feld">{t("Anzahl Wünsche")}<input type="number" min="1" max="6" value={neu.prioritaeten} onChange={(e) => setNeu({ ...neu, prioritaeten: e.target.value })} /></label>
      </div>}
    </Dialog>
    {offen && <RundeVerwalten id={offen} zu={() => { setOffen(null); z.neu(); }} />}
  </section>;
}

function RundeVerwalten({ id, zu }) {
  const z = useLaden(`/api/wahlrunden/${id}`, [id]);
  const faecher = useLaden("/api/faecher");
  const personen = useLaden("/api/personen?rolle=lehrperson");
  const meld = useMeldung();
  const [ang, setAng] = useState(null); const [busy, setBusy] = useState(false);
  const tun = async (f, text) => { setBusy(true); try { const r = await f(); if (text) meld(typeof text === "function" ? text(r) : text); z.neu(); } catch (x) { meld(x.message, true); } setBusy(false); };
  const lps = Array.isArray(personen.daten) ? personen.daten : (personen.daten && personen.daten.personen) || [];
  return <Dialog offen titel={z.daten ? z.daten.titel : t("Wahlrunde")} onZu={zu} fuss={<button className="knopf" onClick={zu}>{t("Schliessen")}</button>}>
    <Laden zustand={z}>{(r) => <div className="stapel wahl-verwalten">
      <p className="leise klein">{STATUS()[r.status]} · {t("{a} von {b} haben gewählt", { a: r.gewaehlt, b: r.berechtigt })}</p>
      <table className="aw-tabelle"><thead><tr><th>{t("Angebot")}</th><th className="zahl">{t("1. Wunsch")}</th><th className="zahl">{t("genannt")}</th><th className="zahl">{t("Plätze")}</th><th className="zahl">{t("zugeteilt")}</th><th /></tr></thead>
        <tbody>{r.angebote.map((a) => <tr key={a.id}><th scope="row">{a.titel}<small className="leise" style={{ display: "block" }}>{[a.fach, a.lehrperson, zeitText(a.zeiten)].filter(Boolean).join(" · ")}</small></th>
          <td className="zahl">{a.erste_wahl}</td><td className="zahl">{a.genannt}</td><td className="zahl">{a.min}–{a.max}</td><td className={"zahl" + (r.status !== "offen" && r.status !== "entwurf" && a.zugeteilt < a.min ? " aw-warn" : "")}>{a.zugeteilt}</td>
          <td>{r.status !== "abgeschlossen" && <button className="knopf klein-knopf leise-knopf" onClick={() => setAng({ ...a, zeitenText: zeitText(a.zeiten) })}>{t("Bearbeiten")}</button>}</td></tr>)}</tbody></table>
      {r.status !== "abgeschlossen" && <button className="knopf klein-knopf" style={{ justifySelf: "start" }} onClick={() => setAng({ titel: "", beschreibung: "", min: 8, max: 24, fach_id: "", lehrperson_id: "", zeitenText: "", raum: "" })}>{t("Angebot hinzufügen")}</button>}
      {r.ohneZuteilung && r.ohneZuteilung.length > 0 && <div className="hinweis">{t("Ohne Platz: {namen}", { namen: r.ohneZuteilung.slice(0, 20).map((p) => `${p.vorname} ${p.nachname} (${p.klasse})`).join(", ") })}</div>}
      <div className="reihe">
        {r.status === "entwurf" && <button className="knopf haupt-knopf" disabled={busy} onClick={() => tun(() => api(`/api/wahlrunden/${id}`, { methode: "PATCH", daten: { status: "offen" } }), t("Die Wahl ist offen. Die Schüler/innen bekommen eine Mitteilung."))}>{t("Wahl öffnen")}</button>}
        {(r.status === "offen" || r.status === "zugeteilt") && <button className="knopf haupt-knopf" disabled={busy} onClick={() => tun(() => api(`/api/wahlrunden/${id}/zuteilen`, { methode: "POST", daten: {} }), (x) => t("Zugeteilt: {erste} bekommen ihren ersten Wunsch, {ohne} ohne Platz.", { erste: x.ersterWunsch, ohne: x.ohneZuteilung }) + (x.weggefallen.length ? " " + t("Weggefallen: {liste}", { liste: x.weggefallen.join(", ") }) : ""))}>{r.status === "zugeteilt" ? t("Neu zuteilen") : t("Zuteilen")}</button>}
        {r.status === "zugeteilt" && <button className="knopf" disabled={busy} onClick={() => tun(() => api(`/api/wahlrunden/${id}/kurse`, { methode: "POST", daten: {} }), (x) => t("{k} Kurse mit {n} Teilnehmenden gebildet.", { k: x.kurse, n: x.teilnehmende }))}>{t("Kurse bilden")}</button>}
      </div>
    </div>}</Laden>
    <Dialog offen={!!ang} titel={ang && ang.id ? t("Angebot bearbeiten") : t("Neues Angebot")} onZu={() => setAng(null)} fuss={<>
      {ang && ang.id && <button className="knopf leise-knopf" onClick={() => tun(() => api(`/api/wahlangebote/${ang.id}`, { methode: "DELETE" }), t("Entfernt")).then(() => setAng(null))}>{t("Entfernen")}</button>}
      <button className="knopf" onClick={() => setAng(null)}>{t("Abbrechen")}</button>
      <button className="knopf haupt-knopf" onClick={() => {
        const zeiten = String(ang.zeitenText || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const m = /^(\S+)\s+(\d+)/.exec(s); const tag = m ? TAGE().findIndex((x) => x && x.toLowerCase() === m[1].toLowerCase()) : -1; return tag > 0 ? { tag, lektion: Number(m[2]) } : null; }).filter(Boolean);
        const daten = { ...ang, zeiten };
        tun(() => api(ang.id ? `/api/wahlangebote/${ang.id}` : `/api/wahlrunden/${id}/angebote`, { methode: ang.id ? "PUT" : "POST", daten }), t("Gespeichert")).then(() => setAng(null));
      }}>{t("Speichern")}</button></>}>
      {ang && <div className="stapel">
        <label className="feld">{t("Titel")}<input value={ang.titel} onChange={(e) => setAng({ ...ang, titel: e.target.value })} /></label>
        <label className="feld">{t("Beschreibung")}<textarea rows={3} value={ang.beschreibung} onChange={(e) => setAng({ ...ang, beschreibung: e.target.value })} /></label>
        <div className="zwei">
          <label className="feld">{t("Fach (für den Kurs)")}<select value={ang.fach_id || ""} onChange={(e) => setAng({ ...ang, fach_id: e.target.value })}><option value="">–</option>{(faecher.daten || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <label className="feld">{t("Lehrperson")}<select value={ang.lehrperson_id || ""} onChange={(e) => setAng({ ...ang, lehrperson_id: e.target.value })}><option value="">–</option>{lps.map((p) => <option key={p.id} value={p.id}>{p.nachname} {p.vorname}</option>)}</select></label>
        </div>
        <div className="zwei">
          <label className="feld">{t("Mindestzahl")}<input type="number" min="0" value={ang.min} onChange={(e) => setAng({ ...ang, min: e.target.value })} /></label>
          <label className="feld">{t("Plätze")}<input type="number" min="1" value={ang.max} onChange={(e) => setAng({ ...ang, max: e.target.value })} /></label>
        </div>
        <div className="zwei">
          <label className="feld">{t("Zeiten (z. B. Mi 9, Mi 10)")}<input value={ang.zeitenText} onChange={(e) => setAng({ ...ang, zeitenText: e.target.value })} /></label>
          <label className="feld">{t("Zimmer")}<input value={ang.raum || ""} onChange={(e) => setAng({ ...ang, raum: e.target.value })} /></label>
        </div>
      </div>}
    </Dialog>
  </Dialog>;
}
