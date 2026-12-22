# Data Perbandingan Provinsi Sulawesi Tengah

## Cara termudah: lewat Panel Admin (tanpa edit file)

1. Buka **Panel Admin** (`/admin.html`), lalu login.
2. Pilih tab **Perbandingan Sulteng**.
3. Klik **Unduh template** untuk mendapatkan format CSV yang benar.
4. Isi data di Excel/CSV, simpan sebagai `.csv` atau `.xlsx`.
5. Klik **Upload & aktifkan**.

Sistem otomatis:
- memvalidasi kolom dan baris,
- menyimpan ke `data/perbandingan_sulteng.csv` dan snapshot `data/perbandingan_sulteng.json` (dengan backup otomatis di `storage/admin/backups/`),
- membuat data **langsung aktif** tanpa rebuild/restart.

Mode **Gabung / perbarui** (default) mempertahankan data lama dan menambah/memperbarui baris dengan `indikator + tahun` yang sama. Jadi cukup unggah file tahun terbaru (mis. 2026/2027); tahun lama tidak hilang. Pilih **Ganti semua data** jika ingin mengganti seluruh isi. Data juga bisa ditempel langsung lewat bagian **Atau tempel CSV langsung** di panel yang sama.

> Data statistik RAG umum (dokumen tambahan seperti tabel PDRB, inflasi, atau memperbarui dokumen `indikator makro`) diunggah lewat tab **Statistik RAG** di panel admin. Dokumen langsung aktif dan otomatis dibaca SISTA.
>
> Khusus deployment Vercel/serverless: setelah deploy, jalankan `npm run db:migrate` sekali agar tabel `perbandingan_sulteng` dibuat. Di Laragon lokal tidak perlu langkah ini karena data disimpan langsung ke file CSV. Data dari file repo (`data/perbandingan_sulteng.csv`/`.json`) tetap digabung otomatis dengan isi database, sehingga data yang diisi lewat panel admin Cloudflare lalu di-push ke GitHub ikut tayang setelah deploy.

## Alternatif manual: isi file langsung

Cukup isi file:

```text
data/perbandingan_sulteng.csv
```

Sistem akan otomatis membacanya setiap request — **tidak perlu ubah kode, tidak perlu rebuild, tidak perlu restart**. Jika file masih hanya berisi header, fitur perbandingan tidak aktif dan SISTA berjalan seperti biasa.

## Format kolom

```csv
topik,indikator,tahun,bulan,banggai,sulawesi_tengah,satuan,catatan
```

| Kolom | Wajib | Keterangan |
|---|---|---|
| `topik` | ya | `kependudukan`, `kemiskinan`, `inflasi`, `ipm`, `pengangguran`, `pdrb` |
| `indikator` | ya | Nama indikator (lihat daftar di bawah) |
| `tahun` | ya | Empat digit, mis. `2024` |
| `bulan` | opsional | Untuk data bulanan: `Januari`..`Desember` atau `1`..`12`. Kosongkan untuk data tahunan. |
| `banggai` | opsional | Nilai Kabupaten Banggai. Boleh dikosongkan — grafik tetap menghitung dari data SISTA. Jika diisi, dipakai untuk narasi AI/kontribusi. |
| `sulawesi_tengah` | ya | Nilai Provinsi Sulawesi Tengah |
| `satuan` | opsional | mis. `Jiwa`, `Persen`, `Miliar Rupiah`, `Indeks`, `Tahun` |
| `catatan` | opsional | Catatan sumber/tahun dasar |

## Impor otomatis file Excel BPS (semua kategori)

Di tab **Perbandingan Sulteng**, Anda bisa memilih **beberapa file sekaligus** (CSV/XLSX) lalu klik **Upload & aktifkan**. File Excel BPS berikut langsung dikenali dan dibaca otomatis tanpa diubah:

| Kategori | Contoh file | Indikator yang diimpor |
|---|---|---|
| Inflasi | `Inflasi (2022=100), 2024.xlsx` | Inflasi M-to-M bulanan (Jan–Des), Inflasi Y-on-Y tahunan dari kolom `Tahunan`; baris `Luwuk` = Banggai, `Provinsi`/`Sulawesi Tengah` = pembanding |
| Indeks Harga Konsumen | `Indeks Harga Konsumen (2022=100), 2025.xlsx` | Indeks Harga Konsumen bulanan (tidak lagi tertukar menjadi Inflasi M-to-M) |
| IPM | `(Metode Baru) IPM dan Komponen IPM Menurut Kabupaten_Kota, 2025.xlsx` | IPM, Umur Harapan Hidup (UHH), Harapan Lama Sekolah (HLS), Rata-rata Lama Sekolah (RLS), Pengeluaran per Kapita Disesuaikan |
| Kemiskinan | `Jumlah Penduduk Miskin ...`, `Persentase Penduduk Miskin (P0) ...` | Jumlah Penduduk Miskin, Persentase Penduduk Miskin |
| Kependudukan | `Jumlah Penduduk, Laju Pertumbuhan Penduduk, ... 2025.xlsx` | Jumlah Penduduk (dikonversi ke jiwa), Laju Pertumbuhan Penduduk, Persentase Penduduk, Kepadatan Penduduk, Rasio Jenis Kelamin |
| PDRB | `PDRB Triwulanan ... Harga Berlaku/Konstan ... 2025.xlsx` | PDRB ADHB / ADHK (Triwulan I–IV dan tahunan `Jumlah`; `Sulawesi Tengah` dihitung dari jumlah kabupaten/kota karena file tidak memuat baris provinsi) |
| Tenaga Kerja | `Tingkat Pengangguran Terbuka (TPT) ... 2025.xlsx` | Tingkat Pengangguran Terbuka (TPT) |

