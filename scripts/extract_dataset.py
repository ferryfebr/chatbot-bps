from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pdf_utils import read_pdf_parts

MAX_ROWS = 3000
MAX_PDF_PAGES = 200
MAX_TOTAL_CHARS = 600000


def clean(value) -> str:
    if value is None:
        return ""
    try:
        import pandas as pd

        if pd.isna(value):
            return ""
    except (TypeError, ValueError):
        pass
    text = str(value).replace("\ufeff", "").strip()
    if text.endswith(".0") and text[:-2].isdigit():
        return text[:-2]
    return text


def rows_to_text(rows: list[list[str]]) -> str:
    lines = []
    for row in rows:
        cells = [str(cell).strip() for cell in row if str(cell).strip()]
        if cells:
            lines.append(" | ".join(cells))
    return "\n".join(lines)


def read_excel_parts(path: Path) -> list[dict]:
    import pandas as pd

    excel = pd.ExcelFile(path)
    parts = []
    for sheet_name in excel.sheet_names:
        try:
            frame = pd.read_excel(excel, sheet_name=sheet_name, header=None, dtype=str, nrows=MAX_ROWS)
        except Exception:
            continue
        frame = frame.fillna("")
        rows = [[clean(cell) for cell in row] for row in frame.values.tolist()]
        rows = [row for row in rows if any(row)]
        text = rows_to_text(rows).strip()
        if text:
            parts.append({
                "name": str(sheet_name)[:120],
                "text": text,
                "rows": len(rows),
            })
    return parts


def read_pdf_part(path: Path) -> list[dict]:
    parts = read_pdf_parts(path, MAX_PDF_PAGES)
    output = []
    rows = 0
    for part in parts:
        text = str(part.get("text", "") or "").strip()
        if not text:
            continue
        raw_rows = part.get("rows")
        row_count = len(raw_rows) if isinstance(raw_rows, list) else int(raw_rows or 0)
        if row_count <= 0:
            row_count = len(text.splitlines())
        output.append({
            "name": str(part.get("name", "Dokumen PDF"))[:120],
            "text": text,
            "rows": row_count,
        })
        rows += row_count
        if rows > MAX_ROWS * 2:
            break
    return output[:MAX_PDF_PAGES]


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit("usage: extract_dataset.py <file> <xlsx|xls|pdf>")

    path = Path(sys.argv[1])
    extension = sys.argv[2].lower().lstrip(".")

    if extension in {"xlsx", "xls"}:
        parts = read_excel_parts(path)
    elif extension == "pdf":
        parts = read_pdf_part(path)
    else:
        raise SystemExit("unsupported extension")

    output = []
    total = 0
    for part in parts:
        text = str(part.get("text", "") or "").strip()
        if text == "":
            continue
        remaining = MAX_TOTAL_CHARS - total
        if remaining <= 0:
            break
        if len(text) > remaining:
            text = text[:remaining].rstrip()
        total += len(text)
        output.append({
            "name": str(part.get("name", "Dokumen"))[:120],
            "text": text,
            "rows": int(part.get("rows", 0)),
        })

    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"parts": output}, ensure_ascii=False))


if __name__ == "__main__":
    main()