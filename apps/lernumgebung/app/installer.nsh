; RESCOOL Lernumgebung: Ergänzungen zum Installationsprogramm (Tauri ruft diese Makros auf)

; Gleich nach der Installation die OneNote-Notizbücher dieses Computers im Hintergrund vorbereiten:
; ohne Fenster, nur lesen, nichts verlässt den Computer. In RESCOOL lassen sie sich danach mit einem Klick übernehmen.
; Ohne die OneNote-App für Windows endet das sofort.
!macro NSIS_HOOK_POSTINSTALL
  Exec '"$INSTDIR\${MAINBINARYNAME}.exe" --onenote-export'
  nsExec::Exec 'schtasks /Change /TN "RESCOOL Wache" /ENABLE'
!macroend

; Vor dem Aktualisieren: Läuft RESCOOL im Hintergrund, zuerst beenden (sonst ist die Datei belegt)
!macro NSIS_HOOK_PREINSTALL
  ; Wache kurz anhalten, damit sie RESCOOL nicht mitten in der Installation wieder startet
  nsExec::Exec 'schtasks /Change /TN "RESCOOL Wache" /DISABLE'
  nsExec::Exec 'taskkill /IM "${MAINBINARYNAME}.exe" /F'
!macroend

; Beim Deinstallieren mit «App-Daten löschen» auch die vorbereiteten OneNote-Dateien entfernen
!macro NSIS_HOOK_POSTUNINSTALL
  ; Start mit Windows wieder entfernen (RESCOOL trägt sich beim ersten Start selbst ein)
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "RESCOOL"
  ; Wache in der Aufgabenplanung entfernen (sonst startet sie eine nicht mehr vorhandene App)
  nsExec::Exec 'schtasks /Delete /F /TN "RESCOOL Wache"'

  ${If} $DeleteAppDataCheckboxState = 1
    RMDir /r "$LOCALAPPDATA\trimez-lernumgebung\onenote"
  ${EndIf}
!macroend

; Vor dem Deinstallieren: Wache entfernen und RESCOOL beenden (sonst startet die Wache es gleich wieder und die Datei ist belegt)
!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'schtasks /Delete /F /TN "RESCOOL Wache"'
  nsExec::Exec 'taskkill /IM "${MAINBINARYNAME}.exe" /F'
!macroend
