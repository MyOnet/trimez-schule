// Strg+Alt+Entf lässt sich unter Windows von keiner App abfangen. Das Menü dahinter lässt sich aber leeren, und zwar mit
// Richtlinien des angemeldeten Benutzers (HKCU, ohne Administratorrechte), wie es auch Safe Exam Browser tut:
//   Task-Manager, Sperren, Kennwort ändern, Abmelden  → weg. Übrig bleiben «Abbrechen» und der Ein/Aus-Knopf.
// Während der Prüfung gesetzt, danach auf den alten Stand zurückgesetzt. Die alten Werte stehen in einer Datei, damit sie
// auch nach einem Absturz beim nächsten Start der App zurückkommen.
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegGetValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_DWORD,
    REG_OPTION_NON_VOLATILE, RRF_RT_REG_DWORD,
};

const SYSTEM: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System");
const EXPLORER: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer");
/// (Schlüssel, Wert): Task-Manager, Computer sperren, Kennwort ändern, Abmelden
const WERTE: [(&str, &str); 4] = [("System", "DisableTaskMgr"), ("System", "DisableLockWorkstation"), ("System", "DisableChangePassword"), ("Explorer", "NoLogoff")];

fn schluessel(name: &str) -> PCWSTR { if name == "System" { SYSTEM } else { EXPLORER } }
fn datei() -> Option<std::path::PathBuf> { dirs::data_local_dir().map(|d| d.join("trimez-lernumgebung").join("richtlinien-vorher.txt")) }

fn lesen(k: PCWSTR, wert: &str) -> Option<u32> {
    let w = HSTRING::from(wert);
    let mut d = 0u32;
    let mut n = 4u32;
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, k, PCWSTR(w.as_ptr()), RRF_RT_REG_DWORD, None, Some(&mut d as *mut u32 as *mut _), Some(&mut n)) };
    r.is_ok().then_some(d)
}
fn schreiben(k: PCWSTR, wert: &str, d: Option<u32>) -> bool {
    let w = HSTRING::from(wert);
    let mut h = HKEY::default();
    // SAFETY: Schlüssel des eigenen Benutzers; wird unten geschlossen
    unsafe {
        if RegCreateKeyExW(HKEY_CURRENT_USER, k, None, None, REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, None, &mut h, None).is_err() { return false; }
        let ok = match d {
            Some(v) => RegSetValueExW(h, PCWSTR(w.as_ptr()), None, REG_DWORD, Some(&v.to_le_bytes())).is_ok(),
            None => { let _ = RegDeleteValueW(h, PCWSTR(w.as_ptr())); true }
        };
        let _ = RegCloseKey(h);
        ok
    }
}

/// Während der Prüfung: Menü von Strg+Alt+Entf leeren. Gibt zurück, ob alle Werte gesetzt wurden.
pub fn setzen() -> bool {
    let Some(p) = datei() else { return false };
    // Alte Werte nur einmal merken (sonst würden nach einem Absturz die Prüfungswerte als «alt» gelten)
    if !p.exists() {
        let vorher: Vec<String> = WERTE.iter().map(|(k, v)| format!("{k}\t{v}\t{}", lesen(schluessel(k), v).map(|x| x.to_string()).unwrap_or_else(|| "-".into()))).collect();
        if let Some(d) = p.parent() { let _ = std::fs::create_dir_all(d); }
        if std::fs::write(&p, vorher.join("\n")).is_err() { return false; }
    }
    WERTE.iter().all(|(k, v)| schreiben(schluessel(k), v, Some(1)))
}

/// Nach der Prüfung und beim Start der App: alten Stand wiederherstellen (nichts tun, wenn nichts gesetzt war)
pub fn zuruecksetzen() {
    let Some(p) = datei() else { return };
    let Ok(text) = std::fs::read_to_string(&p) else { return };
    let mut alles = true;
    for zeile in text.lines() {
        let teile: Vec<&str> = zeile.split('\t').collect();
        if teile.len() != 3 || !WERTE.iter().any(|(k, v)| *k == teile[0] && *v == teile[1]) { continue; }
        alles &= schreiben(schluessel(teile[0]), teile[1], teile[2].parse().ok());
    }
    if alles { let _ = std::fs::remove_file(&p); }
}
