# SAPA BPS — Panduan Frontend & Bot WhatsApp (n8n)

## Cara menjalankan (versi terbaru)

1. Jalankan **Laragon -> Start All**. Port web bisa 80 atau 8080 sesuai konfigurasi; di mesin ini web berjalan di `http://127.0.0.1:8080/chatbot-bps/` (nginx). Jangan pakai `php -S`.
2. Pastikan n8n hidup, lalu import workflow v2 sekali saja:
   `n8n.cmd import:workflow --input="C:\laragon\www\chatbot-bps\n8n\workflow-statistik-rag-sista-v2.json"`
3. Buka n8n, pilih credential Google Gemini di node **Google Gemini Chat Model**, lalu **Publish/Active**.
4. Jalankan:
   `powershell -ExecutionPolicy Bypass -File C:\laragon\www\chatbot-bps\start-server.ps1`
   Script memakai port **8080** secara default. Jika web server di port 80:
   `... -WebPort 80`.
5. Salin URL `https://...trycloudflare.com` dari jendela **TunnelWeb**.
6. Buka URL tunnel, lalu tes pertanyaan (mis. “Berapa inflasi Banggai tahun 2025?”).
7. Alur: browser -> `api/chat.php` -> n8n -> `api/statistik.php`. Satu tunnel saja.
8. URL trycloudflare berubah tiap restart; semua mati bila laptop dimatikan.

> **Keamanan server:** `.htaccess` hanya berlaku di Apache. Jika memakai nginx,
> blokir akses langsung ke `data/`, `storage/`, `n8n/`, `scripts/`, `tests/`,
> `Kependudukan/`, serta ekstensi `.json`, `.bak`, `.log`, `.csv`, `.md`, `.ps1`.

Frontend sekarang berupa **website chatbot SISTA mandiri**: halaman chat penuh yang
memanggil webhook n8n dan menampilkan jawaban langsung di browser.

Ikuti berurutan. Tidak perlu paham LLM dulu.

> **Mode aktif saat ini: website chatbot mandiri.**
> Halaman `index.html` adalah aplikasi chat penuh (bukan widget tempel), memanggil webhook n8n
> lewat `webhookUrl` di `assets/js/config.js`. Alur WhatsApp (menu 1 petugas / 2 tautan website)
> diatur terpisah oleh tim WhatsApp. Bagian 0 dan 4 di bawah adalah referensi mode WhatsApp lama.

---

## 0. Referensi mode WhatsApp (opsional)

Dua bagian yang harus jalan:

```
[Web statis]  klik "Halo"/"Hai"/kirim teks
      -> https://wa.me/<NOMOR_BOT>?text=...
      -> WhatsApp pengguna terbuka, pesan terkirim

[WhatsApp] pesan masuk
      -> WhatsApp Trigger (n8n)
      -> Klasifikasi (regex)
           -> AI Agent (Gemini)
                -> WhatsApp Send (balas)
```

Pada mode WhatsApp, frontend membuka `wa.me` dan tidak memanggil webhook. Nomor bot diatur di
`whatsappNumber` (format `62...`, tanpa `+`). Mode ini tidak dipakai oleh `chat.js` versi website mandiri.

### 0.1 Pilih channel WhatsApp

| Opsi | Resmi | Biaya | Kesulitan | Catatan |
|---|---|---|---|---|
| **Meta WhatsApp Cloud API** | Ya | Gratis ~1000 percakapan/bulan | Sedang | Rekomendasi untuk instansi |
| Gateway lokal (Fonnte/Wablas/Evolution API) | Tidak | Langganan murah | Mudah (scan QR) | Cepat, risiko nomor diblokir |
| Twilio WhatsApp | Ya | Bayar per pesan | Sedang | Mahal untuk volume besar |

### 0.2 Langkah Meta WhatsApp Cloud API

1. Buka <https://developers.facebook.com> -> **Create App** -> tipe **Business**.
2. Di dashboard app -> **Add product** -> **WhatsApp** -> **Set up**.
3. Catat tiga nilai di **WhatsApp > API Setup**:
   - **Phone Number ID** (dipakai node kirim)
   - **WhatsApp Business Account ID (WABA ID)**
   - **Temporary access token** (24 jam, untuk uji)
