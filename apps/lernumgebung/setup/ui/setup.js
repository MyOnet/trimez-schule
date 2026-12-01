// RESCOOL Setup: Start → Installieren (der Dock füllt sich) → Fertig. Fehler mit Ausweg ins klassische Installationsprogramm.
const T = window.__TAURI__;
const tauri = (befehl, daten) => (T ? T.core.invoke(befehl, daten) : Promise.resolve(befehl === "stand" ? { version: "1.0.0", installiert: false, vorfuehrung: true } : null));
const fenster = T ? T.window.getCurrentWindow() : null;
const $ = (id) => document.getElementById(id);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

const dock = $("dock");
const plaetze = window.KACHELN.map((k) => {
  const p = document.createElement("div");
  p.className = "platz"; p.title = k.titel;
  p.innerHTML = `<div class="kachel">${k.svg}</div><i class="punkt"></i>`;
  dock.append(p);
  return p;
});

let stand = { version: "", installiert: false };
let laeuft = false;

function schritt(name, { titel, text, klein = "", knoepfe = [] }) {
  document.body.dataset.schritt = name;
  $("titel").textContent = titel;
  $("text").textContent = text;
  $("klein").textContent = "";
  if (klein) typeof klein === "string" ? ($("klein").textContent = klein) : $("klein").append(klein);
  const a = $("aktionen"); a.innerHTML = "";
  for (const k of knoepfe) {
    const b = document.createElement("button");
    b.className = k.haupt ? "haupt" : "neben"; b.textContent = k.text; b.onclick = k.tun;
    a.append(b);
  }
}

function start() {
  plaetze.forEach((p) => p.classList.remove("da"));
  $("status").textContent = "";
  const neu = !stand.installiert;
  schritt("start", {
    titel: neu ? "RESCOOL installieren" : "RESCOOL aktualisieren",
    text: neu
      ? "Übersicht, PULSE, Sheaf, LUMA, Onyx und der Prüfungsmodus in einer App. Die Installation dauert etwa eine halbe Minute."
      : "Auf diesem Computer ist RESCOOL schon installiert. Die neue Version ersetzt sie, deine Anmeldung und deine Daten bleiben.",
    klein: `Version ${stand.version} · für dieses Benutzerkonto, ohne Administratorrechte`,
    knoepfe: [{ text: neu ? "Installieren" : "Aktualisieren", haupt: true, tun: installieren }],
  });
}

async function installieren() {
  if (laeuft) return;
  laeuft = true; $("zu").disabled = true;
  plaetze.forEach((p) => p.classList.remove("da"));
  schritt("laeuft", { titel: stand.installiert ? "RESCOOL wird aktualisiert" : "RESCOOL wird installiert", text: "Einen Moment. Das Fenster schliesst sich nicht von selbst." });
  const phasen = ["Dateien werden kopiert …", "Verknüpfungen werden angelegt …", "OneNote-Notizbücher werden vorbereitet …", "Fast fertig …"];
  let fertig = false, fehler = null;
  const arbeit = tauri("installieren").then(() => { fertig = true; }, (e) => { fehler = String(e); });
  // Bis zum Ende landen alle Kacheln bis auf die letzten zwei; die kommen, sobald die Installation wirklich fertig ist
  for (let i = 0; i < plaetze.length; i++) {
    if (i >= plaetze.length - 2) await arbeit;
    if (fehler) break;
    plaetze[i].classList.add("da");
    $("status").textContent = phasen[Math.min(phasen.length - 1, Math.floor(i / (plaetze.length / phasen.length)))];
    await warte(fertig ? 140 : 1050);
  }
  laeuft = false; $("zu").disabled = false;
  if (fehler) return fehlgeschlagen(fehler);
  $("status").textContent = "";
  await warte(250);
  schritt("fertig", {
    titel: "Fertig. RESCOOL ist bereit.",
    text: "RESCOOL startet ab jetzt mit Windows und wartet im Hintergrund. Melde dich mit deinem Schulkonto an.",
    knoepfe: [{ text: "RESCOOL öffnen", haupt: true, tun: () => tauri("oeffnen") }, { text: "Schliessen", tun: () => fenster && fenster.close() }],
  });
}

function fehlgeschlagen(meldung) {
  $("status").textContent = "";
  plaetze.forEach((p) => p.classList.remove("da"));
  const ausweg = document.createElement("span");
  ausweg.append("Klappt es wieder nicht? ");
  const b = document.createElement("button"); b.textContent = "Klassisches Installationsprogramm öffnen";
  b.onclick = () => tauri("klassisch").catch((e) => { $("text").textContent = String(e); });
  ausweg.append(b);
  schritt("fehler", { titel: "Das hat nicht geklappt.", text: meldung, klein: ausweg, knoepfe: [{ text: "Nochmals versuchen", haupt: true, tun: installieren }] });
}

$("min").onclick = () => fenster && fenster.minimize();
$("zu").onclick = () => { if (!laeuft && fenster) fenster.close(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !laeuft && fenster) fenster.close(); });
document.addEventListener("contextmenu", (e) => e.preventDefault());

(async () => {
  try { stand = await tauri("stand"); } catch { /* Standwerte */ }
  start();
  await document.fonts.ready;
  if (fenster) fenster.show();
})();
