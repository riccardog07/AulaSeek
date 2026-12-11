import os
import re
from typing import List, Optional, Tuple
from urllib.parse import urljoin
import fitz  # PyMuPDF
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_PDF_DIR = os.path.join(ROOT_DIR, "local_pdfs")

# Department pages to scan automatically for schedule PDFs
DEPARTMENT_SOURCES = [
    {
        "key": "dises",
        "department": "Economia (DiSES)",
        "building_hint": None,
        "urls": ["https://www.dises.unina.it/didattica/orario-delle-lezioni"],
    },
    {
        "key": "fisica",
        "department": "Fisica",
        "building_hint": "ed6",
        "urls": [
            "https://www.fisica.unina.it/orario-delle-lezioni",
            "https://www.fisica.unina.it/",
        ],
    },
    {
        "key": "matematica",
        "department": "Matematica (DMA)",
        "building_hint": "ed5a",
        "urls": [
            "https://www.dma.unina.it/",
            "https://www.dma.unina.it/aule/index.php",
        ],
    },
    {
        "key": "informatica",
        "department": "Informatica (DIETI)",
        "building_hint": "ed2",
        "urls": [
            "https://informatica.dieti.unina.it/index.php/it/servizi-per-gli-studenti/orario-delle-lezioni/orario-laurea-triennale-primo-semestre",
            "https://informatica.dieti.unina.it/index.php/it/servizi-per-gli-studenti/orario-delle-lezioni/orario-laurea-magistrale-primo-semestre",
        ],
    },
    {
        "key": "biologia",
        "department": "Biologia",
        "building_hint": "ed7",
        "urls": [
            "https://www.dipartimentodibiologia.unina.it/corsi-di-laurea/laurea-triennale-in-biologia/calendario-lezioni/",
            "https://www.dipartimentodibiologia.unina.it/",
        ],
    },
    {
        "key": "chimica",
        "department": "Scienze Chimiche",
        "building_hint": "ed5b",
        "urls": ["https://www.scienzechimiche.unina.it/"],
    },
    {
        "key": "geologia",
        "department": "Geologia (DiSTAR)",
        "building_hint": "ed10",
        "urls": [
            "https://www.distar.unina.it/it/orario-dei-corsi",
            "https://www.distar.unina.it/it/bacheca-didattica",
        ],
    },
]

DAY_PATTERNS = [
    (r"\b(luned[iì]|monday|mon)\b", 0),
    (r"\b(marted[iì]|tuesday|tue)\b", 1),
    (r"\b(mercoled[iì]|wednesday|wed)\b", 2),
    (r"\b(gioved[iì]|thursday|thu)\b", 3),
    (r"\b(venerd[iì]|friday|fri)\b", 4),
]

TIME_RANGE_RE = re.compile(r"(\d{1,2})[:.,](\d{2})\s*[-–/]\s*(\d{1,2})[:.,](\d{2})")
SCHEDULE_PDF_KEYWORDS = ("orari", "schedule", "lezioni", "calendario", "semestre", "periodo", "aule")


def _detect_day(text: str) -> Optional[int]:
    low = (text or "").lower()
    for pat, dow in DAY_PATTERNS:
        if re.search(pat, low):
            return dow
    return None


def _detect_time_range(text: str) -> Optional[Tuple[str, str]]:
    m = TIME_RANGE_RE.search(text or "")
    if not m:
        return None
    s = f"{int(m.group(1)):02d}:{m.group(2)}"
    e = f"{int(m.group(3)):02d}:{m.group(4)}"
    return s, e


def _find_room_in_text(text: str, normalizer: RoomNormalizer, building_hint: Optional[str]) -> Optional[str]:
    if not text:
        return None
    # Explicit "Aula X" pattern first
    for m in re.finditer(r"\b(?:aula|room|lab\.?)\s+([A-Za-z0-9\-]{1,12})\b", text, re.I):
        rid = normalizer.resolve(m.group(1), building_hint=building_hint)
        if rid:
            return rid
    # Standalone room tokens like T1, A5, G3, BIO1, CH1, 0M01, GEO-1, E2, F4
    for tok in re.findall(r"\b([A-Z]{1,4}\-?\d{1,2}|0M\d{2}|1N\d{2}|Blue Room|Green Room|Aula MEF|Aula MASTER)\b", text):
        rid = normalizer.resolve(tok, building_hint=building_hint)
        if rid:
            return rid
    return None


