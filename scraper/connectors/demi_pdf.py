import re
from typing import List, Optional, Tuple
from urllib.parse import urljoin
import fitz  # PyMuPDF
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

DEMI_PAGE_URL = "https://www.demi.unina.it/didattica/orario-delle-lezioni"

DAY_NAME_MAP = {
    "luned": 0,
    "marted": 1,
    "mercoled": 2,
    "gioved": 3,
    "venerd": 4,
    "sabato": 5,
}

TIME_TOKEN_RE = re.compile(r"^(\d{1,2})[.,:](\d{2})$")


def _parse_it_date(s: str) -> str:
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", s)
    if not m:
        return ""
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"


def _extract_period_bounds(text: str) -> Tuple[str, str]:
    dates = re.findall(r"\d{2}/\d{2}/\d{4}", text)
    iso_dates = [_parse_it_date(d) for d in dates]
    iso_dates = [d for d in iso_dates if d]
    if len(iso_dates) >= 3:
        return iso_dates[1], iso_dates[2]
    if len(iso_dates) == 2:
        return iso_dates[0], iso_dates[1]
    return "", ""


NON_LESSON_PATTERNS = re.compile(
    r"(INAGIBILE|AULA\s+NON|NON\s+DISPONIBILE|CENTRI\s+COMUNI|"
    r"\bMSA\b|\bEDIFICIO\s*\d|\bAULARIO\b|"
    r"^\(?\s*CENTRI\s+COMUNI\s*\)?$|"
    r"^\d{4}/\d{2,4}$|"
    r"^\d{1,2}[-/](?:GEN|FEB|MAR|APR|MAG|GIU|LUG|AGO|SET|OTT|NOV|DIC|\d{1,2})$)",
    re.I,
)


def _parse_cell_lines(lines: List[str]) -> Tuple[str, str, str]:
    """Split lines inside one (room, time_slot) box into (course_name, degree_program, teacher)."""
    cleaned = [re.sub(r"\s+", " ", ln).strip() for ln in lines if ln and ln.strip()]
    # Remove any pure location/date/year noise lines
    cleaned = [ln for ln in cleaned if not NON_LESSON_PATTERNS.search(ln)]
    if not cleaned:
        return "", "", ""
    joined_up = " ".join(cleaned).upper()
    if NON_LESSON_PATTERNS.search(joined_up):
        return "", "", ""
    if len(cleaned) == 1:
        return cleaned[0], "", ""
    if len(cleaned) == 2:
        return cleaned[0], "", cleaned[1]
    teacher = cleaned[-1]
    degree = ""
    course_parts = cleaned[:-1]
    if len(course_parts) >= 2 and re.search(
        r"\b(CLEA|CLEC|CLEIF|CLHM|STIM|LM\s*EA|LMEA|LM\s*I&?IM|LMIIM|LM\s*FIN|LMFINANZA|LMEC|LMEF|LM|E&C|A-K|L-Z|A-D|E-O|P-Z)\b",
        course_parts[-1],
        re.I,
    ):
        degree = course_parts[-1]
        course_parts = course_parts[:-1]
    course = " ".join(course_parts)
    if NON_LESSON_PATTERNS.search(course):
        return "", "", ""
    return course, degree, teacher


def _classify_econ_department(degree: str, course: str) -> str:
    txt = f"{degree} {course}".upper()
    if re.search(r"\b(CLEC|CLEIF|STIM|LM\s*FIN|LMFINANZA|FINANZA|LMEC|LM\s*EC|LMEF|LM\s*EF)\b", txt):
        return "Economia (DiSES)"
    if re.search(r"\b(LMEA|LM\s*EA|LM\s*I&?IM|LMIIM|CLEA|CLHM)\b", txt):
        return "Economia (DEMI)"
    return "Economia (DEMI)"


