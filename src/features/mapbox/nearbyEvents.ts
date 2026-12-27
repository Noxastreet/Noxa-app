import type { LatLng, MapboxEvent } from './types';
import type { MeetPin } from './meetPins';
import { getEventLifecycle } from '../../lib/eventExperience';

const HOME_EVENT_RADIUS_METERS = 50_000;

export type HomeEvent = MapboxEvent & {
  starts_at: string; ends_at: string | null; status: string;
};
type Suggestion = { event: MapboxEvent; start: number; km: number };

function validPosition(point: LatLng) {
  return Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}

// Only filter automatic suggestions. The map keeps all authorized markers for manual selection.
export function nearbyEvents(rows: HomeEvent[], pins: MeetPin[], fix: LatLng | null,
  now: number, distance: (a: LatLng, b: LatLng) => number) {
  if (!fix?.timestamp || !validPosition(fix) || fix.timestamp < now - 300_000 || fix.timestamp > now + 5_000
    || fix.accuracy == null || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > 200) return [];

  const items: Suggestion[] = [];
  const add = (event: MapboxEvent, start: number) => {
    if (!Number.isFinite(start) || !event.title.trim() || !validPosition(event)) return;
    const meters = distance(fix, event);
    if (meters >= 0 && meters <= HOME_EVENT_RADIUS_METERS) items.push({ event, start, km: meters / 1000 });
  };
  for (const row of rows) {
    const state = getEventLifecycle(row, now);
    if (state === 'live' || state === 'scheduled') add(row, Date.parse(row.starts_at));
  }
  for (const pin of pins) if (pin.until > now) add(pin, pin.start);
  return items.sort((a, b) => a.km - b.km || a.start - b.start).slice(0, 3);
}