4. Untuk produksi, buat **System User** + **permanent token** di
   **Business Settings > Users > System Users**, lalu beri akses `whatsapp_business_messaging`.
5. Tambahkan nomor penerima uji di **To** (maks 5 nomor), atau ajukan nomor produksi
   (butuh verifikasi bisnis).
6. Di n8n: buat credential baru **WhatsApp Business Cloud** (isi Access Token + Phone Number ID).
7. Tambah node **WhatsApp Trigger** -> salin **Webhook URL** yang muncul.
8. Di Meta App -> **WhatsApp > Configuration > Webhook**:
   - **Callback URL** = URL dari n8n (`https://<domain-anda>/webhook/<path>`)
   - **Verify token** = teks bebas, samakan dengan yang diisi di node n8n
   - Klik **Verify and save**, lalu **Subscribe** ke field `messages`.
9. Susun workflow:
   ```
   WhatsApp Trigger
      -> Klasifikasi (Code, regex — sama seperti versi web)
           -> Cek Sapaan (If)
                ├─ TRUE  -> Set (template sapaan) -> WhatsApp (Send)
                └─ FALSE -> AI Agent (Gemini)      -> WhatsApp (Send)
   ```
10. Di node **WhatsApp (Send)**:
    - **Recipient phone number** = `{{ $json.messages[0].from }}`
    - **Text body** = `{{ $json.reply }}` (atau output AI Agent)
11. Aktifkan workflow. Kirim pesan ke nomor bot -> balasan masuk.

**sessionId** di WhatsApp = `messages[0].from` (nomor pengirim). Simpan riwayat per nomor
di memory/DB, karena WhatsApp tidak mengirim history seperti frontend.

### 0.3 Alternatif gateway lokal (demo cepat)

1. Daftar di Fonnte/Wablas/Evolution API, hubungkan nomor lewat **scan QR**.
2. Di n8n, ganti **WhatsApp Trigger** dengan **Webhook** yang didaftarkan ke URL callback
   gateway, dan ganti **WhatsApp Send** dengan **HTTP Request** ke endpoint kirim gateway.
3. Tetap butuh nomor khusus. Jangan pakai nomor pribadi.

### 0.4 Import workflow siap pakai

Dua file JSON di folder `n8n/`:

| File | Isi | Pakai untuk |
|------|-----|-------------|
| `n8n/workflow-whatsapp-sista.json` | WhatsApp Trigger -> Klasifikasi -> AI Agent -> WhatsApp Send | Referensi mode WhatsApp |
| `n8n/workflow-webhook-sista.json` | Webhook -> Klasifikasi -> AI Agent -> Respond | Aktif untuk website SISTA |

Cara import:
1. Buka n8n -> **Workflows** -> **Import from File** -> pilih JSON.
2. Buka node `WhatsApp Send`, ganti `GANTI_PHONE_NUMBER_ID` dengan Phone Number ID Meta.
3. Hubungkan credential:
   - `WhatsApp Trigger` + `WhatsApp Send` -> **WhatsApp Business Cloud**
   - `Google Gemini Chat Model` -> **Google Gemini (PaLM) API**
4. Simpan, lalu **Active**.

Uji cepat mode webhook (tanpa WhatsApp):

```powershell
python tests\test_chatbot.py --url http://127.0.0.1:8080/chatbot-bps/api/chat.php
```

Data kependudukan 2020-2025 sudah ditanam di system prompt `AI Agent`.
Perbarui prompt bila CSV berubah.

### 0.5 Catatan penting

- **Nomor dedicated**: jangan pakai nomor pribadi aktif untuk bot.
- **Nomor yang sudah dipakai di aplikasi WhatsApp tidak bisa langsung jadi bot Cloud API.**
  Nomor harus didaftarkan ke WhatsApp Business Platform. Untuk uji cepat, Meta menyediakan
  nomor uji terpisah (bisa kirim ke maks 5 nomor terverifikasi). Nomor bot diatur terpisah
  oleh tim WhatsApp; balasan bot hanya muncul setelah nomor terhubung ke Cloud API/gateway.
