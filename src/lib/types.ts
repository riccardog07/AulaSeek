export interface BuildingPolygon {
  id: string;
  code: string;
  name: string;
  shortName: string;
  departments: string[];
  description: string;
  color: string;
  center: [number, number];
  polygon: [number, number][];
  floors: FloorPlan[];
}

export type NonAulaKind =
  | "office"
  | "library"
  | "study"
  | "bar"
  | "secretary"
  | "lab"
  | "archive"
  | "meeting"
  | "wc"
  | "service";

export interface FloorSpaceShape {
  id: string;
  label: string;
  category: string;
  kind: NonAulaKind;
  officeHours?: string;
  email?: string;
  badge?: "hbar" | "pi" | "tower";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  path?: string;
  labelX?: number;
  labelY?: number;
}

export interface FloorZone {
  id: string;
  label: string;
  sublabel?: string;
  color: "emerald" | "fuchsia" | "sky" | "amber";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FloorViewpoint {
  id: string;
  x: number;
  y: number;
  angle?: number;
  src: string;
  takenAt?: string;
  caption?: string;
}

export interface FloorPlan {
  id: string;
  label: string;
  level: number;
  defaultFloor?: boolean;
  hint?: string;
  cadImages?: { src: string; label: string }[];
  viewBox: string;
  totalSpaces?: number;
  totalAule?: number;
  shellPath?: string;
  zones?: FloorZone[];
  corridors: { x?: number; y?: number; w?: number; h?: number; path?: string; label?: string; labelX?: number; labelY?: number }[];
  landmarks?: { x: number; y: number; label: string; kind: "entrance" | "stairs" | "bar" | "library" }[];
  viewpoints?: FloorViewpoint[];
  spaces?: FloorSpaceShape[];
  rooms: FloorRoomShape[];
}

export interface FloorRoomShape {
  roomId: string;
  label: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  path?: string;
  labelX?: number;
  labelY?: number;
}

export interface LessonItem {
  id: number;
  roomId: string;
  roomName: string;
  buildingId: string;
  buildingName: string;
  date: string;        // YYYY-MM-DD
  dayOfWeek: number;   // 0=Mon..6=Sun
  startTime: string;   // HH:MM
  endTime: string;     // HH:MM
  courseName: string;
  degreeProgram: string;
  teacher: string;
  department: string;
  lessonType: string;
}

export interface RoomStatus {
  id: string;
  name: string;
  buildingId: string;
  buildingCode: string;
  buildingName: string;
  floor: string;
  capacity: number;
  roomType: string;
  status: "free" | "occupied";
  currentLesson: LessonItem | null;
  nextLesson: LessonItem | null;
  freeUntil: string | null;       // HH:MM or null if free for rest of day
  freeMinutes: number | null;     // minutes until next lesson, null if free all day
  todayLessons: LessonItem[];
}

export interface BuildingSummary {
  id: string;
  code: string;
  name: string;
  shortName: string;
  departments: string[];
  description: string;
  color: string;
  center: [number, number];
  polygon: [number, number][];
  totalRooms: number;
  freeRooms: number;
  occupiedRooms: number;
  totalSpaces: number;
  totalPhotos: number;
}

export interface ScheduleResponse {
  date: string;
  time: string;
  buildings: BuildingSummary[];
  rooms: RoomStatus[];
  totalLessonsToday: number;
}

export interface RoomScheduleResponse {
  roomId: string;
  date: string;
  lessons: LessonItem[];
}

export interface SlotBuildingBreakdown {
  buildingId: string;
  code: string;
  shortName: string;
  color: string;
  occupiedSeats: number;
  totalSeats: number;
  occupiedRooms: number;
  totalRooms: number;
}

export interface OccupancySlot {
  time: string;        // "08:00", "08:30", ...
  endTime: string;     // "08:30", "09:00", ...
  occupiedSeats: number;
  totalSeats: number;
  occupancyPct: number;
  occupiedRooms: number;
  totalRooms: number;
  buildings: SlotBuildingBreakdown[];
}

export interface DayPeakSummary {
  date: string;
  dayLabel: string;    // "Lun", "Mar", ...
  dayNumber: string;   // "7", "8", ...
  peakTime: string;
  peakSeats: number;
  peakPct: number;
  peakRooms: number;
  totalLessons: number;
}

export interface OccupancyResponse {
  date: string;
  buildingId: string;
  totalSeats: number;
  totalRooms: number;
  peakSlot: OccupancySlot | null;
  slots: OccupancySlot[];
  weekPeaks: DayPeakSummary[];
}
