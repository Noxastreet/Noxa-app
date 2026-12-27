import type { LatLng, MapboxEvent } from './types';
import type { MeetPin } from './meetPins';
import { getEventLifecycle } from '../../lib/eventExperience';
import { normalizeForSearch } from '../../utils/textSearch';

export type HomeEvent = MapboxEvent & {
  starts_at: string; ends_at: string | null; status: string; location_name: string | null;
};
type Suggestion = { event: MapboxEvent; start: number; km: number | null };

// Only already-authorized map rows and verified website pins. Never send a location for ranking.
export function nearbyEvents(rows: HomeEvent[], pins: MeetPin[], fix: LatLng | null, city: string | null,
  now: number, distance: (a: LatLng, b: LatLng) => number) {
  const name = normalizeForSearch(city?.trim() ?? '');
  const point = fix?.timestamp && fix.timestamp >= now - 300000 && fix.timestamp <= now + 5000
    && fix.accuracy != null && fix.accuracy >= 0 && fix.accuracy <= 200 ? fix : null;
  const items: Suggestion[] = [];
  function add(event: MapboxEvent, start: number, where: string | null) {
    if (!Number.isFinite(start) || !event.title.trim() || !Number.isFinite(event.latitude)
      || Math.abs(event.latitude) > 90 || !Number.isFinite(event.longitude) || Math.abs(event.longitude) > 180) return;
    if (point) {
      const km = distance(point, event) / 1000;
      if (Number.isFinite(km) && km <= 600) items.push({ event, start, km });
    } else if (name.length >= 2 && where?.split(/[,·|]/).some(s => normalizeForSearch(s.trim()) === name)) {
      items.push({ event, start, km: null });
    }
  }
  for (const row of rows) {
    const state = getEventLifecycle(row, now);
    if (state === 'live' || state === 'scheduled') add(row, Date.parse(row.starts_at), row.location_name);
  }
  for (const pin of pins) if (pin.until > now) add(pin, pin.start, pin.venue);
  const local = items.filter(item => item.km === null || item.km <= 100);
  const ranked = local.length > 0 ? local : items;
  return ranked.sort((a, b) => (a.km ?? 0) - (b.km ?? 0) || a.start - b.start).slice(0, 3);
}
