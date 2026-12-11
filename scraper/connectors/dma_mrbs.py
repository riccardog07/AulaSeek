import html
import re
from datetime import date, timedelta
from html.parser import HTMLParser
from typing import Dict, List, Optional, Tuple
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

DMA_BASE_URL = "https://www.dma.unina.it/aule/index.php"

# Official MRBS areas & room IDs on www.dma.unina.it/aule/
# Area 4 = Aule (1L, 3L), Area 5 = Sale Riunioni (1L, 2L)
DMA_AREAS = [4, 5]

DMA_ROOM_MAP: Dict[str, str] = {
    "1": "DMA_C",       # Aula C - 1L (36 posti)
    "2": "DMA_D",       # Aula D - 1L (36 posti)
    "4": "DMA_LAB1L",   # Laboratorio - 1L (40 posti)
    "6": "DMA_E",       # Aula E - 3L (36 posti)
    "7": "DMA_F",       # Aula F - 3L (36 posti)
    "8": "DMA_G",       # Aula G - 3L (36 posti)
    "3": "DMA_SR1L",    # Sala Riunioni - 1L (80 posti)
    "5": "DMA_SR2L",    # Sala Riunioni - 2L (30 posti)
}

MRBS_TYPE_LABELS: Dict[str, str] = {
    "E": "Esame",
    "S": "Seminario",
    "R": "Riunione",
    "C": "Conferenza",
    "L": "Laurea",
}


def _sec_to_hhmm(sec: int) -> str:
    h = sec // 3600
    m = (sec % 3600) // 60
    return f"{h:02d}:{m:02d}"


def _split_dma_title_teacher(raw_title: str) -> Tuple[str, str]:
    text = re.sub(r"\s+", " ", html.unescape(raw_title or "")).strip()
    if not text:
        return "Lezione", ""

    # Often formatted like "Algebra Commutativa G.CUTOLO" or "Analisi 1 - Prof. Rossi"
    if " - " in text:
        parts = [p.strip() for p in text.split(" - ") if p.strip()]
        if len(parts) >= 2:
            return " - ".join(parts[:-1]), parts[-1]

    # Trailing uppercase teacher name like "G.CUTOLO" or "M. ROSSI"
    m = re.search(r"\s+([A-Z]\.\s*[A-Z]{2,}(?:\s+[A-Z]{2,})?)$", text)
    if m:
        course = text[: m.start()].strip(" -–")
        teacher = m.group(1).strip()
        if course:
            return course, teacher

    return text, ""


class _MrbsDayParser(HTMLParser):
    """Parses MRBS day-view HTML table (thead room order + tbody rows with rowspan)."""

    def __init__(self) -> None:
        super().__init__()
        self.in_thead = False
        self.in_tbody = False
        self.in_tr = False
        self.room_cols: List[str] = []
        self.rows: List[Tuple[int, List[Tuple[str, int, str, str]]]] = []
        # Current row state
        self._cur_sec: Optional[int] = None
        self._cur_cells: List[Tuple[str, int, str, str]] = []  # (kind, rowspan, title, data_type)
        self._in_td = False
        self._td_kind = "new"
        self._td_rowspan = 1
        self._td_type = ""
        self._td_text: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        attr_map = dict(attrs)
        if tag == "thead":
            self.in_thead = True
        elif tag == "tbody":
            self.in_tbody = True
        elif tag == "tr" and self.in_tbody:
            self.in_tr = True
            self._cur_sec = None
            self._cur_cells = []
        elif tag == "th" and self.in_thead:
            rid = attr_map.get("data-room")
            if rid and rid not in self.room_cols:
                self.room_cols.append(rid)
        elif tag == "th" and self.in_tbody and self.in_tr:
            sec = attr_map.get("data-seconds")
            if sec and sec.isdigit():
                self._cur_sec = int(sec)
        elif tag == "td" and self.in_tbody and self.in_tr:
            self._in_td = True
            cls = attr_map.get("class") or ""
            self._td_kind = "booked" if "booked" in cls else "new"
            rs = attr_map.get("rowspan") or "1"
            self._td_rowspan = int(rs) if rs.isdigit() else 1
            self._td_type = ""
            self._td_text = []
        elif tag == "a" and self._in_td and self._td_kind == "booked":
            dt = attr_map.get("data-type")
            if dt:
                self._td_type = dt

    def handle_data(self, data: str) -> None:
        if self._in_td and self._td_kind == "booked":
            self._td_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "thead":
            self.in_thead = False
        elif tag == "tbody":
            self.in_tbody = False
        elif tag == "td" and self._in_td:
            title = re.sub(r"\s+", " ", "".join(self._td_text)).strip()
            self._cur_cells.append((self._td_kind, self._td_rowspan, title, self._td_type))
            self._in_td = False
        elif tag == "tr" and self.in_tr:
            if self._cur_sec is not None:
                self.rows.append((self._cur_sec, self._cur_cells))
            self.in_tr = False


