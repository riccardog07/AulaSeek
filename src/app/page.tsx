import fs from "node:fs";
import path from "node:path";
import type { BuildingPolygon, FloorViewpoint } from "@/lib/types";
import type { SnapshotLesson, SnapshotRoom, StaticSnapshot } from "@/lib/staticSchedule";
import AulaSeekApp from "@/components/AulaSeekApp";

export const dynamic = "force-static";

function compactViewpoints(vps?: FloorViewpoint[]): FloorViewpoint[] | undefined {
  if (!vps?.length) return undefined;
  return vps.map((vp) => {
    const out: FloorViewpoint = { id: vp.id, x: vp.x, y: vp.y, src: vp.src };
    if (vp.takenAt) out.takenAt = vp.takenAt;
    if (vp.caption) out.caption = vp.caption;
    if (vp.aiModified) out.aiModified = true;
    return out;
  });
}

export default function HomePage() {
  const buildingsPath = path.join(process.cwd(), "data", "msa_buildings.json");
  const snapshotPath = path.join(process.cwd(), "public", "data", "aulaseek_snapshot.json");
  const campusVpPath = path.join(process.cwd(), "data", "campus_viewpoints.json");

  const rawBuildings = JSON.parse(
    fs.readFileSync(buildingsPath, "utf-8")
  ) as BuildingPolygon[];

  // Strip unused metadata (old Leaflet polygons/centers/descriptions/hints) from the HTML RSC payload
  const buildingsConfig: BuildingPolygon[] = rawBuildings.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    shortName: b.shortName,
    color: b.color,
    floors: b.floors.map((fl) => ({
      id: fl.id,
      label: fl.label,
      level: fl.level,
      ...(fl.defaultFloor ? { defaultFloor: true } : {}),
      ...(fl.cadImages?.length ? { cadImages: fl.cadImages } : {}),
      viewBox: fl.viewBox,
      ...(fl.totalSpaces !== undefined ? { totalSpaces: fl.totalSpaces } : {}),
      ...(fl.totalAule !== undefined ? { totalAule: fl.totalAule } : {}),
      ...(fl.shellPath ? { shellPath: fl.shellPath } : {}),
      ...(fl.zones?.length ? { zones: fl.zones } : {}),
      corridors: fl.corridors,
      ...(fl.landmarks?.length ? { landmarks: fl.landmarks } : {}),
      ...(fl.viewpoints?.length ? { viewpoints: compactViewpoints(fl.viewpoints) } : {}),
      ...(fl.spaces?.length ? { spaces: fl.spaces } : {}),
      rooms: fl.rooms,
    })),
  }));

  const rawSnapshot = JSON.parse(
    fs.readFileSync(snapshotPath, "utf-8")
  ) as StaticSnapshot;

  // Omit empty/default fields on rooms & lessons to shrink serialized RSC HTML payload
  const snapshot: StaticSnapshot = {
    rooms: rawSnapshot.rooms.map((r): SnapshotRoom => {
      const out: SnapshotRoom = {
        id: r.id,
        name: r.name,
        buildingId: r.buildingId,
        floor: r.floor,
        capacity: r.capacity,
      };
      if (r.roomType && r.roomType !== "Aula") out.roomType = r.roomType;
      return out;
    }),
    lessons: rawSnapshot.lessons.map((l): SnapshotLesson => {
      const out: SnapshotLesson = {
        id: l.id,
        roomId: l.roomId,
        startTime: l.startTime,
        endTime: l.endTime,
        courseName: l.courseName,
      };
      if (l.date) out.date = l.date;
      if (l.dayOfWeek !== null && l.dayOfWeek !== undefined) out.dayOfWeek = l.dayOfWeek;
      if (l.validFrom) out.validFrom = l.validFrom;
      if (l.validTo) out.validTo = l.validTo;
      if (l.degreeProgram) out.degreeProgram = l.degreeProgram;
      if (l.teacher) out.teacher = l.teacher;
      if (l.department) out.department = l.department;
      if (l.lessonType && l.lessonType !== "Lezione") out.lessonType = l.lessonType;
      return out;
    }),
  };

  const campusViewpoints = fs.existsSync(campusVpPath)
    ? compactViewpoints(JSON.parse(fs.readFileSync(campusVpPath, "utf-8")) as FloorViewpoint[]) ?? []
    : [];

  return (
    <AulaSeekApp
      snapshot={snapshot}
      buildingsConfig={buildingsConfig}
      campusViewpoints={campusViewpoints}
    />
  );
}
