import type {
  BuildingPolygon,
  BuildingSummary,
  LessonItem,
  RoomStatus,
  ScheduleResponse,
} from "./types";
import { isHolidayCourseName, isUniversityHoliday } from "./holidays";

export interface SnapshotRoom {
  id: string;
  name: string;
  buildingId: string;
  floor: string;
  capacity: number;
  roomType?: string;
}

export interface SnapshotLesson {
  id: number;
  roomId: string;
  date?: string | null;
  dayOfWeek?: number | null;
  validFrom?: string;
  validTo?: string;
  startTime: string;
  endTime: string;
  courseName: string;
  degreeProgram?: string;
  teacher?: string;
  department?: string;
  lessonType?: string;
}

export interface StaticSnapshot {
  rooms: SnapshotRoom[];
  lessons: SnapshotLesson[];
}

export interface UpcomingLessonMatch {
  courseName: string;
  teacher: string;
  degreeProgram: string;
  department: string;
  roomId: string;
  roomName: string;
  buildingId: string;
  buildingCode: string;
  buildingName: string;
  floor: string;
  nextDate: string;
  nextDayLabel: string;
  startTime: string;
  endTime: string;
  isOngoing: boolean;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getDayOfWeekMon0(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return (dt.getUTCDay() + 6) % 7;
}

function addDaysUTC(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

interface IndexedLesson {
  raw: SnapshotLesson;
  startMin: number;
  endMin: number;
  haystack: string;
  isHolidayCourse: boolean;
  groupKey: string;
  dedupKey: string;
}

interface IndexedSnapshot {
  roomMap: Map<string, SnapshotRoom>;
  lessons: IndexedLesson[];
  lessonsByDate: Map<string, IndexedLesson[]>;
  recurringByDow: IndexedLesson[][];
}

const indexedSnapshotCache = new WeakMap<StaticSnapshot, IndexedSnapshot>();

function getIndexedSnapshot(snapshot: StaticSnapshot): IndexedSnapshot {
  const cached = indexedSnapshotCache.get(snapshot);
  if (cached) return cached;

  const roomMap = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const lessonsByDate = new Map<string, IndexedLesson[]>();
  const recurringByDow: IndexedLesson[][] = [[], [], [], [], [], [], []];
  const lessons: IndexedLesson[] = [];

  for (const raw of snapshot.lessons) {
    const courseLower = raw.courseName.toLowerCase().trim();
    const item: IndexedLesson = {
      raw,
      startMin: toMinutes(raw.startTime),
      endMin: toMinutes(raw.endTime),
      haystack: `${raw.courseName} ${raw.teacher || ""} ${raw.degreeProgram || ""} ${raw.department || ""}`.toLowerCase(),
      isHolidayCourse: isHolidayCourseName(raw.courseName),
      groupKey: `${courseLower}|${raw.roomId}`,
      dedupKey: `${raw.roomId}|${raw.startTime}|${raw.endTime}|${courseLower}`,
    };
    lessons.push(item);

    if (item.isHolidayCourse) continue;
    if (raw.date) {
      const arr = lessonsByDate.get(raw.date);
      if (arr) arr.push(item);
      else lessonsByDate.set(raw.date, [item]);
    } else if (raw.dayOfWeek !== null && raw.dayOfWeek !== undefined && raw.dayOfWeek >= 0 && raw.dayOfWeek <= 6) {
      recurringByDow[raw.dayOfWeek].push(item);
    }
  }

  const indexed: IndexedSnapshot = { roomMap, lessons, lessonsByDate, recurringByDow };
  indexedSnapshotCache.set(snapshot, indexed);
  return indexed;
}

function matchesIndexedRecurring(l: SnapshotLesson, dateStr: string): boolean {
  if (l.validFrom && l.validFrom > dateStr) return false;
  if (l.validTo && l.validTo < dateStr) return false;
  return true;
}

function getCandidateLessonsForDate(indexed: IndexedSnapshot, dateStr: string, dow: number): IndexedLesson[] {
  if (isUniversityHoliday(dateStr)) return [];
  const dated = indexed.lessonsByDate.get(dateStr) ?? [];
  const recurring = indexed.recurringByDow[dow] ?? [];
  if (dated.length === 0) return recurring;
  if (recurring.length === 0) return dated;
  return [...dated, ...recurring];
}

function toLessonItem(
  row: SnapshotLesson,
  roomMeta: SnapshotRoom | undefined,
  building: BuildingPolygon | undefined,
  dateStr: string,
  dow: number
): LessonItem {
  return {
    id: row.id,
    roomId: row.roomId,
    roomName: roomMeta?.name ?? row.roomId,
    buildingId: roomMeta?.buildingId ?? "other",
    buildingName: building?.shortName ?? "MSA",
    date: dateStr,
    dayOfWeek: dow,
    startTime: row.startTime,
    endTime: row.endTime,
    courseName: row.courseName,
    degreeProgram: row.degreeProgram || "",
    teacher: row.teacher || "",
    department: row.department || "",
    lessonType: row.lessonType || "Lezione",
  };
}

export function computeScheduleAt(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  dateStr: string,
  timeStr: string
): ScheduleResponse {
  const indexed = getIndexedSnapshot(snapshot);
  const { roomMap } = indexed;
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const dow = getDayOfWeekMon0(dateStr);
  const nowMin = toMinutes(timeStr);

  const lessonsByRoom = new Map<string, LessonItem[]>();
  const seenKeys = new Set<string>();
  let totalLessonsToday = 0;

  for (const item of getCandidateLessonsForDate(indexed, dateStr, dow)) {
    const row = item.raw;
    if (!row.date && !matchesIndexedRecurring(row, dateStr)) continue;
    if (seenKeys.has(item.dedupKey)) continue;
    seenKeys.add(item.dedupKey);

    const roomMeta = roomMap.get(row.roomId);
    const b = roomMeta ? buildingMap.get(roomMeta.buildingId) : undefined;
    const lesson = toLessonItem(row, roomMeta, b, dateStr, dow);
    const arr = lessonsByRoom.get(row.roomId);
    if (arr) arr.push(lesson);
    else lessonsByRoom.set(row.roomId, [lesson]);
    totalLessonsToday++;
  }

  // Single-pass room computation + per-building occupancy totals (O(R))
  const buildingCounts = new Map<string, { total: number; occupied: number }>();

  const rooms: RoomStatus[] = snapshot.rooms.map((r) => {
    const b = buildingMap.get(r.buildingId);
    const todayLessons = (lessonsByRoom.get(r.id) ?? []).sort((a, b) =>
      a.startTime.localeCompare(b.startTime)
    );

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
    const counts = buildingCounts.get(r.buildingId) ?? { total: 0, occupied: 0 };
    counts.total += 1;
    if (status === "occupied") counts.occupied += 1;
    buildingCounts.set(r.buildingId, counts);

    const freeUntil = !currentLesson && nextLesson ? nextLesson.startTime : null;
    const freeMinutes =
      !currentLesson && nextLesson ? Math.max(0, toMinutes(nextLesson.startTime) - nowMin) : null;

    return {
      id: r.id,
      name: r.name,
      buildingId: r.buildingId,
      buildingCode: b?.code ?? r.buildingId,
      buildingName: b?.shortName ?? r.buildingId,
      floor: r.floor,
      capacity: r.capacity,
      roomType: r.roomType || "Aula",
      status,
      currentLesson,
      nextLesson,
      freeUntil,
      freeMinutes,
      todayLessons,
    };
  });

  const buildings: BuildingSummary[] = buildingsCfg.map((b) => {
    const counts = buildingCounts.get(b.id) ?? { total: 0, occupied: 0 };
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
      color: b.color,
      totalRooms: counts.total,
      freeRooms: counts.total - counts.occupied,
      occupiedRooms: counts.occupied,
      totalSpaces,
      totalPhotos,
    };
  });

  return {
    date: dateStr,
    time: timeStr,
    buildings,
    rooms,
    totalLessonsToday,
  };
}

export function computeRoomLessonsForDate(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  roomId: string,
  dateStr: string
): LessonItem[] {
  const indexed = getIndexedSnapshot(snapshot);
  const roomMeta = indexed.roomMap.get(roomId);
  const b = roomMeta ? buildingsCfg.find((x) => x.id === roomMeta.buildingId) : undefined;
  const dow = getDayOfWeekMon0(dateStr);

  const seenKeys = new Set<string>();
  const lessons: LessonItem[] = [];

  for (const item of getCandidateLessonsForDate(indexed, dateStr, dow)) {
    const row = item.raw;
    if (row.roomId !== roomId) continue;
    if (!row.date && !matchesIndexedRecurring(row, dateStr)) continue;
    if (seenKeys.has(item.dedupKey)) continue;
    seenKeys.add(item.dedupKey);
    lessons.push(toLessonItem(row, roomMeta, b, dateStr, dow));
  }

  return lessons.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

const IT_DAY_FULL = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
const IT_MONTH_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function formatUpcomingDayLabel(targetDate: string, fromDate: string): string {
  if (targetDate === fromDate) return "oggi";
  if (targetDate === addDaysUTC(fromDate, 1)) return "domani";
  const dow = getDayOfWeekMon0(targetDate);
  const [, mm, dd] = targetDate.split("-").map(Number);
  return `${IT_DAY_FULL[dow]} ${dd} ${IT_MONTH_SHORT[(mm || 1) - 1]}`;
}

export function searchUpcomingLessons(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  query: string,
  fromDate: string,
  fromTime: string,
  buildingFilter?: string
): UpcomingLessonMatch[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const indexed = getIndexedSnapshot(snapshot);
  const { roomMap } = indexed;
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const nowMin = toMinutes(fromTime);

  const matchingLessons: IndexedLesson[] = [];
  const targetKeys = new Set<string>();
  for (const item of indexed.lessons) {
    if (item.isHolidayCourse) continue;
    const room = roomMap.get(item.raw.roomId);
    if (!room) continue;
    if (buildingFilter && buildingFilter !== "all" && room.buildingId !== buildingFilter) {
      continue;
    }
    let allMatch = true;
    for (let i = 0; i < tokens.length; i++) {
      if (!item.haystack.includes(tokens[i])) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;
    matchingLessons.push(item);
    targetKeys.add(item.groupKey);
  }

  if (matchingLessons.length === 0) return [];
  const targetKeyCount = targetKeys.size;

  const bestByKey = new Map<string, UpcomingLessonMatch>();
  const completedKeys = new Set<string>();

  for (let offset = 0; offset <= 45; offset++) {
    const dStr = addDaysUTC(fromDate, offset);
    if (isUniversityHoliday(dStr)) continue;
    const dow = getDayOfWeekMon0(dStr);
    const foundToday = new Set<string>();

    for (const item of matchingLessons) {
      if (completedKeys.has(item.groupKey)) continue;
      const l = item.raw;
      if (l.date) {
        if (l.date !== dStr) continue;
      } else {
        if (l.dayOfWeek !== dow) continue;
        if (!matchesIndexedRecurring(l, dStr)) continue;
      }

      const sMin = item.startMin;
      const eMin = item.endMin;
      let isOngoing = false;

      if (offset === 0) {
        if (eMin <= nowMin) continue;
        if (sMin <= nowMin && eMin > nowMin) {
          isOngoing = true;
        }
      }

      const existing = bestByKey.get(item.groupKey);
      if (existing) {
        if (dStr > existing.nextDate) continue;
        if (dStr === existing.nextDate && sMin >= toMinutes(existing.startTime)) continue;
      }

      const room = roomMap.get(l.roomId)!;
      const bCfg = buildingMap.get(room.buildingId);

      bestByKey.set(item.groupKey, {
        courseName: l.courseName,
        teacher: l.teacher || "",
        degreeProgram: l.degreeProgram || "",
        department: l.department || "",
        roomId: room.id,
        roomName: room.name,
        buildingId: room.buildingId,
        buildingCode: bCfg?.code ?? room.buildingId,
        buildingName: bCfg?.shortName ?? room.buildingId,
        floor: room.floor,
        nextDate: dStr,
        nextDayLabel: formatUpcomingDayLabel(dStr, fromDate),
        startTime: l.startTime,
        endTime: l.endTime,
        isOngoing,
      });
      foundToday.add(item.groupKey);
    }

    for (const key of foundToday) completedKeys.add(key);
    if (completedKeys.size === targetKeyCount) break;
  }

  return Array.from(bestByKey.values()).sort((a, b) => {
    if (a.isOngoing !== b.isOngoing) return a.isOngoing ? -1 : 1;
    if (a.nextDate !== b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    return a.startTime.localeCompare(b.startTime);
  });
}
