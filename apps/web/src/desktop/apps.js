// Die Apps auf dem RESCOOL-Desktop. Jede Seite der Plattform gehört zu genau einer App (erstes Stück der Adresse).
// farbe: Verlauf des App-Symbols; dunkel: Symbol dunkel statt weiss (helle Kacheln).
import { t } from "../sprache/index.js";

export const APPS = {
  start:        { titel: "Übersicht",     sym: "start",      farbe: ["#2C3FC4", "#5A6DF2"], gr: [980, 680] },
  mitteilungen: { titel: "Mitteilungen",  sym: "glocke",     farbe: ["#E9892B", "#F6B54A"], gr: [820, 620] },
  pulse:        { titel: "PULSE",         sym: "pulse",      farbe: ["#3240D6", "#7B5CF2"], gr: [1040, 680] },
  luma:         { titel: "LUMA",          sym: "luma",       farbe: ["#FFC21F", "#FFE36B"], dunkel: true, gr: [940, 680] },
  kalender:     { titel: "Kalender",      sym: "kalender",   farbe: ["#E2483A", "#F57D62"], gr: [1080, 720] },
  gespraeche:   { titel: "Gespräche",     sym: "gespraeche", farbe: ["#5E6E0E", "#9AAE2E"], gr: [980, 700] },
  auftraege:    { titel: "Aufträge",      sym: "auftrag",    farbe: ["#0F8578", "#2EB8A6"], gr: [960, 680] },
  raum:         { titel: "Klassenräume",  sym: "raum",       farbe: ["#1C86CF", "#4FB7F2"], gr: [1000, 700] },
  notizbuch:    { titel: "Sheaf",         sym: "notizbuch",  farbe: ["#6A3FB5", "#9B6FE0"], gr: [1200, 780] },
  material:     { titel: "Material",      sym: "material",   farbe: ["#2F7A55", "#58AC7E"], gr: [980, 680] },
  pruefungen:   { titel: "Prüfungen",     sym: "pruefung",   farbe: ["#B83B26", "#E0644A"], gr: [1080, 720] },
  formulare:    { titel: "Formulare",     sym: "formular",   farbe: ["#C23A76", "#E8699E"], gr: [940, 680] },
  ablage:       { titel: "Ablage",        sym: "ablage",     farbe: ["#47536B", "#717E97"], gr: [960, 660] },
  "meine-noten":{ titel: "Meine Noten",   sym: "noten",      farbe: ["#134F3B", "#2E8462"], gr: [940, 680] },
  absenzen:     { titel: "Absenzen",      sym: "absenz",     farbe: ["#B4651A", "#E09440"], gr: [960, 680] },
  matura:       { titel: "Maturaarbeit",  sym: "matura",     farbe: ["#1C2A8C", "#3F52C9"], gr: [960, 680] },
  lernumgebung: { titel: "Lernumgebung",  sym: "unterricht", farbe: ["#11141B", "#3A4152"], gr: [900, 640] },
  lektion:      { titel: "Lektion",       sym: "lektion",    farbe: ["#E5B000", "#FFD43D"], dunkel: true, gr: [1080, 720] },
  core:         { titel: "CORE",          sym: "start",      farbe: ["#0A6456", "#22A88E"], gr: [1180, 760] },
  klassen:      { titel: "Klassen",       sym: "klasse",     farbe: ["#0B6E8A", "#1D9CC0"], gr: [980, 680] },
  unterricht:   { titel: "Unterricht",    sym: "unterricht", farbe: ["#22329F", "#4559DE"], gr: [1180, 760] },
  zeugnisse:    { titel: "Zeugnisse",     sym: "zeugnis",    farbe: ["#8A6510", "#C29726"], gr: [1080, 720] },
  eltern:       { titel: "Meine Kinder",  sym: "eltern",     farbe: ["#C2417A", "#E77BA4"], gr: [940, 680] },
  personen:     { titel: "Personen",      sym: "person",     farbe: ["#3D4C78", "#6476A8"], gr: [1080, 720] },
  faecher:      { titel: "Fächer",        sym: "fach",       farbe: ["#3D4C78", "#6476A8"], gr: [900, 640] },
  schuljahre:   { titel: "Schuljahre",    sym: "jahr",       farbe: ["#3D4C78", "#6476A8"], gr: [900, 640] },
  import:       { titel: "Import",        sym: "import",     farbe: ["#3D4C78", "#6476A8"], gr: [900, 640] },
  protokoll:    { titel: "Protokoll",     sym: "protokoll",  farbe: ["#3D4C78", "#6476A8"], gr: [1000, 680] },
  anlaesse:     { titel: "Lager und Sonderwochen", sym: "anlaesse", farbe: ["#2E6B3F", "#5FA06A"], gr: [1000, 700] },
  wahlen:       { titel: "Wahlfächer",    sym: "wahlen",     farbe: ["#7A3E9D", "#A86BC8"], gr: [980, 700] },
  feedback:     { titel: "Rückmeldung",   sym: "feedback",   farbe: ["#0B6E8A", "#2AA3C2"], gr: [900, 680] },
  konto:        { titel: "Mein Konto",    sym: "konto",      farbe: ["#596277", "#848DA2"], gr: [820, 640] },
};

