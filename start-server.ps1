# ============================================================
# SISTA BPS — jalankan service untuk versi terbaru
#   powershell -ExecutionPolicy Bypass -File start-server.ps1
#   powershell -ExecutionPolicy Bypass -File start-server.ps1 -WebPort 80
#
# Prasyarat: Laragon sudah Start All (web server hidup di port $WebPort).
# Hanya satu tunnel Cloudflare: website (http://localhost:$WebPort).
# ============================================================

param(
    [int]$WebPort = 8080
)

$ErrorActionPreference = 'Stop'

$ProjectDir  = 'C:\laragon\www\chatbot-bps'
$SiteUrl     = "http://127.0.0.1:$WebPort/chatbot-bps/"
$Cloudflared = $null
$cfCommand = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($cfCommand) {
  $Cloudflared = $cfCommand.Source
}
if (-not $Cloudflared) {
  foreach ($candidate in @(
    "$env:USERPROFILE\cloudflared.exe",
    'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    'C:\Program Files\cloudflared\cloudflared.exe',
    'C:\ProgramData\chocolatey\bin\cloudflared.exe'
  )) {
    if (Test-Path -LiteralPath $candidate) {
      $Cloudflared = $candidate
      break
    }
  }
}
if (-not $Cloudflared) {
  $Cloudflared = "$env:USERPROFILE\cloudflared.exe"
}

Write-Host "== SISTA: menyiapkan service ==" -ForegroundColor Cyan

if (Get-Command python -ErrorAction SilentlyContinue) {
  Write-Host "[1/3] Membangun knowledge base statistik..." -ForegroundColor Green
  python "$ProjectDir\scripts\build_statistik_dataset.py"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[1/3] Build knowledge base gagal (kode $LASTEXITCODE). Dataset lama tetap dipakai." -ForegroundColor DarkYellow
  }
} else {
  Write-Host "[1/3] Python tidak ditemukan, knowledge base dilewati." -ForegroundColor DarkYellow
}

Write-Host "[2/3] Memeriksa web server Laragon: $SiteUrl" -ForegroundColor Green
$siteOk = $false
try {
  $response = Invoke-WebRequest -UseBasicParsing -Uri $SiteUrl -TimeoutSec 10
  $siteOk = ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400)
} catch {
  $siteOk = $false
}

if (-not $siteOk) {
  $pathUrl = "http://localhost:$WebPort/chatbot-bps/"
  $pathOk = $false
  try {
    $pathResponse = Invoke-WebRequest -UseBasicParsing -Uri $pathUrl -TimeoutSec 10
    $pathOk = ($pathResponse.StatusCode -ge 200 -and $pathResponse.StatusCode -lt 400)
  } catch {
    $pathOk = $false
  }

  Write-Host ""
  if ($pathOk) {
    Write-Host "$SiteUrl tidak bisa dibuka, tetapi $pathUrl bisa." -ForegroundColor Red
    Write-Host "Aktifkan virtual host otomatis Laragon:" -ForegroundColor Yellow
    Write-Host "  1. Laragon -> Preferences -> Services & Ports, pastikan web server di port $WebPort."
    Write-Host "  2. Laragon -> menu kanan -> Apache -> vhosts -> centang 'Auto virtual hosts'."
    Write-Host "  3. Pastikan folder ini bernama 'chatbot-bps' di C:\laragon\www."
    Write-Host "  4. Laragon -> Reload, lalu Start All."
    Write-Host "  5. Tes: http://chatbot-bps.test/ harus menampilkan halaman SISTA."
    Write-Host ""
    Write-Host "Sementara tunnel akan gagal karena Host header diarahkan ke chatbot-bps.test." -ForegroundColor DarkYellow
    Write-Host "Alternatif cepat: tambahkan baris berikut ke C:\Windows\System32\drivers\etc\hosts" -ForegroundColor DarkYellow
    Write-Host "  127.0.0.1  chatbot-bps.test" -ForegroundColor DarkYellow
  } else {
    Write-Host "Web server Laragon tidak bisa diakses di $SiteUrl maupun $pathUrl" -ForegroundColor Red
    Write-Host "Hidupkan Laragon -> Start All, lalu jalankan ulang script ini." -ForegroundColor Red
    Write-Host "Jangan memakai php -S untuk versi ini karena akan deadlock." -ForegroundColor DarkYellow
  }
  exit 1
}
Write-Host "      Virtual host Laragon OK." -ForegroundColor Green

function Start-ServiceWindow($title, $body) {
  $file = Join-Path $env:TEMP ('sista-' + [guid]::NewGuid().ToString('N') + '.ps1')
  Set-Content -LiteralPath $file -Value $body -Encoding UTF8
  Start-Process powershell -ArgumentList @('-NoExit', '-ExecutionPolicy', 'Bypass', '-File', $file) -WindowStyle Normal
  Write-Host "      Jendela '$title' dibuka." -ForegroundColor Green
}

Write-Host "[3/3] Menjalankan n8n..." -ForegroundColor Green
Start-ServiceWindow 'n8n' @"
`$env:N8N_CORS_ALLOWED_ORIGINS = '*'
Write-Host 'N8N — port 5678' -ForegroundColor Cyan
if (Get-Command n8n.cmd -ErrorAction SilentlyContinue) { n8n.cmd start } else { npx.cmd --yes n8n start }
"@

Start-Sleep -Seconds 8

if (-not (Test-Path $Cloudflared)) {
  Write-Host ""
  Write-Host "cloudflared.exe tidak ditemukan di $Cloudflared" -ForegroundColor Red
  Write-Host "Unduh: https://github.com/cloudflare/cloudflared/releases" -ForegroundColor Yellow
  exit 1
}

Write-Host "Membuka SATU tunnel untuk website..." -ForegroundColor Green
Start-ServiceWindow 'TunnelWeb' @"
Write-Host 'TUNNEL WEB — salin URL https://...trycloudflare.com dari jendela ini.' -ForegroundColor Magenta
Write-Host 'Link yang dibagikan: URL tunnel SAJA, tanpa tambahan path.' -ForegroundColor Magenta
Write-Host 'Contoh: https://xxxx.trycloudflare.com  (bukan .../chatbot-bps)' -ForegroundColor Magenta
& '$Cloudflared' tunnel --url http://localhost:$WebPort --http-host-header chatbot-bps.test
"@

Write-Host ""
Write-Host "== Selesai ==" -ForegroundColor Green
Write-Host "Langkah berikutnya:" -ForegroundColor Yellow
Write-Host "  1. Import workflow v2 lewat CLI (sekali saja):"
Write-Host "     n8n.cmd import:workflow --input=`"$ProjectDir\n8n\workflow-statistik-rag-sista-v2.json`""
Write-Host "  2. Di n8n, pilih credential Google Gemini di node 'Google Gemini Chat Model', lalu Publish/Active."
Write-Host "  3. Salin URL https://...trycloudflare.com dari jendela TunnelWeb."
Write-Host "     Bagikan URL tunnel SAJA, tanpa menambahkan /chatbot-bps."
Write-Host "  4. Buka URL tunnel itu, lalu kirim pertanyaan uji."
Write-Host ""
Write-Host "Alamat trycloudflare berubah setiap restart. Semua service mati bila laptop dimatikan." -ForegroundColor DarkYellow
Write-Host "Frontend memanggil api/chat.php (satu domain), bukan n8n langsung." -ForegroundColor DarkYellow
Write-Host "api/statistik.php hanya untuk n8n lokal; akses lewat tunnel akan ditolak 403." -ForegroundColor DarkYellow