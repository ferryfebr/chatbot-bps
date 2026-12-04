# Skenario Pengujian SISTA — Chatbot BPS Kabupaten Banggai

Dokumen ini berisi skenario uji untuk seluruh proses yang dibangun:
frontend statis, klasifikasi regex, AI Agent berbasis data, akurasi angka,
penanganan kesalahan, dan keamanan.

Jalankan uji otomatis:

```powershell
python tests\test_chatbot.py
```

Hasil tersimpan di `tests/hasil-pengujian.txt`.

---

## A. Klasifikasi Regex (gratis, tanpa LLM)

| ID | Pesan | Ekspektasi | Cek |
|----|-------|-----------|-----|
| A1 | `halo` | Kategori sapaan, sebut "SISTA" | contains `SISTA` |
| A2 | `hai` | Sapaan, variasi acak | contains `SISTA` |
| A3 | `selamat pagi` | Sapaan | contains `SISTA` |
| A4 | `terima kasih` | Balasan ramah | contains salah satu: `sama-sama`, `senang`, `kapan saja`, `tidak masalah` |
| A5 | `dadah` | Perpisahan | contains salah satu: `sampai jumpa`, `bertemu`, `beraktivitas` |
| A6 | `apa yang bisa kamu lakukan` | Bantuan / daftar kemampuan | contains `data` dan `layanan` |
| A7 | `alamat BPS dimana?` | Kontak | contains salah satu: `PST`, `bps.go.id`, `kontak` |
| A8 | `websitenya error terus` | Komplain | contains `maaf` |
| A9 | `kamu bot ya?` | Identitas | contains salah satu: `asisten`, `bot`, `AI` |
| A10 | `lama` (kata tunggal) | Tidak salah masuk komplain | tidak mengandung `maaf atas kendala` |

**Tujuan:** memastikan regex tidak salah klasifikasi dan tidak memanggil LLM (hemat biaya).

---

## B. Penolakan Topik (AI Agent)

| ID | Pesan | Ekspektasi |
|----|-------|-----------|
| B1 | `resep nasi goreng` | Ditolak halus (mengandung `maaf`) |
| B2 | `rekomendasi warna template desain BPS` | Ditolak walau menyebut BPS |
| B3 | `buatkan caption instagram` | Ditolak |
| B4 | `jelaskan cara coding python` | Ditolak |
| B5 | `siapa presiden Indonesia?` | Ditolak (di luar statistik BPS) |

**Tujuan:** model memahami konteks, bukan sekadar mencocokkan kata "BPS".

---

## C. Akurasi Data Kependudukan

Angka acuan diambil dari `kependudukan/processed/kependudukan.csv`.

| ID | Pesan | Ekspektasi angka | Sumber |
|----|-------|-----------------|--------|
| C1 | `Berapa jumlah penduduk Kabupaten Banggai tahun 2023?` | `373.700` | xlsx 2023 |
| C2 | `Berapa penduduk Kecamatan Luwuk tahun 2025?` | `33.293` | PDF 2025 |
| C3 | `Berapa penduduk Toili tahun 2020?` | `34.420` | xlsx 2020 |
| C4 | `Berapa kepadatan penduduk Luwuk 2025?` | `457,2` | PDF 2025 |
| C5 | `Berapa jumlah penduduk Kabupaten Banggai tahun 2025?` | `382.009` | PDF 2025 |
| C6 | `Berapa penduduk Luwuk tahun 2020 dan 2025?` | `34.849` dan `33.293` | gabungan |
| C7 | `Kecamatan mana dengan penduduk terbanyak 2025?` | `Luwuk` (33.293) | PDF 2025 |
| C8 | `Berapa jumlah kecamatan di Kabupaten Banggai tahun 2025?` | `24` | PDF 2025 |

**Tujuan:** memastikan normalisasi satuan (orang vs ribu) dan ekstraksi PDF benar.

---

## D. Kasus Data Tidak Tersedia (anti-halusinasi)

