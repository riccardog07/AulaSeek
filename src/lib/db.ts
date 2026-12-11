import path from "node:path";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type {
  BuildingPolygon,
  BuildingSummary,
  DayPeakSummary,
  LessonItem,
  OccupancyResponse,
  OccupancySlot,
  RoomScheduleResponse,
  RoomStatus,
  ScheduleResponse,
  SlotBuildingBreakdown,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "aulaseek.db");
const BUILDINGS_PATH = path.join(DATA_DIR, "msa_buildings.json");
const ALIASES_PATH = path.join(DATA_DIR, "room_aliases.json");

let cachedBuildings: BuildingPolygon[] | null = null;

export function getBuildingsConfig(): BuildingPolygon[] {
  if (process.env.NODE_ENV !== "production" || !cachedBuildings) {
    cachedBuildings = JSON.parse(fs.readFileSync(BUILDINGS_PATH, "utf-8"));
  }
  return cachedBuildings!;
}

export function openDb(): DatabaseSync {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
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
      date TEXT,                 -- YYYY-MM-DD for dated events (EasyAcademy)
      day_of_week INTEGER,       -- 0=Mon..6=Sun for recurring weekly schedules (PDFs)
      valid_from TEXT,           -- YYYY-MM-DD optional
      valid_to TEXT,             -- YYYY-MM-DD optional
      start_time TEXT NOT NULL,  -- HH:MM
      end_time TEXT NOT NULL,    -- HH:MM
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
  `);

  // Seed canonical rooms if empty
  const countRow = db.prepare("SELECT COUNT(*) as c FROM rooms").get() as { c: number };
  if (countRow.c === 0 && fs.existsSync(ALIASES_PATH)) {
    const aliasData = JSON.parse(fs.readFileSync(ALIASES_PATH, "utf-8")) as {
      canonicalRooms: Record<
        string,
        { name?: string; buildingId: string; floor: string; capacity?: number; roomType?: string }
      >;
    };
    const ins = db.prepare(
      "INSERT OR IGNORE INTO rooms (id, name, building_id, floor, capacity, room_type) VALUES (?, ?, ?, ?, ?, ?)"
    );
    for (const [id, meta] of Object.entries(aliasData.canonicalRooms)) {
      ins.run(id, meta.name ?? id, meta.buildingId, meta.floor, meta.capacity ?? 0, meta.roomType ?? "Aula");
    }
  }
  return db;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getDayOfWeekMon0(dateStr: string): number {
  // dateStr = YYYY-MM-DD
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;       // 0=Mon..6=Sun
}

export function getScheduleAt(dateStr: string, timeStr: string): ScheduleResponse {
  const db = openDb();
  try {
    const buildingsCfg = getBuildingsConfig();
    const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
    const dow = getDayOfWeekMon0(dateStr);
    const nowMin = toMinutes(timeStr);

    const roomRows = db
      .prepare("SELECT id, name, building_id, floor, capacity, room_type FROM rooms ORDER BY building_id, name")
      .all() as {
      id: string;
      name: string;
      building_id: string;
      floor: string;
      capacity: number;
      room_type: string;
    }[];

    // Fetch lessons matching either the exact date OR recurring day_of_week within valid range
    const lessonRows = db
      .prepare(
        `SELECT id, room_id, date, day_of_week, start_time, end_time,
                course_name, degree_program, teacher, department, lesson_type
         FROM lessons
         WHERE date = ?
            OR (
              date IS NULL
              AND day_of_week = ?
              AND (valid_from IS NULL OR valid_from = '' OR valid_from <= ?)
              AND (valid_to IS NULL OR valid_to = '' OR valid_to >= ?)
            )
         ORDER BY start_time ASC, end_time ASC`
      )
      .all(dateStr, dow, dateStr, dateStr) as {
      id: number;
      room_id: string;
      date: string | null;
      day_of_week: number | null;
      start_time: string;
      end_time: string;
      course_name: string;
      degree_program: string;
      teacher: string;
      department: string;
      lesson_type: string;
    }[];

    const lessonsByRoom = new Map<string, LessonItem[]>();
    const seenKeys = new Set<string>();

    for (const row of lessonRows) {
      // Deduplicate identical slot/course across overlapping sources
      const dedupKey = `${row.room_id}|${row.start_time}|${row.end_time}|${row.course_name.toLowerCase().trim()}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const roomMeta = roomRows.find((r) => r.id === row.room_id);
      const b = roomMeta ? buildingMap.get(roomMeta.building_id) : undefined;
      const item: LessonItem = {
        id: row.id,
        roomId: row.room_id,
        roomName: roomMeta?.name ?? row.room_id,
        buildingId: roomMeta?.building_id ?? "other",
        buildingName: b?.shortName ?? "MSA",
        date: dateStr,
        dayOfWeek: dow,
        startTime: row.start_time,
        endTime: row.end_time,
        courseName: row.course_name,
        degreeProgram: row.degree_program || "",
        teacher: row.teacher || "",
        department: row.department || "",
        lessonType: row.lesson_type || "Lezione",
      };
      const arr = lessonsByRoom.get(row.room_id) ?? [];
      arr.push(item);
      lessonsByRoom.set(row.room_id, arr);
    }

    const rooms: RoomStatus[] = roomRows.map((r) => {
      const b = buildingMap.get(r.building_id);
      const todayLessons = lessonsByRoom.get(r.id) ?? [];

      let currentLesson: LessonItem | null = null;
      let nextLesson: LessonItem | null = null;

      for (const l of todayLessons) {
        const s = toMinutes(l.startTime);
        const e = toMinutes(l.endTime);
        if (nowMin >= s && nowMin < e) {
          currentLesson = l;
        } else if (s > nowMin && !nextLesson) {
          nextLesson = l;
        }
      }

      const status = currentLesson ? "occupied" : "free";
      const freeUntil = !currentLesson && nextLesson ? nextLesson.startTime : null;
      const freeMinutes =
        !currentLesson && nextLesson ? Math.max(0, toMinutes(nextLesson.startTime) - nowMin) : null;

      return {
        id: r.id,
        name: r.name,
        buildingId: r.building_id,
        buildingCode: b?.code ?? r.building_id,
        buildingName: b?.shortName ?? r.building_id,
        floor: r.floor,
        capacity: r.capacity,
        roomType: r.room_type,
        status,
        currentLesson,
        nextLesson,
        freeUntil,
        freeMinutes,
        todayLessons,
      };
    });

    const buildings: BuildingSummary[] = buildingsCfg.map((b) => {
      const bRooms = rooms.filter((r) => r.buildingId === b.id);
      const occupiedRooms = bRooms.filter((r) => r.status === "occupied").length;
      const totalSpaces = b.floors.reduce(
        (sum, fl) => sum + (fl.totalSpaces ?? fl.rooms.length + (fl.spaces?.length ?? 0)),
        0
      );
      const totalPhotos = b.floors.reduce(
        (sum, fl) => sum + (fl.viewpoints?.length ?? 0),
        0
      );
      return {
        id: b.id,
        code: b.code,
        name: b.name,
        shortName: b.shortName,
        departments: b.departments,
        description: b.description,
        color: b.color,
        center: b.center,
        polygon: b.polygon,
        totalRooms: bRooms.length,
        freeRooms: bRooms.length - occupiedRooms,
        occupiedRooms,
        totalSpaces,
        totalPhotos,
      };
    });

    const totalLessonsToday = Array.from(lessonsByRoom.values()).reduce((sum, arr) => sum + arr.length, 0);

    return {
      date: dateStr,
      time: timeStr,
      buildings,
      rooms,
      totalLessonsToday,
    };
  } finally {
    db.close();
  }
}