- **Jendela 24 jam** Cloud API: balasan bebas hanya dalam 24 jam sejak pesan terakhir
  pengguna. Di luar itu butuh **template message** yang disetujui Meta.
- **Biaya**: Cloud API punya kuota gratis; cek harga terbaru di halaman Meta.
- **Keamanan**: simpan access token di credential n8n, jangan di kode/git.

---

## 1. Peta file

| File | Fungsi |
|------|--------|
| `index.html` | Aplikasi chat SISTA standalone responsif: mobile, tablet, dan desktop. |
| `assets/css/style.css` | Seluruh tampilan: beranda, bubble chat, sidebar desktop, panel informasi, riwayat, pengaturan, tema. |
| `assets/js/config.js` | **Satu-satunya file yang perlu Anda ubah.** `webhookUrl`, sapaan, dan kartu pertanyaan cepat. |
| `assets/js/chat.js` | Kirim pesan ke webhook n8n, render jawaban/sumber, riwayat multi-sesi di localStorage, sidebar desktop, mic, tema. |
| `n8n/workflow-webhook-sista.json` | Workflow n8n siap import untuk mode website. |
| `n8n/workflow-statistik-rag-sista.json` | Workflow n8n dengan grounding data statistik dari folder `Kependudukan`. |
| `scripts/build_statistik_dataset.py` | Mengubah XLSX/XLS/CSV/PDF menjadi `data/statistik.json`. |
| `data/statistik.json` | Knowledge base statistik yang dibaca API retrieval. |
| `api/statistik.php` | Retrieval data relevan berdasarkan pertanyaan pengguna. |
| `n8n/workflow-whatsapp-sista.json` | Workflow n8n referensi untuk mode WhatsApp. |

Alur website mandiri:

```
[Website SISTA]  kirim pesan / klik kartu pertanyaan
      -> POST webhookUrl { message, sessionId, history, source: "web" }
      -> n8n Klasifikasi (regex) -> AI Agent (Gemini)
      -> JSON { reply, sources }
      -> bubble jawaban + kartu sumber di website
```

Riwayat disimpan per browser di localStorage (`sista-chat-v1`). Bagian 1-4 di bawah tetap
relevan untuk menyalakan n8n dan webhook. Bagian 0 hanya referensi jika kembali ke mode WhatsApp.

Tata letak responsif:

- **Mobile (<768px)**: tampilan chat satu kolom seperti sebelumnya.
- **Tablet (768-1179px)**: kartu aplikasi lebih lebar, hero dua kolom, tanpa sidebar.
- **Desktop (>=1180px)**: sidebar riwayat, area chat, dan panel informasi tiga kolom.

### 1.1 Grounding data statistik

Model tetap Gemini yang sama. Data dari folder `Kependudukan` tidak dibaca langsung oleh LLM,
tetapi diubah menjadi knowledge base lalu diambil sesuai pertanyaan.

Urutan menjalankan:

```powershell
# 1. Bangun ulang knowledge base dari semua XLSX/XLS/CSV/PDF
python scripts\build_statistik_dataset.py

# 2. Jalankan website + API retrieval
php -S 127.0.0.1:8080 -t C:\laragon\www\chatbot-bps

# 3. Jalankan n8n
$env:N8N_CORS_ALLOWED_ORIGINS='*'
n8n.cmd start
```

Tes retrieval:

```powershell
Invoke-RestMethod "http://127.0.0.1:8080/chatbot-bps/api/statistik.php?q=Berapa%20inflasi%202025%3F"
python tests\test_statistik_retrieval.py
```

Catatan kualitas data yang sudah ditandai otomatis:

- P1 kemiskinan 2024 pada file sumber berisi `515334` dan tidak valid; jangan dipakai.
- Rasio jenis kelamin 2024 pada file penduduk berisi `1`/`1,1` dan tidak wajar; jangan dipakai.
- Tabel PDRB dari PDF perlu verifikasi manual jika posisi angka tidak jelas.
- Beberapa kolom November-Desember 2025 pada file inflasi terlihat menduplikasi Januari-Februari; verifikasi sebelum memakai angka bulanan 2025.

Di n8n:

