import json
import os
import sqlite3

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(ROOT_DIR, "data", "aulaseek.db")
OUT_PATH = os.path.join(ROOT_DIR, "public", "data", "aulaseek_snapshot.json")


def export_snapshot() -> str:
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        rooms = [
            {
                "id": r["id"],
                "name": r["name"],
                "buildingId": r["building_id"],
                "floor": r["floor"],
                "capacity": r["capacity"] or 0,
                "roomType": r["room_type"] or "Aula",
            }
            for r in conn.execute(
                "SELECT id, name, building_id, floor, capacity, room_type FROM rooms ORDER BY building_id, name"
            ).fetchall()
        ]

        lessons = [
            {
                "id": r["id"],
                "roomId": r["room_id"],
                "date": r["date"],
                "dayOfWeek": r["day_of_week"],
                "validFrom": r["valid_from"] or "",
                "validTo": r["valid_to"] or "",
                "startTime": r["start_time"],
                "endTime": r["end_time"],
                "courseName": r["course_name"],
                "degreeProgram": r["degree_program"] or "",
                "teacher": r["teacher"] or "",
                "department": r["department"] or "",
                "lessonType": r["lesson_type"] or "Lezione",
            }
            for r in conn.execute(
                """SELECT id, room_id, date, day_of_week, valid_from, valid_to,
                          start_time, end_time, course_name, degree_program,
                          teacher, department, lesson_type
                   FROM lessons
                   ORDER BY start_time ASC, end_time ASC"""
            ).fetchall()
        ]

        payload = {"rooms": rooms, "lessons": lessons}
        with open(OUT_PATH, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

        size_kb = os.path.getsize(OUT_PATH) / 1024.0
        print(f"Exported {len(rooms)} rooms & {len(lessons)} lessons -> {OUT_PATH} ({size_kb:.1f} KB)")
        return OUT_PATH
    finally:
        conn.close()


if __name__ == "__main__":
    export_snapshot()
