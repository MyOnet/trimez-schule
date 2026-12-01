<#
RESCOOL als Kiosk auf Geräten der Schule einrichten.

Für das Schülerkonto ersetzt RESCOOL den ganzen Windows-Desktop: kein Startmenü, keine Taskleiste, kein Explorer,
kein Task-Manager, keine Windows-Taste. RESCOOL läuft im Vollbild ohne Schliessen-Knopf. Wird es trotzdem beendet,
startet Windows es sofort neu (Education/Enterprise: Shell Launcher) bzw. innert einer Minute (Pro: Aufgabenplanung).
Andere Konten (z. B. die IT) behalten den normalen Desktop.

Ausführen in PowerShell als Administrator:
    Set-ExecutionPolicy -Scope Process Bypass
    .\rescool-kiosk.ps1 -Benutzer Schueler
Rückgängig:
    .\rescool-kiosk.ps1 -Benutzer Schueler -Entfernen

Voraussetzungen:
  - RESCOOL ist installiert (Pfad mit -Exe angeben, wenn das Skript es nicht findet).
  - Das Schülerkonto gibt es und es war mindestens einmal angemeldet (sonst gibt es sein Profil noch nicht).
    Mit -Anlegen legt das Skript ein lokales Konto an; danach einmal damit anmelden und das Skript nochmals ausführen.
Anleitung: docs/anleitung-kiosk.md
#>
[CmdletBinding()]
param(
  [string]$Benutzer = "Schueler",
  [string]$Exe = "",
  [switch]$Anlegen,
  [switch]$Entfernen
)
$ErrorActionPreference = "Stop"

function Melden($text) { Write-Host "  $text" }
function Fehler($text) { Write-Host "FEHLER: $text" -ForegroundColor Red; exit 1 }

# --- Voraussetzungen ---------------------------------------------------------
$istAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $istAdmin) { Fehler "Bitte PowerShell als Administrator starten." }

$konto = Get-LocalUser -Name $Benutzer -ErrorAction SilentlyContinue
if (-not $konto) {
  if (-not $Anlegen) { Fehler "Das Konto «$Benutzer» gibt es nicht. Mit -Anlegen legt das Skript ein lokales Konto an." }
  $pw = Read-Host "Passwort für das neue Konto «$Benutzer»" -AsSecureString
  New-LocalUser -Name $Benutzer -Password $pw -FullName "Schülerin/Schüler" -Description "RESCOOL Kiosk" -PasswordNeverExpires | Out-Null
  Add-LocalGroupMember -Group (Get-LocalGroup -SID "S-1-5-32-545") -Member $Benutzer   # «Benutzer», nie Administrator
  Melden "Konto «$Benutzer» angelegt. Jetzt einmal als «$Benutzer» anmelden, wieder abmelden und dieses Skript nochmals ausführen."
  exit 0
}
if ((Get-LocalGroupMember -Group (Get-LocalGroup -SID "S-1-5-32-544")).Name -match "\\$([regex]::Escape($Benutzer))$") {
  Fehler "«$Benutzer» ist Administrator. Ein Kiosk-Konto darf keine Administratorrechte haben."
}
$sid = (New-Object System.Security.Principal.NTAccount($Benutzer)).Translate([System.Security.Principal.SecurityIdentifier]).Value
$profil = (Get-CimInstance Win32_UserProfile | Where-Object { $_.SID -eq $sid }).LocalPath
if (-not $profil -or -not (Test-Path "$profil\NTUSER.DAT")) { Fehler "Das Konto «$Benutzer» hat noch kein Profil. Einmal damit anmelden, abmelden und nochmals ausführen." }

$edition = (Get-CimInstance Win32_OperatingSystem).Caption
$shellLauncher = $edition -match "Enterprise|Education|IoT"
$ziel = Join-Path $env:ProgramFiles "RESCOOL\trimez-lernumgebung.exe"
$aufgabe = "RESCOOL Kiosk"

# Registrierung des Schülerkontos laden (falls es gerade nicht angemeldet ist)
$hive = "Registry::HKEY_USERS\$sid"
$geladen = $false
if (-not (Test-Path $hive)) {
  & reg.exe load "HKU\$sid" "$profil\NTUSER.DAT" | Out-Null
  if ($LASTEXITCODE -ne 0) { Fehler "Die Einstellungen von «$Benutzer» liessen sich nicht laden. Ist das Konto gerade angemeldet? Dann abmelden." }
  $geladen = $true
}
function Wert($pfad, $name, $wert) { if (-not (Test-Path $pfad)) { New-Item -Path $pfad -Force | Out-Null }; New-ItemProperty -Path $pfad -Name $name -Value $wert -PropertyType DWord -Force | Out-Null }
$system = "$hive\Software\Microsoft\Windows\CurrentVersion\Policies\System"
$explorer = "$hive\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer"
$winlogon = "$hive\Software\Microsoft\Windows NT\CurrentVersion\Winlogon"

