// Normaler Modus der App (ohne Sperre): RESCOOL füllt das ganze Fenster (der RESCOOL-Desktop mit Dock und Fenstern).
// Onyx ist der Browser darin: Öffnet man im Desktop «Onyx» oder einen Link zu einer fremden Seite, erscheint die
// Onyx-Leiste (Tabs, Adressleiste, Modus) mit einer Webansicht pro Tab darunter. Der Tab «RESCOOL» führt zurück zum Desktop.
// Der erste Tab ist immer RESCOOL. Die RESCOOL-Seite meldet, ob eine Lektion läuft: Dann gelten nur noch die
// freigegebenen Seiten. Für Prüfungen (und Lektionen, die die Sperre verlangen) startet sich die App im
// gesperrten Modus neu (main.rs, «--gesperrt»); die Sperre selbst bleibt dort unverändert.

use lernumgebung_kern::modus::{self, Modus};
use std::sync::Mutex;
use tauri::ipc::CapabilityBuilder;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::{Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WindowEvent};

use crate::{server, VERSION};
/// Höhe der Leiste (logische Pixel; gleich wie --leiste in ui/index.html)
const LEISTE: f64 = 92.0;
const MAX_TABS: usize = 12;
const SUCHE: &str = "https://duckduckgo.com/?q=";
const START: &str = "start";
/// Start mit Windows: unsichtbar im Hintergrund (Symbol im Infobereich)
pub const HINTERGRUND: &str = "--hintergrund";

/// Server-Adresse als &'static str (main.rs liefert einen String)
fn srv() -> &'static str {
    static S: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    S.get_or_init(server)
}

#[derive(Clone, serde::Serialize)]
struct Tab { id: String, url: String, titel: String }

#[derive(Default)]
struct Tabs { liste: Vec<Tab>, aktiv: String, naechste: u32 }

pub struct Zustand { tabs: Mutex<Tabs>, modus: Mutex<Modus> }

#[derive(Clone, serde::Serialize)]
struct Stand { tabs: Vec<Tab>, aktiv: String, modus: Modus, server: String, version: String }

fn stand(app: &tauri::AppHandle) -> Stand {
    let z = app.state::<Zustand>();
    let (tabs, aktiv) = { let t = z.tabs.lock().unwrap(); (t.liste.clone(), t.aktiv.clone()) };
    let modus = z.modus.lock().unwrap().clone();
    Stand { tabs, aktiv, modus, server: srv().into(), version: VERSION.into() }
}
fn melden(app: &tauri::AppHandle) { let _ = app.emit_to("leiste", "onyx-stand", stand(app)); }
fn hinweis(app: &tauri::AppHandle, text: &str) { let _ = app.emit_to("leiste", "onyx-hinweis", text); }
fn modus(app: &tauri::AppHandle) -> Modus { app.state::<Zustand>().modus.lock().unwrap().clone() }

/// RESCOOL nach vorn holen (aus dem Hintergrund, minimiert oder hinter anderen Fenstern)
pub fn hervorholen(app: &tauri::AppHandle) {
    if let Some(w) = app.get_window("onyx") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
}

/// Platz für einen Tab: RESCOOL (Desktop) füllt das ganze Fenster, Webseiten liegen unter der Onyx-Leiste
fn bereich(app: &tauri::AppHandle, id: &str) -> Option<(LogicalPosition<f64>, LogicalSize<f64>)> {
    let w = app.get_window("onyx")?;
    let g = w.inner_size().ok()?.to_logical::<f64>(w.scale_factor().ok()?);
    if id == START { return Some((LogicalPosition::new(0.0, 0.0), LogicalSize::new(g.width, g.height.max(100.0)))); }
    Some((LogicalPosition::new(0.0, LEISTE), LogicalSize::new(g.width, (g.height - LEISTE).max(100.0))))
}

fn anordnen(app: &tauri::AppHandle) {
    let Some(w) = app.get_window("onyx") else { return };
    let (Ok(g), Ok(f)) = (w.inner_size(), w.scale_factor()) else { return };
    let g = g.to_logical::<f64>(f);
    if let Some(l) = app.get_webview("leiste") { let _ = l.set_position(LogicalPosition::new(0.0, 0.0)); let _ = l.set_size(LogicalSize::new(g.width, LEISTE)); }
    let aktiv = app.state::<Zustand>().tabs.lock().unwrap().aktiv.clone();
    zeigen(app, &aktiv);
}

