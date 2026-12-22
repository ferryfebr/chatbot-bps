from __future__ import annotations

import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import importlib.util

_REQUIRED_MODULES = ["pandas", "openpyxl", "xlrd", "pypdf"]
_missing = [name for name in _REQUIRED_MODULES if importlib.util.find_spec(name) is None]
if _missing:
    print(
        "Dependensi Python belum lengkap: " + ", ".join(_missing)
        + ". Jalankan: pip install pandas openpyxl xlrd pypdf. Dataset lama tidak diubah."
    )
    raise SystemExit(2)

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pdf_utils import read_pdf_parts

ROOT = Path(__file__).resolve().parents[1]
SOURCE_ROOT = ROOT / "Kependudukan"
OUTPUT_DIR = ROOT / "data"
OUTPUT_JSON = OUTPUT_DIR / "statistik.json"
OUTPUT_TEXT = OUTPUT_DIR / "statistik_ringkasan.txt"

MONTHS = {
    "januari": 1,
    "februari": 2,
    "maret": 3,
    "april": 4,
    "mei": 5,
    "juni": 6,
    "juli": 7,
    "agustus": 8,
    "september": 9,
    "oktober": 10,
    "november": 11,
    "desember": 12,
}

TOPIC_MAP = [
    ("inflasi", "inflasi"),
    ("ipm", "ipm"),
    ("kemiskinan", "kemiskinan"),
    ("pengangguran", "pengangguran"),
    ("penduduk", "kependudukan"),
    ("pdrb", "pdrb"),
]

QUALITY_NOTES = [
    (
        "Indeks Kedalaman Kemiskinan (P1) Kabupaten Banggai, 2020-2025.xlsx",
        "Nilai P1 tahun 2024 pada file sumber tidak valid (515334). Jangan gunakan nilai itu; P1 2024 tidak tersedia.",
    ),
    (
        "Penduduk, Laju Pertumbuhan Penduduk, Distribusi Persentase Penduduk, Kepadatan Penduduk, Rasio Jenis Kelamin Penduduk Menurut Kecamatan di Kabupaten Banggai, 2024.xlsx",
        "Rasio jenis kelamin 2024 pada file sumber tidak wajar (1 dan 1,1). Jangan gunakan nilai itu; rasio JK 2024 tidak tersedia.",
    ),
    ]


def clean_cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and pd.isna(value):
        return ""
    try:
        if pd.isna(value):
            return ""
    except (TypeError, ValueError):
        pass
    return str(value).replace("\ufeff", "").strip()


def relative_source(path: Path) -> str:
    return str(path.relative_to(SOURCE_ROOT)).replace("\\", "/")


def detect_topic(path: Path) -> str:
    text = str(path.relative_to(SOURCE_ROOT)).lower()
    for needle, topic in TOPIC_MAP:
        if needle in text:
            return topic
    return "lainnya"


def detect_years(text: str) -> list[int]:
    years = {int(value) for value in re.findall(r"\b(20\d{2})\b", text)}
    for start, end in re.findall(r"\b(20\d{2})\s*[-–]\s*(20\d{2})\b", text):
        start_year = int(start)
        end_year = int(end)
        if 2000 <= start_year <= end_year <= 2100:
            years.update(range(start_year, end_year + 1))
    return sorted(years)


def detect_primary_years(path: Path, text: str) -> list[int]:
    stem = re.sub(r"\([^)]*\)", " ", path.stem)
    years = detect_years(stem)
    if years:
        return years
    return detect_years(text)


def detect_months(text: str) -> list[str]:
    lowered = text.lower()
    return [name.title() for name in MONTHS if name in lowered]


def slugify(value: str) -> str:
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")[:90] or "dokumen"


def rows_to_text(rows: list[list[str]]) -> str:
    lines = []
    for row in rows:
        cells = [cell for cell in row if cell]
        if cells:
            lines.append(" | ".join(cells))
    return "\n".join(lines)


def quality_note(path: Path) -> str:
    rel = relative_source(path)
    for needle, note in QUALITY_NOTES:
        if needle.lower() in rel.lower():
            return note
    return ""


def read_excel(path: Path) -> list[dict]:
    sheets = []
    excel = pd.ExcelFile(path)
    for sheet_name in excel.sheet_names:
        try:
            frame = pd.read_excel(path, sheet_name=sheet_name, header=None, dtype=str)
        except Exception as exc:
            sheets.append({"name": str(sheet_name), "error": str(exc), "rows": [], "text": ""})
            continue
        frame = frame.fillna("")
        rows = [[clean_cell(cell) for cell in row] for row in frame.values.tolist()]
        rows = [row for row in rows if any(row)]
        sheets.append({
            "name": str(sheet_name),
            "rows": rows,
            "text": rows_to_text(rows),
        })
    return sheets


def read_csv(path: Path) -> list[dict]:
    try:
        frame = pd.read_csv(path, header=None, dtype=str, encoding="utf-8")
    except UnicodeDecodeError:
        frame = pd.read_csv(path, header=None, dtype=str, encoding="latin-1")
    frame = frame.fillna("")
    rows = [[clean_cell(cell) for cell in row] for row in frame.values.tolist()]
    rows = [row for row in rows if any(row)]
    return [{"name": "CSV", "rows": rows, "text": rows_to_text(rows)}]


def read_pdf(path: Path) -> list[dict]:
    return read_pdf_parts(path)


