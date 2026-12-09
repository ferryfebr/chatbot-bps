# Skenario Pengujian Prefilter (Fitur Baru)

Dokumen ini menguji **filter di depan n8n** yang ditambahkan di `api/chat.php`
(lewat `api/prefilter.php`): (1) jawaban template dan (2) definisi glosarium.
Keduanya dijawab **tanpa memanggil n8n/LLM**. Pesan lain diteruskan ke n8n
persis seperti sebelumnya.

## Prasyarat

- nginx/Apache Laragon hidup di `8080`, root ke `C:\laragon\www`.
- URL uji: `http://localhost:8080/chatbot-bps/api/chat.php`
  (atau `http://127.0.0.1:8080/chatbot-bps/api/chat.php` bila `localhost` flaky).
- Data:
  - `data/template.json` — daftar kata data + template.
  - `data/glosarium.json` — entri definisi; entri uji `istilah uji`
    (`approved`, definisi "Ini adalah definisi uji.", sumber "uji internal").
- Saklar: `PREFILTER_ENABLED` (default `true`).

Jalankan uji otomatis:

```powershell
php -l api\prefilter.php
php -l api\chat.php
python tests\test_prefilter.py --url http://127.0.0.1:8080/chatbot-bps/api/chat.php
```

Untuk cek regresi (perilaku lama harus sama):

```powershell
python tests\test_chatbot.py --url http://127.0.0.1:8080/chatbot-bps/api/chat.php
```

---

## K. Template (tanpa n8n/LLM)

Balasan **harus SAMA PERSIS** dengan field `balasan` di `data/template.json`
(urutan baris & tanda baca persis).

| ID | Pesan | Template yang harus cocok | Cek |
|----|-------|--------------------------|-----|
| K1 | `halo` | `sapaan` | teks persis template `sapaan` |
| K2 | `hai` | `sapaan` | teks persis template `sapaan` |
| K3 | `heloo` | `sapaan` | teks persis template `sapaan` |
| K4 | `asssalamualaikum` | `sapaan` (regex kata pertama) | teks persis template `sapaan` |
| K5 | `selamat pagi` | `sapaan` | teks persis template `sapaan` |
| K6 | `terima kasih` | `terima_kasih` | teks persis template `terima_kasih` |
| K7 | `makasih ya` | `terima_kasih` | teks persis template `terima_kasih` |
| K8 | `bye` | `perpisahan` | teks persis template `perpisahan` |
| K9 | `kamu siapa` | `identitas` | teks persis template `identitas` |
| K10 | `kamu bisa apa?` | `bantuan` | teks persis template `bantuan` |
| K11 | `data apa yang kamu punya` | `katalog` | teks persis template `katalog` |
| K12 | `apa saja data yang tersedia` | `katalog` | teks persis template `katalog` |

**Tujuan:** balasan deterministik & instan (< 1 dtk), tidak menyentuh LLM.
**Catat:** balasan harus identik karakter-per-karakter (`reply == balasan`).

---

## L. Definisi Glosarium (tanpa n8n/LLM)

Hanya entri `status: approved` DAN `definisi` tidak kosong yang dijawab.
Format balasan: `"<Istilah>: <definisi>"` lalu (bila ada) baris baru
`"Sumber: <sumber>"`. Teks polos, tanpa markdown.

| ID | Pesan | Ekspektasi |
|----|-------|-----------|
| L1 | `apa itu istilah uji` | Memuat `Ini adalah definisi uji.` dan `uji internal` |
| L2 | `Definisi istilah uji?` | Memuat `Ini adalah definisi uji.` dan `uji internal` |
| L3 | `apa itu istilah tidak ada` | **Diteruskan ke n8n** (istilah tidak terdaftar) |
| L4 | `apa itu istilah uji 2024` | **Diteruskan ke n8n** (ada tahun → aturan data, bukan definisi) |

**Tujuan:** definisi hanya untuk entri yang sah; entri draft tidak pernah
dijawab walau polanya cocok (dikembalikan `null` → n8n).

---

## M. Pass-through (HARUS ke n8n, bukan filter)

Balasan **tidak boleh** sama dengan teks template mana pun, dan tidak boleh
memuat definisi uji. Balasan berasal dari n8n.

| ID | Pesan | Alasan diteruskan |
|----|-------|-------------------|
| M1 | `halo, berapa penduduk Luwuk?` | Ada kata data (`penduduk`/`luwuk`) → blok template |
| M2 | `terima kasih, berapa inflasi 2025?` | Ada kata data + tahun → lewati template |
| M3 | `apa itu istilah tidak ada` | Istilah tidak terdaftar → `null` |
| M4 | `apa itu istilah uji 2024` | Ada tahun → bukan definisi |
| M5 | `Berapa inflasi Banggai terbaru?` | Ada `berapa`, `inflasi`, `terbaru` → bukan definisi, bukan template |