/// Einen Tab zeigen, alle anderen verstecken
fn zeigen(app: &tauri::AppHandle, id: &str) {
    let z = app.state::<Zustand>();
    let ids: Vec<String> = {
        let mut t = z.tabs.lock().unwrap();
        if !t.liste.iter().any(|x| x.id == id) { return; }
        t.aktiv = id.to_string();
        t.liste.iter().map(|x| x.id.clone()).collect()
    };
    let platz = bereich(app, id);
    for i in ids {
        let Some(wv) = app.get_webview(&i) else { continue };
        if i == id {
            if let Some((pos, groesse)) = platz { let _ = wv.set_position(pos); let _ = wv.set_size(groesse); }
            let _ = wv.show();
        } else { let _ = wv.hide(); }
    }
    // Die Onyx-Leiste gibt es nur bei Webseiten; auf dem RESCOOL-Desktop ist sie weg
    if let Some(l) = app.get_webview("leiste") {
        if id == START { let _ = l.hide(); } else {
            let _ = l.show();
            // Leerer Tab: in die Adressleiste, sonst in die Seite
            let leer = z.tabs.lock().unwrap().liste.iter().any(|t| t.id == id && t.url == "about:blank");
            if leer { let _ = l.set_focus(); } else if let Some(wv) = app.get_webview(id) { let _ = wv.set_focus(); }
        }
    }
    melden(app);
}

