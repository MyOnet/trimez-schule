# Signiert eine Datei mit einem Code-Signing-Zertifikat von SSL.com über deren Cloud-Dienst eSigner (kein USB-Token nötig).
# Aufruf durch den Build (signCommand von Tauri und Setup-Schritt): pwsh -File esigner.ps1 <Datei>
# Zugangsdaten nur aus Umgebungsvariablen (GitHub-Secrets): ESIGNER_USERNAME, ESIGNER_PASSWORD, ESIGNER_CREDENTIAL_ID, ESIGNER_TOTP_SECRET
# Das Werkzeug CodeSignTool von SSL.com wird beim ersten Aufruf geladen (Pfad in CODESIGNTOOL, sonst im Temp-Ordner).
param([Parameter(Mandatory = $true)][string]$Datei)
$ErrorActionPreference = "Stop"
foreach ($n in "ESIGNER_USERNAME", "ESIGNER_PASSWORD", "ESIGNER_CREDENTIAL_ID", "ESIGNER_TOTP_SECRET") {
  if (-not (Get-Item "env:$n" -ErrorAction SilentlyContinue)) { throw "$n fehlt (GitHub-Secret)." }
}
$ordner = if ($env:CODESIGNTOOL) { $env:CODESIGNTOOL } else { Join-Path ($env:RUNNER_TEMP ?? $env:TEMP) "codesigntool" }
$bat = Get-ChildItem $ordner -Recurse -Filter CodeSignTool.bat -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $bat) {
  New-Item -ItemType Directory -Force $ordner | Out-Null
  $zip = Join-Path $ordner "codesigntool.zip"
  Invoke-WebRequest -Uri "https://www.ssl.com/download/codesigntool-for-windows/" -OutFile $zip
  Expand-Archive $zip -DestinationPath $ordner -Force
  $bat = Get-ChildItem $ordner -Recurse -Filter CodeSignTool.bat | Select-Object -First 1
  if (-not $bat) { throw "CodeSignTool liess sich nicht laden." }
}
Push-Location $bat.DirectoryName
try {
  & $bat.FullName sign "-username=$env:ESIGNER_USERNAME" "-password=$env:ESIGNER_PASSWORD" "-credential_id=$env:ESIGNER_CREDENTIAL_ID" `
    "-totp_secret=$env:ESIGNER_TOTP_SECRET" "-program_name=RESCOOL" "-input_file_path=$((Resolve-Path $Datei).Path)" -override
  if ($LASTEXITCODE -ne 0) { throw "Signieren fehlgeschlagen ($LASTEXITCODE)." }
} finally { Pop-Location }
Write-Host "Signiert: $Datei"
