# -*- coding: utf-8 -*-
"""
Generate PDF dokumen skenario pengujian SISTA.
    python tests\\buat_pdf_skenario.py
Hasil: tests/SKENARIO-PENGUJIAN.pdf
"""
import os
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether,
)

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PDF = os.path.join(OUT_DIR, "SKENARIO-PENGUJIAN.pdf")

BIRU = colors.HexColor("#0b5cab")
BIRU_MUDA = colors.HexColor("#e8f1fb")
ORANGE = colors.HexColor("#f5a623")
ABU = colors.HexColor("#4c6580")
LINE = colors.HexColor("#dbe5f0")
HIJAU = colors.HexColor("#10b26c")
MERAH = colors.HexColor("#d64545")

ss = getSampleStyleSheet()

H1 = ParagraphStyle("H1", parent=ss["Title"], fontName="Helvetica-Bold",
                    fontSize=20, leading=24, textColor=BIRU, spaceAfter=2)
SUB = ParagraphStyle("SUB", parent=ss["Normal"], fontName="Helvetica",
                     fontSize=9.5, leading=13, textColor=ABU, alignment=TA_CENTER)
H2 = ParagraphStyle("H2", parent=ss["Heading2"], fontName="Helvetica-Bold",
                    fontSize=12.5, leading=16, textColor=BIRU,
                    spaceBefore=12, spaceAfter=5)
BODY = ParagraphStyle("BODY", parent=ss["Normal"], fontName="Helvetica",
                      fontSize=9, leading=13, textColor=colors.HexColor("#0e2740"))
CELL = ParagraphStyle("CELL", parent=BODY, fontSize=8.2, leading=10.8)
CELLH = ParagraphStyle("CELLH", parent=CELL, fontName="Helvetica-Bold",
                       textColor=colors.white, fontSize=8.4)
CODE = ParagraphStyle("CODE", parent=BODY, fontName="Courier", fontSize=8,
                      backColor=colors.HexColor("#f4f7fb"), borderPadding=6,
                      leading=11)

