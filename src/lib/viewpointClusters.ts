import type { FloorViewpoint } from "./types";

const IT_MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

export function formatTakenAt(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(iso.trim());
  if (!m) return iso;
  const base = `${Number(m[3])} ${IT_MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
  return m[4] ? `${base}, ${m[4]}` : base;
}

export interface ViewpointCluster {
  id: string;
  x: number;
  y: number;
  items: FloorViewpoint[];
}

/**
 * Groups nearby viewpoints (within `radius` SVG units) into a single cluster pin.
 * Uses connected-component clustering so closely placed photos merge cleanly.
 */
export function clusterViewpoints(
  viewpoints: FloorViewpoint[],
  radius = 34
): ViewpointCluster[] {
  if (!viewpoints.length) return [];
  const r2 = radius * radius;
  const visited = new Array<boolean>(viewpoints.length).fill(false);
  const clusters: ViewpointCluster[] = [];

  for (let i = 0; i < viewpoints.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i];
    const group: FloorViewpoint[] = [];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const a = viewpoints[curr];
      group.push(a);

      for (let j = 0; j < viewpoints.length; j++) {
        if (visited[j]) continue;
        const b = viewpoints[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy <= r2) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    const cx = group.reduce((s, v) => s + v.x, 0) / group.length;
    const cy = group.reduce((s, v) => s + v.y, 0) / group.length;
    clusters.push({
      id: group.map((v) => v.id).join("_"),
      x: Math.round(cx),
      y: Math.round(cy),
      items: group,
    });
  }

  return clusters;
}
