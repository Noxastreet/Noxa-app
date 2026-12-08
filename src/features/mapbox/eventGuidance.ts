import { geodesicDistanceMeters } from '../group-drive/runtime/routeProgress';

export type EventManeuver = {
  instruction: string;
  type: string;
  modifier: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  durationSeconds: number;
};

export type EventGuidanceStep = { maneuver: EventManeuver; startMeters: number; endMeters: number; durationSeconds: number };
export type EventGuidance = { distanceMeters: number; durationSeconds: number; steps: EventGuidanceStep[] };

export function prepareEventGuidance(distanceMeters: number, durationSeconds: number, maneuvers: readonly EventManeuver[]): EventGuidance | null {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0 || !Number.isFinite(durationSeconds) || durationSeconds < 0
    || !maneuvers.length || maneuvers.some(m => !Number.isFinite(m.distanceMeters) || m.distanceMeters < 0
      || !Number.isFinite(m.durationSeconds) || m.durationSeconds < 0)) return null;
  const totalDistance = maneuvers.reduce((sum, m) => sum + m.distanceMeters, 0);
  const totalDuration = maneuvers.reduce((sum, m) => sum + m.durationSeconds, 0);
  // Missing provider steps must not produce invented turn positions or ETAs.
  if (totalDistance <= 0 || Math.abs(totalDistance - distanceMeters) > Math.max(15, distanceMeters * 0.05)
    || Math.abs(totalDuration - durationSeconds) > Math.max(15, durationSeconds * 0.1)
    || (durationSeconds > 0 && totalDuration <= 0)) return null;
  let startMeters = 0;
  const steps = maneuvers.map(maneuver => {
    const endMeters = startMeters + maneuver.distanceMeters * distanceMeters / totalDistance;
    const step = { maneuver, startMeters, endMeters, durationSeconds: totalDuration > 0 ? maneuver.durationSeconds * durationSeconds / totalDuration : 0 };
    startMeters = endMeters;
    return step;
  });
  return { distanceMeters, durationSeconds, steps };
}

export function eventGuidanceAt(guidance: EventGuidance, progressFraction: number) {
  const traveled = Math.max(0, Math.min(1, progressFraction)) * guidance.distanceMeters;
  let remainingDurationSeconds = 0;
  for (const step of guidance.steps) {
    const length = step.endMeters - step.startMeters;
    if (length > 0 && traveled < step.endMeters) {
      remainingDurationSeconds += step.durationSeconds * Math.min(1, (step.endMeters - traveled) / length);
    } else if (length === 0 && traveled < step.startMeters) {
      remainingDurationSeconds += step.durationSeconds;
    }
  }
  const next = guidance.steps.find(step =>
    step.startMeters >= traveled - 8
    && step.maneuver.type !== 'depart'
    && step.maneuver.type !== '11'
    && step.maneuver.type !== 'arrive'
    && step.maneuver.type !== '10'
  );
  return {
    remainingDurationSeconds,
    nextManeuver: next ? { maneuver: next.maneuver, progress: next.startMeters / guidance.distanceMeters, distanceMeters: Math.max(0, next.startMeters - traveled) } : null,
  };
}

export type ArrivalState = { count: number; lastSample: number | null; arrived: boolean };
export const emptyEventArrival = (): ArrivalState => ({ count: 0, lastSample: null, arrived: false });

export function updateEventArrival(state: ArrivalState, input: {
  sample: number; valid: boolean; accuracyMeters: number | null;
  remainingMeters: number; offRouteMeters: number;
  latitude: number; longitude: number; destinationLatitude: number; destinationLongitude: number;
}): ArrivalState {
  if (state.arrived) return state;
  if (!input.valid) return { ...state, count: 0 };
  if (!Number.isFinite(input.sample) || (state.lastSample !== null && input.sample <= state.lastSample)) return state;
  const directDistance = geodesicDistanceMeters(input.latitude, input.longitude, input.destinationLatitude, input.destinationLongitude);
  const near = input.accuracyMeters !== null && Number.isFinite(input.accuracyMeters) && input.accuracyMeters >= 0
    && input.accuracyMeters <= 25 && directDistance !== null && directDistance <= 45
    && Number.isFinite(input.remainingMeters) && input.remainingMeters <= 45 && input.remainingMeters >= 0
    && Number.isFinite(input.offRouteMeters) && input.offRouteMeters <= 30 && input.offRouteMeters >= 0;
  const count = near ? state.count + 1 : 0;
  return { count, lastSample: input.sample, arrived: count >= 2 };
}

export function eventVoiceCue(input: {
  arrived: boolean; guidanceAvailable: boolean;
  nextManeuver: ReturnType<typeof eventGuidanceAt>['nextManeuver'];
}) {
  if (input.arrived) return { key: 'arrival', text: 'You have arrived.' };
  const next = input.nextManeuver;
  if (!input.guidanceAvailable || !next || !Number.isFinite(next.distanceMeters)
    || next.distanceMeters > 180 || !next.maneuver.instruction.trim()) return null;
  return { key: String(next.progress), text: next.maneuver.instruction.trim() };
}