// Titel in der Sprache der Oberfläche (gelesen erst, wenn die Sprache feststeht)
for (const a of Object.values(APPS)) { const de = a.titel; Object.defineProperty(a, "titel", { get: () => t(de), enumerable: true }); }

/** Zu welcher App gehört eine Adresse (ohne /s/kurz)? */
export function appIdVon(rel) {
  const s = String(rel || "/").split("?")[0].split("/").filter(Boolean);
  if (!s.length) return "start";
  if (s[0] === "ergebnis") return "pruefungen";
  if (s[0] === "zweiter-faktor") return "konto";
  return APPS[s[0]] ? s[0] : "start";
}

/** Welche Apps sieht diese Person? Gleiche Regeln wie früher die Navigation. Reihenfolge = Reihenfolge im Starter. */
export function appsFuer(ich, rechte) {
  const schueler = ich.rollen.includes("schueler") && ich.rollen.length === 1;
  const nurEltern = ich.rollen.includes("eltern") && ich.rollen.length === 1;
  const verwalten = rechte["klasse.verwalten"];
  const a = [];
  const dazu = (id, ok = true, titel) => { if (ok) a.push({ id, ...APPS[id], titel: titel ? t(titel) : APPS[id].titel }); };
  if (nurEltern) {
    dazu("eltern"); dazu("gespraeche"); dazu("mitteilungen"); dazu("kalender"); dazu("anlaesse"); dazu("matura", rechte.matura);
  } else if (schueler) {
    dazu("start"); dazu("pulse"); dazu("luma"); dazu("notizbuch"); dazu("kalender"); dazu("auftraege"); dazu("raum");
    dazu("material"); dazu("meine-noten"); dazu("mitteilungen"); dazu("gespraeche"); dazu("formulare"); dazu("ablage"); dazu("absenzen");
    dazu("matura", rechte.matura); dazu("anlaesse"); dazu("wahlen"); dazu("feedback"); dazu("lernumgebung");
  } else {
    const u = ich.unterrichtet;
    dazu("start"); dazu("pulse"); dazu("core"); dazu("unterricht", true, rechte["unterricht.verwalten"] || verwalten ? "Unterricht" : "Mein Unterricht");
    dazu("notizbuch", u); dazu("luma", u); dazu("kalender"); dazu("auftraege", u); dazu("raum", u);
    dazu("material", rechte["material.erstellen"]); dazu("pruefungen", rechte["pruefung.verwalten"]); dazu("mitteilungen"); dazu("gespraeche", u);
    dazu("formulare", rechte["formular.verwalten"]); dazu("ablage"); dazu("absenzen", u || rechte.absenzen); dazu("klassen");
    dazu("zeugnisse", rechte.zeugnisse); dazu("matura", rechte.matura, "Maturaarbeiten");
    dazu("anlaesse"); dazu("feedback", u); dazu("wahlen", rechte["schuljahr.verwalten"]);
  }
  if (verwalten) { dazu("personen"); dazu("faecher"); dazu("schuljahre"); dazu("import"); }
  if (rechte["protokoll.lesen"]) dazu("protokoll");
  dazu("konto");
  return a;
}

/** Im Dock: die wichtigsten Apps zuerst. */
export function dockFuer(apps) {
  const reihe = ["start", "eltern", "pulse", "luma", "notizbuch", "core", "unterricht", "kalender", "auftraege", "meine-noten", "pruefungen", "material"];
  return reihe.map((id) => apps.find((x) => x.id === id)).filter(Boolean).slice(0, 9);
}