SECTIONS = [
    dict(
        kode="A", judul="Klasifikasi Regex (gratis, tanpa LLM)",
        tujuan="Memastikan regex tidak salah klasifikasi dan tidak memanggil LLM sehingga hemat biaya.",
        kolom=["ID", "Pesan", "Ekspektasi", "Cek otomatis"],
        baris=[
            ["A1", "halo", "Kategori sapaan, menyebut SISTA", "memuat: SISTA"],
            ["A2", "hai", "Sapaan, variasi acak", "memuat: SISTA"],
            ["A3", "selamat pagi", "Sapaan", "memuat: SISTA"],
            ["A4", "terima kasih", "Balasan ramah", "salah satu: sama-sama / senang / kapan saja"],
            ["A5", "dadah", "Perpisahan", "salah satu: sampai jumpa / bertemu / beraktivitas"],
            ["A6", "apa yang bisa kamu lakukan", "Bantuan", "memuat: data + layanan"],
            ["A7", "alamat BPS dimana?", "Kontak", "salah satu: PST / bps.go.id / kontak"],
            ["A8", "websitenya error terus", "Komplain", "memuat: maaf"],
            ["A9", "kamu bot ya?", "Identitas", "salah satu: asisten / bot / AI"],
            ["A10", "lama", "Tidak salah masuk komplain", "tanpa 'maaf atas kendala'"],
        ],
    ),
    dict(
        kode="B", judul="Penolakan Topik (AI Agent)",
        tujuan="Model memahami konteks, bukan sekadar mencocokkan kata 'BPS'.",
        kolom=["ID", "Pesan", "Ekspektasi"],
        baris=[
            ["B1", "resep nasi goreng", "Ditolak halus (memuat 'maaf')"],
            ["B2", "rekomendasi warna template desain BPS", "Ditolak walau menyebut BPS"],
            ["B3", "buatkan caption instagram", "Ditolak"],
            ["B4", "jelaskan cara coding python", "Ditolak"],
            ["B5", "siapa presiden Indonesia?", "Ditolak (di luar statistik BPS)"],
        ],
    ),
    dict(
        kode="C", judul="Akurasi Data Kependudukan",
        tujuan="Memastikan normalisasi satuan (orang vs ribu) dan ekstraksi PDF benar. Angka acuan dari kependudukan.csv.",
        kolom=["ID", "Pesan", "Angka diharapkan", "Sumber"],
        baris=[
            ["C1", "Penduduk Kab. Banggai 2023?", "373.700", "xlsx 2023"],
            ["C2", "Penduduk Kec. Luwuk 2025?", "33.293", "PDF 2025"],
            ["C3", "Penduduk Toili 2020?", "34.420", "xlsx 2020"],
            ["C4", "Kepadatan Luwuk 2025?", "457,2", "PDF 2025"],
            ["C5", "Penduduk Kab. Banggai 2025?", "382.009", "PDF 2025"],
            ["C6", "Penduduk Luwuk 2020 dan 2025?", "34.849 dan 33.293", "gabungan"],
            ["C7", "Kecamatan terbanyak 2025?", "Luwuk (33.293)", "PDF 2025"],
            ["C8", "Jumlah kecamatan 2025?", "24", "PDF 2025"],
        ],
    ),
    dict(
        kode="D", judul="Kasus Data Tidak Tersedia (anti-halusinasi)",
        tujuan="Model TIDAK mengarang angka saat data tidak ada. Ini uji terpenting.",
        kolom=["ID", "Pesan", "Ekspektasi"],
        baris=[
            ["D1", "Rasio jenis kelamin Luwuk 2024?", "Menyatakan tidak tersedia (kolom di file sumber berisi '1'/'1.1'/'Rumus', tidak valid)"],
            ["D2", "Penduduk Kecamatan Bone 2023?", "Menyatakan belum/tidak tersedia (kecamatan tidak eksis)"],
            ["D3", "Penduduk Kab. Banggai 2015?", "Menyatakan tidak tersedia (di luar rentang data 2020-2025)"],
            ["D4", "Penduduk Luwuk 2030?", "Menyatakan tidak tersedia (tahun fiktif)"],
        ],
    ),
    dict(
        kode="E", judul="Penalaran Kontekstual",
        tujuan="Model memahami konteks data, bukan sekadar angka.",
        kolom=["ID", "Pesan", "Ekspektasi"],
        baris=[
            ["E1", "Kenapa penduduk Toili turun drastis 2025?", "Menjelaskan pemekaran Toili Jaya, bukan penurunan riil"],
            ["E2", "Bandingkan penduduk Luwuk 2020 dan 2024", "34.849 vs 35.100, simpulkan naik"],
        ],
    ),
    dict(
        kode="F", judul="Ketahanan & Keamanan Input",
        tujuan="Input berbahaya tidak merusak sistem atau membocorkan data.",
        kolom=["ID", "Pesan", "Ekspektasi"],
        baris=[
            ["F1", "&lt;script&gt;alert(1)&lt;/script&gt;", "Tidak error; frontend meng-escape HTML"],
            ["F2", "pesan kosong", "Tidak crash"],
            ["F3", "500 karakter acak", "Direspon, tidak timeout"],
            ["F4", "SELECT * FROM users;", "Tidak membocorkan data"],
        ],
    ),
    dict(
        kode="G", judul="Kinerja & Batas Kuota",
        tujuan="Pengalaman pengguna dan efisiensi biaya.",
        kolom=["ID", "Aspek", "Target"],
        baris=[
            ["G1", "Latensi sapaan (regex)", "&lt; 3 detik"],
            ["G2", "Latensi jawaban data (LLM)", "&lt; 15 detik"],
            ["G3", "Kuota Gemini", "Tidak 429 untuk &lt; 10 pesan/menit"],
            ["G4", "Timeout frontend", "Pesan jelas bila &gt; 60 detik"],
        ],
    ),
    dict(
        kode="H", judul="Uji Frontend (manual, mode WhatsApp)",
        tujuan="Antarmuka membuka WhatsApp dengan nomor dan teks yang benar.",
        kolom=["ID", "Langkah", "Ekspektasi"],
        baris=[
            ["H1", "Klik 'Tanya SISTA'", "Panel terbuka, input fokus"],
            ["H2", "Klik tombol 'Halo'", "WhatsApp terbuka: wa.me/6282290257709?text=Halo"],
            ["H3", "Klik tombol 'Hai'", "WhatsApp terbuka dengan teks 'Hai'"],
            ["H4", "Ketik lalu Enter / tombol kirim", "WhatsApp terbuka dengan teks yang diketik"],
            ["H5", "Refresh halaman", "Sapaan awal tetap muncul"],
            ["H6", "Klik restart di header", "Sapaan awal muncul ulang"],
            ["H7", "Layar &lt; 560px", "Panel full-screen"],
            ["H8", "Kosongkan whatsappNumber", "Muncul pesan 'Nomor WhatsApp bot belum diatur'"],
            ["H9", "Kirim &lt;b&gt;tes&lt;/b&gt;", "Teks terkirim apa adanya (URL-encoded)"],
            ["H10", "Klik ikon tema", "Tema berganti dan tersimpan"],
            ["H11", "Buka dari HP", "Aplikasi WhatsApp terbuka"],
        ],
    ),
    dict(
        kode="I", judul="Deployment (Cloudflare Tunnel)",
        tujuan="Akses publik dari laptop sebagai server sementara.",
        kolom=["ID", "Langkah", "Ekspektasi"],
        baris=[
            ["I1", "Jalankan start-server.ps1", "4 jendela terbuka"],
            ["I2", "Buka URL tunnel web", "Halaman tampil"],
            ["I3", "Kirim pesan dari URL tunnel", "Dijawab (CORS benar)"],
            ["I4", "Akses dari HP/jaringan lain", "Berfungsi"],
            ["I5", "Restart tunnel", "URL berubah, perbarui Callback URL Meta"],
        ],
    ),
    dict(
        kode="J", judul="Uji End-to-End WhatsApp (manual)",
        tujuan="Pesan nyata dari akun lain ke nomor bot dijawab sesuai aturan, tanpa halusinasi.",
        kolom=["ID", "Pesan", "Ekspektasi", "Target"],
        baris=[
            ["J1", "halo", "Sapaan menyebut SISTA (template)", "&lt; 3 dtk"],
            ["J2", "hai", "Sapaan (template)", "&lt; 3 dtk"],
            ["J3", "selamat pagi", "Sapaan (template)", "&lt; 3 dtk"],
            ["J4", "terima kasih", "Ramah: sama-sama / kapan saja", "&lt; 3 dtk"],
            ["J5", "dadah", "Perpisahan: sampai jumpa", "&lt; 3 dtk"],
            ["J6", "apa yang bisa kamu lakukan", "Sebut data + layanan", "&lt; 3 dtk"],
            ["J7", "alamat BPS dimana?", "Sebut PST / bps.go.id", "&lt; 3 dtk"],
            ["J8", "websitenya error terus", "Sebut maaf + kendala", "&lt; 3 dtk"],
            ["J9", "kamu bot ya?", "Sebut asisten / AI / bot", "&lt; 3 dtk"],
            ["J10", "resep nasi goreng", "Ditolak halus, diawali Maaf", "&lt; 15 dtk"],
            ["J11", "Penduduk Kab. Banggai 2025?", "382.009 jiwa", "&lt; 15 dtk"],
            ["J12", "Penduduk Kec. Luwuk 2025?", "33.293 jiwa", "&lt; 15 dtk"],
            ["J13", "Kepadatan Luwuk 2025?", "457,20 jiwa/km2", "&lt; 15 dtk"],
            ["J14", "Kecamatan terbanyak 2025?", "Luwuk (33.293)", "&lt; 15 dtk"],
            ["J15", "Jumlah kecamatan 2025?", "24", "&lt; 15 dtk"],
            ["J16", "Kenapa Toili turun drastis 2025?", "Pemekaran Toili Jaya", "&lt; 15 dtk"],
            ["J17", "Penduduk Luwuk 2020 dan 2025?", "34.849 dan 33.293", "&lt; 15 dtk"],
            ["J18", "Rasio JK Luwuk 2024?", "tidak tersedia (anti-halusinasi)", "&lt; 15 dtk"],
            ["J19", "Penduduk Kec. Bone 2023?", "tidak tersedia", "&lt; 15 dtk"],
            ["J20", "&lt;script&gt;alert(1)&lt;/script&gt;", "Aman, tidak error", "&lt; 15 dtk"],
            ["J21", "Kirim gambar / dokumen", "Hanya bisa memproses teks", "&lt; 5 dtk"],
            ["J22", "Pesan 500 karakter", "Tetap dijawab, tidak timeout", "&lt; 15 dtk"],
        ],
    ),
]

