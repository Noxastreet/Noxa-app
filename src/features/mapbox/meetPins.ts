import type { MapboxEvent } from "./types";

export type MeetPin = MapboxEvent & { slug: string; venue: string; start: number; until: number };
const categories = new Map<string, MapboxEvent["category"]>([
  ["track_day", "track"], ["group_drive", "drive"], ["drift", "drift"],
  ["drag", "drag"], ["rally", "rally"], ["festival", "show"], ["show", "show"],
]);

export function parseMeetPins(data: unknown, locale: string, now: number): MeetPin[] {
  if (!data || typeof data !== "object" || !("version" in data) || data.version !== 1 ||
      !("events" in data) || !Array.isArray(data.events) || data.events.length > 1500) return [];
  const pins: MeetPin[] = [];
  const seen = new Set<string>();
  for (const row of data.events) {
    if (!row || typeof row !== "object") continue;
    const { slug, latitude, longitude, venue, proof, startsAt, endsAt } = row;
    const title = locale.startsWith("el") && row.titleEl ? row.titleEl : row.title;
    if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{1,119}$/.test(slug) ||
        typeof proof !== "string" || !/^https:\/\/mapcarta\.com\/W[0-9]+$/.test(proof) ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < 34 || latitude > 56 || longitude < 5 || longitude > 35 ||
        typeof venue !== "string" || !venue.trim() || venue.length > 190 ||
        typeof title !== "string" || !title.trim() || title.length > 150 ||
        typeof startsAt !== "string" || typeof endsAt !== "string") continue;
    const start = Date.parse(startsAt), until = Date.parse(endsAt);
    if (!(start < until && now < until) || seen.has(slug)) continue;
    seen.add(slug);
    pins.push({ id: "meets:" + slug, slug, latitude, longitude, venue, title, start, until,
      category: categories.get(row.type) ?? "meet" });
  }
  return pins.sort((a,b) => a.start - b.start);
}
