import type { MapboxDriver } from '@/src/features/mapbox/types';

// Presentation only. Never feed these interpolated positions to GPS,
// progress, arrival, sharing, or server APIs.
export const PEER_MARKER_MOTION_MS = 480;
export const PEER_MARKER_TICK_MS = 80;
const MAX_ANIMATION_METERS = 250;

function distance(a: MapboxDriver, b: MapboxDriver) {
  const rad = Math.PI / 180;
  const lat = (b.latitude - a.latitude) * rad;
  const lon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * rad)
    * Math.cos(b.latitude * rad) * Math.sin(lon / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export type PeerMarkerMotion = {
  from: MapboxDriver;
  target: MapboxDriver;
  start: number;
};

export function samplePeerMarker(motion: PeerMarkerMotion, now: number): MapboxDriver {
  const p = Math.min(1, Math.max(0, (now - motion.start) / PEER_MARKER_MOTION_MS));
  if (p === 1) return motion.target;
  const eased = p * p * (3 - 2 * p);
  return {
    ...motion.target,
    latitude: motion.from.latitude + (motion.target.latitude - motion.from.latitude) * eased,
    longitude: motion.from.longitude + (motion.target.longitude - motion.from.longitude) * eased,
  };
}

export function reconcilePeerMarkers(
  prior: ReadonlyMap<string, PeerMarkerMotion>,
  targets: readonly MapboxDriver[],
  now: number,
  reducedMotion: boolean,
): Map<string, PeerMarkerMotion> {
  const next = new Map<string, PeerMarkerMotion>();
  for (const target of targets) {
    const old = prior.get(target.user_id);
    const from = old ? samplePeerMarker(old, now) : target;
    const samePosition = old?.target.latitude === target.latitude && old?.target.longitude === target.longitude;
    const canAnimate = old && !reducedMotion && !target.is_dimmed && !old.target.is_dimmed
      && Math.abs(from.longitude - target.longitude) < 180
      && distance(from, target) <= MAX_ANIMATION_METERS;
    if (canAnimate && samePosition) {
      next.set(target.user_id, { ...old, target });
    } else if (canAnimate) {
      next.set(target.user_id, { from, target, start: now });
    } else {
      next.set(target.user_id, { from: target, target, start: now - PEER_MARKER_MOTION_MS });
    }
  }
  // Missing peers disappear immediately; never animate an old room/removal.
  return next;
}

export function samplePeerMarkers(motions: ReadonlyMap<string, PeerMarkerMotion>, now: number) {
  return [...motions.values()].map(motion => samplePeerMarker(motion, now));
}

export function hasPeerMarkerMotion(motions: ReadonlyMap<string, PeerMarkerMotion>, now: number) {
  return [...motions.values()].some(motion => now - motion.start < PEER_MARKER_MOTION_MS
    && (motion.from.latitude !== motion.target.latitude || motion.from.longitude !== motion.target.longitude));
}
