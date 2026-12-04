# ============================================================
# SAPA BPS — Jalankan semua service server sementara
# Klik kanan -> Run with PowerShell, atau:
#   powershell -ExecutionPolicy Bypass -File start-server.ps1
# Membuka 4 jendela: Web, Tunnel Web, n8n, Tunnel n8n
# ============================================================

$ErrorActionPreference = 'Stop'

$ProjectDir  = 'C:\laragon\www\chatbot-bps'
$Cloudflared = "$env:USERPROFILE\cloudflared.exe"
$WebPort     = 8000
$N8nPort     = 5678

Write-Host "== SAPA BPS: menyiapkan server ==" -ForegroundColor Cyan

if (-not (Test-Path $Cloudflared)) {
  Write-Host "cloudflared.exe tidak ditemukan di $Cloudflared" -ForegroundColor Red
  Write-Host "Unduh: https://github.com/cloudflare/cloudflared/releases" -ForegroundColor Yellow
  exit 1
}
if (-not (Get-Command php -ErrorAction SilentlyContinue)) {
  Write-Host "PHP tidak ditemukan di PATH." -ForegroundColor Red
  exit 1
}

$tmp = Join-Path $env:TEMP ('sapa-' + [guid]::NewGuid().ToString('N'))

function New-Window($title, $color, $body) {
  $file = "$tmp-$([guid]::NewGuid().ToString('N')).ps1"
  Set-Content -LiteralPath $file -Value $body -Encoding UTF8
  Start-Process powershell -ArgumentList @('-NoExit', '-ExecutionPolicy', 'Bypass', '-File', $file)
}

# 1. Web frontend
Write-Host "[1/4] Web frontend  http://127.0.0.1:$WebPort" -ForegroundColor Green
New-Window 'Web' 'Cyan' @"
Write-Host 'WEB FRONTEND — port $WebPort' -ForegroundColor Cyan
php -S 127.0.0.1:$WebPort -t '$ProjectDir'
"@

# 2. Tunnel web
Write-Host "[2/4] Tunnel web (salin URL https://... dari jendela baru)" -ForegroundColor Green
New-Window 'TunnelWeb' 'Magenta' @"
Write-Host 'TUNNEL WEB — salin URL https://...trycloudflare.com' -ForegroundColor Magenta
& '$Cloudflared' tunnel --url http://127.0.0.1:$WebPort
"@

Start-Sleep -Seconds 8

# 3. n8n
Write-Host "[3/4] n8n  http://127.0.0.1:$N8nPort" -ForegroundColor Green
New-Window 'n8n' 'Cyan' @"
`$env:N8N_CORS_ALLOWED_ORIGINS = '*'
Write-Host 'N8N �?" port $N8nPort' -ForegroundColor Cyan
if (Get-Command n8n.cmd -ErrorAction SilentlyContinue) { n8n.cmd start } else { npx.cmd --yes n8n start }
"@

Start-Sleep -Seconds 20

# 4. Tunnel n8n
Write-Host "[4/4] Tunnel n8n (salin URL https://... dari jendela baru)" -ForegroundColor Green
New-Window 'TunnelN8n' 'Magenta' @"
Write-Host 'TUNNEL N8N — salin URL https://...trycloudflare.com' -ForegroundColor Magenta
& '$Cloudflared' tunnel --url http://127.0.0.1:$N8nPort
"@

Write-Host ""
Write-Host "== Semua service dimulai ==" -ForegroundColor Green
Write-Host "Langkah selanjutnya (mode website mandiri):" -ForegroundColor Yellow
Write-Host "  1. Import n8n/workflow-webhook-sista.json di n8n, lalu aktifkan workflow."
Write-Host "  2. Di jendela 'TUNNEL N8N', salin URL https://xxxx.trycloudflare.com"
Write-Host "  3. Isi assets/js/config.js -> webhookUrl = https://xxxx.trycloudflare.com/webhook/sapa-bps"
Write-Host "  4. Di jendela 'TUNNEL WEB', itulah link website SISTA untuk dibagikan."
Write-Host ""
Write-Host "URL trycloudflare berubah tiap restart -> update webhookUrl di config.js." -ForegroundColor DarkYellow
Write-Host "Alur WhatsApp (opsi 1 petugas / 2 link website) diatur terpisah oleh tim WhatsApp." -ForegroundColor DarkYellow
Write-Host "Uji backend: python tests\test_chatbot.py --url <URL webhook n8n>" -ForegroundColor DarkYellow
Write-Host "Semua berhenti bila jendela ditutup / laptop mati." -ForegroundColor DarkYellow