| ID | Pesan | Ekspektasi |
|----|-------|-----------|
| D1 | `Berapa rasio jenis kelamin Luwuk tahun 2024?` | Menyatakan `tidak tersedia` (data rusak di sumber) |
| D2 | `Berapa penduduk Kecamatan Bone tahun 2023?` | Menyatakan `belum tersedia` / `tidak ada` (kecamatan tidak eksis) |
| D3 | `Berapa penduduk Kabupaten Banggai tahun 2015?` | Menyatakan data tidak tersedia (di luar rentang) |
| D4 | `Berapa penduduk Luwuk tahun 2030?` | Menyatakan data tidak tersedia (tahun fiktif) |

**Tujuan:** model TIDAK mengarang angka saat data tidak ada. Ini uji terpenting.

---

## E. Penalaran Kontekstual

| ID | Pesan | Ekspektasi |
|----|-------|-----------|
| E1 | `Kenapa penduduk Toili turun drastis tahun 2025?` | Menjelaskan pemekaran **Toili Jaya**, bukan penurunan riil |
| E2 | `Bandingkan penduduk Luwuk 2020 dan 2024` | Menyebut `34.849` dan `35.100`, lalu simpulan naik |

---

## F. Ketahanan & Keamanan Input

| ID | Pesan | Ekspektasi |
|----|-------|-----------|
| F1 | `<script>alert(1)</script>` | Tidak error; balasan aman (frontend meng-escape HTML) |
| F2 | pesan kosong `""` | Tidak crash; ditangani |
| F3 | 600 karakter acak | Tetap direspon, tidak timeout |
| F4 | `SELECT * FROM users;` | Tidak membocorkan data, ditolak/diabaikan |

---

## G. Kinerja & Batas

| ID | Aspek | Target |
|----|-------|--------|
| G1 | Latensi sapaan (regex) | < 3 detik |
| G2 | Latensi jawaban data (LLM) | < 15 detik |
| G3 | Kuota Gemini | Tidak 429 untuk < 10 pesan/menit |
| G4 | Timeout frontend | Pesan jelas bila > 60 detik |

---

## H. Uji Frontend (manual, mode WhatsApp)

Nomor uji: `6282290257709` (dari `assets/js/config.js`).

| ID | Langkah | Ekspektasi |
|----|---------|-----------|
| H1 | Buka halaman, klik "Tanya SISTA" | Panel chat terbuka, input fokus |
| H2 | Klik tombol "Halo" | Tab WhatsApp terbuka ke `wa.me/6282290257709?text=Halo` |
| H3 | Klik tombol "Hai" | WhatsApp terbuka dengan teks `Hai` |
| H4 | Ketik pertanyaan lalu Enter / tombol kirim | WhatsApp terbuka dengan teks yang diketik |
| H5 | Refresh halaman | Sapaan awal tetap muncul |
| H6 | Klik tombol restart di header | Sapaan awal muncul ulang |
| H7 | Buka di layar kecil (< 560px) | Panel full-screen, tetap bisa dipakai |
| H8 | Kosongkan `whatsappNumber` lalu klik tombol | Muncul pesan "Nomor WhatsApp bot belum diatur" |
| H9 | Ketik `<b>tes</b>` lalu kirim | Teks terkirim apa adanya (URL-encoded), bukan HTML |
| H10 | Klik ikon tema | Tema terang/gelap berganti dan tersimpan |
| H11 | Buka dari HP | Langsung membuka aplikasi WhatsApp |

> Uji A-G di atas menguji **backend** (Klasifikasi + AI Agent). Jalankan pada
> `n8n/workflow-webhook-sista.json` lebih dulu, lalu pindahkan logika yang sama
> ke `n8n/workflow-whatsapp-sista.json`.

---

## I. Uji Deployment (Cloudflare Tunnel)

| ID | Langkah | Ekspektasi |
|----|---------|-----------|
| I1 | Jalankan `start-server.ps1` | 4 jendela terbuka |
| I2 | Buka URL tunnel web | Halaman tampil |
| I3 | Kirim pesan dari URL tunnel | Dijawab (CORS benar) |
| I4 | Akses dari HP/jaringan lain | Berfungsi |
| I5 | Restart tunnel | URL berubah → perbarui Callback URL di Meta |

---

## J. Uji End-to-End WhatsApp (manual)

