import re
from datetime import date, timedelta
from typing import List, Tuple
import requests
import urllib3

from connectors.base import BaseConnector
from normalizer import RoomNormalizer

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# All 12 Monte Sant'Angelo sedi on Easy Academy UNINA
MSA_SEDI: List[Tuple[str, str, str]] = [
    ("5", "ed2", "Scienze / Aulario A"),
    ("6", "ed1", "Centri Comuni"),
    ("7", "ed8", "Scienze / Aulario 8B"),
    ("8", "ed8", "Scienze / Aulario 8A"),
    ("9", "ed5a", "Matematica (DMA)"),
    ("10", "ed6", "Fisica"),
    ("11", "ed5b", "Scienze Chimiche"),
    ("12", "ed7", "Biologia"),
    ("13", "ed10", "Geologia (DiSTAR)"),
    ("21", "ed8", "Economia / Aulario 8A"),
    ("22", "ed2", "Economia / Aulario A"),
    ("26", "ed1", "Economia / Centri Comuni"),
]

ENDPOINT = "https://easyacademy.unina.it/agendastudenti/rooms_call.php"


def _split_course_teacher(raw_name: str, docenti: list) -> Tuple[str, str]:
    text = re.sub(r"\s+", " ", (raw_name or "")).strip()
    teacher = ""
    if docenti:
        names = []
        for d in docenti:
            if isinstance(d, dict):
                full = f"{d.get('Nome', '')} {d.get('Cognome', '')}".strip()
                if full:
                    names.append(full)
            elif isinstance(d, str) and d.strip():
                names.append(d.strip())
        teacher = ", ".join(names)

    if not teacher and " - " in text:
        parts = [p.strip() for p in text.split(" - ") if p.strip()]
        if len(parts) >= 2:
            # Often format is "ANALISI 1 - A. M. BARBAGALLO"
            course = " - ".join(parts[:-1])
            teacher = parts[-1]
            return course, teacher

    return text, teacher


class EasyAcademyConnector(BaseConnector):
    name = "easyacademy_unina"

    def __init__(self, normalizer: RoomNormalizer, target_date: date | None = None) -> None:
        self.normalizer = normalizer
        self.target_date = target_date or date.today()

    def _week_dates(self) -> List[date]:
        # Fetch 3 full weeks (15 weekdays). On Sat/Sun, start from upcoming Monday.
        monday = self.target_date - timedelta(days=self.target_date.weekday())
        if self.target_date.weekday() >= 5:
            monday = monday + timedelta(days=7)
        return [monday + timedelta(days=7 * w + i) for w in range(3) for i in range(5)]

    def fetch_lessons(self) -> List[dict]:
        session = requests.Session()
        session.headers.update(
            {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AulaSeek/1.0",
                "Content-Type": "application/x-www-form-urlencoded",
            }
        )
        results: List[dict] = []
        dates = self._week_dates()

        for sede_code, building_hint, dept_label in MSA_SEDI:
            for d in dates:
                date_param = d.strftime("%d-%m-%Y")
                iso_date = d.strftime("%Y-%m-%d")
                try:
                    resp = session.post(
                        ENDPOINT,
                        data={
                            "view": "rooms",
                            "include": "rooms",
                            "sede": sede_code,
                            "date": date_param,
                            "_lang": "it",
                            "all_events": "1",
                        },
                        verify=False,
                        timeout=18,
                    )
                    if resp.status_code != 200 or not resp.text.strip():
                        continue
                    payload = resp.json()
                except Exception:
                    continue

                events = payload.get("events") or []
                for ev in events:
                    if str(ev.get("Annullato", "0")) == "1":
                        continue
                    raw_room = ev.get("NomeAula") or ""
                    room_id = self.normalizer.resolve(raw_room, building_hint=building_hint)
                    if not room_id:
                        continue

                    start_raw = (ev.get("from") or "")[:5]
                    end_raw = (ev.get("to") or "")[:5]
                    if not start_raw or not end_raw:
                        continue

                    course, teacher = _split_course_teacher(
                        ev.get("name") or ev.get("nome") or "Lezione",
                        ev.get("docenti") or [],
                    )

                    percorsi = ev.get("percorsi_didattici") or []
                    degree = ""
                    if isinstance(percorsi, list) and percorsi:
                        first_p = percorsi[0]
                        if isinstance(first_p, dict):
                            degree = first_p.get("nome", "") or first_p.get("codice", "")
                        elif isinstance(first_p, str):
                            degree = first_p

                    results.append(
                        {
                            "room_id": room_id,
                            "date": iso_date,
                            "day_of_week": d.weekday(),
                            "valid_from": iso_date,
                            "valid_to": iso_date,
                            "start_time": start_raw,
                            "end_time": end_raw,
                            "course_name": course,
                            "degree_program": degree,
                            "teacher": teacher,
                            "department": dept_label,
                            "lesson_type": ev.get("tipo") or ev.get("type") or "Lezione",
                        }
                    )

        return results