1. Import `n8n/workflow-statistik-rag-sista.json`.
2. Buka node **Google Gemini Chat Model**.
3. Pilih credential Google Gemini yang sudah ada.
4. Pastikan node Gemini tersambung ke **AI Agent** pada input **Model**.
5. Simpan, lalu aktifkan workflow.
6. Webhook workflow ini: `/webhook/sapa-bps-rag`.

Kalau ingin memakai path lama `/webhook/sapa-bps`, nonaktifkan workflow lama terlebih dahulu,
lalu ubah path webhook workflow baru.

Setiap kali isi folder `Kependudukan` berubah, jalankan ulang:

```powershell
python scripts\build_statistik_dataset.py
```

---

## 2. Menyalakan n8n (Docker)

Jika belum jalan:

```powershell
docker run -d --name n8n -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Buka `http://localhost:5678`. Buat akun lokal saat diminta.

> Penting untuk CORS: frontend di Laragon (`http://chatbot-bps.test` atau `http://localhost/chatbot-bps`)
> berbeda origin dengan n8n (`http://localhost:5678`). Supaya browser mengizinkan, jalankan n8n
> dengan env CORS longgar (khusus pengembangan):

```powershell
docker rm -f n8n
docker run -d --name n8n -p 5678:5678 ^
  -e N8N_CORS_ALLOWED_ORIGINS=* ^
  -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Untuk produksi, ganti `*` dengan domain asli, mis. `https://chatbot-bps.test`.

---

## 3. Workflow webhook di n8n (mode website mandiri)

> Ini workflow yang dipakai website SISTA saat ini. Untuk mode WhatsApp, lihat bagian 0
> dan ganti node `Webhook`/`Respond to Webhook` dengan `WhatsApp Trigger`/`WhatsApp Send`.
> Logika Klasifikasi + AI Agent tetap sama.

Susunan node mode web:

```
Webhook (POST /sapa-bps)
   -> Klasifikasi (Code, regex — gratis)
        -> Cek Sapaan (If: category == "sapaan")
             ├─ TRUE  -> Sapaan (Set)          -> Respond to Webhook
             └─ FALSE -> AI Agent (Gemini)     -> Respond to Webhook
```

- **Klasifikasi**: node Code berisi regex untuk deteksi sapaan/terima kasih/perkenalan.
  Gratis, instan, tanpa panggilan LLM.
- **Cek Sapaan**: node If, cabang TRUE balas perkenalan, FALSE diteruskan ke AI.
- **AI Agent**: model `gemini-flash-lite-latest`. Topik di luar BPS ditolak lewat system prompt.
- **Respond to Webhook**: balas JSON `{ "reply": "...", "sources": [] }`.

Hemat biaya: hanya pesan non-sapaan yang memanggil Gemini (1 panggilan/pesan, bukan 2).
Pertanyaan sapaan dijawab template tanpa biaya.

### Catatan model (penting)

Model yang diuji langsung ke API (Nov 2026):

| Model | Latensi | Status |
|---|---|---|
| `gemini-flash-lite-latest` | ~1.7s | **dipakai** |
| `gemini-3.5-flash-lite` | ~1.6s | alternatif |
| `gemini-3.1-flash-lite` | ~2.1s | alternatif |
| `gemini-2.5-flash`, `gemini-2.0-flash` | — | ditolak (tidak tersedia untuk pengguna baru) |
| `gemini-3.8-flash` | timeout >60s | **jangan dipakai** |

Ganti model di node **Google Gemini Chat Model** (field `Model`). Kalau model error 404
"no longer available", pilih model lain dari daftar yang tersedia untuk API key tersebut.

---

## 4. Mengisi config.js (mode website mandiri)

Buka `assets/js/config.js`. Untuk mode website mandiri, `webhookUrl` diarahkan ke
proxy PHP lokal, bukan langsung ke n8n:

```js
webhookUrl: 'api/chat.php',
timeoutMs: 60000,
storageKey: 'sista-chat-v1',
```

`api/chat.php` yang meneruskan permintaan ke n8n di `http://127.0.0.1:5678/webhook/sapa-bps-rag`.
Saat produksi, ganti `webhookUrl` dengan URL publik `api/chat.php`, misalnya
`https://domain-anda.go.id/chatbot-bps/api/chat.php`.

