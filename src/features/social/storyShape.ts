// Resample by distance, not vertex count. Never store geographic coordinates in a Story.
type Point = [number, number];
export type Shape = (Point | null)[];
export const sectionCount = 5;
const sampleCount = 200;

export function redactPlan(geometry: unknown): Shape | null {
  const geo = geometry as { type?: string; coordinates?: unknown } | null;
  const raw = geo?.coordinates;
  if (geo?.type !== 'LineString' || !Array.isArray(raw) || raw.length < 2 || raw.length > 100000) return null;
  const line: Point[] = [];
  const lengths = [0];
  let total = 0;
  let scale = 1;
  for (const pair of raw) {
    if (!Array.isArray(pair) || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])
      || Math.abs(pair[0]) > 180 || Math.abs(pair[1]) > 85) return null;
    if (!line.length) scale = Math.cos(pair[1] * Math.PI / 180);
    const x = pair[0] * scale * 111320;
    const y = -pair[1] * 111320;
    const prev = line[line.length - 1];
    if (prev) {
      const length = Math.hypot(x - prev[0], y - prev[1]);
      if (length > 50000) return null;
      if (length < 0.1) continue;
      total += length;
      lengths.push(total);
    }
    line.push([x, y]);
  }
  if (total < 800) return null;
  // Suppress return loops near both endpoints as well as the first and last 15%.
  const ends = [line[0], line[line.length - 1]];
  const buffer = Math.max(200, Math.min(800, total * 0.04));
  let j = 1;
  const middle: Shape = [];
  for (let i = 0; i <= sampleCount; i++) {
    const d = total * (0.15 + 0.7 * i / sampleCount);
    while (j < line.length - 1 && lengths[j] < d) j++;
    const ratio = (d - lengths[j - 1]) / (lengths[j] - lengths[j - 1]);
    const [x0, y0] = line[j - 1];
    const x = x0 + ratio * (line[j][0] - x0);
    const y = y0 + ratio * (line[j][1] - y0);
    middle.push(ends.some(([a, b]) => Math.hypot(a - x, b - y) < buffer) ? null : [x, y]);
  }
  return fit(middle);
}

function fit(points: Shape): Shape | null {
  const visible = points.filter((p): p is Point => !!p);
  if (visible.length < 3) return null;
  const xs = visible.map(p => p[0]);
  const ys = visible.map(p => p[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const w = Math.max(...xs) - left;
  const h = Math.max(...ys) - top;
  if (Math.max(w, h) < 1) return null;
  const factor = Math.min(282 / w, 235 / h);
  return points.map(p => p ? [Math.round(180 + (p[0] - left - w / 2) * factor),
    Math.round(288 + (p[1] - top - h / 2) * factor)] : null);
}

export type Crop = 'trim' | 'middle' | 'hidden';
export function storyPath(shape: Shape | null, mode: Crop, hidden: readonly number[]) {
  if (!shape || mode === 'hidden') return '';
  const shown = fit(shape.map((p, index) => {
    const section = Math.min(sectionCount - 1, Math.floor(index * sectionCount / sampleCount));
    if (hidden.includes(section) || (mode === 'middle' && (section === 0 || section === 4))) return null;
    return p;
  }));
  if (!shown) return '';
  let last = '';
  let path = '';
  for (const p of shown) {
    if (!p) { last = ''; continue; }
    const token = p[0] + ' ' + p[1];
    if (token !== last) path += (last ? 'L' : 'M') + token;
    last = token;
  }
  return path.includes('L') ? path : '';
}

// One per-account, per-session preview in RAM, cleared on sign-out. No track history.
type Draft = { user: string; drive: string; version: number; shape: Shape | null; meters: number | null; seconds: number | null; expires: number };
let draft: Draft | null = null;
export function clearStory() { draft = null; }
export function rememberPlan(user: string, drive: string, version: number, geometry: unknown, meters: number | null,
  seconds: number | null = null) {
  if (!user || !drive) return;
  if (draft && draft.user === user && draft.drive === drive && draft.version === version) return;
  draft = { user, drive, version, shape: redactPlan(geometry), meters, seconds,
    expires: Date.now() + 12 * 60 * 60 * 1000 };
}
export function invalidateChangedDestination(user: string, drive: string, version: number) {
  if (draft && draft.user === user && draft.drive === drive && draft.version !== version) clearStory();
}
export function localPlan(user: string, drive: string) {
  if (draft && draft.expires <= Date.now()) clearStory();
  return draft && draft.user === user && draft.drive === drive
    ? { shape: draft.shape, meters: draft.meters, seconds: draft.seconds } : null;
}
