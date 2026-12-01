// RESCOOL Setup: eigene Oberfläche (ui/index.html), darunter das NSIS-Installationsprogramm der App, unsichtbar ausgeführt («/S»).
// Ohne WebView2 (sehr alte Windows-Versionen) kann diese Oberfläche nicht erscheinen: dann gleich das klassische Installationsprogramm.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;

static NUTZLAST: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/nutzlast.bin"));
const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Wo die App nach der Installation liegt (Installation für den angemeldeten Benutzer)
fn app_pfad() -> Option<PathBuf> {
    #[cfg(windows)] { dirs::data_local_dir().map(|d| d.join("RESCOOL").join("trimez-lernumgebung.exe")) }
    #[cfg(not(windows))] { None }
}

fn nutzlast_schreiben() -> Result<PathBuf, String> {
    let p = std::env::temp_dir().join(format!("RESCOOL-{VERSION}-{}-setup.exe", std::process::id()));
    std::fs::write(&p, NUTZLAST).map_err(|e| format!("Konnte die Installationsdateien nicht entpacken: {e}"))?;
    Ok(p)
}

#[derive(serde::Serialize)]
struct Stand { version: &'static str, installiert: bool, vorfuehrung: bool }

#[tauri::command]
fn stand() -> Stand {
    Stand { version: VERSION, installiert: app_pfad().map(|p| p.exists()).unwrap_or(false), vorfuehrung: NUTZLAST.is_empty() }
}

/// Installiert unsichtbar und wartet, bis es fertig ist
#[tauri::command]
async fn installieren() -> Result<(), String> {
    if NUTZLAST.is_empty() { std::thread::sleep(std::time::Duration::from_secs(4)); return Ok(()); } // Entwicklung: nur vorführen
    tauri::async_runtime::spawn_blocking(|| {
        let p = nutzlast_schreiben()?;
        let ergebnis = std::process::Command::new(&p).arg("/S").status();
        let _ = std::fs::remove_file(&p);
        match ergebnis {
            Ok(s) if s.success() => Ok(()),
            Ok(s) => Err(format!("Das Installationsprogramm hat mit Code {} abgebrochen. Läuft RESCOOL noch? Dann kurz warten und nochmals versuchen.", s.code().unwrap_or(-1))),
            Err(e) => Err(format!("Die Installation liess sich nicht starten: {e}")),
        }
    }).await.map_err(|e| e.to_string())?
}

/// Ausweg: das klassische Installationsprogramm mit Fenster
#[tauri::command]
fn klassisch(app: tauri::AppHandle) -> Result<(), String> {
    if NUTZLAST.is_empty() { return Err("In dieser Testversion fehlt das Installationsprogramm.".into()); }
    let p = nutzlast_schreiben()?;
    std::process::Command::new(&p).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

/// RESCOOL starten und das Setup schliessen
#[tauri::command]
fn oeffnen(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(p) = app_pfad().filter(|p| p.exists()) { std::process::Command::new(p).spawn().map_err(|e| e.to_string())?; }
    app.exit(0);
    Ok(())
}

fn main() {
    if tauri::webview_version().is_err() && !NUTZLAST.is_empty() {
        if let Ok(p) = nutzlast_schreiben() { let _ = std::process::Command::new(p).spawn(); }
        return;
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![stand, installieren, klassisch, oeffnen])
        .run(tauri::generate_context!())
        .expect("RESCOOL Setup konnte nicht starten");
}
