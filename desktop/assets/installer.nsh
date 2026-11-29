; MOG AI — NSIS özelleştirmeleri
; electron-builder bu dosyayı üretilen kurulum betiğine dahil eder.

!macro customInstall
  ; Windows açılışında tepside başlat. Değer adı Electron'un
  ; setLoginItemSettings ile kullandığı adla aynıdır; çift kayıt oluşmaz.
  ; MOG → Ayarlar → Windows entegrasyonu üzerinden kapatılabilir.
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "MOG AI" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
  CreateDirectory "$APPDATA\MOG AI"
!macroend

!macro customUnInstall
  ; Kaldırma sırasında otomatik başlatma kayıtlarını temizle.
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "MOG AI"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "mog-ai-desktop"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.MOG AI"
  ; Kullanıcı verileri korunur (deleteAppDataOnUninstall=false).
!macroend
