from __future__ import annotations

import argparse
import json
import sys
import urllib.parse
import urllib.request

DEFAULT_URL = "http://127.0.0.1:8080/chatbot-bps/api/statistik.php"


def fetch(url: str, query: str) -> dict:
    separator = "&" if "?" in url else "?"
    target = url + separator + urllib.parse.urlencode({"q": query})
    with urllib.request.urlopen(target, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def check(name: str, condition: bool, detail: str = "") -> bool:
    status = "PASS" if condition else "FAIL"
    print(f"[{status}] {name}" + (f" - {detail}" if detail and not condition else ""))
    return condition


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=DEFAULT_URL)
    args = parser.parse_args()

    cases = [
        ("Inflasi 2025", "Berapa inflasi Kabupaten Banggai tahun 2025?", "inflasi", "Inflasi/2025"),
        ("IPM 2025", "Berapa IPM Kabupaten Banggai tahun 2025?", "ipm", "IPM/"),
        ("Penduduk Luwuk 2025", "Berapa jumlah penduduk Luwuk tahun 2025?", "kependudukan", "Penduduk"),
        ("TPT 2025", "Berapa tingkat pengangguran terbuka tahun 2025?", "pengangguran", "Pengangguran/"),
        ("PDRB 2025", "Berapa PDRB Kabupaten Banggai tahun 2025?", "pdrb", "PDRB"),
    ]

    ok = True
    for name, query, topic, source_needle in cases:
        result = fetch(args.url, query)
        topics = result.get("topics", [])
        sources = result.get("sources", [])
        source_text = " ".join(str(item.get("file", "")) for item in sources)
        ok &= check(name, topic in topics, f"topics={topics}")
        ok &= check(f"{name} sumber", source_needle.lower() in source_text.lower(), source_text[:300])

    penduduk = fetch(args.url, "Berapa jumlah penduduk Luwuk tahun 2025?")
    ok &= check("Penduduk 2025 konteks", "2025" in penduduk.get("context", ""), "Konteks tidak memuat 2025")

    missing = fetch(args.url, "Berapa inflasi tahun 2019?")
    ok &= check("Tahun tidak tersedia", 2019 in missing.get("missing_years", []), str(missing.get("missing_years")))
    ok &= check("Peringatan tahun", "PERINGATAN DATA" in missing.get("context", ""), missing.get("context", "")[:200])

    bone = fetch(args.url, "Berapa penduduk Kecamatan Bone?")
    ok &= check("Kecamatan Bone tidak dikarang", "Bone" not in bone.get("context", ""), "Konteks memuat Bone")

    unknown = fetch(args.url, "Berapa data yang tidak ada?")
    ok &= check("Query tanpa topik", unknown.get("matched") == 0, str(unknown.get("matched")))

    print("\nHASIL:", "LULUS" if ok else "GAGAL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