class DmaMrbsConnector(BaseConnector):
    name = "dma_mrbs"

    def __init__(self, normalizer: RoomNormalizer, target_date: date | None = None) -> None:
        self.normalizer = normalizer
        self.target_date = target_date or date.today()

    def _target_dates(self) -> List[date]:
        # Fetch 3 full weeks (15 weekdays). On Sat/Sun, start from upcoming Monday.
        monday = self.target_date - timedelta(days=self.target_date.weekday())
        if self.target_date.weekday() >= 5:
            monday = monday + timedelta(days=7)
        return [monday + timedelta(days=7 * w + i) for w in range(3) for i in range(5)]

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AulaSeek/1.0"})
        results: List[dict] = []
        dates = self._target_dates()

        for area in DMA_AREAS:
            for d in dates:
                iso_date = d.strftime("%Y-%m-%d")
                try:
                    resp = session.get(
                        DMA_BASE_URL,
                        params={"view": "day", "page_date": iso_date, "area": str(area)},
                        verify=False,
                        timeout=15,
                    )
                    if resp.status_code != 200 or not resp.text:
                        continue
                except Exception:
                    continue

                parser = _MrbsDayParser()
                parser.feed(resp.text)

                num_cols = len(parser.room_cols)
                if num_cols == 0 or not parser.rows:
                    continue

                # Determine slot step in seconds (default 1800 = 30 min)
                step_sec = 1800
                if len(parser.rows) >= 2:
                    diff = parser.rows[1][0] - parser.rows[0][0]
                    if 300 <= diff <= 7200:
                        step_sec = diff

                # Track active rowspans per column
                active_spans = [0] * num_cols

                for start_sec, cells in parser.rows:
                    cell_idx = 0
                    for col in range(num_cols):
                        if active_spans[col] > 0:
                            active_spans[col] -= 1
                            continue
                        if cell_idx >= len(cells):
                            break
                        kind, rowspan, title, data_type = cells[cell_idx]
                        cell_idx += 1
                        if rowspan > 1:
                            active_spans[col] = rowspan - 1

                        if kind != "booked" or not title:
                            continue

                        mrbs_room_id = parser.room_cols[col]
                        room_id = DMA_ROOM_MAP.get(mrbs_room_id)
                        if not room_id:
                            continue

                        end_sec = start_sec + rowspan * step_sec
                        course, teacher = _split_dma_title_teacher(title)
                        lesson_type = MRBS_TYPE_LABELS.get(data_type.upper(), "Lezione")

                        results.append(
                            {
                                "room_id": room_id,
                                "date": iso_date,
                                "day_of_week": d.weekday(),
                                "valid_from": iso_date,
                                "valid_to": iso_date,
                                "start_time": _sec_to_hhmm(start_sec),
                                "end_time": _sec_to_hhmm(end_sec),
                                "course_name": course,
                                "degree_program": "Matematica (DMA)",
                                "teacher": teacher,
                                "department": "Matematica (DMA)",
                                "lesson_type": lesson_type,
                            }
                        )

        return results