/// Seite, die statt einer gesperrten Adresse erscheint (nur in einem Tab, der noch nichts zeigt)
fn gesperrt_zeigen(app: tauri::AppHandle, tab: String, adresse: String) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(300));
        let Some(w) = app.get_webview(&tab) else { return };
        if w.url().map(|u| u.as_str() != "about:blank").unwrap_or(true) { return; }
        let fach = match modus(&app) { Modus::Lektion { fach, .. } => fach, Modus::Frei => String::new() };
        let html = format!("<meta charset=utf-8><title>Gesperrt</title><body style=\"font:16px system-ui,sans-serif;margin:64px;color:#0E121D;background:#F5F6FA\"><h2 style=\"font-size:28px\">In der Lektion {} nicht freigegeben</h2><p>Deine Lehrperson hat diese Seite für die Lektion nicht erlaubt. Nach der Lektion geht sie wieder.</p><p id=a style=\"color:#6A7385;word-break:break-all\"></p></body>", html_text(&fach));
        let text = serde_json::to_string(&adresse).unwrap_or_else(|_| "\"\"".into());
        let _ = w.eval(format!("document.open();document.write({});document.close();document.getElementById('a').textContent={};", serde_json::to_string(&html).unwrap_or_default(), text));
    });
}
fn html_text(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;") }

/// Für die RESCOOL-Seite im ersten Tab: Daran erkennt sie Onyx und meldet Lektionen und Prüfungen
fn rescool_skript() -> String {
    format!(r#"
      if (location.origin === {s:?}) {{
        window.rescoolOnyx = Object.freeze({{
          version: {v:?},
          modus: (m) => window.__TAURI_INTERNALS__.invoke("onyx_modus", {{ art: String((m && m.art) || "frei"), fach: String((m && m.fach) || ""), seiten: ((m && m.seiten) || []).map(String) }}),
          pruefung: () => window.__TAURI_INTERNALS__.invoke("onyx_pruefung"),
          browser: (adresse) => window.__TAURI_INTERNALS__.invoke("onyx_browser", {{ adresse: String(adresse || "") }}),
        }});
      }}
    "#, s = srv(), v = VERSION)
}

/// Neuen Tab anlegen (async aufrufen: Webansichten entstehen auf dem Hauptthread)
fn tab_anlegen(app: &tauri::AppHandle, id: String, ziel: url::Url) -> Result<(), String> {
    let fenster = app.get_window("onyx").ok_or("Fenster fehlt")?;
    let (pos, groesse) = bereich(app, &id).ok_or("Fenstergrösse unbekannt")?;
    let (a1, a2, a3, a4) = (app.clone(), app.clone(), app.clone(), app.clone());
    let (t1, t3) = (id.clone(), id.clone());
    let start = id == START;
    let mut b = WebviewBuilder::new(&id, WebviewUrl::External(ziel.clone()))
        .on_navigation(move |u| {
            let adr = u.as_str();
            if adr == "about:blank" { return true; }
            let m = modus(&a1);
            // Im RESCOOL-Tab bleibt RESCOOL; fremde Seiten öffnen in einem eigenen Tab
            if start {
                if modus::ist_rescool(adr, srv()) { return true; }
                if modus::darf(&m, adr, srv()) { let app = a1.clone(); let z = adr.to_string(); tauri::async_runtime::spawn(async move { let _ = neuer_tab(&app, &z).await; }); }
                else { hinweis(&a1, "In der Lektion nicht freigegeben."); }
                return false;
            }
            if modus::darf(&m, adr, srv()) { return true; }
            hinweis(&a1, "In der Lektion nicht freigegeben.");
            gesperrt_zeigen(a1.clone(), t1.clone(), adr.to_string());
            false
        })
        .on_page_load(move |wv, p| {
            if p.event() != PageLoadEvent::Finished { return; }
            let z = a2.state::<Zustand>();
            if let Some(t) = z.tabs.lock().unwrap().liste.iter_mut().find(|t| t.id == wv.label()) { t.url = p.url().to_string(); }
            melden(&a2);
        })
        .on_document_title_changed(move |wv, titel| {
            let z = a3.state::<Zustand>();
            if let Some(t) = z.tabs.lock().unwrap().liste.iter_mut().find(|t| t.id == wv.label()) { t.titel = titel.chars().take(80).collect(); }
            melden(&a3);
        })
        // Links mit target=_blank und window.open: als eigener Tab, wenn erlaubt
        .on_new_window(move |u, _| {
            if modus::darf(&modus(&a4), u.as_str(), srv()) { let app = a4.clone(); let z = u.to_string(); tauri::async_runtime::spawn(async move { let _ = neuer_tab(&app, &z).await; }); }
            else { hinweis(&a4, "In der Lektion nicht freigegeben."); }
            NewWindowResponse::Deny
        });
    if start { b = b.initialization_script(rescool_skript()).background_throttling(BackgroundThrottlingPolicy::Disabled); }
    fenster.add_child(b, pos, groesse).map_err(|e| e.to_string())?;
    app.state::<Zustand>().tabs.lock().unwrap().liste.push(Tab { id: t3.clone(), url: ziel.to_string(), titel: if start { "RESCOOL".into() } else { String::new() } });
    zeigen(app, &t3);
    Ok(())
}

async fn neuer_tab(app: &tauri::AppHandle, adresse: &str) -> Result<(), String> {
    let ziel: url::Url = adresse.parse().map_err(|_| "Ungültige Adresse".to_string())?;
    if ziel.as_str() != "about:blank" && !modus::darf(&modus(app), ziel.as_str(), srv()) { return Err("In der Lektion nicht freigegeben.".into()); }
    let id = {
        let z = app.state::<Zustand>();
        let mut t = z.tabs.lock().unwrap();
        if t.liste.len() >= MAX_TABS { return Err(format!("Höchstens {MAX_TABS} Tabs. Bitte zuerst einen schliessen.")); }
        t.naechste += 1;
        format!("tab-{}", t.naechste)
    };
    tab_anlegen(app, id, ziel)
}

fn tab_schliessen(app: &tauri::AppHandle, id: &str) {
    if id == START { return; }
    if let Some(wv) = app.get_webview(id) { let _ = wv.close(); }
    let naechster = {
        let z = app.state::<Zustand>();
        let mut t = z.tabs.lock().unwrap();
        let pos = t.liste.iter().position(|x| x.id == id);
        t.liste.retain(|x| x.id != id);
        if t.aktiv == id { pos.and_then(|p| t.liste.get(p.saturating_sub(1)).map(|x| x.id.clone())).or_else(|| t.liste.first().map(|x| x.id.clone())) } else { None }
    };
    match naechster { Some(n) => zeigen(app, &n), None => melden(app) }
}

fn aktiver_tab(app: &tauri::AppHandle) -> Option<tauri::Webview> {
    let id = app.state::<Zustand>().tabs.lock().unwrap().aktiv.clone();
    app.get_webview(&id)
}

// ---------- Befehle der Leiste ----------

#[tauri::command]
async fn onyx_stand(app: tauri::AppHandle) -> Stand { stand(&app) }

/// Eingabe aus der Adressleiste: im aktiven Tab öffnen (oder in einem neuen). Im RESCOOL-Tab immer in einem neuen.
#[tauri::command]
async fn onyx_oeffnen(app: tauri::AppHandle, eingabe: String, neu: bool) -> Result<(), String> {
    if neu && eingabe.trim().is_empty() { return neuer_tab(&app, "about:blank").await; }
    let ziel = modus::aus_eingabe(&eingabe, SUCHE).ok_or("Bitte eine Adresse oder einen Suchbegriff eingeben.")?;
    if !modus::darf(&modus(&app), &ziel, srv()) { return Err("In der Lektion nicht freigegeben.".into()); }
    let aktiv = app.state::<Zustand>().tabs.lock().unwrap().aktiv.clone();
    if neu || aktiv == START || aktiv.is_empty() { return neuer_tab(&app, &ziel).await; }
    let wv = app.get_webview(&aktiv).ok_or("Tab fehlt")?;
    wv.navigate(ziel.parse().map_err(|_| "Ungültige Adresse".to_string())?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn onyx_tab_zeigen(app: tauri::AppHandle, id: String) { zeigen(&app, &id); }

/// Vom RESCOOL-Desktop: Onyx öffnen. Mit Adresse als neuer Tab (wenn erlaubt), ohne Adresse zum letzten offenen Tab
/// oder in einen neuen, leeren Tab.
#[tauri::command]
async fn onyx_browser(app: tauri::AppHandle, adresse: String) -> Result<(), String> {
    if adresse.trim().is_empty() {
        let letzter = app.state::<Zustand>().tabs.lock().unwrap().liste.iter().rev().find(|t| t.id != START).map(|t| t.id.clone());
        if let Some(id) = letzter { zeigen(&app, &id); return Ok(()); }
        return neuer_tab(&app, "about:blank").await;
    }
    let ziel = modus::aus_eingabe(&adresse, SUCHE).ok_or("Ungültige Adresse")?;
    if modus::ist_rescool(&ziel, srv()) { return Ok(()); }
    if !modus::darf(&modus(&app), &ziel, srv()) { hinweis(&app, "In der Lektion nicht freigegeben."); return Err("In der Lektion nicht freigegeben.".into()); }
    neuer_tab(&app, &ziel).await
}

#[tauri::command]
async fn onyx_tab_schliessen(app: tauri::AppHandle, id: String) { tab_schliessen(&app, &id); }

#[tauri::command]
async fn onyx_zurueck(app: tauri::AppHandle) { if let Some(w) = aktiver_tab(&app) { let _ = w.eval("history.back()"); } }

#[tauri::command]
async fn onyx_vor(app: tauri::AppHandle) { if let Some(w) = aktiver_tab(&app) { let _ = w.eval("history.forward()"); } }

#[tauri::command]
async fn onyx_neu_laden(app: tauri::AppHandle) { if let Some(w) = aktiver_tab(&app) { let _ = w.reload(); } }

// ---------- Befehle der RESCOOL-Seite (nur im Tab «start», nur vom eigenen Server) ----------

/// Die RESCOOL-Seite meldet den Modus: «frei» oder «lektion» mit Fach und freigegebenen Seiten.
/// Beim Wechsel in eine Lektion schliessen alle Tabs, deren Seite nicht freigegeben ist.
#[tauri::command]
async fn onyx_modus(app: tauri::AppHandle, art: String, fach: String, seiten: Vec<String>) {
    let neu = if art == "lektion" { Modus::lektion(&fach, &seiten) } else { Modus::Frei };
    {
        let z = app.state::<Zustand>();
        let mut m = z.modus.lock().unwrap();
        if *m == neu { return; }
        *m = neu.clone();
    }
    if matches!(neu, Modus::Lektion { .. }) { hervorholen(&app); }
    let weg: Vec<String> = app.state::<Zustand>().tabs.lock().unwrap().liste.iter()
        .filter(|t| t.id != START && t.url != "about:blank" && !modus::darf(&neu, &t.url, srv())).map(|t| t.id.clone()).collect();
    for id in &weg { tab_schliessen(&app, id); }
    match &neu {
        Modus::Lektion { fach, .. } => hinweis(&app, &if weg.is_empty() { format!("Lektion {fach}: nur freigegebene Seiten.") } else { format!("Lektion {fach}: {} Tab(s) geschlossen.", weg.len()) }),
        Modus::Frei => hinweis(&app, "Lektion beendet. Alle Seiten sind wieder offen."),
    }
    melden(&app);
}

/// Prüfung oder Lektion mit Sperre: RESCOOL startet sich im gesperrten Modus neu, dieses Fenster schliesst sich.
/// Nach der Prüfung öffnet sich wieder der normale Modus (main.rs).
#[tauri::command]
async fn onyx_pruefung(app: tauri::AppHandle) -> Result<(), String> {
    if crate::gesperrt_laeuft() { return Ok(()); }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut c = std::process::Command::new(exe);
    c.arg(crate::GESPERRT);
    if crate::kiosk() { c.arg(crate::KIOSK); }
    c.spawn().map_err(|e| format!("Der Prüfungsmodus liess sich nicht starten: {e}"))?;
    // Im Kiosk bleibt der normale Modus darunter offen (er ist die Shell); sonst schliesst er sich
    if !crate::kiosk() { app.exit(0); }
    Ok(())
}

pub fn starten(ctx: tauri::Context<tauri::Wry>) {
    tauri::Builder::default()
        .manage(Zustand { tabs: Mutex::new(Tabs::default()), modus: Mutex::new(Modus::Frei) })
        .invoke_handler(tauri::generate_handler![onyx_stand, onyx_oeffnen, onyx_tab_zeigen, onyx_tab_schliessen, onyx_zurueck, onyx_vor, onyx_neu_laden, onyx_modus, onyx_pruefung, onyx_browser])
        .setup(|app| {
            let h = app.handle().clone();
            // Nur die RESCOOL-Seite im ersten Tab darf den Modus melden und die Lernumgebung starten
            h.add_capability(CapabilityBuilder::new("rescool").remote(format!("{}/*", srv())).webview(START)
                .permission("allow-onyx-modus").permission("allow-onyx-pruefung").permission("allow-onyx-browser"))?;
            let hintergrund = std::env::args().any(|a| a == HINTERGRUND);
            let kiosk = crate::kiosk();
            let fenster = if kiosk {
                tauri::window::WindowBuilder::new(app, "onyx").title("RESCOOL").fullscreen(true).decorations(false).resizable(false).skip_taskbar(true).build()?
            } else {
                tauri::window::WindowBuilder::new(app, "onyx").title("RESCOOL").inner_size(1280.0, 820.0).min_inner_size(720.0, 480.0).maximized(true).visible(!hintergrund).build()?
            };
            // Symbol im Infobereich: RESCOOL läuft weiter, auch wenn das Fenster zu ist. Kein «Beenden»: Wer RESCOOL trotzdem
            // beendet (Task-Manager), dem startet es die Wache innert einer Minute wieder. Im Kiosk gibt es keinen Infobereich.
            if !kiosk {
                let oeffnen = MenuItem::with_id(app, "oeffnen", "RESCOOL öffnen", true, None::<&str>)?;
                let menue = Menu::with_items(app, &[&oeffnen])?;
                let mut symbol = TrayIconBuilder::with_id("rescool").tooltip("RESCOOL").menu(&menue).show_menu_on_left_click(false)
                    .on_menu_event(|app, e| if e.id().as_ref() == "oeffnen" { hervorholen(app) })
                    .on_tray_icon_event(|t, e| { if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { hervorholen(t.app_handle()); } });
                if let Some(i) = app.default_window_icon() { symbol = symbol.icon(i.clone()); }
                symbol.build(app)?;
            }
            crate::autostart_eintragen();
            crate::einzelinstanz_wache(h.clone());
            let g = fenster.inner_size()?.to_logical::<f64>(fenster.scale_factor()?);
            let leiste = fenster.add_child(WebviewBuilder::new("leiste", WebviewUrl::App("index.html".into())), LogicalPosition::new(0.0, 0.0), LogicalSize::new(g.width, LEISTE))?;
            let _ = leiste.hide(); // erst sichtbar, wenn eine Webseite offen ist
            let start: url::Url = format!("{}/", srv()).parse()?;
            let h2 = h.clone();
            tauri::async_runtime::spawn(async move { if let Err(e) = tab_anlegen(&h2, START.into(), start) { crate::protokoll(&format!("RESCOOL-Tab: {e}")); } });
            Ok(())
        })
        .on_window_event(|fenster, ereignis| {
            if let WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } = ereignis { anordnen(fenster.app_handle()); }
            // Während einer Lektion bleibt Onyx offen. Wer es trotzdem beendet (z. B. über den Task-Manager),
            // fällt bei der Lehrperson aus «dabei» heraus: Sie sieht es.
            // Schliessen beendet RESCOOL nicht: Ausserhalb der Lektion verschwindet das Fenster in den Infobereich
            // (RESCOOL erkennt weiter, wenn eine Lektion beginnt). Während der Lektion bleibt es offen.
            if let WindowEvent::CloseRequested { api, .. } = ereignis {
                if fenster.label() == "onyx" {
                    api.prevent_close();
                    if crate::kiosk() { return; } // im Kiosk gibt es nichts hinter RESCOOL
                    if matches!(modus(fenster.app_handle()), Modus::Lektion { .. }) { hinweis(fenster.app_handle(), "Während der Lektion bleibt RESCOOL offen."); }
                    else { let _ = fenster.hide(); }
                }
            }
        })
        .build(ctx)
        .expect("RESCOOL konnte nicht starten")
        .run(|_app, ereignis| {
            // Kiosk: nie von selbst beenden (z. B. wenn das letzte Fenster weg ist)
            if let tauri::RunEvent::ExitRequested { api, code, .. } = ereignis { if crate::kiosk() && code.is_none() { api.prevent_exit(); } }
        });
}