try {
  if ($Entfernen) {
    Write-Host "RESCOOL-Kiosk für «$Benutzer» entfernen ($edition)"
    if ($shellLauncher) {
      try { $sl = [wmiclass]"\\.\root\standardcimv2\embedded:WESL_UserSetting"; $sl.RemoveCustomShell($sid) | Out-Null; Melden "Shell Launcher: Eintrag entfernt" } catch { Melden "Shell Launcher: nichts zu entfernen" }
    }
    Remove-ItemProperty -Path $winlogon -Name "Shell" -ErrorAction SilentlyContinue
    foreach ($n in "DisableTaskMgr", "DisableLockWorkstation", "DisableChangePassword") { Remove-ItemProperty -Path $system -Name $n -ErrorAction SilentlyContinue }
    foreach ($n in "NoWinKeys", "NoRun", "NoLogoff") { Remove-ItemProperty -Path $explorer -Name $n -ErrorAction SilentlyContinue }
    Unregister-ScheduledTask -TaskName $aufgabe -Confirm:$false -ErrorAction SilentlyContinue
    Melden "Fertig. Beim nächsten Anmelden hat «$Benutzer» wieder den normalen Desktop."
    exit 0
  }

  Write-Host "RESCOOL-Kiosk für «$Benutzer» einrichten ($edition)"

  # --- RESCOOL an einen festen Ort für alle Konten kopieren ---------------------
  if (-not $Exe) {
    $kandidaten = @("$env:LOCALAPPDATA\RESCOOL\trimez-lernumgebung.exe", "$profil\AppData\Local\RESCOOL\trimez-lernumgebung.exe", $ziel)
    $Exe = $kandidaten | Where-Object { Test-Path $_ } | Select-Object -First 1
  }
  if (-not $Exe -or -not (Test-Path $Exe)) { Fehler "RESCOOL nicht gefunden. Zuerst installieren oder den Pfad mit -Exe angeben." }
  if ((Resolve-Path $Exe).Path -ne $ziel) {
    Get-Process trimez-lernumgebung -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $ziel } | Stop-Process -Force
    New-Item -ItemType Directory -Force -Path (Split-Path $ziel) | Out-Null
    Copy-Item $Exe $ziel -Force
  }
  Melden "RESCOOL liegt in $ziel"
  $befehl = "`"$ziel`" --kiosk"

  # --- RESCOOL als Shell ---------------------------------------------------------
  if ($shellLauncher) {
    $feature = Get-WindowsOptionalFeature -Online -FeatureName Client-EmbeddedShellLauncher
    if ($feature.State -ne "Enabled") {
      Enable-WindowsOptionalFeature -Online -FeatureName Client-EmbeddedShellLauncher -All -NoRestart | Out-Null
      Melden "Shell Launcher eingeschaltet. Bitte den Computer neu starten und das Skript nochmals ausführen."
      exit 0
    }
    $sl = [wmiclass]"\\.\root\standardcimv2\embedded:WESL_UserSetting"
    $sl.SetDefaultShell("explorer.exe", 0) | Out-Null                 # alle anderen Konten: normaler Desktop
    try { $sl.RemoveCustomShell($sid) | Out-Null } catch { }
    $sl.SetCustomShell($sid, $befehl, $null, $null, 0) | Out-Null      # 0 = endet RESCOOL, startet Windows es sofort neu
    $sl.SetEnabled($true) | Out-Null
    Melden "Shell Launcher: RESCOOL ist die Shell von «$Benutzer» (Neustart bei Beenden)"
  } else {
    # Windows Pro: eigene Shell pro Konto über die Registrierung
    if (-not (Test-Path $winlogon)) { New-Item -Path $winlogon -Force | Out-Null }
    New-ItemProperty -Path $winlogon -Name "Shell" -Value $befehl -PropertyType String -Force | Out-Null
    Melden "RESCOOL ist die Shell von «$Benutzer» (Windows Pro, über die Registrierung)"
    # Wache: beim Anmelden und danach jede Minute; läuft RESCOOL schon, endet der neue Start sofort
    $aktion = New-ScheduledTaskAction -Execute $ziel -Argument "--kiosk --hintergrund"
    $ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $Benutzer
    $ausloeser.Repetition = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)).Repetition
    $wer = New-ScheduledTaskPrincipal -UserId $Benutzer -LogonType Interactive -RunLevel Limited
    $einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName $aufgabe -Action $aktion -Trigger $ausloeser -Principal $wer -Settings $einst -Force | Out-Null
    Melden "Wache in der Aufgabenplanung: startet RESCOOL innert einer Minute neu"
  }

  # --- Was sonst aus dem Kiosk führen könnte --------------------------------------
  Wert $system "DisableTaskMgr" 1            # Task-Manager
  Wert $system "DisableLockWorkstation" 1    # «Sperren» (Strg+Alt+Entf)
  Wert $system "DisableChangePassword" 1     # «Kennwort ändern»
  Wert $explorer "NoWinKeys" 1               # Windows-Tastenkombinationen
  Wert $explorer "NoRun" 1                   # Ausführen (Win+R)
  Wert $explorer "NoLogoff" 1                # «Abmelden» im Startmenü und auf dem Strg+Alt+Entf-Bildschirm
  Melden "Task-Manager, Sperren, Kennwort ändern, Abmelden, Windows-Tasten und Ausführen sind für «$Benutzer» aus"

  Write-Host ""
  Write-Host "Fertig. Beim nächsten Anmelden als «$Benutzer» startet nur RESCOOL." -ForegroundColor Green
  Write-Host "Zum Verwalten mit einem Administratorkonto anmelden (dort bleibt der normale Desktop)."
}
finally {
  if ($geladen) { [gc]::Collect(); Start-Sleep -Milliseconds 300; & reg.exe unload "HKU\$sid" | Out-Null }
}
