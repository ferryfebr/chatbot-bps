# -*- coding: utf-8 -*-
"""
Pengujian prefilter api/chat.php (template + definisi glosarium) TANPA n8n/LLM.

Cara pakai:
    python tests\\test_prefilter.py
    python tests\\test_prefilter.py --url http://127.0.0.1:8080/chatbot-bps/api/chat.php

Menguji:
  1. Template (jawaban harus salah satu variasi teks di data/template.json).
  2. Definisi (entri uji "istilah uji" status approved).
  3. Pass-through (HARUS diteruskan ke n8n, bukan dijawab filter).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

DEFAULT_URL = "http://127.0.0.1:8080/chatbot-bps/api/chat.php"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE_PATH = os.path.join(ROOT, "data", "template.json")


def post(url, msg, timeout=90):
    body = json.dumps({"message": msg}).encode("utf-8")
    req = urllib.request.Request(url, data=body,
                                 headers={"Content-Type": "application/json",
                                          "Accept": "application/json"},
                                 method="POST")
    try:
        raw = urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8", "replace")
        data = json.loads(raw)
        reply = data.get("reply", "") if isinstance(data, dict) else ""
        return True, reply, ""
    except urllib.error.HTTPError as e:
        return False, "", "HTTP %s" % e.code
    except Exception as e:
        return False, "", "%s" % type(e).__name__


def load_template_texts():
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    out = {}
    for tpl in data.get("template", []):
        if isinstance(tpl, dict) and "id" in tpl and "balasan" in tpl:
            balasan = tpl["balasan"]
            out[tpl["id"]] = balasan if isinstance(balasan, list) else [balasan]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--delay", type=float, default=0.3)
    args = ap.parse_args()

    tpl = load_template_texts()
    results = []

    def record(group, msg, ok, note, expected=None, got=None):
        results.append((group, msg, ok, note))
        mark = "LULUS" if ok else "GAGAL"
        print("[%s] %-6s  %s" % (group, mark, msg[:60]))
        if not ok:
            print("        -> %s" % note)
            if expected is not None:
                print("        -> diharapkan: %s" % str(expected)[:140].replace("\n", " | "))
            if got is not None:
                print("        -> didapat   : %s" % str(got)[:140].replace("\n", " | "))

    def check_template(group, msg, tid):
        ok, reply, err = post(args.url, msg)
        if not ok:
            record(group, msg, False, err)
            return
        expected = tpl.get(tid)
        if expected is None:
            record(group, msg, False, "template id '%s' tak ada di template.json" % tid)
            return
        if reply in expected:
            record(group, msg, True, "ok")
        else:
            record(group, msg, False, "balasan bukan variasi template '%s'" % tid, expected, reply)

    print("URL    :", args.url)
    print("Template:", TEMPLATE_PATH)
    print()

    # ---------- 1. Template ----------
    template_cases = [
        ("halo", "sapaan"),
        ("hai", "sapaan"),
        ("heloo", "sapaan"),
        ("asssalamualaikum", "sapaan"),
        ("selamat pagi", "sapaan"),
        ("terima kasih", "terima_kasih"),
        ("makasih ya", "terima_kasih"),
        ("bye", "perpisahan"),
        ("kamu siapa", "identitas"),
        ("kamu bisa apa?", "bantuan"),
        ("data apa yang kamu punya", "katalog"),
        ("apa saja data yang tersedia", "katalog"),
    ]
    for msg, tid in template_cases:
        check_template("TPL", msg, tid)
        time.sleep(args.delay)

    # ---------- 2. Definisi uji ----------
    for msg in ["apa itu istilah uji", "Definisi istilah uji?"]:
        ok, reply, err = post(args.url, msg)
        if not ok:
            record("DEF", msg, False, err)
        else:
            low = reply.lower()
            good = ("ini adalah definisi uji." in low) and ("uji internal" in low)
            record("DEF", msg, good, "ok" if good else "balasan tak memuat definisi/sumber uji", "Ini adalah definisi uji. / uji internal", reply)
        time.sleep(args.delay)

    # ---------- 3. Pass-through ----------
    all_template_texts = {text for replies in tpl.values() for text in replies}
    pass_cases = [
        "halo, berapa penduduk Luwuk?",
        "terima kasih, berapa inflasi 2025?",
        "apa itu istilah tidak ada",
        "apa itu istilah uji 2024",
        "Berapa inflasi Banggai terbaru?",
    ]
    for msg in pass_cases:
        ok, reply, err = post(args.url, msg)
        if not ok:
            record("PASS", msg, False, err)
        else:
            if reply in all_template_texts:
                record("PASS", msg, False, "dijawab template (harusnya ke n8n)", None, reply)
            elif "Ini adalah definisi uji." in reply:
                record("PASS", msg, False, "dijawab definisi uji (harusnya ke n8n)", None, reply)
            elif reply.strip() == "":
                record("PASS", msg, False, "balasan kosong", None, reply)
            else:
                record("PASS", msg, True, "ok (diteruskan, balasan n8n)")
        time.sleep(args.delay)

    total = len(results)
    lulus = sum(1 for r in results if r[2])
    gagal = total - lulus
    print()
    print("-" * 60)
    print("LULUS: %d | GAGAL: %d | Total: %d" % (lulus, gagal, total))
    print()
    print("CATATAN SAKLAR: untuk mengetes PREFILTER_ENABLED=false,")
    print("buat/ubah api/config.local.php dengan:")
    print("    <?php return ['prefilter_enabled' => false];")
    print("lalu kirim 'halo' dan 'apa itu istilah uji' -> harus dijawab n8n")
    print("(bukan teks template/definisi), dan hapus baris itu untuk mengaktifkan lagi.")
    return 0 if gagal == 0 else 1


if __name__ == "__main__":
    sys.exit(main())