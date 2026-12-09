# ============================================================
# SISTA BPS — hentikan service server sementara
#   powershell -ExecutionPolicy Bypass -File stop-server.ps1
#
# Laragon Apache tidak dihentikan oleh script ini.
# ============================================================
Write-Host "Menghentikan n8n dan cloudflared..." -ForegroundColor Yellow

Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -match 'n8n' -or
  $_.CommandLine -match 'cloudflared.*tunnel'
} | ForEach-Object {
  try {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "  stopped PID $($_.ProcessId)" -ForegroundColor DarkGray
  } catch {}
}

Write-Host "Selesai." -ForegroundColor Green
Write-Host "Laragon Apache masih berjalan. Hentikan lewat Laragon bila perlu." -ForegroundColor DarkYellow