# Code-Signatur für die RESCOOL-App

Ohne Signatur zeigt Windows beim ersten Start «Der Computer wurde durch Windows geschützt» (SmartScreen), und macOS lässt die App nur über einen Umweg öffnen. Schulen und ihre IT verteilen unsignierte Programme oft gar nicht. Der Bau in GitHub Actions (`.github/workflows/lernumgebung.yml`) signiert automatisch, sobald die Zugangsdaten als Secrets eingetragen sind. Ohne sie läuft der Bau weiter und meldet nur eine Warnung.

## Windows

Seit 2023 werden Zertifikate für Code-Signatur nur noch auf Hardware (Token oder Cloud-HSM) ausgegeben. Eine einfache PFX-Datei gibt es bei neuen Zertifikaten kaum mehr. Darum zwei Wege:

### Empfohlen: Azure Artifact Signing (früher «Trusted Signing»)

Microsoft prüft die Firma und signiert in der Cloud. Für Organisationen in der Schweiz verfügbar (nicht für Einzelpersonen in der Schweiz). Kosten: siehe Preisseite von Microsoft, Basis-Abo etwa im Bereich von 10 US-Dollar pro Monat.

1. Azure-Konto der Firma, Abonnement anlegen, Ressourcenanbieter `Microsoft.CodeSigning` registrieren.
2. Ein **Artifact Signing Account** anlegen (Region z. B. West Europe). Notieren: Endpunkt (z. B. `https://weu.codesigning.azure.net`) und Name des Accounts.
3. **Identity validation** → Organization, Public. Firmenangaben wie im Handelsregister. Microsoft prüft das, das dauert einige Tage.
4. Danach ein **Certificate profile** vom Typ *Public Trust* anlegen. Name notieren.
5. In Microsoft Entra eine **App-Registrierung** anlegen (z. B. «RESCOOL Signatur»), ein Client-Secret erstellen. Dieser App auf dem Signing Account die Rolle **Artifact Signing Certificate Profile Signer** (bzw. «Trusted Signing Certificate Profile Signer») geben.
6. In GitHub unter *Settings → Secrets and variables → Actions*:
   - Secrets: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`
   - Variables: `AZURE_SIGN_ENDPOINT`, `AZURE_SIGN_ACCOUNT`, `AZURE_SIGN_PROFILE`
7. Workflow «Lernumgebung» neu starten. Im Protokoll steht «Signatur: Azure Artifact Signing».

### Ohne Firma: SSL.com eSigner (Cloud-Signatur für Einzelpersonen)

Azure Artifact Signing nimmt Einzelpersonen nur aus den USA und Kanada an. Ohne Firma geht es mit einem Zertifikat «IV Code Signing» (Individual Validation, Ausweis genügt) von SSL.com und deren Cloud-Dienst eSigner. Kosten: Zertifikat und eSigner-Abo, aktuelle Preise auf ssl.com. Der Weg ist im Build eingebaut, aber noch nie mit einem echten Zertifikat gelaufen: beim ersten Mal das Protokoll lesen.

1. Auf ssl.com «IV Code Signing» mit Schlüsselablage **eSigner** bestellen und die Identität bestätigen (Ausweis).
2. Im SSL.com-Konto unter dem Zertifikat **eSigner** einrichten: Credential-ID notieren und das TOTP-Geheimnis (für automatische Signaturen) anzeigen lassen.
3. In GitHub unter *Settings → Secrets and variables → Actions* die Secrets `ESIGNER_USERNAME`, `ESIGNER_PASSWORD`, `ESIGNER_CREDENTIAL_ID`, `ESIGNER_TOTP_SECRET` eintragen. Du selbst, nicht im Chat.
4. Workflow «Lernumgebung» neu starten. Im Protokoll steht «Signatur: SSL.com eSigner».
5. Sobald die erste signierte Version verteilt ist, auf dem Server `LERNUMGEBUNG_SIGNATUR=pflicht` setzen: Dann schreibt nur noch die unveränderte, signierte App Prüfungen.

Gründest du später eine Firma, ist Azure Artifact Signing günstiger; dann die eSigner-Secrets löschen.

### Alternativ: eigenes Zertifikat als PFX

Nur falls bereits ein exportierbares Zertifikat vorhanden ist.

1. PFX in base64 umwandeln (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("zert.pfx")) | Set-Clipboard`
2. Secrets `WINDOWS_CERT_PFX` (der base64-Text) und `WINDOWS_CERT_PASSWORD` eintragen.

### Prüfen

Rechtsklick auf `RESCOOL-Setup-….exe` (das Setup zum Herunterladen) und `RESCOOL_…_x64-setup.exe` → Eigenschaften → **Digitale Signaturen**: dort steht der Firmenname. SmartScreen vertraut einer neuen Signatur nicht immer sofort; mit Artifact Signing verschwindet die Warnung in der Regel schnell.

## macOS

Nötig ist ein Konto im **Apple Developer Program** (99 US-Dollar pro Jahr, auf die Firma).

1. In Xcode oder unter developer.apple.com ein Zertifikat **Developer ID Application** erstellen und als `.p12` mit Passwort exportieren.
2. App-spezifisches Passwort unter appleid.apple.com erstellen (für die Beglaubigung, «Notarization»).
3. Secrets eintragen:
   - `APPLE_CERTIFICATE` (die .p12 als base64: `base64 -i zert.p12 | pbcopy`)
   - `APPLE_CERTIFICATE_PASSWORD`
   - `APPLE_SIGNING_IDENTITY` (z. B. `Developer ID Application: Firma AG (TEAMID)`)
   - `APPLE_ID`, `APPLE_PASSWORD` (das app-spezifische Passwort), `APPLE_TEAM_ID`

Wichtig: Sind diese Secrets eingetragen, aber falsch, bricht der Mac-Bau ab. Solange es kein gültiges Zertifikat gibt, die `APPLE_*`-Secrets ganz löschen.

## Was nicht ins Repository gehört

Zertifikate, Passwörter und Client-Secrets nur als GitHub-Secrets eintragen, nie in Dateien im Repository oder in Chats.
