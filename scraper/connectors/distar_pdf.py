import re
from typing import List, Optional, Tuple
from urllib.parse import urljoin
import fitz  # PyMuPDF
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

DISTAR_BACHECA_URL = "https://www.distar.unina.it/it/bacheca-didattica"
FALLBACK_PDF_URL = "https://www.distar.unina.it/images/sua/TABELLONE_ORARI_CORSI_I_SEM_2026-27.pdf"

DAY_MAP = [
    ("luned", 0),
    ("marted", 1),
    ("mercoled", 2),
    ("gioved", 3),
    ("venerd", 4),
]

TIME_RE = re.compile(r"(\d{1,2})\s*[-–]\s*(\d{1,2})")


def _detect_day(s: str) -> Optional[int]:
    low = (s or "").lower()
    for prefix, dow in DAY_MAP:
        if prefix in low:
            return dow
    return None


def _detect_time(s: str) -> Optional[Tuple[str, str]]:
    m = TIME_RE.search(s or "")
    if not m:
        return None
    sh, eh = int(m.group(1)), int(m.group(2))
    if 8 <= sh <= 19 and sh < eh <= 20:
        return f"{sh:02d}:00", f"{eh:02d}:00"
    return None


def _parse_geologia_cell(raw: str) -> Tuple[str, str]:
    """Split a DiSTAR cell into (course_name, teacher)."""
    text = re.sub(r"\s+", " ", (raw or "").replace("\n", " ")).strip()
    if len(text) < 3:
        return "", ""
    # Strip trailing curriculum tags like "A1", "A2", "A3", "A1(affine)"
    text = re.sub(r"\s+\(?A[123](?:\s*\(affine\))?\)?\s*$", "", text, flags=re.I).strip()
    # Try splitting trailing teacher surname(s) after multiple spaces in original lines
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in (raw or "").splitlines() if ln.strip()]
    if len(lines) >= 2:
        last = re.sub(r"\s+\(?A[123](?:\s*\(affine\))?\)?\s*$", "", lines[-1], flags=re.I).strip()
        # Heuristic: short last line with capitalized surname/initials (e.g. "Morgavi", "De Fenza M.", "Fedi / Di maio")
        if 2 <= len(last) <= 36 and not re.search(r"\b(geologia|fisica|chimica|matematica|vulcan|petrograf|geofis|idrogeol|dinamica)\b", last, re.I):
            course = " ".join(lines[:-1])
            course = re.sub(r"\s+\(?A[123](?:\s*\(affine\))?\)?\s*$", "", course, flags=re.I).strip(" .…-")
            if len(course) >= 3:
                return course[:140], last[:80]
    return text[:140], ""


class DistarPdfConnector(BaseConnector):
    name = "distar_geologia_pdf"

    def __init__(self, normalizer: RoomNormalizer) -> None:
        self.normalizer = normalizer

    def _discover_pdf_url(self, session: requests.Session) -> str:
        try:
            r = session.get(DISTAR_BACHECA_URL, verify=False, timeout=12)
            if r.status_code == 200:
                pdfs = re.findall(r'href=["\']([^"\']*TABELLONE_ORARI[^"\']*\.pdf[^"\']*)["\']', r.text, re.I)
                if pdfs:
                    # Prefer newest (sorted descending by year/filename)
                    pdfs = sorted(set(urljoin(DISTAR_BACHECA_URL, p) for p in pdfs), reverse=True)
                    return pdfs[0]
        except Exception:
            pass
        return FALLBACK_PDF_URL

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update({"User-Agent": "Mozilla/5.0 AulaSeek/1.0"})
        pdf_url = self._discover_pdf_url(session)
        r = session.get(pdf_url, verify=False, timeout=18)
        if r.status_code != 200 or r.content[:4] != b"%PDF":
            return []

        doc = fitz.open(stream=r.content, filetype="pdf")
        lessons: List[dict] = []

        for page in doc:
            tbls = page.find_tables()
            if not tbls or not tbls.tables:
                continue
            grid = tbls.tables[0].extract()
            if not grid or len(grid) < 3:
                continue

            current_dow: Optional[int] = None
            current_time: Optional[Tuple[str, str]] = None

            for row in grid[1:]:
                if not row or len(row) < 3:
                    continue
                d = _detect_day(row[0] or "")
                if d is not None:
                    current_dow = d
                t = _detect_time(row[1] or "")
                if t is not None:
                    current_time = t

                if current_dow is None or current_time is None:
                    continue

                # Columns 2..12 correspond to GEO-1..GEO-11
                for col_idx in range(2, min(len(row), 13)):
                    cell = (row[col_idx] or "").strip()
                    if not cell or len(cell) < 3:
                        continue
                    geo_num = col_idx - 1
                    rid = self.normalizer.resolve(f"GEO-{geo_num}", building_hint="ed10")
                    if not rid:
                        continue
                    course, teacher = _parse_geologia_cell(cell)
                    if not course or len(course) < 3:
                        continue
                    lessons.append(
                        {
                            "room_id": rid,
                            "date": None,
                            "day_of_week": current_dow,
                            "valid_from": "2026-09-21",
                            "valid_to": "2026-12-23",
                            "start_time": current_time[0],
                            "end_time": current_time[1],
                            "course_name": course,
                            "degree_program": "DiSTAR (Geologia)",
                            "teacher": teacher,
                            "department": "Geologia (DiSTAR)",
                            "lesson_type": "Lezione",
                        }
                    )

        return lessons
