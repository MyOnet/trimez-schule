//! RESCOOL Onyx (Schulbrowser): welcher Modus gilt, was darin geöffnet werden darf,
//! und was aus einer Eingabe in der Adressleiste wird. Prüfungen laufen nicht in Onyx, sondern in der Lernumgebung.
use crate::freigabe;
use url::Url;

/// Frei: wie ein normaler Browser. Lektion: nur RESCOOL und die von der Lehrperson freigegebenen Seiten.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(tag = "art", rename_all = "lowercase")]
pub enum Modus {
    Frei,
    Lektion { fach: String, seiten: Vec<String> },
}

/// Höchstens so viele freigegebene Seiten übernimmt Onyx aus einer Lektion (gleich wie der Server)
pub const MAX_SEITEN: usize = 20;

impl Modus {
    /// Lektion aus den Angaben der RESCOOL-Seite. Nur https-Adressen, höchstens MAX_SEITEN; ein leeres Fach wird «Lektion».
    pub fn lektion(fach: &str, seiten: &[String]) -> Modus {
        let fach = fach.trim().chars().take(60).collect::<String>();
        let seiten = seiten.iter().filter(|s| Url::parse(s).map(|u| u.scheme() == "https").unwrap_or(false)).take(MAX_SEITEN).cloned().collect();
        Modus::Lektion { fach: if fach.is_empty() { "Lektion".into() } else { fach }, seiten }
    }
}

/// Darf diese Adresse im aktuellen Modus geöffnet werden?
pub fn darf(modus: &Modus, adresse: &str, server: &str) -> bool {
    match modus {
        Modus::Frei => {
            let Ok(u) = Url::parse(adresse) else { return false };
            matches!(u.scheme(), "https" | "http") && u.username().is_empty() && u.password().is_none() && u.host_str().is_some()
        }
        Modus::Lektion { seiten, .. } => freigabe::erlaubt(adresse, server, seiten),
    }
}

/// Gehört die Adresse zum RESCOOL-Server?
pub fn ist_rescool(adresse: &str, server: &str) -> bool {
    match (Url::parse(adresse), Url::parse(server)) { (Ok(a), Ok(s)) => a.origin() == s.origin(), _ => false }
}

/// Eingabe in der Adressleiste: eine Adresse (mit oder ohne https://) oder ein Suchbegriff.
/// `suche` endet mit dem Parameter für den Begriff, z. B. «https://duckduckgo.com/?q=».
pub fn aus_eingabe(text: &str, suche: &str) -> Option<String> {
    let t = text.trim();
    if t.is_empty() { return None; }
    let suchen = || Some(format!("{suche}{}", url::form_urlencoded::byte_serialize(t.as_bytes()).collect::<String>()));
    if t.chars().any(char::is_whitespace) { return suchen(); }
    let klein = t.to_ascii_lowercase();
    if klein.starts_with("https://") || klein.starts_with("http://") {
        return Url::parse(t).ok().filter(|u| u.host_str().is_some()).map(|u| u.to_string()).or_else(suchen);
    }
    // Ohne Schema: nur wenn es wie ein Rechnername aussieht (mit Endung aus Buchstaben, oder localhost)
    let host = klein.split(['/', '?', '#']).next().unwrap_or("");
    let name = host.rsplit_once(':').filter(|(_, p)| p.chars().all(|c| c.is_ascii_digit()) && !p.is_empty()).map(|(h, _)| h).unwrap_or(host);
    let endung = name.rsplit('.').next().unwrap_or("");
    let lokal = name == "localhost";
    let rechner = lokal || (name.contains('.') && endung.len() >= 2 && endung.chars().all(|c| c.is_ascii_alphabetic()) && !name.starts_with('.') && !name.contains(".."));
    if !rechner { return suchen(); }
    let schema = if lokal { "http" } else { "https" };
    Url::parse(&format!("{schema}://{t}")).ok().filter(|u| u.host_str().is_some()).map(|u| u.to_string()).or_else(suchen)
}

#[cfg(test)]
mod tests {
    use super::*;
    const S: &str = "https://test.rescool.ch";
    const Q: &str = "https://duckduckgo.com/?q=";

    #[test]
    fn frei_wie_ein_browser() {
        assert!(darf(&Modus::Frei, "https://www.srf.ch/news", S));
        assert!(darf(&Modus::Frei, "http://example.com/", S));
        assert!(!darf(&Modus::Frei, "file:///C:/Windows/system32", S));
        assert!(!darf(&Modus::Frei, "javascript:alert(1)", S));
        assert!(!darf(&Modus::Frei, "data:text/html,hallo", S));
        assert!(!darf(&Modus::Frei, "https://lea:pw@example.com/", S));
    }

    #[test]
    fn lektion_nur_freigaben_und_rescool() {
        let m = Modus::lektion("Deutsch", &["https://www.duden.de".into(), "http://unsicher.example".into()]);
        assert!(darf(&m, "https://test.rescool.ch/s/seeufer/", S));
        assert!(darf(&m, "https://www.duden.de/rechtschreibung/Haus", S));
        assert!(!darf(&m, "https://www.srf.ch/", S));
        assert!(!darf(&m, "http://unsicher.example/", S), "http-Freigaben werden nicht übernommen");
        assert_eq!(Modus::lektion("  ", &[]), Modus::Lektion { fach: "Lektion".into(), seiten: vec![] });
        let viele: Vec<String> = (0..30).map(|i| format!("https://s{i}.example")).collect();
        let Modus::Lektion { seiten, .. } = Modus::lektion("M", &viele) else { panic!() };
        assert_eq!(seiten.len(), MAX_SEITEN);
    }

    #[test]
    fn rescool_erkennen() {
        assert!(ist_rescool("https://test.rescool.ch/s/seeufer/pruefung/1", S));
        assert!(!ist_rescool("https://test.rescool.ch.boese.example/", S));
        assert!(!ist_rescool("http://test.rescool.ch/", S));
    }

    #[test]
    fn adressleiste() {
        assert_eq!(aus_eingabe("srf.ch", Q).as_deref(), Some("https://srf.ch/"));
        assert_eq!(aus_eingabe("www.duden.de/rechtschreibung/Haus", Q).as_deref(), Some("https://www.duden.de/rechtschreibung/Haus"));
        assert_eq!(aus_eingabe("https://rescool.ch", Q).as_deref(), Some("https://rescool.ch/"));
        assert_eq!(aus_eingabe("localhost:5180/s/seeufer", Q).as_deref(), Some("http://localhost:5180/s/seeufer"));
        assert_eq!(aus_eingabe("Photosynthese einfach erklärt", Q).as_deref(), Some("https://duckduckgo.com/?q=Photosynthese+einfach+erkl%C3%A4rt"));
        assert_eq!(aus_eingabe("Rilke", Q).as_deref(), Some("https://duckduckgo.com/?q=Rilke"));
        assert_eq!(aus_eingabe("3.5", Q).as_deref(), Some("https://duckduckgo.com/?q=3.5"));
        assert_eq!(aus_eingabe("javascript:alert(1)", Q).as_deref(), Some("https://duckduckgo.com/?q=javascript%3Aalert%281%29"));
        assert_eq!(aus_eingabe("file:///C:/", Q).as_deref(), Some("https://duckduckgo.com/?q=file%3A%2F%2F%2FC%3A%2F"));
        assert_eq!(aus_eingabe("   ", Q), None);
    }
}
