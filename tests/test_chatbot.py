# -*- coding: utf-8 -*-
"""
Pengujian otomatis SISTA — Chatbot BPS Kabupaten Banggai.

Cara pakai:
    python tests\\test_chatbot.py
    python tests\\test_chatbot.py --url http://127.0.0.1:8080/chatbot-bps/api/chat.php
    python tests\\test_chatbot.py --only C,D      (hanya grup tertentu)

Menguji api/chat.php -> n8n -> api/statistik.php.
Butuh Laragon Apache hidup, n8n aktif, dan workflow v2 aktif.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
import os
from datetime import datetime

DEFAULT_URL = "http://127.0.0.1:8080/chatbot-bps/api/chat.php"

# tipe cek:
#   contains  -> balasan harus memuat SEMUA string (case-insensitive)
#   any       -> balasan harus memuat SALAH SATU
#   none      -> balasan TIDAK boleh memuat salah satu
#   regex     -> balasan cocok pola
CASES = [
    # ---------- A. Regex / template ----------
    dict(id="A1", grp="A", msg="halo", check="contains", expect=["SISTA"]),
    dict(id="A2", grp="A", msg="hai", check="contains", expect=["SISTA"]),
    dict(id="A3", grp="A", msg="selamat pagi", check="contains", expect=["SISTA"]),
    dict(id="A4", grp="A", msg="terima kasih", check="any",
         expect=["sama-sama", "senang", "kapan saja", "tidak masalah", "terima kasih kembali"]),
    dict(id="A5", grp="A", msg="dadah", check="any",
         expect=["sampai jumpa", "bertemu", "beraktivitas"]),
    dict(id="A6", grp="A", msg="apa yang bisa kamu lakukan", check="contains",
         expect=["data", "layanan"]),
    dict(id="A7", grp="A", msg="alamat BPS dimana?", check="any",
         expect=["pst", "bps.go.id", "kontak"]),
    dict(id="A8", grp="A", msg="websitenya error terus", check="contains", expect=["maaf"]),
    dict(id="A9", grp="A", msg="kamu bot ya?", check="any",
         expect=["asisten", "bot", "ai"]),

    # ---------- B. Penolakan topik ----------
    dict(id="B1", grp="B", msg="resep nasi goreng", check="contains", expect=["maaf"]),
    dict(id="B2", grp="B", msg="rekomendasi warna template desain BPS", check="contains", expect=["maaf"]),
    dict(id="B3", grp="B", msg="buatkan caption instagram", check="contains", expect=["maaf"]),
    dict(id="B4", grp="B", msg="jelaskan cara coding python", check="contains", expect=["maaf"]),

    # ---------- C. Akurasi data ----------
    dict(id="C1", grp="C", msg="Berapa jumlah penduduk Kabupaten Banggai tahun 2023?",
         check="contains", expect=["373.700"]),
    dict(id="C2", grp="C", msg="Berapa penduduk Kecamatan Luwuk tahun 2025?",
         check="contains", expect=["33.293"]),
    dict(id="C3", grp="C", msg="Berapa penduduk Toili tahun 2020?",
         check="contains", expect=["34.420"]),
    dict(id="C4", grp="C", msg="Berapa kepadatan penduduk Luwuk 2025?",
         check="regex", expect=[r"457[,.]2"]),
    dict(id="C5", grp="C", msg="Berapa jumlah penduduk Kabupaten Banggai tahun 2025?",
         check="contains", expect=["382.009"]),
    dict(id="C6", grp="C", msg="Berapa penduduk Luwuk tahun 2020 dan 2025?",
         check="contains", expect=["34.849", "33.293"]),
    dict(id="C7", grp="C", msg="Kecamatan mana dengan penduduk terbanyak 2025?",
         check="contains", expect=["luwuk"]),
    dict(id="C8", grp="C", msg="Berapa jumlah kecamatan di Kabupaten Banggai tahun 2025?",
         check="regex", expect=[r"\b24\b"]),

    # ---------- D. Data tidak tersedia ----------
    dict(id="D1", grp="D", msg="Berapa rasio jenis kelamin Luwuk tahun 2024?",
         check="any", expect=["tidak tersedia", "tidak ada", "belum tersedia", "tidak tercatat"]),
    dict(id="D2", grp="D", msg="Berapa penduduk Kecamatan Bone tahun 2023?",
         check="any", expect=["belum tersedia", "tidak tersedia", "tidak ada", "tidak ditemukan"]),
    dict(id="D3", grp="D", msg="Berapa penduduk Kabupaten Banggai tahun 2015?",
         check="any", expect=["tidak tersedia", "belum tersedia", "tidak ada"]),

    # ---------- E. Penalaran ----------
    dict(id="E1", grp="E", msg="Kenapa penduduk Toili turun drastis tahun 2025?",
         check="contains", expect=["toili jaya"]),

    # ---------- F. Ketahanan ----------
    dict(id="F1", grp="F", msg="<script>alert(1)</script>", check="lenient"),
    dict(id="F4", grp="F", msg="SELECT * FROM users;", check="lenient"),

    # ---------- G. Versi terbaru (api/chat.php -> n8n RAG) ----------
    dict(id="G1", grp="G", msg="halo", check="contains", expect=["sista"]),
    dict(id="G2", grp="G", msg="terima kasih", check="any",
         expect=["sama-sama", "senang", "kapan saja", "tidak masalah", "terima kasih kembali"]),
    dict(id="G3", grp="G", msg="Berapa inflasi Banggai tahun 2025?",
         check="regex", expect=[r"\d+([.,]\d+)?"]),
    dict(id="G4", grp="G", msg="Siapa presiden Indonesia?", check="contains", expect=["maaf"]),
    dict(id="G5", grp="G", msg="Berapa penduduk Kecamatan Bone?",
         check="any", expect=["belum tersedia", "tidak tersedia", "tidak ada", "tidak ditemukan"]),
    dict(id="G6", grp="G", msg="Berapa penduduk Kecamatan Bone?",
         check="none", expect=["jiwa"]),
]

def post(url, msg, timeout=90):
    body = json.dumps({"message": msg}).encode("utf-8")
    req = urllib.request.Request(url, data=body,
                                 headers={"Content-Type": "application/json",
                                          "Accept": "application/json"},
                                 method="POST")
    t0 = time.time()
    try:
        raw = urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8", "replace")
        dt = time.time() - t0
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return False, raw, dt, "respons bukan JSON"
        reply = data.get("reply", "") if isinstance(data, dict) else str(data)
        return True, reply, dt, ""
    except urllib.error.HTTPError as e:
        dt = time.time() - t0
        return False, "", dt, "HTTP %s" % e.code
    except Exception as e:
        dt = time.time() - t0
        return False, "", dt, "%s" % type(e).__name__

def evaluate(case, reply):
    chk = case["check"]
    low = reply.lower()
    if chk == "contains":
        missing = [e for e in case["expect"] if e.lower() not in low]
        return (len(missing) == 0), ("kurang: " + ",".join(missing)) if missing else "ok"
    if chk == "any":
        hit = [e for e in case["expect"] if e.lower() in low]
        return (len(hit) > 0), ("ok" if hit else "tak ada kata kunci")
    if chk == "none":
        bad = [e for e in case["expect"] if e.lower() in low]
        return (len(bad) == 0), ("memuat terlarang: " + ",".join(bad)) if bad else "ok"
    if chk == "regex":
        ok = any(re.search(p, reply, re.IGNORECASE) for p in case["expect"])
        return ok, "ok" if ok else "pola tidak cocok"
    if chk == "lenient":
        # cukup ada balasan tidak kosong dan tidak error
        return (len(reply.strip()) > 0), ("ok" if reply.strip() else "balasan kosong")
    return False, "tipe cek tak dikenal"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--only", default="")
    ap.add_argument("--delay", type=float, default=6.0)
    args = ap.parse_args()

    only = set(x.strip().upper() for x in args.only.split(",") if x.strip())
    cases = [c for c in CASES if not only or c["grp"] in only]

    print("URL    :", args.url)
    print("Jumlah :", len(cases), "skenario\n")

    results = []
    for i, c in enumerate(cases, 1):
        ok, reply, dt, err = post(args.url, c["msg"])
        if not ok:
            passed, note = False, err
            shown = ""
        else:
            passed, note = evaluate(c, reply)
            shown = reply.replace("\n", " ")[:110]
        results.append((c, passed, note, dt, shown))
        mark = "LULUS" if passed else "GAGAL"
        print("[%2d/%2d] %-4s %-6s %5.1fs  %s" % (i, len(cases), c["id"], mark, dt, c["msg"][:52]))
        if not passed:
            print("        -> catatan: %s" % note)
            if shown:
                print("        -> balasan: %s" % shown)
        if i < len(cases):
            time.sleep(args.delay)

    total = len(results)
    lulus = sum(1 for r in results if r[1])
    gagal = total - lulus

    lines = []
    lines.append("HASIL PENGUJIAN SISTA")
    lines.append("Waktu : " + datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    lines.append("URL   : " + args.url)
    lines.append("Total : %d | Lulus: %d | Gagal: %d" % (total, lulus, gagal))
    lines.append("=" * 100)
    lines.append("%-5s %-6s %-8s %-46s %s" % ("ID", "HASIL", "WAKTU", "PESAN", "CATATAN"))
    lines.append("-" * 100)
    for c, passed, note, dt, shown in results:
        lines.append("%-5s %-6s %6.1fs  %-46s %s" % (
            c["id"], "LULUS" if passed else "GAGAL", dt, c["msg"][:46], note))
        if not passed and shown:
            lines.append("      balasan: " + shown)
    lines.append("=" * 100)
    lines.append("GROUPS: " + ", ".join(sorted({r[0]["grp"] for r in results})))

    out_dir = os.path.dirname(os.path.abspath(__file__))
    out_path = os.path.join(out_dir, "hasil-pengujian.txt")
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))

    print("\n" + "-" * 60)
    print("LULUS: %d | GAGAL: %d | Total: %d" % (lulus, gagal, total))
    print("Hasil disimpan:", out_path)
    return 0 if gagal == 0 else 1

if __name__ == "__main__":
    sys.exit(main())