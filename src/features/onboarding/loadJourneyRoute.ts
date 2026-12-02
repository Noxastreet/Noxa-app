import { DEMO_ORIGIN, DEMO_DESTINATION, parseJourneyRoute, type JourneyRoute } from './journeyRouteGeometry';
import { MAPBOX_ACCESS_TOKEN } from '@/src/features/mapbox/config';

let cachedRoute: JourneyRoute | null = null;
// One on-demand request for a fixed public demonstration only. No account data,
// personal coordinates, or device location. Existing public client token.
export async function loadJourneyRoute(signal: AbortSignal): Promise<JourneyRoute> {
  if (cachedRoute) return cachedRoute;
  if (!MAPBOX_ACCESS_TOKEN) throw Error('Map preview unavailable');
  const fixedWaypoints = DEMO_ORIGIN.join(',') + ';' + DEMO_DESTINATION.join(',');
  const url = 'https://api.mapbox.com/directions/v5/mapbox/driving/' + fixedWaypoints
    + '?geometries=geojson&overview=full&alternatives=false&radiuses=80;80&steps=false&access_token='
    + encodeURIComponent(MAPBOX_ACCESS_TOKEN);
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('Route preview unavailable');
  const route = parseJourneyRoute(await response.json());
  if (!route || signal.aborted) throw Error('Route preview unavailable');
  cachedRoute = route;
  return route;
}
