import re
from typing import List, Tuple
from urllib.parse import urljoin
import fitz  # PyMuPDF
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

FISICA_LT_URL = "https://www.fisica.unina.it/orario-delle-lezioni-fisica"
FISICA_LM_URL = "https://www.fisica.unina.it/orario-delle-lezioni-magistrale-in-fisica"

DAY_KEYWORDS = [
    ("luned", 0),
    ("marted", 1),
    ("mercoled", 2),
    ("gioved", 3),
    ("venerd", 4),
]

TIME_PAIR_RE = re.compile(r"(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})")
HOUR_PAIR_RE = re.compile(r"^\s*(\d{1,2})\s+(\d{1,2})\s*$")


def _merge_consecutive(slots: List[dict]) -> List[dict]:
    """Merge adjacent 1-hour slots for the same (room_id, dow, course_name, degree_program)."""
    if not slots:
        return []
    slots.sort(key=lambda s: (s["room_id"], s["day_of_week"], s["course_name"], s["start_time"]))
    merged: List[dict] = []
    for s in slots:
        if (
            merged
            and merged[-1]["room_id"] == s["room_id"]
            and merged[-1]["day_of_week"] == s["day_of_week"]
            and merged[-1]["course_name"] == s["course_name"]
            and merged[-1]["degree_program"] == s["degree_program"]
            and merged[-1]["end_time"] == s["start_time"]
        ):
            merged[-1]["end_time"] = s["end_time"]
        else:
            merged.append(dict(s))
    return merged


def _map_lab_rooms(course_text: str, year_tag: str) -> List[str]:
    low = course_text.lower()
    if "fis. 1" in low or "fis.1" in low or "mecc" in low or year_tag == "I anno":
        return ["FIS_MECC1", "FIS_MECC2", "FIS_MECC3"]
    if "fis. 2" in low or "fis.2" in low or "elettrom" in low or year_tag == "II anno":
        return ["FIS_EMAG"]
    if "fis. 3" in low or "fis.3" in low or "elettron" in low or "ottica" in low or year_tag == "III anno":
        return ["FIS_ELET1", "FIS_OTTICA"]
    return ["FIS_MECC1"]