- Tahun dibaca otomatis dari judul/sheet/nama file.
- Baris **Provinsi / Sulawesi Tengah** dipakai sebagai nilai provinsi; baris **Banggai / Luwuk** dipakai sebagai nilai Banggai.
- Data tahun baru (mis. 2026/2027) otomatis terbaca selama format kolom BPS sama.
- Setelah upload, data bulanan otomatis tampil sebagai garis **Sulawesi Tengah** di grafik terkait, misalnya tanya: `Bagaimana inflasi m-to-m Kabupaten Banggai tahun 2025?`, `Berapa IPM Kabupaten Banggai 2025?`, atau `Berapa PDRB Kabupaten Banggai tahun 2025?`.
- Nilai Banggai dari file juga dapat mengisi tabel perbandingan; untuk grafik, seri Banggai utama tetap memakai data SISTA dan seri Sulawesi Tengah dari data pembanding.

Pemisah CSV bisa koma (,) atau titik koma (;). Tabel datar (CSV/XLSX dengan kolom `topik,indikator,tahun,bulan,banggai,sulawesi_tengah,satuan,catatan`) tetap didukung.

## Contoh baris (ilustrasi format — ganti dengan angka resmi)

```csv
topik,indikator,tahun,banggai,sulawesi_tengah,satuan,catatan
kependudukan,Jumlah Penduduk,2024,377600,3100000,Jiwa,Sensus/Proyeksi
kependudukan,Penduduk Laki-laki,2024,191000,1570000,Jiwa,Hasil estimasi rasio
kependudukan,Laju Pertumbuhan Penduduk,2024,1.07,1.10,Persen,
kemiskinan,Persentase Penduduk Miskin,2024,6.56,12.50,Persen,
kemiskinan,Jumlah Penduduk Miskin,2024,26.21,387500,Ribu Jiwa,
kemiskinan,P1,2024,0.86,2.10,Indeks,
kemiskinan,P2,2024,0.17,0.55,Indeks,
kemiskinan,Garis Kemiskinan,2024,515334,450000,Rp/kapita/bulan,
pdrb,PDRB Harga Berlaku,2024,40737.03,65000,Miliar Rupiah,
pdrb,PDRB Harga Konstan,2024,21376.37,41000,Miliar Rupiah,
pdrb,PDRB per Kapita,2024,107.88,20.50,Juta Rupiah,
pdrb,Pertumbuhan Ekonomi,2024,3.63,5.20,Persen,
ipm,IPM,2024,72.86,72.24,Indeks,
pengangguran,TPT,2024,3.11,5.80,Persen,
pengangguran,TPAK,2024,71.70,68.90,Persen,
kemiskinan,Gini Ratio,2024,0.316,0.301,Indeks,
```

> Catatan: baris di atas hanya contoh struktur; isi angka resmi sesuai publikasi BPS Sulawesi Tengah.

## Nama indikator yang dikenali

Sistem mencocokkan nama indikator secara otomatis (tidak peka huruf besar/kecil dan tanda baca):

- **Kependudukan**: `Jumlah Penduduk`, `Penduduk Laki-laki`, `Penduduk Perempuan`, `Laju Pertumbuhan Penduduk`, `Persentase Penduduk`, `Kepadatan Penduduk`, `Rasio Jenis Kelamin`
- **Kemiskinan**: `Persentase Penduduk Miskin`, `Jumlah Penduduk Miskin`, `Garis Kemiskinan`, `P1` / `Indeks Kedalaman Kemiskinan`, `P2` / `Indeks Keparahan Kemiskinan`, `Gini Ratio` / `Rasio Gini`
- **IPM**: `IPM`, `IPM Laki-laki`, `IPM Perempuan`
- **Inflasi**: `Inflasi Y-on-Y`, `Inflasi M-to-M`, `Inflasi Y-to-D`, `Inflasi Tahunan` (data bulanan didukung lewat kolom `bulan`)
- **Pengangguran**: `TPT`, `TPAK`
- **PDRB**: `PDRB Harga Berlaku` (ADHB), `PDRB Harga Konstan` (ADHK), `PDRB per Kapita`, `Pertumbuhan Ekonomi`, dan kategori lapangan usaha:
  - `PDRB Pertanian, Kehutanan, dan Perikanan - Harga Berlaku`
  - `PDRB Pertanian, Kehutanan, dan Perikanan - Harga Konstan`
  - format serupa untuk kategori lain.

## Perilaku otomatis

Setelah data diisi:

1. Grafik indikator yang sesuai otomatis menambah seri **Sulawesi Tengah** di samping seri **Kabupaten Banggai**.
2. Kartu grafik menampilkan catatan perbandingan/kontribusi untuk tahun yang ditanyakan.
3. Jawaban AI mendapat blok `DATA PEMBANDING SULAWESI TENGAH`.
4. Untuk indikator yang dapat dijumlahkan (jumlah penduduk, laki-laki/perempuan, jumlah penduduk miskin, PDRB ADHB/ADHK dan per kategori), sistem menghitung **kontribusi Banggai terhadap Sulawesi Tengah = nilai Banggai / nilai Sulawesi Tengah × 100%**.
5. Untuk indikator persentase/indeks, sistem menampilkan selisih, bukan persentase kontribusi.
6. Tahun baru (2026, 2027, dst.) otomatis terbaca selama barisnya memakai format di atas.
