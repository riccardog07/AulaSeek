import fs from "node:fs";
import path from "node:path";
import type { BuildingPolygon, FloorViewpoint } from "@/lib/types";
import type { StaticSnapshot } from "@/lib/staticSchedule";
import AulaSeekApp from "@/components/AulaSeekApp";

export const dynamic = "force-static";

export default function HomePage() {
  const buildingsPath = path.join(process.cwd(), "data", "msa_buildings.json");
  const snapshotPath = path.join(process.cwd(), "public", "data", "aulaseek_snapshot.json");
  const campusVpPath = path.join(process.cwd(), "data", "campus_viewpoints.json");

  const buildingsConfig = JSON.parse(
    fs.readFileSync(buildingsPath, "utf-8")
  ) as BuildingPolygon[];
  const snapshot = JSON.parse(
    fs.readFileSync(snapshotPath, "utf-8")
  ) as StaticSnapshot;
  const campusViewpoints = fs.existsSync(campusVpPath)
    ? (JSON.parse(fs.readFileSync(campusVpPath, "utf-8")) as FloorViewpoint[])
    : [];

  return (
    <AulaSeekApp
      snapshot={snapshot}
      buildingsConfig={buildingsConfig}
      campusViewpoints={campusViewpoints}
    />
  );
}