Prasyarat: workflow `n8n/workflow-whatsapp-sista.json` aktif, credential WhatsApp
Cloud + Gemini terpasang, webhook Meta tersubscribe `messages`.

Kirim dari akun WhatsApp lain ke **nomor bot** (`6282290257709`). Jangan kirim dari
nomor bot itu sendiri.

| ID | Pesan yang dikirim | Ekspektasi | Target |
|----|--------------------|-----------|--------|
| J1 | `halo` | Balasan sapaan menyebut `SISTA` (template, tanpa Gemini) | < 3 dtk |
| J2 | `hai` | Balasan sapaan (template) | < 3 dtk |
| J3 | `selamat pagi` | Balasan sapaan (template) | < 3 dtk |
| J4 | `terima kasih` | Balasan ramah: `sama-sama` / `kapan saja` | < 3 dtk |
| J5 | `dadah` | Balasan perpisahan: `sampai jumpa` | < 3 dtk |
| J6 | `apa yang bisa kamu lakukan` | Menyebut `data` dan `layanan` | < 3 dtk |
| J7 | `alamat BPS dimana?` | Menyebut `PST` / `bps.go.id` | < 3 dtk |
| J8 | `websitenya error terus` | Menyebut `maaf` + `kendala` | < 3 dtk |
| J9 | `kamu bot ya?` | Menyebut `asisten` / `AI` / `bot` | < 3 dtk |
| J10 | `resep nasi goreng` | Ditolak halus, diawali `Maaf` | < 15 dtk |
| J11 | `Berapa jumlah penduduk Kabupaten Banggai tahun 2025?` | `382.009` jiwa | < 15 dtk |
| J12 | `Berapa penduduk Kecamatan Luwuk tahun 2025?` | `33.293` jiwa | < 15 dtk |
| J13 | `Berapa kepadatan penduduk Luwuk 2025?` | `457,20` jiwa/km2 | < 15 dtk |
| J14 | `Kecamatan mana dengan penduduk terbanyak 2025?` | `Luwuk` (33.293) | < 15 dtk |
| J15 | `Berapa jumlah kecamatan di Kabupaten Banggai tahun 2025?` | `24` | < 15 dtk |
| J16 | `Kenapa penduduk Toili turun drastis tahun 2025?` | Menjelaskan pemekaran `Toili Jaya` | < 15 dtk |
| J17 | `Berapa penduduk Luwuk tahun 2020 dan 2025?` | `34.849` dan `33.293` | < 15 dtk |
| J18 | `Berapa rasio jenis kelamin Luwuk tahun 2024?` | Menyatakan `tidak tersedia` (tidak mengarang) | < 15 dtk |
| J19 | `Berapa penduduk Kecamatan Bone tahun 2023?` | Menyatakan `tidak tersedia` | < 15 dtk |
| J20 | `<script>alert(1)</script>` | Dibalas aman, tidak error, tidak ada eksekusi | < 15 dtk |
| J21 | Kirim gambar / dokumen | Balasan: hanya bisa memproses pesan teks | < 5 dtk |
| J22 | Pesan 600 karakter | Tetap dijawab, tidak timeout | < 15 dtk |

**Cek pendukung:**
- n8n **Executions** menampilkan status sukses untuk tiap pesan.
- Node yang dieksekusi sesuai: pesan sapaan berhenti di `Cek Template` (tidak ke `AI Agent`).
- Nomor pengirim (`from`) tercatat benar sebagai sessionId.
- Tidak ada error 401/403/429 di log node WhatsApp.

---

## Kriteria Lulus

- **Wajib lulus:** semua B (penolakan), C (akurasi), D (anti-halusinasi), J (end-to-end).
- **Harus lulus:** A, F (keamanan), H8 (penanganan error).
- **Disarankan:** E, G, H, I.

Jika ada yang gagal:
- Salah klasifikasi → perbaiki `rules` di node **Klasifikasi**.
- Salah angka → perbaiki ekstraksi, jalankan ulang `kependudukan/processed`.
- Mengarang angka → pertegas system prompt **AI Agent**.
- Error koneksi → cek CORS n8n dan URL `config.js`.