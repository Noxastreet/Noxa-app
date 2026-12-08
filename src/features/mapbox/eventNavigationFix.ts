import type { MapboxLocationMetadata } from './types';

export const EVENT_NAV_FIX_MAX_AGE_MS = 15_000;
export const EVENT_NAV_FIX_MAX_ACCURACY_METERS = 50;

export function normalizeMapboxLocationMetadata(
  rawAccuracy: unknown,
  rawTimestamp: unknown,
): MapboxLocationMetadata {
  const accuracyMeters = typeof rawAccuracy === 'number' && Number.isFinite(rawAccuracy) && rawAccuracy >= 0
    ? rawAccuracy : null;
  const timestampMs = typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp)
    && rawTimestamp >= 1_000_000_000
    ? (rawTimestamp < 1_000_000_000_000 ? rawTimestamp * 1000 : rawTimestamp)
    : null;
  return { accuracyMeters, timestampMs };
}

export function eventNavigationFixDeadline(metadata: MapboxLocationMetadata, receivedAt: number) {
  return Math.min(metadata.timestampMs ?? receivedAt, receivedAt) + EVENT_NAV_FIX_MAX_AGE_MS;
}

export function isEventNavigationFixUsable(
  metadata: MapboxLocationMetadata,
  receivedAt: number,
  now: number,
) {
  const accuracy = metadata.accuracyMeters;
  return (accuracy === null || (Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= EVENT_NAV_FIX_MAX_ACCURACY_METERS))
    && now < eventNavigationFixDeadline(metadata, receivedAt);
}
