from __future__ import annotations

import re
from collections import OrderedDict
from pathlib import Path

TABLE_TITLES = {
    "12.1": "Produk Domestik Regional Bruto Atas Dasar Harga Berlaku Menurut Lapangan Usaha",
    "12.2": "Produk Domestik Regional Bruto Atas Dasar Harga Konstan 2010 Menurut Lapangan Usaha",
}

NUMBER_RE = re.compile(
    r"(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?![\d.,])"
)
CODE_ROW_RE = re.compile(r"^\s*([A-Z](?:,[A-Z])*)\s{2,}(.+)$")
TOTAL_ROW_RE = re.compile(r"^\s*Produk Domestik Regional")
TABLE_NO_RE = re.compile(
    r"(?:Lanjutan\s+)?(?:Tabel|Table)(?:/Continued\s+Table)?\s+(\d+\.\d+)",
    re.IGNORECASE,
)
URL_RE = re.compile(r"https?://\S+")
YEAR_RE = re.compile(r"\b(20\d{2})\*{0,2}\b")


def extract_layout_text(page) -> str:
    try:
        return page.extract_text(extraction_mode="layout") or ""
    except TypeError:
        return page.extract_text() or ""


def _clean_label(raw: str) -> str:
    label = URL_RE.sub(" ", raw)
    label = NUMBER_RE.sub(" ", label)
    label = re.sub(r"\s+", " ", label).strip()
    label = label.strip("|;, ")
    if "/" in label:
        label = label.split("/", 1)[0].strip()
    return label


def _table_title(table_no: str, text: str) -> str:
    if table_no in TABLE_TITLES:
        return TABLE_TITLES[table_no]
    if "konstan" in text.lower():
        return TABLE_TITLES["12.2"]
    return "Produk Domestik Regional Bruto Menurut Lapangan Usaha"


def _parse_pdrb_page(text: str, page_number: int) -> dict | None:
    lines = text.splitlines()
    header_index = -1
    years: list[str] = []
    for index, line in enumerate(lines):
        if "Lapangan Usaha/Industry" in line and re.search(r"\b20\d{2}\b", line):
            header_index = index
            years = YEAR_RE.findall(line)
            break
    if header_index < 0 or len(years) < 2:
        return None

    match = TABLE_NO_RE.search(text)
    table_no = match.group(1) if match else "12.1"

    rows: list[dict] = []
    current: dict | None = None
    for line in lines[header_index + 1:]:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("Catatan/Note") or stripped.startswith("Sumber/Source"):
            break
        if re.fullmatch(r"\d{1,4}", stripped):
            continue

        clean_line = URL_RE.sub(" ", line)
        label_part = ""
        code_match = CODE_ROW_RE.match(clean_line)
        if code_match:
            if current is not None:
                rows.append(current)
            current = {
                "code": code_match.group(1),
                "label_parts": [],
                "values": [],
            }
            label_part = code_match.group(2)
        elif TOTAL_ROW_RE.match(clean_line):
            if current is not None:
                rows.append(current)
            current = {
                "code": "TOTAL",
                "label_parts": [],
                "values": [],
            }
            label_part = clean_line
        elif current is None:
            continue
        else:
            label_part = clean_line

        values = NUMBER_RE.findall(line)
        if values:
            current["values"].extend(values)
        if label_part.strip():
            current["label_parts"].append(label_part.strip())

    if current is not None:
        rows.append(current)

    parsed_rows = []
    for row in rows:
        label = _clean_label(" ".join(row["label_parts"]))
        if not label:
            continue
        values = row["values"]
        if len(values) < len(years):
            continue
        parsed_rows.append({
            "code": row["code"],
            "label": label,
            "values": values[-len(years):],
        })

    if len(parsed_rows) < 3:
        return None

    return {
        "table_no": table_no,
        "title": _table_title(table_no, text),
        "years": years,
        "rows": parsed_rows,
        "page": page_number,
    }


def _render_table(table_no: str, title: str, years: list[str], rows: list[dict]) -> str:
    header_years = [f"{year}*" if index == len(years) - 2 else (f"{year}**" if index == len(years) - 1 else year) for index, year in enumerate(years)]
    lines = [
        f"Tabel {table_no} {title} (miliar rupiah), {years[0]}\u2013{years[-1]}",
        "Kode | Lapangan Usaha | " + " | ".join(header_years),
    ]
    for row in rows:
        lines.append(
            f"{row['code']} | {row['label']} | " + " | ".join(row["values"])
        )
    return "\n".join(lines)


def read_pdf_parts(path: Path, max_pages: int | None = None) -> list[dict]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    parsed_tables: list[dict] = []
    fallback_parts: list[dict] = []

    for index, page in enumerate(reader.pages, start=1):
        if max_pages is not None and index > max_pages:
            break
        text = extract_layout_text(page).strip()
        table = _parse_pdrb_page(text, index) if text else None
        if table is not None:
            parsed_tables.append(table)
            continue
        if text:
            fallback_parts.append({
                "name": f"halaman-{index}",
                "text": text,
                "rows": [[line] for line in text.splitlines() if line.strip()],
            })

    if not parsed_tables:
        return fallback_parts

    grouped: OrderedDict[str, list[dict]] = OrderedDict()
    for table in parsed_tables:
        grouped.setdefault(table["table_no"], []).append(table)

    parts = []
    for table_no, tables in grouped.items():
        years = tables[0]["years"]
        rows = [row for table in tables for row in table["rows"]]
        title = tables[0]["title"]
        parts.append({
            "name": f"Tabel {table_no}",
            "text": _render_table(table_no, title, years, rows),
            "rows": [[row["code"], row["label"], *row["values"]] for row in rows],
        })

    return parts + fallback_parts