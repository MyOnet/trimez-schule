// Übersicht: Einrichtung der Schule (Administration) und Übungsklasse (Lehrpersonen)
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useLaden, Dialog, useMeldung } from "../ui.jsx";

export function EinrichtungHinweis({ kurz }) {
  const z = useLaden("/api/einrichtung");
  const d = z.daten;
  if (!d || d.fertig === d.total) return null;
  const n = d.schritte.find((s) => s.id === d.naechster);
  return <Link to={`/s/${kurz}/core/einrichtung`} className="einstieg-band">
    <span className="einstieg-zahl"><b>{d.fertig}</b>/{d.total}</span>
    <span><b>Einrichtung der Schule</b>{n ? <> Als Nächstes: {n.titel}</> : null}</span>
    <span className="einstieg-pfeil" aria-hidden="true">›</span>
  </Link>;
}

export function Uebungsklasse({ kurz }) {
  const z = useLaden("/api/uebungsklasse");
  const meld = useMeldung();
  const [busy, setBusy] = useState(false);
  const [zugang, setZugang] = useState(null);
  const [weg, setWeg] = useState(false);
  const k = z.daten && z.daten.klasse;
  const anlegen = async () => { setBusy(true); try { await api("/api/uebungsklasse", { methode: "POST", daten: {} }); z.neu(); meld("Übungsklasse angelegt"); } catch (x) { meld(x.message, true); } setBusy(false); };
  const zugangHolen = async (p) => { try { setZugang({ ...(await api(`/api/uebungsklasse/zugang/${p.id}`, { methode: "POST", daten: {} })), name: p.vorname }); } catch (x) { meld(x.message, true); } };
  const loeschen = async () => { try { await api("/api/uebungsklasse", { methode: "DELETE" }); setWeg(false); z.neu(); meld("Übungsklasse gelöscht"); } catch (x) { meld(x.message, true); } };
  if (!z.daten) return null;
  return <section className="abschnitt uebung" aria-labelledby="h-uebung">
    <div className="abschnitt-kopf"><h2 id="h-uebung">Übungsklasse</h2><p>Alles gefahrlos ausprobieren. Zählt nirgends.</p></div>
    {!k ? <div className="uebung-leer">
      <p>Eine eigene Klasse mit vier Übungsschülerinnen und -schülern und einer Beispielprüfung. Sie können die Prüfung selbst aus Schülersicht schreiben, korrigieren und zurückgeben.</p>
      <button className="knopf haupt-knopf" disabled={busy} onClick={anlegen}>{busy ? "Wird angelegt …" : "Übungsklasse anlegen"}</button>
    </div> : <div className="uebung-karte">
      <div className="uebung-kopf">
        <div><b>{k.name}</b><span className="leise">{k.fach}</span></div>
        <div className="reihe">
          {k.unterricht_id && <Link className="knopf klein-knopf" to={`/s/${kurz}/pruefungen`}>Prüfungen</Link>}
          {k.unterricht_id && <Link className="knopf klein-knopf" to={`/s/${kurz}/unterricht/${k.unterricht_id}/lektion`}>Lektion</Link>}
          <button className="knopf klein-knopf leise-knopf" onClick={() => setWeg(true)}>Löschen</button>
        </div>
      </div>
      <ul className="uebung-personen">{k.schueler.map((p) => <li key={p.id}>
        <span className="uebung-ini" aria-hidden="true">{p.vorname[0]}</span>
        <span>{p.vorname} {p.nachname}</span>
        <button className="knopf klein-knopf" onClick={() => zugangHolen(p)}>{p.zugang ? "Neues Passwort" : "Zugang"}</button>
      </li>)}</ul>
      <p className="leise klein">Mit dem Zugang in einem privaten Fenster oder auf einem zweiten Gerät anmelden, dann mit dem Startcode der Prüfung beitreten.</p>
    </div>}
    <Dialog offen={!!zugang} titel={zugang ? `Zugang für ${zugang.name}` : ""} onZu={() => setZugang(null)} fuss={<button className="knopf haupt-knopf" onClick={() => setZugang(null)}>Fertig</button>}>
      {zugang && <div className="stapel">
        <p>Wird nur jetzt angezeigt. Ein neues Passwort lässt sich jederzeit erzeugen.</p>
        <dl className="uebung-zugang"><dt>E-Mail</dt><dd><code>{zugang.email}</code></dd><dt>Passwort</dt><dd><code>{zugang.passwort}</code></dd></dl>
        <button className="knopf" onClick={() => navigator.clipboard && navigator.clipboard.writeText(`${zugang.email}\n${zugang.passwort}`).then(() => meld("Kopiert"))}>Beides kopieren</button>
      </div>}
    </Dialog>
    <Dialog offen={weg} titel="Übungsklasse löschen?" onZu={() => setWeg(false)} fuss={<><button className="knopf" onClick={() => setWeg(false)}>Abbrechen</button><button className="knopf haupt-knopf" onClick={loeschen}>Löschen</button></>}>
      <p>Die Klasse, die Übungspersonen und alle Prüfungen darin werden gelöscht. Danach lässt sich jederzeit eine neue anlegen.</p>
    </Dialog>
  </section>;
}