`greeting` dan `quickPrompts` mengatur sapaan awal serta empat kartu pertanyaan di beranda.
Kartu `Cari data penduduk`, `Inflasi Banggai`, `Kemiskinan`, dan `PDRB` langsung mengirim
pertanyaan ke `api/chat.php`.

---

## 4b. Menjalankan sebagai server sementara (laptop sendiri)

Frontend statis + n8n tetap di laptop, dinamis diakses publik via Cloudflare Tunnel.

**Windows (dua cara):**

1. **Otomatis** — klik kanan `start-server.ps1` -> Run with PowerShell, atau:
   ```powershell
   powershell -ExecutionPolicy Bypass -File start-server.ps1
   ```
   Ini membuka 4 jendela: web, tunnel web, n8n, tunnel n8n.

2. **Manual (4 terminal)** — semua boleh di PowerShell / CMD / Terminal VS Code.
   - Terminal 1 (PowerShell/CMD), web frontend:
     ```
     php -S 127.0.0.1:8080 -t "C:\laragon\www\chatbot-bps"
     ```
   - Terminal 2, tunnel web:
     ```
     & "$env:USERPROFILE\cloudflared.exe" tunnel --url http://127.0.0.1:8080
     ```
     Catat URL `https://xxxx.trycloudflare.com` -> ini link untuk dibagikan.
   - Terminal 3, n8n:
     ```
     $env:N8N_CORS_ALLOWED_ORIGINS="*"; npx n8n
     ```
     (CMD: `set N8N_CORS_ALLOWED_ORIGINS=*` lalu `npx n8n`)
   - Terminal 4, tunnel n8n:
     ```
     & "$env:USERPROFILE\cloudflared.exe" tunnel --url http://127.0.0.1:5678
     ```
     Catat URL n8n.

3. Import `n8n/workflow-webhook-sista.json`, lalu aktifkan workflow.
4. Salin URL tunnel n8n, isi `webhookUrl` di `assets/js/config.js` menjadi
   `https://<url-tunnel-n8n>/webhook/sapa-bps`.
5. Bagikan link tunnel web ke pengguna; mereka langsung chat di website SISTA.

Hentikan semua: `powershell -ExecutionPolicy Bypass -File stop-server.ps1`.

**Catatan:**
- URL `trycloudflare.com` **berubah tiap restart**. Untuk URL tetap, pakai named tunnel
  (`cloudflared tunnel create` + config `ingress`).
- Laptop + semua jendela harus tetap hidup. Mati = chatbot mati.
- **Keamanan:** tunnel n8n membuka editor n8n ke internet. Jaga password owner,
  jangan bagikan URL editor, dan untuk produksi batasi hanya path `/webhook/`.

---

## 5. Prompt sistem khas chatbot BPS

Rekomendasi isi system prompt pada node AI/LLM:

```
Anda asisten statistik BPS. Jawab dalam Bahasa Indonesia yang ringkas dan sopan.
Aturan:
- Jawab HANYA berdasarkan konteks/data yang diberikan. Jika tidak ada, katakan belum tersedia
  dan arahkan ke bps.go.id.
- Jangan mengarang angka. Sebut periode data (bulan/tahun) bila ada.
- Sertakan sumber (judul publikasi + tautan) bila tersedia.
- Format angka gaya Indonesia (pemisah ribuan titik, desimal koma).
- Jika pertanyaan di luar topik statistik/layanan BPS, tolak dengan halus.
```

---

## 6. Soal data yang "menunggu diselipkan"

Tiga pilihan, dari termudah:

1. **Manual (uji cepat):** taruh isi FAQ/tabel sebagai teks panjang di system prompt atau
   node Set. Cukup untuk beberapa puluh entri.
2. **Google Sheets / Airtable:** node Google Sheets ambil baris, gabungkan teks, kirim ke LLM.
   Cocok bila data diisi non-teknis.
3. **RAG (produksi):** Postgres + pgvector atau Vector Store node n8n. Potong publikasi/tabel
   jadi chunk, embed, cari yang relevan per pertanyaan. Skala besar, jawaban lebih akurat.

Frontend tidak tergantung pada pilihan ini. Selama node mengembalikan `reply`, UI bekerja.

---

## 7. Fitur frontend yang sudah aktif

