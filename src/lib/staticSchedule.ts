import type {
  BuildingPolygon,
  BuildingSummary,
  DayPeakSummary,
  LessonItem,
  OccupancyResponse,
  OccupancySlot,
  RoomStatus,
  ScheduleResponse,
  SlotBuildingBreakdown,
} from "./types";

export interface SnapshotRoom {
  id: string;
  name: string;
  buildingId: string;
  floor: string;
  capacity: number;
  roomType: string;
}

export interface SnapshotLesson {
  id: number;
  roomId: string;
  date: string | null;
  dayOfWeek: number | null;
  validFrom: string;
  validTo: string;
  startTime: string;
  endTime: string;
  courseName: string;
  degreeProgram: string;
  teacher: string;
  department: string;
  lessonType: string;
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

function matchesDate(l: SnapshotLesson, dateStr: string, dow: number): boolean {
  if (l.date) {
    return l.date === dateStr;
  }
  if (l.dayOfWeek !== dow) return false;
  if (l.validFrom && l.validFrom > dateStr) return false;
  if (l.validTo && l.validTo < dateStr) return false;
  return true;
}

export function computeScheduleAt(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  dateStr: string,
  timeStr: string
): ScheduleResponse {
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const roomMap = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const dow = getDayOfWeekMon0(dateStr);
  const nowMin = toMinutes(timeStr);

  const lessonsByRoom = new Map<string, LessonItem[]>();
  const seenKeys = new Set<string>();

  for (const row of snapshot.lessons) {
    if (!matchesDate(row, dateStr, dow)) continue;
    const dedupKey = `${row.roomId}|${row.startTime}|${row.endTime}|${row.courseName.toLowerCase().trim()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const roomMeta = roomMap.get(row.roomId);
    const b = roomMeta ? buildingMap.get(roomMeta.buildingId) : undefined;
    const item: LessonItem = {
      id: row.id,
      roomId: row.roomId,
      roomName: roomMeta?.name ?? row.roomId,
      buildingId: roomMeta?.buildingId ?? "other",
      buildingName: b?.shortName ?? "MSA",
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
    const arr = lessonsByRoom.get(row.roomId) ?? [];
    arr.push(item);
    lessonsByRoom.set(row.roomId, arr);
  }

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
      roomType: r.roomType,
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
}

export function computeRoomLessonsForDate(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  roomId: string,
  dateStr: string
): LessonItem[] {
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const roomMeta = snapshot.rooms.find((r) => r.id === roomId);
  const b = roomMeta ? buildingMap.get(roomMeta.buildingId) : undefined;
  const dow = getDayOfWeekMon0(dateStr);

  const seenKeys = new Set<string>();
  const lessons: LessonItem[] = [];

  for (const row of snapshot.lessons) {
    if (row.roomId !== roomId) continue;
    if (!matchesDate(row, dateStr, dow)) continue;
    const dedupKey = `${row.roomId}|${row.startTime}|${row.endTime}|${row.courseName.toLowerCase().trim()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    lessons.push({
      id: row.id,
      roomId: row.roomId,
      roomName: roomMeta?.name ?? row.roomId,
      buildingId: roomMeta?.buildingId ?? "other",
      buildingName: b?.shortName ?? "MSA",
      date: dateStr,
      dayOfWeek: dow,
      startTime: row.startTime,
      endTime: row.endTime,
      courseName: row.courseName,
      degreeProgram: row.degreeProgram || "",
      teacher: row.teacher || "",
      department: row.department || "",
      lessonType: row.lessonType || "Lezione",
    });
  }

  return lessons.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function computeOccupancyStats(
  snapshot: StaticSnapshot,
  buildingsCfg: BuildingPolygon[],
  dateStr: string,
  buildingId = "all"
): OccupancyResponse {
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const scopedRooms =
    buildingId && buildingId !== "all"
      ? snapshot.rooms.filter((r) => r.buildingId === buildingId)
      : snapshot.rooms;

  const roomById = new Map(scopedRooms.map((r) => [r.id, r]));
  const totalSeats = scopedRooms.reduce((sum, r) => sum + (r.capacity || 0), 0);
  const totalRooms = scopedRooms.length;

  const buildingTotals = new Map<string, { totalSeats: number; totalRooms: number }>();
  for (const r of scopedRooms) {
    const prev = buildingTotals.get(r.buildingId) ?? { totalSeats: 0, totalRooms: 0 };
    prev.totalSeats += r.capacity || 0;
    prev.totalRooms += 1;
    buildingTotals.set(r.buildingId, prev);
  }

  const slotStarts: number[] = [];
  for (let m = 8 * 60; m <= 19 * 60 + 30; m += 30) {
    slotStarts.push(m);
  }

  const computeDaySlots = (targetDate: string) => {
    const dow = getDayOfWeekMon0(targetDate);
    const dedup = new Set<string>();
    const intervals: { roomId: string; buildingId: string; capacity: number; start: number; end: number }[] = [];

    for (const row of snapshot.lessons) {
      if (!matchesDate(row, targetDate, dow)) continue;
      const room = roomById.get(row.roomId);
      if (!room) continue;
      const key = `${row.roomId}|${row.startTime}|${row.endTime}|${row.courseName.toLowerCase().trim()}`;
      if (dedup.has(key)) continue;
      dedup.add(key);
      intervals.push({
        roomId: room.id,
        buildingId: room.buildingId,
        capacity: room.capacity || 0,
        start: toMinutes(row.startTime),
        end: toMinutes(row.endTime),
      });
    }

    const slots: OccupancySlot[] = slotStarts.map((slotStart) => {
      const occupiedRoomIds = new Set<string>();
      const bldgOcc = new Map<string, { seats: number; rooms: number }>();
      let occupiedSeats = 0;

      for (const iv of intervals) {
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

  const { slots, peakSlot, totalLessons } = computeDaySlots(dateStr);

  const dowSelected = getDayOfWeekMon0(dateStr);
  const mondayStr = addDaysUTC(dateStr, -dowSelected);
  const weekPeaks: DayPeakSummary[] = [];
  for (let i = 0; i < 6; i++) {
    const dStr = addDaysUTC(mondayStr, i);
    const dayRes = dStr === dateStr ? { peakSlot, totalLessons } : computeDaySlots(dStr);
    const pk = dayRes.peakSlot;
    const dayNum = String(Number(dStr.split("-")[2]));
    weekPeaks.push({
      date: dStr,
      dayLabel: IT_DAY_SHORT[i],
      dayNumber: dayNum,
      peakTime: pk && pk.occupiedSeats > 0 ? pk.time : "—",
      peakSeats: pk?.occupiedSeats ?? 0,
      peakPct: pk?.occupancyPct ?? 0,
      peakRooms: pk?.occupiedRooms ?? 0,
      totalLessons: dayRes.totalLessons,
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

  const roomMap = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const buildingMap = new Map(buildingsCfg.map((b) => [b.id, b]));
  const nowMin = toMinutes(fromTime);

  // Pre-filter snapshot lessons matching all search tokens (and optional building filter)
  const matchingLessons = snapshot.lessons.filter((l) => {
    const room = roomMap.get(l.roomId);
    if (!room) return false;
    if (buildingFilter && buildingFilter !== "all" && room.buildingId !== buildingFilter) {
      return false;
    }
    const haystack = `${l.courseName} ${l.teacher} ${l.degreeProgram} ${l.department}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });

  if (matchingLessons.length === 0) return [];

  // Scan forward day by day (up to 30 days) to find the earliest upcoming (or ongoing) occurrence per course+room
  const bestByKey = new Map<string, UpcomingLessonMatch>();

  for (let offset = 0; offset <= 30; offset++) {
    const dStr = addDaysUTC(fromDate, offset);
    const dow = getDayOfWeekMon0(dStr);

    for (const l of matchingLessons) {
      if (!matchesDate(l, dStr, dow)) continue;

      const sMin = toMinutes(l.startTime);
      const eMin = toMinutes(l.endTime);
      let isOngoing = false;

      if (offset === 0) {
        if (eMin <= nowMin) continue; // Already finished today
        if (sMin <= nowMin && eMin > nowMin) {
          isOngoing = true;
        }
      }

      const groupKey = `${l.courseName.toLowerCase().trim()}|${l.roomId}`;
      const existing = bestByKey.get(groupKey);
      if (existing) {
        // Keep earliest occurrence (already iterating chronologically by offset, check startTime on same day)
        if (dStr > existing.nextDate) continue;
        if (dStr === existing.nextDate && sMin >= toMinutes(existing.startTime)) continue;
      }

      const room = roomMap.get(l.roomId)!;
      const bCfg = buildingMap.get(room.buildingId);

      bestByKey.set(groupKey, {
        courseName: l.courseName,
        teacher: l.teacher,
        degreeProgram: l.degreeProgram,
        department: l.department,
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
    }
  }

  return Array.from(bestByKey.values()).sort((a, b) => {
    if (a.isOngoing !== b.isOngoing) return a.isOngoing ? -1 : 1;
    if (a.nextDate !== b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    return a.startTime.localeCompare(b.startTime);
  });
}
