// Die Befehle von Onyx. Welche Webansicht welchen Befehl aufrufen darf, steht in capabilities/ (Leiste)
// und in main.rs (RESCOOL-Tab, weil die Server-Adresse erst beim Start feststeht).
fn main() {
    println!("cargo:rerun-if-env-changed=ONYX_SERVER");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "onyx_stand", "onyx_oeffnen", "onyx_tab_zeigen", "onyx_tab_schliessen", "onyx_zurueck", "onyx_vor", "onyx_neu_laden",
        "onyx_modus", "onyx_pruefung",
    ]))).expect("tauri-build");
}
