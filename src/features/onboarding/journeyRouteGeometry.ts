// Only accepts full driving geometry from the routing provider. Never synthesizes a line between waypoints.
export type Position = [number, number];
export type JourneyRoute = {
  coordinates: Position[];
  cumulative: number[];
  length: number;
  bounds: { ne: Position; sw: Position };
};
export const DEMO_ORIGIN: Position = [22.9444, 40.6401];
export const DEMO_DESTINATION: Position = [22.9485, 40.6359];

function isPosition(p: unknown): p is Position {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
    && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
}
function meters(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const x = (b[0] - a[0]) * rad * Math.cos((a[1] + b[1]) * rad / 2);
  const y = (b[1] - a[1]) * rad;
  return Math.hypot(x, y) * 6371008.8;
}
export function parseJourneyRoute(payload: unknown): JourneyRoute | null {
  const data = payload as { code?: string; routes?: { geometry?: { type?: string; coordinates?: unknown }; distance?: number }[]; waypoints?: { location?: unknown; distance?: number }[] } | null;
  const route = data?.routes?.[0];
  const coordinates = route?.geometry?.coordinates;
  if (data?.code !== 'Ok' || route?.geometry?.type !== 'LineString'
      || !Array.isArray(coordinates) || coordinates.length < 3 || coordinates.length > 10000
      || !coordinates.every(isPosition) || !Number.isFinite(route.distance)
      || (route.distance ?? 0) < 250 || (route.distance ?? 0) > 4000) return null;
  const a = data.waypoints?.[0];
  const b = data.waypoints?.[1];
  if (!isPosition(a?.location) || !isPosition(b?.location)) return null;
  if (meters(a.location, DEMO_ORIGIN) > 80 || meters(b.location, DEMO_DESTINATION) > 80
      || meters(coordinates[0], a.location) > 5 || meters(coordinates[coordinates.length - 1], b.location) > 5) return null;
  const cumulative = [0];
  let west = coordinates[0][0], east = west, south = coordinates[0][1], north = south;
  for (let i = 1; i < coordinates.length; i++) {
    const p = coordinates[i];
    const distance = meters(coordinates[i - 1], p);
    cumulative.push(cumulative[i - 1] + distance);
    west = Math.min(west, p[0]); east = Math.max(east, p[0]);
    south = Math.min(south, p[1]); north = Math.max(north, p[1]);
  }
  const length = cumulative[cumulative.length - 1];
  if (length < 250 || length > 4000 || Math.abs(length - (route.distance ?? 0)) > Math.max(50, length * 0.15)) return null;
  return { coordinates, cumulative, length, bounds: { ne: [east, north], sw: [west, south] } };
}

// Distance along EACH source segment, never interpolation across turns or between nonadjacent points.
export function positionAtDistance(route: JourneyRoute, distance: number): Position {
  const target = Math.max(0, Math.min(route.length, distance));
  let lo = 1, hi = route.cumulative.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (route.cumulative[mid] < target) lo = mid + 1; else hi = mid;
  }
  const start = route.coordinates[lo - 1], end = route.coordinates[lo];
  const length = route.cumulative[lo] - route.cumulative[lo - 1];
  const t = length > 0 ? (target - route.cumulative[lo - 1]) / length : 0;
  return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
}
export function convoyPositions(route: JourneyRoute, progress: number) {
  const fraction = Math.max(0, Math.min(1, progress));
  const lead = (0.18 + fraction * 0.76) * route.length;
  // Screen-relative separation in the overview, including short portrait previews.
  const spacing = route.length * 0.085;
  return [0, 1, 2].map(index => {
    const distance = lead - index * spacing;
    const coordinate = positionAtDistance(route, distance);
    // Smooth only the bearing. The marker stays on the exact street geometry.
    const a = positionAtDistance(route, distance - 10);
    const b = positionAtDistance(route, distance + 10);
    const east = (b[0] - a[0]) * Math.cos(coordinate[1] * Math.PI / 180);
    const heading = Math.atan2(east, b[1] - a[1]) * 180 / Math.PI;
    return { coordinate, heading };
  });
}
