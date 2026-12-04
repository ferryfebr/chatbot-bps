# ============================================================
# SAPA BPS — hentikan semua service server sementara
#   powershell -ExecutionPolicy Bypass -File stop-server.ps1
# ============================================================
Write-Host "Menghentikan n8n, php -S, dan cloudflared..." -ForegroundColor Yellow

Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -match 'n8n' -or
  $_.CommandLine -match 'php -S 127\.0\.0\.1:8000' -or
  $_.CommandLine -match 'cloudflared.*tunnel'
} | ForEach-Object {
  try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "  stopped PID $($_.ProcessId)" } catch {}
}

Write-Host "Selesai." -ForegroundColor Green