**Cek otomatis:** `reply NOT IN (semua balasan template)` DAN
`"Ini adalah definisi uji." NOT IN reply` DAN `reply` tidak kosong.

---

## N. Aturan Normalisasi & Pencocokan (unit-level)

Bisa diuji langsung ke fungsi (tanpa HTTP) dengan `php -r` atau skrip kecil.

| ID | Input | Ekspektasi |
|----|-------|-----------|
| N1 | `HALO!!!` | Normalisasi → `halo`, cocok template `sapaan` |
| N2 | `  apa   itu   istilah uji ? ` | Spasi dirapikan, cocok definisi `istilah uji` |
| N3 | `apa itu istilah uji ya` | Akhiran `ya` dibuang → cocok `istilah uji` |
| N4 | `apa itu istilah uji dong` | Akhiran `dong` dibuang → cocok |
| N5 | `apa itu istilah uji kak` | Akhiran `kak` dibuang → cocok |
| N6 | `apa itu istilah uji min` | Akhiran `min` dibuang → cocok |
| N7 | `what is istilah uji` | Pola `what is` → cocok definisi |
| N8 | `pengertian dari istilah uji` | Pola `pengertian dari` → cocok |
| N9 | pesan > 12 kata yang berpola definisi | **Diteruskan** (batas 12 kata) |
| N10 | `halo` + jumlah kata > `maks_kata` (mis. sapa panjang) | Template dilewati → n8n |

---

## O. Batas & Ketahanan Data

| ID | Kondisi | Ekspektasi |
|----|---------|-----------|
| O1 | `data/template.json` dihapus sementara | `prefilter_cocok()` → `null`; chat tetap jalan lewat n8n |
| O2 | `data/template.json` dirusak (JSON invalid) | `null`; tidak error 500 |
| O3 | `data/glosarium.json` dihapus sementara | Template tetap jalan; definisi → `null` → n8n |
| O4 | `data/glosarium.json` dirusak | Definisi → `null`; tidak error 500 |
| O5 | Pesan kosong `""` | Ditangani logika lama (bukan prefilter), tidak crash |
| O6 | Pesan > 500 karakter | Ditolak logika lama (413), tidak berubah |
| O7 | Body > 4096 byte | Ditolak logika lama (413), tidak berubah |

> O1–O4 **jangan** mengubah file asli secara permanen — uji dengan salinan
> sementara lalu kembalikan. **Jangan mencatat teks pertanyaan ke log.**

---

## P. Saklar PREFILTER_ENABLED (manual)

| ID | Langkah | Ekspektasi |
|----|---------|-----------|
| P1 | Buat `api/config.local.php` berisi `<?php return ['prefilter_enabled' => false];` | — |
| P2 | Kirim `halo` | Dijawab **n8n** (bukan teks template `sapaan`) |
| P3 | Kirim `apa itu istilah uji` | Dijawab **n8n** (bukan definisi uji) |
| P4 | Hapus baris `prefilter_enabled` (atau file) | Kembali normal: `halo` → template, definisi uji → definisi |
| P5 | Set `prefilter_enabled => true` | Sama seperti default: filter aktif |

**Tujuan:** saklar mati harus mengembalikan perilaku **PERSIS** seperti sebelum
fitur (semua ke n8n).

---

## Q. Regresi Perilaku Lama

Jalankan `tests\test_chatbot.py` sebelum & sesudah fitur, bandingkan jumlah
LULUS/GAGAL. **Tidak boleh ada kasus yang berubah dari LULUS → GAGAL** karena
filter. Catatan baseline:

| ID | Pesan | Status baseline |
|----|-------|-----------------|
| A6 | `apa yang bisa kamu lakukan` | Sudah diperbaiki; template memuat `layanan` |
| C7 | `Kecamatan mana dengan penduduk terbanyak 2025?` | Masih GAGAL di baseline; perlu retest jawaban LLM |

**Tujuan:** fitur tidak merusak alur data/akurasi lama.

---

## Kriteria Lulus

- **Wajib lulus:** K (template persis), L1–L2 (definisi), M (pass-through),
  P2–P3 (saklar mati → n8n).
- **Harus lulus:** O1–O4 (file rusak/hilang tidak menyebabkan error 500).
- **Disarankan:** N (normalisasi), Q (tanpa regresi baru).

Jika gagal:
- Template tidak persis → samakan teks `balasan` di `data/template.json`
  dengan harapan uji (jangan ubah `api/chat.php` logika n8n).
- Definisi tak muncul → cek `status` = `approved` dan `definisi` tidak kosong.
- Pass-through ikut dijawab filter → periksa `daftar_kata_data`, `maks_kata`,
  `blok_jika_data`, dan batas 12 kata / kata pemicu data.
- Error 500 → cek `@file_get_contents` + `json_decode` gagal harus `null`
  (lihat `prefilter_cocok`).