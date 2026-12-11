import json
import os
import sqlite3
from datetime import datetime, timezone
from typing import Iterable

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "aulaseek.db")
ALIASES_PATH = os.path.join(DATA_DIR, "room_aliases.json")


def init_db() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          building_id TEXT NOT NULL,
          floor TEXT NOT NULL,
          capacity INTEGER DEFAULT 0,
          room_type TEXT DEFAULT 'Aula'
        );

        CREATE TABLE IF NOT EXISTS lessons (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          room_id TEXT NOT NULL,
          date TEXT,
          day_of_week INTEGER,
          valid_from TEXT,
          valid_to TEXT,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          course_name TEXT NOT NULL,
          degree_program TEXT DEFAULT '',
          teacher TEXT DEFAULT '',
          department TEXT DEFAULT '',
          lesson_type TEXT DEFAULT 'Lezione',
          source TEXT NOT NULL,
          UNIQUE(room_id, date, day_of_week, start_time, end_time, course_name, source)
        );

        CREATE INDEX IF NOT EXISTS idx_lessons_date ON lessons(date);
        CREATE INDEX IF NOT EXISTS idx_lessons_dow ON lessons(day_of_week);
        CREATE INDEX IF NOT EXISTS idx_lessons_room ON lessons(room_id);

        CREATE TABLE IF NOT EXISTS sync_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source TEXT NOT NULL,
          ran_at TEXT NOT NULL,
          status TEXT NOT NULL,
          records_count INTEGER DEFAULT 0,
          details TEXT DEFAULT ''
        );
        """
    )

    with open(ALIASES_PATH, "r", encoding="utf-8") as f:
        alias_data = json.load(f)
    for room_id, meta in alias_data.get("canonicalRooms", {}).items():
        conn.execute(
            """
            INSERT OR REPLACE INTO rooms (id, name, building_id, floor, capacity, room_type)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                room_id,
                meta.get("name", room_id),
                meta["buildingId"],
                meta["floor"],
                meta.get("capacity", 0),
                meta.get("roomType", "Aula"),
            ),
        )
    conn.commit()
    return conn


def replace_source_lessons(conn: sqlite3.Connection, source: str, records: Iterable[dict]) -> int:
    rows = list(records)
    now_iso = datetime.now(timezone.utc).isoformat()
    if not rows:
        # Keep previously cached data intact if a source temporarily yields 0 records
        conn.execute(
            "INSERT INTO sync_runs (source, ran_at, status, records_count, details) VALUES (?, ?, ?, ?, ?)",
            (source, now_iso, "empty_kept_cache", 0, "No records returned; kept previous cache"),
        )
        conn.commit()
        return 0

    with conn:
        conn.execute("DELETE FROM lessons WHERE source = ?", (source,))
        inserted = 0
        for r in rows:
            try:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO lessons (
                      room_id, date, day_of_week, valid_from, valid_to,
                      start_time, end_time, course_name, degree_program,
                      teacher, department, lesson_type, source
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        r["room_id"],
                        r.get("date"),
                        r.get("day_of_week"),
                        r.get("valid_from", ""),
                        r.get("valid_to", ""),
                        r["start_time"],
                        r["end_time"],
                        r["course_name"],
                        r.get("degree_program", ""),
                        r.get("teacher", ""),
                        r.get("department", ""),
                        r.get("lesson_type", "Lezione"),
                        source,
                    ),
                )
                inserted += 1
            except sqlite3.Error:
                continue

        conn.execute(
            "INSERT INTO sync_runs (source, ran_at, status, records_count, details) VALUES (?, ?, ?, ?, ?)",
            (source, now_iso, "ok", inserted, f"Synced {inserted} records"),
        )
    return inserted
