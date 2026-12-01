// CORE › Verwaltung › Lernumgebung: Sperre nach Stundenplan ein- oder ausschalten
import { api } from "../../api.js";
import { useLaden, Laden, useMeldung } from "../../ui.jsx";

export default function Lernumgebung() {
  const z = useLaden("/api/verwaltung/lernumgebung");
  const zeige = useMeldung();
  const setzen = async (an) => { try { await api("/api/verwaltung/lernumgebung", { methode: "PUT", daten: { stundenplan_sperre: an } }); zeige(an ? "Sperre nach Stundenplan eingeschaltet" : "Sperre nach Stundenplan ausgeschaltet"); z.neu(); } catch (x) { zeige(x.message, true); } };
  return <Laden zustand={z}>{(d) => <section className="core-karte">
    <h2>Lernumgebung</h2>
    <div className="core-weg">
      <div className="core-weg-kopf"><b>Während des Stundenplans sperren</b>
        <label className="core-schalter" style={{ marginLeft: "auto" }}><input type="checkbox" checked={d.stundenplan_sperre} onChange={(e) => setzen(e.target.checked)} />{d.stundenplan_sperre ? "an" : "aus"}</label></div>
      <p>In jeder Lektion des Stundenplans wechselt RESCOOL auf den Geräten der Schülerinnen und Schüler von selbst in den gesperrten Modus und gibt das Gerät nach der Lektion wieder frei. Nicht in den Ferien und nicht bei Ausfall. Startet die Lehrperson selbst eine Lektion, gilt deren Einstellung, und sie kann einzelne entlassen.</p>
      <p className="leise" style={{ margin: 0 }}>Die Lehrperson sieht in der Übersicht, wer gesperrt ist, wer nicht und bei wem RESCOOL nicht läuft. Wird RESCOOL beendet, startet es innert einer Minute wieder. Für Geräte der Schule gibt es zusätzlich den Kiosk: RESCOOL ist dann der ganze Computer.</p>
    </div>
  </section>}</Laden>;
}
