// Überwachung während die App läuft: verbotene Programme beenden und melden, Hinweise der Plattform melden.
use std::collections::{HashMap, HashSet};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use lernumgebung_kern::{programme, signatur::{signieren, Anfrage}};
use tauri::Manager;
use crate::{server, Zustand};

pub fn starten(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut system = sysinfo::System::new();
        let mut gemeldet: HashSet<String> = HashSet::new();
        let mut namen_cache: HashMap<std::path::PathBuf, Vec<String>> = HashMap::new();
        loop {
            tokio::time::sleep(Duration::from_secs(3)).await;
            let z = app.state::<Zustand>();
            system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
            // Jeder Prozess mit allen Namen, unter denen er bekannt ist: Dateiname und (Windows) die Namen aus den
            // Versionsangaben der Datei. So fällt auch ein umbenanntes Programm auf («rechner.exe», das eigentlich AnyDesk ist).
            let mut liste: Vec<(sysinfo::Pid, Vec<String>)> = vec![];
            for (pid, p) in system.processes() {
                let mut n = vec![p.name().to_string_lossy().to_string()];
                if let Some(pfad) = p.exe() { n.extend(echte_namen(&mut namen_cache, pfad)); }
                liste.push((*pid, n));
            }
            let mut nicht_beendet: Option<String> = None;
            for (pid, n) in &liste {
                let Some((name, art)) = programme::verbotene(n.iter().map(|x| x.as_str())).into_iter().next() else { continue };
                let anders = n.len() > 1 && !n[0].to_lowercase().trim_end_matches(".exe").contains(&name);
                if let Some(p) = system.process(*pid) { let _ = p.kill(); }
                // Lässt sich das Programm nicht beenden (läuft mit Administratorrechten), hält der Server die Prüfung an
                tokio::time::sleep(Duration::from_millis(300)).await;
                let laeuft = system.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[*pid]), true) > 0 && system.process(*pid).is_some();
                let text = format!("{}{} ({})", name, if anders { format!(", als «{}»", n[0]) } else { String::new() }, art.name());
                if laeuft {
                    nicht_beendet = Some(name.clone());
                    if gemeldet.insert(format!("prozess_admin:{name}")) { melden(&z, "prozess_admin", &format!("{text} läuft mit Administratorrechten und liess sich nicht beenden")).await; }
                } else if gemeldet.insert(format!("prozess:{name}")) { melden(&z, "prozess", &format!("{text} wurde beendet")).await; }
            }
            *z.fremd.lock().unwrap() = nicht_beendet;
            // Task-Manager (ist während der Prüfung per Richtlinie abgeschaltet; läuft er trotzdem, z. B. als Administrator)
            #[cfg(windows)]
            for (pid, n) in &liste {
                if n[0].eq_ignore_ascii_case("taskmgr.exe") {
                    if let Some(p) = system.process(*pid) { let _ = p.kill(); }
                    if gemeldet.insert("taskmanager".into()) { melden(&z, "taskmanager", "Task-Manager geöffnet").await; }
                }
            }
            // Auf dem Haupt-Thread prüfen (macOS verlangt das für Bildschirm-Abfragen)
            let (tx, rx) = tokio::sync::oneshot::channel();
            let a = app.clone();
            let _ = app.run_on_main_thread(move || { let _ = tx.send(a.state::<Zustand>().sperre.pruefen()); });
            for (art, detail) in rx.await.unwrap_or_default() {
                if gemeldet.insert(format!("{art}:{detail}")) { melden(&z, art, &detail).await; }
            }
        }
    });
}

/// Namen aus den Versionsangaben der Programmdatei (nur Windows; einmal pro Datei gelesen)
#[allow(unused_variables)]
fn echte_namen(cache: &mut HashMap<std::path::PathBuf, Vec<String>>, pfad: &std::path::Path) -> Vec<String> {
    #[cfg(windows)]
    {
        if let Some(n) = cache.get(pfad) { return n.clone(); }
        let n = crate::sperre::echtheit_win::programm_namen(pfad);
        if cache.len() > 5000 { cache.clear(); }
        cache.insert(pfad.to_path_buf(), n.clone());
        return n;
    }
    #[cfg(not(windows))]
    { vec![] }
}

async fn melden(z: &Zustand, art: &str, detail: &str) {
    let Some(pfad) = z.meldungen_an.lock().unwrap().clone() else { return };
    let koerper = serde_json::json!({ "art": art, "detail": detail }).to_string();
    let zeit = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let sperre = z.sperre_text();
    let konfig = z.konfig_wert.lock().unwrap().clone();
    let a = Anfrage { methode: "POST", pfad: &pfad, zeit_ms: zeit, geraet: &z.geraet, sperre: &sperre, konfig: &konfig, koerper: koerper.as_bytes() };
    let sig = signieren(&z.schluessel, &a);
    let mut r = z.client.post(format!("{}{}", server(), pfad));
    if let Some(g) = crate::geraeteschluessel::signatur(z, &a) { r = r.header("x-lu-geraet-signatur", g); }
    let _ = r
        .header("content-type", "application/json").header("x-schule", "1")
        .header("x-lu-version", crate::VERSION).header("x-lu-plattform", crate::PLATTFORM).header("x-lu-geraet", &z.geraet)
        .header("x-lu-zeit", zeit.to_string()).header("x-lu-sperre", sperre).header("x-lu-konfig", konfig).header("x-lu-signatur", sig)
        .body(koerper).send().await;
}
