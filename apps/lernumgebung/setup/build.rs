// Das eigentliche Installationsprogramm (NSIS, von «tauri build» der App erzeugt) wird eingebettet.
// SETUP_PAYLOAD: Pfad zur …_x64-setup.exe. Ohne Angabe (Entwicklung) ist die Nutzlast leer und die Installation wird nur vorgeführt.
fn main() {
    println!("cargo:rerun-if-env-changed=SETUP_PAYLOAD");
    let ziel = std::path::Path::new(&std::env::var("OUT_DIR").unwrap()).join("nutzlast.bin");
    match std::env::var("SETUP_PAYLOAD").ok().filter(|p| !p.trim().is_empty()) {
        Some(p) => { println!("cargo:rerun-if-changed={p}"); std::fs::copy(p.trim(), &ziel).expect("SETUP_PAYLOAD nicht lesbar"); }
        None => { std::fs::write(&ziel, b"").unwrap(); }
    }
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new()
        .commands(&["stand", "installieren", "klassisch", "oeffnen"]))).expect("tauri-build");
}