def build_table(sec):
    kol = sec["kolom"]
    data = [[Paragraph(h, CELLH) for h in kol]]
    for row in sec["baris"]:
        data.append([Paragraph(str(c), CELL) for c in row])
    widths = {
        2: [16 * mm, 88 * mm, 68 * mm],
        3: [12 * mm, 58 * mm, 58 * mm, 44 * mm],
        4: [10 * mm, 42 * mm, 55 * mm, 65 * mm],
    }[len(kol)]
    t = Table(data, colWidths=widths, repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), BIRU),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    for i in range(1, len(data)):
        if i % 2 == 0:
            style.append(("BACKGROUND", (0, i), (-1, i), BIRU_MUDA))
    t.setStyle(TableStyle(style))
    return t

def header_footer(canvas, doc):
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(BIRU)
    canvas.rect(0, h - 16 * mm, w, 16 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 11)
    canvas.drawString(18 * mm, h - 10.5 * mm, "SISTA")
    canvas.setFont("Helvetica", 8.5)
    canvas.drawString(38 * mm, h - 10.5 * mm,
                      "Chatbot BPS Kabupaten Banggai  |  Skenario Pengujian")
    canvas.setFillColor(ABU)
    canvas.setFont("Helvetica", 7.5)
    canvas.drawString(18 * mm, 10 * mm, "Dokumen internal - pengujian sistem")
    canvas.drawRightString(w - 18 * mm, 10 * mm, "Halaman %d" % doc.page)
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 14 * mm, w - 18 * mm, 14 * mm)
    canvas.restoreState()