def read_text(path: Path) -> list[dict]:
    text = path.read_text(encoding="utf-8", errors="replace")
    sections = []
    current_year = ""
    current_lines = []

    for line in text.splitlines():
        match = re.match(r"^==\s*TAHUN\s+(20\d{2})\s*==$", line.strip(), re.IGNORECASE)
        if match:
            if current_lines:
                sections.append({
                    "name": f"tahun-{current_year}" if current_year else "teks",
                    "rows": [[item] for item in current_lines if item.strip()],
                    "text": "\n".join(current_lines).strip(),
                })
            current_year = match.group(1)
            current_lines = []
            continue
        current_lines.append(line)

    if current_lines:
        sections.append({
            "name": f"tahun-{current_year}" if current_year else "teks",
            "rows": [[item] for item in current_lines if item.strip()],
            "text": "\n".join(current_lines).strip(),
        })

    if not sections:
        sections.append({
            "name": "teks",
            "rows": [[line] for line in text.splitlines() if line.strip()],
            "text": text,
        })
    return sections


def build_document(path: Path, sheets: list[dict]) -> list[dict]:
    documents = []
    rel = relative_source(path)
    topic = detect_topic(path)
    years = detect_years(rel)
    primary_years = detect_primary_years(path, sheets[0].get("text", "") if sheets else "")
    months = detect_months(rel)
    stem = path.stem
    note = quality_note(path)

    for sheet in sheets:
        text = sheet.get("text", "")
        if not text:
            continue
        sheet_name = sheet.get("name", "")
        sheet_year = re.fullmatch(r"tahun-(20\d{2})", sheet_name)
        document_years = [int(sheet_year.group(1))] if sheet_year else primary_years
        title = stem if sheet_name in ("CSV", "teks") else f"{stem} - {sheet_name}"
        document_text = "\n".join([
            f"SUMBER: {rel}",
            f"TOPIK: {topic}",
            f"SHEET: {sheet_name}",
            f"TAHUN: {', '.join(map(str, document_years)) if document_years else '-'}",
            f"BULAN: {', '.join(months) if months else '-'}",
            *( [f"CATATAN KUALITAS: {note}"] if note else [] ),
            "",
            text,
        ])
        digest = hashlib.sha1(document_text.encode("utf-8")).hexdigest()
        documents.append({
            "id": f"{slugify(topic)}-{slugify(stem)}-{slugify(sheet_name)}-{digest[:8]}",
            "topik": topic,
            "title": title,
            "file": rel,
            "sheet": sheet_name,
            "years": years,
            "primary_years": document_years,
            "months": months,
            "quality_note": note,
            "rows": sheet.get("rows", []),
            "text": document_text,
            "hash": digest,
        })
    return documents


def collect_files() -> tuple[list[Path], list[dict]]:
    files = []
    skipped = []
    for path in sorted(SOURCE_ROOT.rglob("*")):
        if not path.is_file():
            continue
        if path.name.startswith("~$") or path.name.startswith("._"):
            skipped.append({"file": relative_source(path), "reason": "temporary-or-hidden"})
            continue
        if path.suffix.lower() not in {".xlsx", ".xls", ".csv", ".pdf", ".txt"}:
            skipped.append({"file": relative_source(path), "reason": "unsupported-extension"})
            continue
        files.append(path)
    return files, skipped


def main() -> None:
    if not SOURCE_ROOT.exists():
        raise SystemExit(f"Folder sumber tidak ditemukan: {SOURCE_ROOT}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    files, skipped = collect_files()
    documents = []
    seen_hashes = set()
    duplicates = []
    errors = []

    for path in files:
        try:
            extension = path.suffix.lower()
            if extension in {".xlsx", ".xls"}:
                sheets = read_excel(path)
            elif extension == ".csv":
                sheets = read_csv(path)
            elif extension == ".pdf":
                sheets = read_pdf(path)
            elif extension == ".txt":
                sheets = read_text(path)
            else:
                continue

            for document in build_document(path, sheets):
                if document["hash"] in seen_hashes:
                    duplicates.append({
                        "file": document["file"],
                        "sheet": document["sheet"],
                    })
                    continue
                seen_hashes.add(document["hash"])
                documents.append(document)
        except Exception as exc:
            errors.append({"file": relative_source(path), "error": str(exc)})

    if errors and len(documents) < 10:
        print("Gagal membangun dataset (terlalu banyak error). Dataset lama tidak ditimpa.")
        print(json.dumps(errors[:5], ensure_ascii=False))
        raise SystemExit(3)

    documents.sort(key=lambda item: (item["topik"], item["file"], item["sheet"]))
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source_root": str(SOURCE_ROOT),
        "document_count": len(documents),
        "source_file_count": len(files),
        "skipped": skipped,
        "duplicates": duplicates,
        "errors": errors,
        "documents": documents,
    }
    OUTPUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    summary_blocks = []
    for document in documents:
        summary_blocks.append(
            "\n".join([
                "=" * 100,
                f"ID: {document['id']}",
                f"TOPIK: {document['topik']}",
                f"FILE: {document['file']}",
                f"SHEET: {document['sheet']}",
                f"TAHUN: {', '.join(map(str, document['primary_years'])) if document['primary_years'] else '-'}",
                f"BULAN: {', '.join(document['months']) if document['months'] else '-'}",
                "-" * 100,
                document["text"],
            ])
        )
    OUTPUT_TEXT.write_text("\n\n".join(summary_blocks), encoding="utf-8")

    print(json.dumps({
        "output_json": str(OUTPUT_JSON),
        "output_text": str(OUTPUT_TEXT),
        "source_files": len(files),
        "documents": len(documents),
        "duplicates": len(duplicates),
        "errors": errors,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
