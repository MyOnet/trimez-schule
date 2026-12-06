// Geräteschlüssel: Nach der Anmeldung holt sich die App vom Server einen eigenen Schlüssel für dieses Gerät und diese Person
// (POST /api/lernumgebung/geraet) und unterschreibt damit Prüfungsanfragen zusätzlich (X-LU-Geraet-Signatur).
// Gespeichert wird er unter Windows mit DPAPI (nur dieses Windows-Konto kann ihn lesen), sonst als Datei nur für den Benutzer.
// Verlangt der Server einen neuen Schlüssel (Antwort 403 mit X-LU-Registrieren: 1, z. B. weil sich eine andere Person
// angemeldet hat), holt die App ihn und wiederholt die Anfrage einmal.
use std::time::{SystemTime, UNIX_EPOCH};
use lernumgebung_kern::signatur::{schluessel_lesen, signieren, Anfrage};
use crate::{server, Zustand};

fn datei() -> Option<std::path::PathBuf> { dirs::data_local_dir().map(|d| d.join("trimez-lernumgebung").join("geraet.key")) }

#[cfg(windows)]
fn schuetzen(daten: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN};
    let ein = CRYPT_INTEGER_BLOB { cbData: daten.len() as u32, pbData: daten.as_ptr() as *mut u8 };
    let mut aus = CRYPT_INTEGER_BLOB::default();
    // SAFETY: Eingabe zeigt auf gültigen Speicher; die Ausgabe gibt Windows mit LocalFree frei
    unsafe {
        CryptProtectData(&ein, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut aus).ok()?;
        let v = std::slice::from_raw_parts(aus.pbData, aus.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(aus.pbData as _)));
        Some(v)
    }
}
#[cfg(windows)]
fn oeffnen(daten: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN};
    let ein = CRYPT_INTEGER_BLOB { cbData: daten.len() as u32, pbData: daten.as_ptr() as *mut u8 };
    let mut aus = CRYPT_INTEGER_BLOB::default();
    // SAFETY: wie oben
    unsafe {
        CryptUnprotectData(&ein, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut aus).ok()?;
        let v = std::slice::from_raw_parts(aus.pbData, aus.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(aus.pbData as _)));
        Some(v)
    }
}
#[cfg(not(windows))]
fn schuetzen(daten: &[u8]) -> Option<Vec<u8>> { Some(daten.to_vec()) }
#[cfg(not(windows))]
fn oeffnen(daten: &[u8]) -> Option<Vec<u8>> { Some(daten.to_vec()) }

/// Gespeicherten Schlüssel lesen (None, wenn keiner da oder nicht lesbar)
pub fn laden() -> Option<Vec<u8>> {
    let roh = std::fs::read(datei()?).ok()?;
    let k = oeffnen(&roh)?;
    (k.len() == 32).then_some(k)
}

fn speichern(k: &[u8]) {
    let Some(p) = datei() else { return };
    if let Some(d) = p.parent() { let _ = std::fs::create_dir_all(d); }
    let Some(geschuetzt) = schuetzen(k) else { return };
    if std::fs::write(&p, geschuetzt).is_err() { return; }
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o600)); }
}

/// Neuen Schlüssel beim Server holen (braucht eine Anmeldung im Cookie-Speicher der App). true, wenn es geklappt hat.
pub async fn registrieren(z: &Zustand) -> bool {
    let pfad = "/api/lernumgebung/geraet";
    let koerper = b"{}";
    let zeit = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let sperre = z.sperre_text();
    let konfig = z.konfig_wert.lock().unwrap().clone();
    let sig = signieren(&z.schluessel, &Anfrage { methode: "POST", pfad, zeit_ms: zeit, geraet: &z.geraet, sperre: &sperre, konfig: &konfig, koerper });
    let antwort = z.client.post(format!("{}{}", server(), pfad))
        .header("content-type", "application/json").header("x-schule", "1")
        .header("x-lu-version", crate::VERSION).header("x-lu-plattform", crate::PLATTFORM).header("x-lu-geraet", &z.geraet)
        .header("x-lu-zeit", zeit.to_string()).header("x-lu-sperre", sperre).header("x-lu-konfig", konfig).header("x-lu-signatur", sig)
        .body(koerper.to_vec()).send().await;
    let Ok(a) = antwort else { return false };
    if !a.status().is_success() { crate::protokoll(&format!("Geräteschlüssel: Server antwortet {}", a.status())); return false; }
    let Ok(bytes) = a.bytes().await else { return false };
    let Ok(json) = serde_json::from_slice::<serde_json::Value>(&bytes) else { return false };
    let Some(k) = json.get("schluessel").and_then(|s| s.as_str()).and_then(schluessel_lesen) else { return false };
    if k.len() != 32 { return false; }
    speichern(&k);
    *z.geraet_schluessel.lock().unwrap() = Some(k);
    crate::protokoll("Geräteschlüssel: neu registriert");
    true
}

/// Gerätesignatur für eine Anfrage (None, solange kein Schlüssel da ist)
pub fn signatur(z: &Zustand, a: &Anfrage) -> Option<String> {
    z.geraet_schluessel.lock().unwrap().as_ref().map(|k| signieren(k, a))
}