class DepartmentPdfsConnector(BaseConnector):
    name = "departments_pdfs"

    def __init__(self, normalizer: RoomNormalizer) -> None:
        self.normalizer = normalizer

    def _extract_from_pdf(self, pdf_bytes: bytes, department: str, building_hint: Optional[str]) -> List[dict]:
        lessons: List[dict] = []
        try:
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        except Exception:
            return lessons

        for page in doc:
            tables = page.find_tables()
            if tables and tables.tables:
                for tbl in tables.tables:
                    grid = tbl.extract()
                    if not grid or len(grid) < 2:
                        continue
                    # Detect day columns in header rows
                    day_cols: dict[int, int] = {}
                    for header_row in grid[:3]:
                        for c_idx, cell in enumerate(header_row):
                            dow = _detect_day(cell or "")
                            if dow is not None:
                                day_cols[c_idx] = dow

                    if day_cols:
                        for row in grid[1:]:
                            row_time = _detect_time_range(row[0] or "") if row else None
                            for c_idx, dow in day_cols.items():
                                if c_idx >= len(row):
                                    continue
                                cell = (row[c_idx] or "").strip()
                                if not cell:
                                    continue
                                tr = _detect_time_range(cell) or row_time
                                rid = _find_room_in_text(cell, self.normalizer, building_hint)
                                if tr and rid:
                                    lines = [ln.strip() for ln in cell.splitlines() if ln.strip()]
                                    course = lines[0] if lines else "Lezione"
                                    teacher = lines[-1] if len(lines) >= 2 and lines[-1] != course else ""
                                    lessons.append(
                                        {
                                            "room_id": rid,
                                            "date": None,
                                            "day_of_week": dow,
                                            "valid_from": "2026-09-21",
                                            "valid_to": "2026-12-23",
                                            "start_time": tr[0],
                                            "end_time": tr[1],
                                            "course_name": course[:140],
                                            "degree_program": "",
                                            "teacher": teacher[:80],
                                            "department": department,
                                            "lesson_type": "Lezione",
                                        }
                                    )
            # Fallback line-by-line scan for non-tabular PDFs (e.g. LMEF / Fisica / Matematica lists)
            current_day: Optional[int] = None
            for line in page.get_text("text").splitlines():
                line = line.strip()
                if not line:
                    continue
                d = _detect_day(line)
                if d is not None:
                    current_day = d
                tr = _detect_time_range(line)
                rid = _find_room_in_text(line, self.normalizer, building_hint)
                if current_day is not None and tr and rid:
                    course = TIME_RANGE_RE.sub("", line).strip(" -–|,;")
                    if len(course) >= 3:
                        lessons.append(
                            {
                                "room_id": rid,
                                "date": None,
                                "day_of_week": current_day,
                                "valid_from": "2026-09-21",
                                "valid_to": "2026-12-23",
                                "start_time": tr[0],
                                "end_time": tr[1],
                                "course_name": course[:140],
                                "degree_program": "",
                                "teacher": "",
                                "department": department,
                                "lesson_type": "Lezione",
                            }
                        )
        return lessons

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update({"User-Agent": "Mozilla/5.0 AulaSeek/1.0"})
        all_lessons: List[dict] = []

        # 1. Scan remote department pages for schedule PDFs
        for src in DEPARTMENT_SOURCES:
            dept = src["department"]
            b_hint = src["building_hint"]
            for page_url in src["urls"]:
                try:
                    resp = session.get(page_url, verify=False, timeout=12)
                    if resp.status_code != 200:
                        continue
                    hrefs = re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', resp.text, re.I)
                    seen = set()
                    for h in hrefs:
                        low_h = h.lower()
                        if not any(k in low_h for k in SCHEDULE_PDF_KEYWORDS):
                            continue
                        if "ricevimento" in low_h or "dottorato" in low_h:
                            continue
                        full_url = urljoin(page_url, h)
                        if full_url in seen:
                            continue
                        seen.add(full_url)
                        pdf_r = session.get(full_url, verify=False, timeout=18)
                        if pdf_r.status_code == 200 and pdf_r.content[:4] == b"%PDF":
                            all_lessons.extend(self._extract_from_pdf(pdf_r.content, dept, b_hint))
                except Exception:
                    continue

        # 2. Scan optional local_pdfs/<dept_key>/*.pdf folder for manually dropped PDFs
        if os.path.isdir(LOCAL_PDF_DIR):
            src_map = {s["key"]: s for s in DEPARTMENT_SOURCES}
            for sub in os.listdir(LOCAL_PDF_DIR):
                sub_path = os.path.join(LOCAL_PDF_DIR, sub)
                if not os.path.isdir(sub_path):
                    continue
                meta = src_map.get(sub.lower(), {"department": sub.capitalize(), "building_hint": None})
                for fname in os.listdir(sub_path):
                    if fname.lower().endswith(".pdf"):
                        try:
                            with open(os.path.join(sub_path, fname), "rb") as f:
                                all_lessons.extend(
                                    self._extract_from_pdf(f.read(), meta["department"], meta["building_hint"])
                                )
                        except Exception:
                            continue

        return all_lessons
