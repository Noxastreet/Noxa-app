import { normalizeForSearch } from '@/src/utils/textSearch';
import { MAPBOX_ACCESS_TOKEN } from './config';
import type { LatLng } from './types';

export type MapboxPlaceResult = {
  id: string;
  label: string;
  subtitle: string | null;
  coordinate: LatLng;
};

type MapboxFeature = {
  id?: unknown;
  place_name?: unknown;
  text?: unknown;
  matching_text?: unknown;
  center?: unknown;
  context?: { text?: unknown }[];
};

type MapboxSearchResponse = {
  features?: MapboxFeature[];
};

function validCenter(value: unknown): value is [number, number] {
  if (!Array.isArray(value) || value.length < 2) return false;
  const longitude = Number(value[0]);
  const latitude = Number(value[1]);
  return (
    Number.isFinite(longitude)
    && Number.isFinite(latitude)
    && longitude >= -180
    && longitude <= 180
    && latitude >= -90
    && latitude <= 90
  );
}

export async function searchMapboxPlaces(
  query: string,
  proximity?: LatLng | null,
  options?: { signal?: AbortSignal; language?: 'en' | 'ru' | 'el'; cityCountry?: string },
): Promise<MapboxPlaceResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  if (!MAPBOX_ACCESS_TOKEN) throw new Error('Place search is unavailable.');

  const endpoint =
    'https://api.mapbox.com/geocoding/v5/mapbox.places/'
    + encodeURIComponent(trimmed)
    + '.json';
  const params = new URLSearchParams({
    access_token: MAPBOX_ACCESS_TOKEN,
    autocomplete: 'true',
    limit: '6',
    language: options?.language ?? 'en',
    types: 'poi,address,place,locality,neighborhood',
  });
  if (options?.cityCountry !== undefined) {
    if (!/^[a-z]{2}$/i.test(options.cityCountry)) return [];
    params.set('country', options.cityCountry.toLowerCase());
    params.set('types', 'place,locality');
    params.set('autocomplete', 'false');
    params.set('fuzzyMatch', 'false');
  } else if (proximity) {
    params.set('proximity', `${proximity.longitude},${proximity.latitude}`);
  }

  const response = await fetch(`${endpoint}?${params.toString()}`, { signal: options?.signal });
  if (!response.ok) throw new Error('Place search is temporarily unavailable.');
  const body = (await response.json()) as MapboxSearchResponse;

  return (body.features ?? []).flatMap((feature): MapboxPlaceResult[] => {
    if (!validCenter(feature.center)) return [];
    if (options?.cityCountry && ![feature.text, feature.matching_text].some(name =>
      typeof name === 'string' && normalizeForSearch(name) === normalizeForSearch(trimmed))) return [];
    const [longitude, latitude] = feature.center;
    const placeName =
      typeof feature.place_name === 'string' ? feature.place_name.trim() : '';
    const title =
      typeof feature.text === 'string' ? feature.text.trim() : '';
    const context = (feature.context ?? [])
      .map((item) => typeof item.text === 'string' ? item.text.trim() : '')
      .filter(Boolean)
      .slice(0, 2)
      .join(', ');
    return [{
      id:
        typeof feature.id === 'string'
          ? feature.id
          : `${latitude}:${longitude}:${placeName}`,
      label: placeName || title || 'Selected destination',
      subtitle: context || null,
      coordinate: { latitude, longitude },
    }];
  });
}