export function getRoomLessonsForDate(roomId: string, dateStr: string): RoomScheduleResponse {
  const db = openDb();
  try {
    const buildingsCfg = getBuildingsConfig();
    const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
    const dow = getDayOfWeekMon0(dateStr);

    const roomMeta = db
      .prepare("SELECT id, name, building_id, floor, capacity, room_type FROM rooms WHERE id = ?")
      .get(roomId) as
      | {
          id: string;
          name: string;
          building_id: string;
          floor: string;
          capacity: number;
          room_type: string;
        }
      | undefined;

    const lessonRows = db
      .prepare(
        `SELECT id, room_id, date, day_of_week, start_time, end_time,
                course_name, degree_program, teacher, department, lesson_type
         FROM lessons
         WHERE room_id = ?
           AND (
             date = ?
             OR (
               date IS NULL
               AND day_of_week = ?
               AND (valid_from IS NULL OR valid_from = '' OR valid_from <= ?)
               AND (valid_to IS NULL OR valid_to = '' OR valid_to >= ?)
             )
           )
         ORDER BY start_time ASC, end_time ASC`
      )
      .all(roomId, dateStr, dow, dateStr, dateStr) as {
      id: number;
      room_id: string;
      date: string | null;
      day_of_week: number | null;
      start_time: string;
      end_time: string;
      course_name: string;
      degree_program: string;
      teacher: string;
      department: string;
      lesson_type: string;
    }[];

    const seenKeys = new Set<string>();
    const lessons: LessonItem[] = [];
    const b = roomMeta ? buildingMap.get(roomMeta.building_id) : undefined;

    for (const row of lessonRows) {
      const dedupKey = `${row.room_id}|${row.start_time}|${row.end_time}|${row.course_name.toLowerCase().trim()}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      lessons.push({
        id: row.id,
        roomId: row.room_id,
        roomName: roomMeta?.name ?? row.room_id,
        buildingId: roomMeta?.building_id ?? "other",
        buildingName: b?.shortName ?? "MSA",
        date: dateStr,
        dayOfWeek: dow,
        startTime: row.start_time,
        endTime: row.end_time,
        courseName: row.course_name,
        degreeProgram: row.degree_program || "",
        teacher: row.teacher || "",
        department: row.department || "",
        lessonType: row.lesson_type || "Lezione",
      });
    }

    return {
      roomId,
      date: dateStr,
      lessons,
    };
  } finally {
    db.close();
  }
}

function formatMinutesHHMM(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addDaysUTC(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

const IT_DAY_SHORT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

export function getOccupancyStats(dateStr: string, buildingId = "all"): OccupancyResponse {
  const db = openDb();
  try {
    const buildingsCfg = getBuildingsConfig();
    const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));

    const allRoomRows = db
      .prepare("SELECT id, name, building_id, capacity FROM rooms")
      .all() as { id: string; name: string; building_id: string; capacity: number }[];

    const scopedRooms =
      buildingId && buildingId !== "all"
        ? allRoomRows.filter((r) => r.building_id === buildingId)
        : allRoomRows;

    const roomById = new Map(scopedRooms.map((r) => [r.id, r]));
    const totalSeats = scopedRooms.reduce((sum, r) => sum + (r.capacity || 0), 0);
    const totalRooms = scopedRooms.length;

    // Precompute totals per building (within scope)
    const buildingTotals = new Map<string, { totalSeats: number; totalRooms: number }>();
    for (const r of scopedRooms) {
      const prev = buildingTotals.get(r.building_id) ?? { totalSeats: 0, totalRooms: 0 };
      prev.totalSeats += r.capacity || 0;
      prev.totalRooms += 1;
      buildingTotals.set(r.building_id, prev);
    }

    // 30-minute slots from 08:00 (480) to 19:30 (1170) inclusive -> 24 slots
    const slotStarts: number[] = [];
    for (let m = 8 * 60; m <= 19 * 60 + 30; m += 30) {
      slotStarts.push(m);
    }

    const lessonStmt = db.prepare(
      `SELECT room_id, start_time, end_time, course_name
       FROM lessons
       WHERE date = ?
          OR (
            date IS NULL
            AND day_of_week = ?
            AND (valid_from IS NULL OR valid_from = '' OR valid_from <= ?)
            AND (valid_to IS NULL OR valid_to = '' OR valid_to >= ?)
          )`
    );

    const computeDaySlots = (targetDate: string) => {
      const dow = getDayOfWeekMon0(targetDate);
      const rows = lessonStmt.all(targetDate, dow, targetDate, targetDate) as {
        room_id: string;
        start_time: string;
        end_time: string;
        course_name: string;
      }[];

      const dedup = new Set<string>();
      const intervals: { roomId: string; buildingId: string; capacity: number; start: number; end: number }[] = [];

      for (const row of rows) {
        const room = roomById.get(row.room_id);
        if (!room) continue;
        const key = `${row.room_id}|${row.start_time}|${row.end_time}|${row.course_name.toLowerCase().trim()}`;
        if (dedup.has(key)) continue;
        dedup.add(key);
        intervals.push({
          roomId: room.id,
          buildingId: room.building_id,
          capacity: room.capacity || 0,
          start: toMinutes(row.start_time),
          end: toMinutes(row.end_time),
        });
      }

      const slots: OccupancySlot[] = slotStarts.map((slotStart) => {
        const occupiedRoomIds = new Set<string>();
        const bldgOcc = new Map<string, { seats: number; rooms: number }>();
        let occupiedSeats = 0;

        for (const iv of intervals) {
          // Active during this 30-min slot (start <= slotStart && end > slotStart)
          if (iv.start <= slotStart && iv.end > slotStart) {
            if (!occupiedRoomIds.has(iv.roomId)) {
              occupiedRoomIds.add(iv.roomId);
              occupiedSeats += iv.capacity;
              const prev = bldgOcc.get(iv.buildingId) ?? { seats: 0, rooms: 0 };
              prev.seats += iv.capacity;
              prev.rooms += 1;
              bldgOcc.set(iv.buildingId, prev);
            }
          }
        }

        const buildings: SlotBuildingBreakdown[] = [];
        for (const [bId, totals] of buildingTotals.entries()) {
          if (totals.totalRooms === 0) continue;
          const bCfg = buildingMap.get(bId);
          const occ = bldgOcc.get(bId) ?? { seats: 0, rooms: 0 };
          buildings.push({
            buildingId: bId,
            code: bCfg?.code ?? bId,
            shortName: bCfg?.shortName ?? bId,
            color: bCfg?.color ?? "#6366f1",
            occupiedSeats: occ.seats,
            totalSeats: totals.totalSeats,
            occupiedRooms: occ.rooms,
            totalRooms: totals.totalRooms,
          });
        }
        buildings.sort((a, b) => b.occupiedSeats - a.occupiedSeats);

        const occupancyPct =
          totalSeats > 0 ? Math.round((occupiedSeats / totalSeats) * 1000) / 10 : 0;

        return {
          time: formatMinutesHHMM(slotStart),
          endTime: formatMinutesHHMM(slotStart + 30),
          occupiedSeats,
          totalSeats,
          occupancyPct,
          occupiedRooms: occupiedRoomIds.size,
          totalRooms,
          buildings,
        };
      });

      let peakSlot: OccupancySlot | null = null;
      for (const s of slots) {
        if (!peakSlot || s.occupiedSeats > peakSlot.occupiedSeats) {
          peakSlot = s;
        }
      }

      return { slots, peakSlot, totalLessons: intervals.length };
    };

    const { slots, peakSlot } = computeDaySlots(dateStr);

    // Weekly peaks (Monday..Saturday of the week containing dateStr)
    const dowSelected = getDayOfWeekMon0(dateStr);
    const mondayStr = addDaysUTC(dateStr, -dowSelected);
    const weekPeaks: DayPeakSummary[] = [];
    for (let i = 0; i < 6; i++) {
      const dStr = addDaysUTC(mondayStr, i);
      const dayRes = dStr === dateStr ? { peakSlot, totalLessons: -1 } : computeDaySlots(dStr);
      const pk = dayRes.peakSlot;
      const dayNum = String(Number(dStr.split("-")[2]));
      const totalLessonsForDay =
        dayRes.totalLessons >= 0
          ? dayRes.totalLessons
          : computeDaySlots(dStr).totalLessons;
      weekPeaks.push({
        date: dStr,
        dayLabel: IT_DAY_SHORT[i],
        dayNumber: dayNum,
        peakTime: pk && pk.occupiedSeats > 0 ? pk.time : "—",
        peakSeats: pk?.occupiedSeats ?? 0,
        peakPct: pk?.occupancyPct ?? 0,
        peakRooms: pk?.occupiedRooms ?? 0,
        totalLessons: totalLessonsForDay,
      });
    }

    return {
      date: dateStr,
      buildingId: buildingId || "all",
      totalSeats,
      totalRooms,
      peakSlot,
      slots,
      weekPeaks,
    };
  } finally {
    db.close();
  }
}
