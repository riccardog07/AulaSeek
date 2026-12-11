import json
import os
import re
from typing import Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALIASES_PATH = os.path.join(ROOT_DIR, "data", "room_aliases.json")


def _clean_key(s: str) -> str:
    s = s.strip().lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"^aula\s+", "", s)
    s = re.sub(r"[\s_\-]+", "", s)
    return s


class RoomNormalizer:
    def __init__(self) -> None:
        with open(ALIASES_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        self.canonical_rooms: dict = data.get("canonicalRooms", {})
        self.exact_map: dict[str, str] = {}
        self.clean_map: dict[str, str] = {}
        self.by_building: dict[tuple[str, str], str] = {}

        for room_id, meta in self.canonical_rooms.items():
            b_id = meta.get("buildingId", "")
            aliases = list(meta.get("aliases", [])) + [room_id, meta.get("name", room_id)]
            for alias in aliases:
                if not alias:
                    continue
                low = alias.strip().lower()
                ck = _clean_key(alias)
                self.exact_map[low] = room_id
                if b_id:
                    self.by_building[(b_id, low)] = room_id
                    self.by_building[(b_id, ck)] = room_id
                # Only put non-ambiguous short keys into global clean_map
                if len(ck) >= 2 and ck not in self.clean_map:
                    self.clean_map[ck] = room_id

    def resolve(self, raw_name: str, building_hint: Optional[str] = None) -> Optional[str]:
        if not raw_name:
            return None
        low = raw_name.strip().lower()
        ck = _clean_key(raw_name)

        if building_hint:
            if (building_hint, low) in self.by_building:
                return self.by_building[(building_hint, low)]
            if (building_hint, ck) in self.by_building:
                return self.by_building[(building_hint, ck)]

        if low in self.exact_map:
            return self.exact_map[low]
        if ck in self.clean_map:
            return self.clean_map[ck]

        # Handle zero-padded codes like T05 -> T5, C06 -> C6, A01 -> A1
        m = re.match(r"^([a-z]+)0+(\d+)$", ck)
        if m:
            alt = f"{m.group(1)}{m.group(2)}"
            if building_hint and (building_hint, alt) in self.by_building:
                return self.by_building[(building_hint, alt)]
            if alt in self.clean_map:
                return self.clean_map[alt]

        return None
