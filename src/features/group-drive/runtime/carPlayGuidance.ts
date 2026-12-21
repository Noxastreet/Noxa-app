import type { QuickNavigationProjection } from './quickNavigation';

type Fix = {
  routeRevision: string;
  capturedAtMs: number;
  projection: QuickNavigationProjection;
};

export type CarPlayGuidance =
  | { state: 'idle' | 'waiting' | 'rerouting' | 'arrived' }
  | {
      state: 'guiding';
      remainingMeters: number;
      expiresAtMs: number;
      turn: { instruction: string; meters: number } | null;
    };

const MAX_FIX_AGE_MS = 15_000;

// Revision must change on every route replacement. Use the GPS timestamp,
// never the render time. The display must clear guidance at expiresAtMs.
export function carPlayGuidance(
  activeRevision: string | null,
  fix: Fix | null,
  rerouting: boolean,
  nowMs: number,
): CarPlayGuidance {
  if (!activeRevision) return { state: 'idle' };
  if (rerouting) return { state: 'rerouting' };
  if (!fix || fix.routeRevision !== activeRevision) return { state: 'waiting' };

  const age = nowMs - fix.capturedAtMs;
  if (!Number.isFinite(age) || age < 0 || age >= MAX_FIX_AGE_MS) {
    return { state: 'waiting' };
  }

  const p = fix.projection;
  const remaining = p.remainingDistanceMeters;
  if (!Number.isFinite(remaining) || remaining < 0) return { state: 'waiting' };
  if (p.arrived) return { state: 'arrived' };

  const instruction = p.nextManeuver?.instruction.trim();
  const meters = p.distanceToNextManeuverMeters;
  return {
    state: 'guiding',
    remainingMeters: Math.round(remaining),
    expiresAtMs: fix.capturedAtMs + MAX_FIX_AGE_MS,
    turn: instruction && meters !== null && Number.isFinite(meters) && meters >= 0
      ? { instruction, meters: Math.round(meters) }
      : null,
  };
}
