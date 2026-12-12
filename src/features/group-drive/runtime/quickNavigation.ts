import type {
  DriveDestination,
  DriveRouteManeuver,
  DriveRouteResult,
} from '../types';
import {
  distanceToPreparedRouteEndMeters,
  geodesicDistanceMeters,
  isConfirmedNavigationArrival,
  isReliableNavigationFix,
  type NavigationFix,
  type NavigationProjectionHistory,
  projectContinuousNavigationLocation,
  prepareDriveRoute,
  projectDriveLocation,
  type PreparedDriveRoute,
} from './routeProgress';

export const QUICK_DRIVE_ARRIVAL_METERS = 50;
export const QUICK_DRIVE_REROUTE_METERS = 65;
export const QUICK_DRIVE_REROUTE_CONFIRMATIONS = 2;
export const QUICK_DRIVE_REROUTE_COOLDOWN_MS = 8_000;

export type QuickNavigationLocation = {
  latitude: number;
  longitude: number;
  heading: number | null;
  accuracy?: number | null;
  timestamp?: number;
};

export type QuickNavigationProjection = {
  remainingDistanceMeters: number;
  distanceFromRouteMeters: number;
  distanceToDestinationMeters: number;
  progressFraction: number;
  arrived: boolean;
  nextManeuver: DriveRouteManeuver | null;
  distanceToNextManeuverMeters: number | null;
};

export type QuickRerouteState = {
  offRouteConfirmations: number;
  lastRerouteAtMs: number;
  lastFixTimestamp?: number;
};

export function emptyQuickRerouteState(): QuickRerouteState {
  return { offRouteConfirmations: 0, lastRerouteAtMs: 0 };
}

export function prepareQuickRoute(route: DriveRouteResult): PreparedDriveRoute | null {
  return prepareDriveRoute(route.geometry, route.distanceMeters);
}

function maneuverProgress(
  route: PreparedDriveRoute,
  maneuver: DriveRouteManeuver,
) {
  return projectDriveLocation(route, maneuver.latitude, maneuver.longitude)?.progressFraction ?? null;
}

export function nextQuickDriveManeuver(
  route: PreparedDriveRoute,
  maneuvers: readonly DriveRouteManeuver[],
  progressFraction: number,
) {
  let candidate: { maneuver: DriveRouteManeuver; progress: number } | null = null;
  for (const maneuver of maneuvers) {
    if (maneuver.type === 'depart') continue;
    const progress = maneuverProgress(route, maneuver);
    if (progress === null || progress < progressFraction) continue;
    if (!candidate || progress < candidate.progress) {
      candidate = { maneuver, progress };
    }
  }
  return candidate;
}

export function projectQuickNavigation(
  route: PreparedDriveRoute,
  maneuvers: readonly DriveRouteManeuver[],
  location: QuickNavigationLocation,
  destination?: Pick<DriveDestination, 'latitude' | 'longitude'>,
  previous: NavigationProjectionHistory | null = null,
): QuickNavigationProjection | null {
  const projection = projectContinuousNavigationLocation(route, location, previous);
  if (!projection) return null;

  const nextManeuver = nextQuickDriveManeuver(
    route,
    maneuvers,
    projection.progressFraction,
  );
  const routeEnd = route.segments[route.segments.length - 1]?.end;
  if (!routeEnd) return null;
  const target = destination ?? { latitude: routeEnd[1], longitude: routeEnd[0] };
  const directDestinationMeters = geodesicDistanceMeters(
    location.latitude, location.longitude, target.latitude, target.longitude,
  );
  const routeEndDistance = distanceToPreparedRouteEndMeters(route, location.latitude, location.longitude);
  if (directDestinationMeters === null || routeEndDistance === null) return null;
  const remainingDistanceMeters = Math.max(
    projection.remainingMeters,
    directDestinationMeters,
    routeEndDistance,
  );
  return {
    remainingDistanceMeters,
    distanceFromRouteMeters: projection.distanceFromRouteMeters,
    distanceToDestinationMeters: directDestinationMeters,
    progressFraction: projection.progressFraction,
    arrived: isConfirmedNavigationArrival(route, projection, location, target, QUICK_DRIVE_ARRIVAL_METERS),
    nextManeuver: nextManeuver?.maneuver ?? null,
    distanceToNextManeuverMeters: nextManeuver
      ? Math.max(
          0,
          route.routeDistanceMeters
            * (nextManeuver.progress - projection.progressFraction),
        )
      : null,
  };
}

export function updateQuickRerouteState(
  current: QuickRerouteState,
  distanceFromRouteMeters: number,
  nowMs: number,
  fix?: NavigationFix,
) {
  if (fix && !isReliableNavigationFix(fix, nowMs, 50)) {
    return { state: { ...current, offRouteConfirmations: 0 }, shouldReroute: false };
  }
  if (fix?.timestamp !== undefined && current.lastFixTimestamp !== undefined
      && fix.timestamp <= current.lastFixTimestamp) {
    return { state: current, shouldReroute: false };
  }
  const offRoute = Number.isFinite(distanceFromRouteMeters)
    && distanceFromRouteMeters > QUICK_DRIVE_REROUTE_METERS + (fix?.accuracy ?? 0);
  const offRouteConfirmations = offRoute
    ? current.offRouteConfirmations + 1
    : 0;
  const cooldownReady =
    nowMs - current.lastRerouteAtMs >= QUICK_DRIVE_REROUTE_COOLDOWN_MS;
  const shouldReroute =
    cooldownReady
    && offRouteConfirmations >= QUICK_DRIVE_REROUTE_CONFIRMATIONS;

  return {
    state: {
      offRouteConfirmations: shouldReroute ? 0 : offRouteConfirmations,
      lastRerouteAtMs: shouldReroute ? nowMs : current.lastRerouteAtMs,
      lastFixTimestamp: fix?.timestamp ?? current.lastFixTimestamp,
    } satisfies QuickRerouteState,
    shouldReroute,
  };
}

export function destinationChanged(
  previous: DriveDestination | null,
  next: DriveDestination | null,
) {
  if (!previous || !next) return previous !== next;
  return previous.version !== next.version;
}

export function formatQuickRemainingDistance(meters: number | null) {
  if (meters === null || !Number.isFinite(meters)) return '—';
  // A distance is not an arrival state (especially distance to a turn).
  if (meters < 1000) return `${Math.max(0, Math.round(meters))} m`;
  const kilometers = meters / 1000;
  return `${kilometers.toFixed(kilometers < 10 ? 1 : 0)} km`;
}