class FisicaPdfConnector(BaseConnector):
    name = "fisica_pdf"

    def __init__(self, normalizer: RoomNormalizer) -> None:
        self.normalizer = normalizer

    def _parse_magistrale_pdf(self, pdf_bytes: bytes) -> List[dict]:
        """Parse Magistrale Fisica PDF (columns = 0M01, 0M02, 0M03, 0M04, 0M05, 1N03, 1N07)."""
        lessons: List[dict] = []
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        for page in doc:
            words = page.get_text("words")
            if not words:
                continue

            # 1. Find room header columns (0M01..0M05, 1N03, 1N07)
            room_cols: List[dict] = []
            for w in words:
                txt = w[4].strip()
                if re.match(r"^(0M0[1-5]|1N0[3-7]|1G09)$", txt, re.I):
                    rid = self.normalizer.resolve(txt, building_hint="ed6")
                    if rid and not any(c["room_id"] == rid for c in room_cols):
                        room_cols.append({"room_id": rid, "cx": (w[0] + w[2]) / 2.0, "y": w[3]})
            if not room_cols:
                continue
            room_cols.sort(key=lambda c: c["cx"])
            header_y = max(c["y"] for c in room_cols) + 2.0

            for idx, col in enumerate(room_cols):
                if idx == 0:
                    half = (room_cols[1]["cx"] - col["cx"]) / 2.0 if len(room_cols) > 1 else 45.0
                    col["x_min"] = col["cx"] - half
                else:
                    col["x_min"] = (room_cols[idx - 1]["cx"] + col["cx"]) / 2.0
                if idx == len(room_cols) - 1:
                    half = (col["cx"] - room_cols[idx - 1]["cx"]) / 2.0 if idx > 0 else 45.0
                    col["x_max"] = col["cx"] + half
                else:
                    col["x_max"] = (col["cx"] + room_cols[idx + 1]["cx"]) / 2.0

            # 2. Detect time-row anchors on the left (e.g. "9:00 - 10:00")
            # Reconstruct lines in left margin (x < room_cols[0]["x_min"])
            left_x_limit = room_cols[0]["x_min"]
            left_words = [w for w in words if w[0] < left_x_limit and w[1] > header_y]
            left_lines: List[Tuple[float, float, str]] = []
            for w in sorted(left_words, key=lambda w: (w[1], w[0])):
                wy = (w[1] + w[3]) / 2.0
                if left_lines and abs(left_lines[-1][0] - wy) < 6:
                    left_lines[-1] = (left_lines[-1][0], min(left_lines[-1][1], w[0]), f"{left_lines[-1][2]} {w[4]}")
                else:
                    left_lines.append((wy, w[0], w[4]))

            time_rows: List[dict] = []
            current_dow = 0
            last_start_hour = -1
            for wy, _, txt in left_lines:
                m = TIME_PAIR_RE.search(txt)
                if m:
                    sh = int(m.group(1))
                    sm = m.group(2)
                    eh = int(m.group(3))
                    em = m.group(4)
                    # When hour wraps back to <= 9 after afternoon, advance day_of_week
                    if last_start_hour >= 13 and sh <= 10:
                        current_dow += 1
                    last_start_hour = sh
                    if current_dow <= 4:
                        time_rows.append(
                            {
                                "y": wy,
                                "dow": current_dow,
                                "start": f"{sh:02d}:{sm}",
                                "end": f"{eh:02d}:{em}",
                            }
                        )

            if not time_rows:
                continue

            for idx, tr in enumerate(time_rows):
                if idx == 0:
                    tr["y_min"] = header_y
                else:
                    tr["y_min"] = (time_rows[idx - 1]["y"] + tr["y"]) / 2.0
                if idx == len(time_rows) - 1:
                    tr["y_max"] = tr["y"] + 24.0
                else:
                    tr["y_max"] = (tr["y"] + time_rows[idx + 1]["y"]) / 2.0

            # 3. Project body words into (time_row, room_col)
            cells: dict[Tuple[int, int], List[Tuple[float, float, str]]] = {}
            for w in words:
                wx = (w[0] + w[2]) / 2.0
                wy = (w[1] + w[3]) / 2.0
                if wy < header_y or wx < left_x_limit:
                    continue
                r_idx = next((i for i, tr in enumerate(time_rows) if tr["y_min"] <= wy < tr["y_max"]), None)
                c_idx = next((i for i, rc in enumerate(room_cols) if rc["x_min"] <= wx < rc["x_max"]), None)
                if r_idx is not None and c_idx is not None:
                    cells.setdefault((r_idx, c_idx), []).append((wy, w[0], w[4]))

            # 4. Build lessons (2-hour blocks: Magistrale slots start on 9:00, 11:00, 14:00, 16:00)
            for (r_idx, c_idx), cwords in cells.items():
                cwords.sort(key=lambda t: (round(t[0] / 5.0), t[1]))
                raw = " ".join(t[2] for t in cwords).strip()
                raw = re.sub(r"\s+", " ", raw)
                if len(raw) < 4:
                    continue
                teacher = ""
                tm = re.search(r"\(([^)]+)\)", raw)
                if tm:
                    teacher = tm.group(1).strip()
                    course = raw[: tm.start()].strip(" -–,")
                else:
                    course = raw
                if len(course) < 3:
                    continue
                tr = time_rows[r_idx]
                sh = int(tr["start"].split(":")[0])
                # Magistrale lectures at Fisica are 2h blocks (9-11, 11-13, 14-16, 16-18)
                end_time = f"{sh + 2:02d}:00" if sh in (9, 11, 14, 16) else tr["end"]
                lessons.append(
                    {
                        "room_id": room_cols[c_idx]["room_id"],
                        "date": None,
                        "day_of_week": tr["dow"],
                        "valid_from": "2026-09-21",
                        "valid_to": "2026-12-23",
                        "start_time": tr["start"],
                        "end_time": end_time,
                        "course_name": course[:140],
                        "degree_program": "LM Fisica",
                        "teacher": teacher[:80],
                        "department": "Fisica",
                        "lesson_type": "Lezione",
                    }
                )
        return _merge_consecutive(lessons)

    def _parse_triennale_pdf(self, pdf_bytes: bytes) -> List[dict]:
        """Parse Triennale Fisica A.A. 2026-27 PDFs (extracting Lab. Didattico + 0M/1N rooms)."""
        raw_slots: List[dict] = []
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        for page in doc:
            full_txt = page.get_text("text")
            # Detect year & group (e.g. "I anno gr1")
            ym = re.search(r"\b(I{1,3}\s+anno)\s*(gr\s*\d)?", full_txt, re.I)
            year_tag = ym.group(1) if ym else "LT Fisica"
            grp_tag = f" {ym.group(2)}" if (ym and ym.group(2)) else ""
            degree = f"LT Fisica · {year_tag}{grp_tag}".strip()

            words = page.get_text("words")
            if not words:
                continue

            # Find "ORE" header X positions (left ORE and right ORE) and "AULA" X position
            ore_xs = sorted(set(round((w[0] + w[2]) / 2.0) for w in words if w[4].strip().upper() == "ORE" and w[1] < 160))
            aula_x = next(((w[0] + w[2]) / 2.0 for w in words if w[4].strip().upper() == "AULA" and w[1] < 160), None)
            if not ore_xs or aula_x is None:
                continue
            left_ore_x = ore_xs[0]
            right_ore_x = ore_xs[-1] if len(ore_xs) > 1 else aula_x - 35

            # Detect day label Y centers on far left (x < left_ore_x - 10)
            day_anchors: List[Tuple[float, int]] = []
            for w in words:
                if w[0] < left_ore_x - 5:
                    low = w[4].strip().lower()
                    for kw, dow in DAY_KEYWORDS:
                        if kw in low:
                            day_anchors.append(((w[1] + w[3]) / 2.0, dow))
                            break
            day_anchors.sort(key=lambda t: t[0])
            if not day_anchors:
                continue

            # Detect hourly rows near left_ore_x (e.g., "9 10", "10 11", ..., "17 18")
            ore_words = [w for w in words if abs(((w[0] + w[2]) / 2.0) - left_ore_x) < 28 and w[1] > 110]
            ore_lines: List[Tuple[float, str]] = []
            for w in sorted(ore_words, key=lambda w: (w[1], w[0])):
                wy = (w[1] + w[3]) / 2.0
                if ore_lines and abs(ore_lines[-1][0] - wy) < 4.5:
                    ore_lines[-1] = (ore_lines[-1][0], f"{ore_lines[-1][1]} {w[4]}")
                else:
                    ore_lines.append((wy, w[4]))

            hour_rows: List[dict] = []
            for wy, txt in ore_lines:
                m = HOUR_PAIR_RE.match(txt)
                if m:
                    sh, eh = int(m.group(1)), int(m.group(2))
                    if 8 <= sh <= 18 and eh == sh + 1:
                        dow = min(day_anchors, key=lambda d: abs(d[0] - wy))[1]
                        hour_rows.append({"y": wy, "dow": dow, "start": f"{sh:02d}:00", "end": f"{eh:02d}:00"})

            if not hour_rows:
                continue

            # Collect AULA column labels with their Y center
            aula_words = [w for w in words if w[0] >= right_ore_x + 12 and w[1] > 110]
            aula_lines: List[Tuple[float, str]] = []
            for w in sorted(aula_words, key=lambda w: (w[1], w[0])):
                wy = (w[1] + w[3]) / 2.0
                if aula_lines and abs(aula_lines[-1][0] - wy) < 6.0:
                    aula_lines[-1] = (aula_lines[-1][0], f"{aula_lines[-1][1]} {w[4]}")
                else:
                    aula_lines.append((wy, w[4]))

            # For each hour row, inspect body text between left_ore_x+20 and right_ore_x-15
            for idx, hr in enumerate(hour_rows):
                y_min = hr["y"] - 4.5
                y_max = hr["y"] + 4.5
                row_words = [w for w in words if left_ore_x + 22 <= w[0] <= right_ore_x - 12 and y_min <= (w[1] + w[3]) / 2.0 <= y_max]
                if not row_words:
                    continue
                # Most common phrase across weeks in this row
                row_txt = " ".join(w[4] for w in sorted(row_words, key=lambda w: w[0]))
                # Find nearest AULA label in the same day (within +/- 40pt)
                near_aulas = [a for a in aula_lines if abs(a[0] - hr["y"]) < 42]
                aula_txt = min(near_aulas, key=lambda a: abs(a[0] - hr["y"]))[1] if near_aulas else ""

                # Check if this is a Lab. Didattico slot
                is_lab_row = ("lab." in row_txt.lower() and " l" in row_txt.lower()) or "lab. didattico" in aula_txt.lower()
                if is_lab_row:
                    # Extract clean lab course name
                    cm = re.search(r"(Lab\.?\s*Fis\.?\s*[123](?:\s*[LC])?)", row_txt, re.I)
                    course_name = cm.group(1).strip() if cm else f"Laboratorio Didattico ({year_tag})"
                    if "fis. 1" in course_name.lower() or "fis.1" in course_name.lower():
                        course_name = "Laboratorio di Fisica 1 (Meccanica e Term.)"
                    elif "fis. 2" in course_name.lower() or "fis.2" in course_name.lower():
                        course_name = "Laboratorio di Fisica 2 (Elettromagnetismo)"
                    elif "fis. 3" in course_name.lower() or "fis.3" in course_name.lower():
                        course_name = "Laboratorio di Fisica 3 (Elettronica & Ottica)"
                    target_rooms = _map_lab_rooms(row_txt, year_tag)
                    for rid in target_rooms:
                        raw_slots.append(
                            {
                                "room_id": rid,
                                "date": None,
                                "day_of_week": hr["dow"],
                                "valid_from": "2026-09-21",
                                "valid_to": "2026-12-23",
                                "start_time": hr["start"],
                                "end_time": hr["end"],
                                "course_name": course_name,
                                "degree_program": degree,
                                "teacher": "",
                                "department": "Fisica",
                                "lesson_type": "Laboratorio",
                            }
                        )

        return _merge_consecutive(raw_slots)

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update({"User-Agent": "Mozilla/5.0 AulaSeek/1.0"})
        all_lessons: List[dict] = []

        # 1. Magistrale Fisica PDF (0M01-0M05, 1N03, 1N07)
        try:
            r = session.get(FISICA_LM_URL, verify=False, timeout=15)
            if r.status_code == 200:
                pdfs = sorted(set(urljoin(FISICA_LM_URL, m) for m in re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', r.text, re.I)))
                for p in pdfs[:2]:
                    pr = session.get(p, verify=False, timeout=15)
                    if pr.status_code == 200 and pr.content[:4] == b"%PDF":
                        all_lessons.extend(self._parse_magistrale_pdf(pr.content))
        except Exception:
            pass

        # 2. Triennale Fisica PDFs (Lab. Didattici 1, 2, 3)
        try:
            r = session.get(FISICA_LT_URL, verify=False, timeout=15)
            if r.status_code == 200:
                pdfs = sorted(set(urljoin(FISICA_LT_URL, m) for m in re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', r.text, re.I)))
                seen_uuids = set()
                for p in pdfs:
                    # Skip duplicate Liferay UUIDs (e.g. 2016-2017 and 2018-2019 sharing same UUID)
                    uuid = p.rstrip("/").split("/")[-1]
                    if uuid in seen_uuids:
                        continue
                    seen_uuids.add(uuid)
                    pr = session.get(p, verify=False, timeout=15)
                    if pr.status_code == 200 and pr.content[:4] == b"%PDF":
                        all_lessons.extend(self._parse_triennale_pdf(pr.content))
        except Exception:
            pass

        return all_lessons