class DemiPdfConnector(BaseConnector):
    name = "demi_economia_pdf"

    def __init__(self, normalizer: RoomNormalizer) -> None:
        self.normalizer = normalizer

    def _discover_pdf_urls(self, session: requests.Session) -> List[str]:
        resp = session.get(DEMI_PAGE_URL, verify=False, timeout=15)
        if resp.status_code != 200:
            return []
        hrefs = re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', resp.text, re.I)
        urls = []
        for h in hrefs:
            if "OCCUPAZIONE" in h.upper() or "AULE" in h.upper():
                full = urljoin(DEMI_PAGE_URL, h)
                if full not in urls:
                    urls.append(full)
        return urls

    def _parse_pdf_bytes(self, pdf_bytes: bytes) -> List[dict]:
        lessons: List[dict] = []
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")

        for page in doc:
            page_text = page.get_text("text")
            valid_from, valid_to = _extract_period_bounds(page_text)
            words = page.get_text("words")  # (x0, y0, x1, y1, text, block, line, word)
            if not words:
                continue

            # 1. Detect day headers (y < 90)
            day_headers: List[Tuple[float, int]] = []
            for w in words:
                if w[1] > 90:
                    continue
                low = w[4].strip().lower()
                for prefix, dow in DAY_NAME_MAP.items():
                    if prefix in low:
                        day_headers.append(((w[0] + w[2]) / 2.0, dow))
                        break
            day_headers.sort(key=lambda x: x[0])

            # 2. Detect time-slot header pairs on the time row (y around 40..75)
            time_words = []
            for w in words:
                if 35 <= w[1] <= 80:
                    m = TIME_TOKEN_RE.match(w[4].strip())
                    if m:
                        hhmm = f"{int(m.group(1)):02d}:{m.group(2)}"
                        time_words.append((w[0], w[2], w[1], hhmm))
            time_words.sort(key=lambda x: x[0])

            # Pair consecutive time tokens (start, end) -> column bands
            slot_cols: List[dict] = []
            i = 0
            while i + 1 < len(time_words):
                s_x0, s_x1, s_y, s_t = time_words[i]
                e_x0, e_x1, e_y, e_t = time_words[i + 1]
                if abs(s_y - e_y) < 10 and (e_x0 - s_x0) < 60:
                    cx = (s_x0 + e_x1) / 2.0
                    # Assign nearest day header
                    dow = None
                    if day_headers:
                        dow = min(day_headers, key=lambda d: abs(d[0] - cx))[1]
                    slot_cols.append({"cx": cx, "start": s_t, "end": e_t, "dow": dow})
                    i += 2
                else:
                    i += 1

            if not slot_cols:
                continue

            # Compute exact non-overlapping X boundaries [x_min, x_max] for every column
            for idx, col in enumerate(slot_cols):
                if idx == 0:
                    half = (slot_cols[1]["cx"] - col["cx"]) / 2.0 if len(slot_cols) > 1 else 28.0
                    col["x_min"] = col["cx"] - half
                else:
                    col["x_min"] = (slot_cols[idx - 1]["cx"] + col["cx"]) / 2.0
                if idx == len(slot_cols) - 1:
                    half = (col["cx"] - slot_cols[idx - 1]["cx"]) / 2.0 if idx > 0 else 28.0
                    col["x_max"] = col["cx"] + half
                else:
                    col["x_max"] = (col["cx"] + slot_cols[idx + 1]["cx"]) / 2.0

            header_bottom_y = max(tw[2] for tw in time_words) + 8.0
            left_col_max_x = slot_cols[0]["x_min"]

            # 3. Detect room labels in left margin (x < left_col_max_x)
            left_words = [w for w in words if w[0] < left_col_max_x and w[1] > header_bottom_y]
            # Group left words on same Y line (e.g. "Blue" + "Room", "Aula" + "MEF")
            left_lines: List[Tuple[float, str]] = []
            for w in sorted(left_words, key=lambda w: (w[1], w[0])):
                y1 = w[3]
                if left_lines and abs(left_lines[-1][0] - y1) < 8:
                    left_lines[-1] = (max(left_lines[-1][0], y1), f"{left_lines[-1][1]} {w[4]}")
                else:
                    left_lines.append((y1, w[4]))

            room_rows: List[dict] = []
            for y1, txt in left_lines:
                clean_txt = txt.strip()
                if not clean_txt:
                    continue
                rid = self.normalizer.resolve(clean_txt)
                # Multi-line left-margin labels (e.g. "C.C." / "aula" / "Blue Room" are ~11.3pt apart,
                # whereas the next row starts ~22.5pt+ below). Merge lines within 16pt into one row!
                if room_rows and (y1 - room_rows[-1]["y1"]) < 16.0:
                    room_rows[-1]["y1"] = max(room_rows[-1]["y1"], y1)
                    if rid is not None:
                        room_rows[-1]["room_id"] = rid
                else:
                    room_rows.append({"room_id": rid, "y1": y1})

            if not room_rows:
                continue

            # In DEMI PDFs each room label is aligned with the bottom line of its row (~45pt tall)
            for idx, rr in enumerate(room_rows):
                if idx == 0:
                    rr["y_min"] = max(header_bottom_y, rr["y1"] - 46.0)
                else:
                    rr["y_min"] = max(room_rows[idx - 1]["y1"] + 1.5, rr["y1"] - 46.0)
                rr["y_max"] = rr["y1"] + 2.5

            # Filter out unresolved rows AFTER computing exact non-bleeding Y boundaries
            room_rows = [rr for rr in room_rows if rr["room_id"] is not None]
            if not room_rows:
                continue

            # 4. Project every body word into its exact (room_row, slot_col) cell using word center
            cells: dict[Tuple[int, int], List[Tuple[float, float, str]]] = {}
            for w in words:
                wx = (w[0] + w[2]) / 2.0
                wy = (w[1] + w[3]) / 2.0
                if wy < header_bottom_y or wx < left_col_max_x:
                    continue

                # Find matching row
                r_idx = None
                for idx, rr in enumerate(room_rows):
                    if rr["y_min"] <= wy < rr["y_max"]:
                        r_idx = idx
                        break
                if r_idx is None:
                    continue

                # Find matching column
                c_idx = None
                for idx, col in enumerate(slot_cols):
                    if col["x_min"] <= wx < col["x_max"]:
                        c_idx = idx
                        break
                if c_idx is None:
                    continue

                cells.setdefault((r_idx, c_idx), []).append((wy, w[0], w[4]))

            # 5. Reconstruct lines inside each cell cleanly
            for (r_idx, c_idx), cell_words in cells.items():
                col = slot_cols[c_idx]
                if col["dow"] is None:
                    continue
                # Sort by line (y bucket ~5pt) then x
                cell_words.sort(key=lambda t: (round(t[0] / 5.0), t[1]))
                lines: List[str] = []
                last_y = None
                for wy, wx, txt in cell_words:
                    if last_y is not None and abs(wy - last_y) < 5.0:
                        lines[-1] = f"{lines[-1]} {txt}"
                    else:
                        lines.append(txt)
                    last_y = wy

                course, degree, teacher = _parse_cell_lines(lines)
                if not course or len(course) < 2:
                    continue

                lessons.append(
                    {
                        "room_id": room_rows[r_idx]["room_id"],
                        "date": None,
                        "day_of_week": col["dow"],
                        "valid_from": valid_from,
                        "valid_to": valid_to,
                        "start_time": col["start"],
                        "end_time": col["end"],
                        "course_name": course,
                        "degree_program": degree,
                        "teacher": teacher,
                        "department": _classify_econ_department(degree, course),
                        "lesson_type": "Lezione",
                    }
                )

        return lessons

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update({"User-Agent": "Mozilla/5.0 AulaSeek/1.0"})
        urls = self._discover_pdf_urls(session)
        all_lessons: List[dict] = []
        for url in urls:
            try:
                resp = session.get(url, verify=False, timeout=20)
                if resp.status_code == 200 and resp.content[:4] == b"%PDF":
                    all_lessons.extend(self._parse_pdf_bytes(resp.content))
            except Exception:
                continue
        return all_lessons