- Aplikasi chat SISTA standalone, mobile-first, dengan bingkai HP di desktop.
- Jawaban baru tampil mulai dari **awal jawaban** (grafik/kartu terlihat lebih dulu, bukan langsung ke bagian paling bawah).
- Jika data yang ditanyakan belum tersedia, balasan tidak menampilkan grafik, definisi, atau data lain yang tidak ditanyakan.
- Beranda dengan maskot, sapaan, dan lima kartu pertanyaan cepat.
- Kirim pesan via Enter / tombol kirim, typing indicator, dan kartu sumber resmi.
- Riwayat multi-percakapan di localStorage: New Chat, lanjutkan percakapan, buka/hapus riwayat.
- Tombol mikrofon (Web Speech API, bahasa Indonesia) di Chrome/Edge terbaru; izinkan akses mikrofon saat diminta. Jika browser memblokir, gunakan HTTPS/`localhost`.
- Pengaturan: tema terang/gelap dan hapus semua riwayat.
- Render aman: HTML di-escape, hanya tautan `http/https` diterima.
- Jika webhook gagal/timeout, muncul pesan kendala koneksi tanpa menyimpan pesan error ke riwayat.

Ubah `webhookUrl`, `greeting`, dan `quickPrompts` di `config.js`.

---

## 8. Panel admin & upload data otomatis

Buka `/admin.html` lalu login sebagai admin. Semua data yang diunggah lewat panel **langsung terbaca** tanpa rebuild/restart:

- **Statistik RAG** — unggah dokumen dataset tambahan (CSV/TSV/TXT/XLSX/XLS/PDF). Dokumen approved otomatis dipakai retrieval, katalog, dan grafik. Bisa juga mengedit dokumen `indikator makro` untuk memperbarui data makro tahunan.
- **Perbandingan Sulteng** — unggah file CSV/XLSX berisi data Provinsi Sulawesi Tengah (kolom wajib: `indikator`, `tahun`, `sulawesi_tengah`; opsional: `topik`, `bulan`, `banggai`, `satuan`, `catatan`). Mode **Gabung / perbarui** menambahkan tahun baru tanpa menghapus data lama. File Excel BPS **Inflasi (2022=100)** juga bisa diunggah langsung dan otomatis dibaca sebagai data inflasi bulanan M-to-M + tahunan. Grafik, catatan perbandingan/selisih, dan jawaban AI otomatis ikut memakai data provinsi.

Panduan lengkap data pembanding ada di `README-PERBANDINGAN-SULTENG.md`.

Untuk versi Vercel/serverless, jalankan `npm run db:migrate` sekali setelah deploy agar tabel `perbandingan_sulteng` tersedia untuk upload dari panel admin.

---

## 9. Alur publish data dari panel admin (Cloudflare) ke GitHub & online

Ya, bisa. Panel admin di link Cloudflare (tunnel ke Laragon lokal) menyimpan data langsung ke file repo di folder `data/`:

- `data/statistik_manual.json` — dokumen upload Statistik RAG & edit `indikator makro`
- `data/perbandingan_sulteng.csv` + `data/perbandingan_sulteng.json` — data pembanding Sulawesi Tengah
- `data/glosarium.json`, `data/template.json` — glosarium & template

Setelah data diisi lewat panel admin Cloudflare:

```powershell
cd C:\laragon\www\chatbot-bps
git status
git add -A
git commit -m "Update data SISTA"
git push origin HEAD
```

Lalu deploy/online-kan lagi di server atau domain yang sudah ada (Vercel otomatis deploy dari GitHub; server lain cukup pull/deploy ulang). Data di folder `data/` ikut terkirim dan langsung dipakai.

Catatan:
- Versi Vercel membaca `data/statistik_manual.json` dari repo selama `ENABLE_DB_STATISTIK` tidak diisi `true`.
- Data perbandingan Sulteng dari repo digabung dengan database; baris repo yang lebih baru menang setelah deploy.
- Jangan commit `storage/`, `.env`, atau file backup; semuanya sudah di-ignore.
- Link Cloudflare hanya untuk mengakses panel admin di komputer lokal; data tersimpan di disk lokal sampai di-push ke GitHub.