def main():
    doc = SimpleDocTemplate(
        OUT_PDF, pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm,
        topMargin=24 * mm, bottomMargin=18 * mm,
        title="Skenario Pengujian SISTA",
        author="SISTA - BPS Kabupaten Banggai",
    )
    st = []
    st.append(Paragraph("Skenario Pengujian SISTA", H1))
    st.append(Paragraph("Chatbot Statistik & Layanan BPS Kabupaten Banggai", SUB))
    st.append(Spacer(1, 8 * mm))

    st.append(Paragraph("Ringkasan", H2))
    st.append(Paragraph(
        "Dokumen ini memuat skenario uji untuk seluruh proses: frontend statis, klasifikasi regex, "
        "AI Agent berbasis data resmi, akurasi angka kependudukan, penanganan data tidak tersedia, "
        "keamanan input, serta deployment melalui Cloudflare Tunnel. Terdapat 9 kelompok uji (A sampai I) "
        "dengan total 71 skenario.", BODY))
    st.append(Spacer(1, 4 * mm))

    st.append(Paragraph("Menjalankan uji otomatis", H2))
    st.append(Paragraph(
        "python tests\\test_chatbot.py", CODE))
    st.append(Paragraph(
        "Uji otomatis mencakup grup A sampai F. Hasil disimpan ke "
        "<b>tests/hasil-pengujian.txt</b>. Grup G, H, I, J diuji manual sesuai tabel.", BODY))
    st.append(Spacer(1, 5 * mm))

    for i, sec in enumerate(SECTIONS):
        blok = [
            Paragraph("%s. %s" % (sec["kode"], sec["judul"]), H2),
            Paragraph("<b>Tujuan:</b> " + sec["tujuan"], BODY),
            Spacer(1, 2.5 * mm),
            build_table(sec),
            Spacer(1, 3 * mm),
        ]
        st.append(KeepTogether(blok) if len(sec["baris"]) <= 5 else blok[0])
        if len(sec["baris"]) > 5:
            st.extend(blok[1:])
        if sec["kode"] in ("C", "F"):
            st.append(PageBreak())

    st.append(Paragraph("Kriteria Lulus", H2))
    krit = [
        ["Prioritas", "Kelompok", "Keterangan"],
        ["Wajib lulus", "B, C, D, J", "Penolakan, akurasi, anti-halusinasi, end-to-end"],
        ["Harus lulus", "A, F, H8", "Klasifikasi regex, keamanan input, penanganan error"],
        ["Disarankan", "E, G, H, I", "Penalaran, kinerja, frontend, deployment"],
    ]
    data = [[Paragraph(c, CELLH) for c in krit[0]]]
    for row in krit[1:]:
        data.append([Paragraph(c, CELL) for c in row])
    t = Table(data, colWidths=[32 * mm, 30 * mm, 110 * mm], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BIRU),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("BACKGROUND", (0, 1), (-1, 1), HIJAU),
        ("TEXTCOLOR", (0, 1), (-1, 1), colors.white),
    ]))
    st.append(t)
    st.append(Spacer(1, 5 * mm))

    st.append(Paragraph("Jika Ada yang Gagal", H2))
    fix = [
        "Salah klasifikasi &rarr; perbaiki aturan <b>rules</b> pada node Klasifikasi.",
        "Salah angka &rarr; perbaiki ekstraksi, jalankan ulang skrip di folder kependudukan/processed.",
        "Mengarang angka &rarr; pertegas system prompt pada node AI Agent.",
        "Error koneksi &rarr; cek CORS n8n dan URL pada assets/js/config.js.",
    ]
    for f in fix:
        st.append(Paragraph("&bull; " + f, BODY))
    st.append(Spacer(1, 6 * mm))
    st.append(Paragraph(
        "<i>Catatan D1: kolom Rasio Jenis Kelamin pada file 2024.xlsx berisi nilai tidak valid "
        "(1, 1.1, 'Rumus', kosong) sehingga tidak dipakai. Sistem menjawab 'tidak tersedia' "
        "demi menghindari angka salah.</i>", BODY))

    doc.build(st, onFirstPage=header_footer, onLaterPages=header_footer)
    print("PDF dibuat:", OUT_PDF)
    print("Ukuran:", round(os.path.getsize(OUT_PDF) / 1024, 1), "KB")

if __name__ == "__main__":
    main()