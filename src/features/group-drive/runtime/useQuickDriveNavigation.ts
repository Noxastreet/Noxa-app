import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  calculateDriveRoute,
  publishQuickDriveNavigationProgress,
} from '../api';
import type {
  DriveDestination,
  DriveRouteResult,
} from '../types';
import type { LocalNavigationLocation } from './localNavigationLocation';
import { isReliableNavigationFix, type NavigationProjectionHistory } from './routeProgress';
import {
  emptyQuickRerouteState,
  prepareQuickRoute,
  projectQuickNavigation,
  QUICK_DRIVE_REROUTE_COOLDOWN_MS,
  QUICK_DRIVE_REROUTE_METERS,
  updateQuickRerouteState,
  type QuickNavigationProjection,
  type QuickRerouteState,
} from './quickNavigation';

type QuickNavigationStatus =
  | 'idle'
  | 'locating'
  | 'routing'
  | 'navigating'
  | 'rerouting'
  | 'arrived'
  | 'error';

type Options = {
  driveSessionId: string | null;
  destination: DriveDestination | null;
  active: boolean;
  publishProgressEnabled: boolean;
  location: LocalNavigationLocation | null;
  onPlan?: (drive: string, version: number, plan: DriveRouteResult) => void;
  onRoomEnded?: () => void;
};

const PROGRESS_PUBLISH_MIN_MS = 4_500;
const PROGRESS_PUBLISH_DELTA_METERS = 15;
type RouteTarget = Pick<DriveDestination, 'version' | 'latitude' | 'longitude'>;

export function useQuickDriveNavigation({
  driveSessionId,
  destination,
  active,
  publishProgressEnabled,
  location,
  onRoomEnded,
  onPlan,
}: Options) {
  // Reconciliation can deliver a new destination object with identical
  // coordinates and version. Only a genuinely changed target owns a new route.
  const destinationVersion = destination?.version ?? null;
  const destinationLatitude = destination?.latitude ?? null;
  const destinationLongitude = destination?.longitude ?? null;
  const routeTarget = useMemo<RouteTarget | null>(() =>
    destinationVersion !== null && destinationLatitude !== null && destinationLongitude !== null
      ? { version: destinationVersion, latitude: destinationLatitude, longitude: destinationLongitude }
      : null,
    [destinationVersion, destinationLatitude, destinationLongitude],
  );
  const [route, setRoute] = useState<DriveRouteResult | null>(null);
  const [projection, setProjection] = useState<QuickNavigationProjection | null>(null);
  const [status, setStatus] = useState<QuickNavigationStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const routeRef = useRef<DriveRouteResult | null>(null);
  const preparedRouteRef = useRef<ReturnType<typeof prepareQuickRoute>>(null);
  const projectionHistoryRef = useRef<NavigationProjectionHistory | null>(null);
  const locationRef = useRef<LocalNavigationLocation | null>(null);
  const destinationRef = useRef<RouteTarget | null>(null);
  const routingPromiseRef = useRef<Promise<void> | null>(null);
  const routingAbortRef = useRef<AbortController | null>(null);
  const routeFailuresRef = useRef(0);
  const nextRetryAtRef = useRef(0);
  const routeGenerationRef = useRef(0);
  const lastRouteAttemptAtRef = useRef(0);
  const rerouteStateRef = useRef<QuickRerouteState>(emptyQuickRerouteState());
  const progressInFlightRef = useRef(false);
  const lastPublishedAtRef = useRef(0);
  const lastPublishedDistanceRef = useRef<number | null>(null);
  const lastPublishedArrivedRef = useRef(false);

  const resetRoute = useCallback(() => {
    routeGenerationRef.current += 1;
    // Detach an obsolete request; its generation guard still rejects its result.
    routingAbortRef.current?.abort();
    routingAbortRef.current = null;
    routingPromiseRef.current = null;
    routeFailuresRef.current = 0;
    nextRetryAtRef.current = 0;
    lastRouteAttemptAtRef.current = 0;
    routeRef.current = null;
    preparedRouteRef.current = null;
    projectionHistoryRef.current = null;
    rerouteStateRef.current = emptyQuickRerouteState();
    lastPublishedAtRef.current = 0;
    lastPublishedDistanceRef.current = null;
    lastPublishedArrivedRef.current = false;
    setRoute(null);
    setProjection(null);
  }, []);

  const publishProgress = useCallback(async (
    currentLocation: LocalNavigationLocation,
    currentProjection: QuickNavigationProjection,
  ) => {
    const target = destinationRef.current;
    if (!active || !publishProgressEnabled || !driveSessionId || !target || !locationRef.current || !isReliableNavigationFix(currentLocation)) return;
    // At most one request at a time; the next fresh GPS tick supplies the latest fix.
    if (progressInFlightRef.current) return;
    const generation = routeGenerationRef.current;

    const now = Date.now();
    const distanceDelta =
      lastPublishedDistanceRef.current === null
        ? Infinity
        : Math.abs(
            currentProjection.remainingDistanceMeters
              - lastPublishedDistanceRef.current,
          );
    const arrivedChanged =
      currentProjection.arrived !== lastPublishedArrivedRef.current;

    if (
      !arrivedChanged
      && now - lastPublishedAtRef.current < PROGRESS_PUBLISH_MIN_MS
      && distanceDelta < PROGRESS_PUBLISH_DELTA_METERS
    ) {
      return;
    }

    progressInFlightRef.current = true;
    lastPublishedAtRef.current = now;
    lastPublishedDistanceRef.current = currentProjection.remainingDistanceMeters;
    lastPublishedArrivedRef.current = currentProjection.arrived;

    try {
      const result = await publishQuickDriveNavigationProgress(
        driveSessionId,
        {
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
          heading: currentLocation.heading,
          destinationVersion: target.version,
          remainingDistanceMeters: currentProjection.remainingDistanceMeters,
          status: currentProjection.arrived ? 'arrived' : 'moving',
        },
      );
      if (!mountedRef.current || generation !== routeGenerationRef.current) return;
      if (result.ended) onRoomEnded?.();
    } catch (publishError) {
      if (!mountedRef.current || generation !== routeGenerationRef.current) return;
      const message = publishError instanceof Error ? publishError.message : '';
      if (/destination changed/i.test(message)) {
        resetRoute();
      }
    } finally {
      progressInFlightRef.current = false;
    }
  }, [
    active,
    driveSessionId,
    onRoomEnded,
    publishProgressEnabled,
    resetRoute,
  ]);

  // Publishing consent changes independently of route identity. Keep the
  // current publisher without making consent changes reset the route.
  const onPlanRef = useRef(onPlan);
  useEffect(() => { onPlanRef.current = onPlan; }, [onPlan]);
  const publishProgressRef = useRef(publishProgress);
  useEffect(() => { publishProgressRef.current = publishProgress; }, [publishProgress]);

  const buildRoute = useCallback(async (
    origin: LocalNavigationLocation,
    rerouting = false,
  ) => {
    const target = destinationRef.current;
    if (!active || !driveSessionId || !target || !isReliableNavigationFix(origin)) return;
    if (routingPromiseRef.current) return routingPromiseRef.current;
    if (Date.now() < nextRetryAtRef.current) return;

    const generation = ++routeGenerationRef.current;
    lastRouteAttemptAtRef.current = Date.now();
    const controller = new AbortController();
    routingAbortRef.current = controller;
    if (mountedRef.current) {
      setProjection(null);
      setStatus(rerouting ? 'rerouting' : 'routing');
      setError(null);
    }

    const promise = calculateDriveRoute([
      { latitude: origin.latitude, longitude: origin.longitude },
      { latitude: target.latitude, longitude: target.longitude },
    ], controller.signal)
      .then((nextRoute) => {
        if (
          !mountedRef.current
          || generation !== routeGenerationRef.current
          || destinationRef.current?.version !== target.version
        ) {
          return;
        }

        const prepared = prepareQuickRoute(nextRoute);
        if (!prepared) throw new Error('The route could not be prepared.');

        routeFailuresRef.current = 0;
        nextRetryAtRef.current = 0;
        routeRef.current = nextRoute;
        preparedRouteRef.current = prepared;
        projectionHistoryRef.current = null;
        rerouteStateRef.current = {
          offRouteConfirmations: 0,
          lastRerouteAtMs: Date.now(),
        };
        setRoute(nextRoute);
        onPlanRef.current?.(driveSessionId, target.version, nextRoute);

        const latest = locationRef.current;
        const nextProjection = isReliableNavigationFix(latest)
          ? projectQuickNavigation(prepared, nextRoute.maneuvers, latest, target)
          : null;
        if (latest && nextProjection && nextProjection.distanceFromRouteMeters <= 45) {
          projectionHistoryRef.current = { route: prepared, fix: latest, progressFraction: nextProjection.progressFraction, distanceFromRouteMeters: nextProjection.distanceFromRouteMeters };
        }
        const onRoad = nextProjection && nextProjection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS;
        setProjection(onRoad ? nextProjection : null);
        setStatus(!nextProjection ? 'locating' : !onRoad ? 'rerouting' : nextProjection.arrived ? 'arrived' : 'navigating');
        if (latest && nextProjection && onRoad) void publishProgressRef.current(latest, nextProjection);
      })
      .catch((routeError) => {
        if (!mountedRef.current || generation !== routeGenerationRef.current) return;
        routeFailuresRef.current += 1;
        nextRetryAtRef.current = Date.now() + Math.min(60_000, 8_000 * 2 ** Math.min(3, routeFailuresRef.current - 1));
        setProjection(null);
        setStatus('error');
        setError(routeError instanceof Error ? routeError.message : 'Route unavailable.');
      })
      .finally(() => {
        if (routingPromiseRef.current === promise) routingPromiseRef.current = null;
        if (routingAbortRef.current === controller) routingAbortRef.current = null;
      });

    routingPromiseRef.current = promise;
    return promise;
  }, [active, driveSessionId]);

  const handleLocation = useCallback((nextLocation: LocalNavigationLocation) => {
    locationRef.current = nextLocation;
    if (!isReliableNavigationFix(nextLocation)) {
      setProjection(null);
      setStatus('locating');
      rerouteStateRef.current = { ...rerouteStateRef.current, offRouteConfirmations: 0 };
      projectionHistoryRef.current = null;
      return;
    }
    // Keep the rerouting state visible until the replacement request settles.
    if (routingPromiseRef.current) return;

    const prepared = preparedRouteRef.current;
    const currentRoute = routeRef.current;
    if (!prepared || !currentRoute) {
      if (Date.now() - lastRouteAttemptAtRef.current >= QUICK_DRIVE_REROUTE_COOLDOWN_MS) {
        void buildRoute(nextLocation, false);
      }
      return;
    }

    const nextProjection = projectQuickNavigation(
      prepared,
      currentRoute.maneuvers,
      nextLocation,
      destinationRef.current ?? undefined,
      projectionHistoryRef.current,
    );
    if (!nextProjection) return;
    const onRoad = nextProjection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS;
    if (nextProjection.distanceFromRouteMeters <= 45) {
      projectionHistoryRef.current = { route: prepared, fix: nextLocation, progressFraction: nextProjection.progressFraction, distanceFromRouteMeters: nextProjection.distanceFromRouteMeters };
    }

    if (mountedRef.current) {
      setProjection(onRoad ? nextProjection : null);
      setStatus(onRoad ? (nextProjection.arrived ? 'arrived' : 'navigating') : 'rerouting');
      if (onRoad) setError(null);
    }

    if (onRoad) void publishProgressRef.current(nextLocation, nextProjection);
    if (nextProjection.arrived) return;

    const reroute = updateQuickRerouteState(
      rerouteStateRef.current,
      nextProjection.distanceFromRouteMeters,
      Date.now(),
      nextLocation,
    );
    rerouteStateRef.current = reroute.state;
    if (reroute.shouldReroute && Date.now() >= nextRetryAtRef.current) void buildRoute(nextLocation, true);
  }, [buildRoute]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      routingAbortRef.current?.abort();
      routeGenerationRef.current += 1;
    };
  }, []);

  useEffect(() => { locationRef.current = location; }, [location]);

  useEffect(() => {
    destinationRef.current = routeTarget;
    resetRoute();

    if (!active || !driveSessionId || !routeTarget) {
      setStatus('idle');
      setError(null);
      return;
    }

    const current = locationRef.current;
    if (!isReliableNavigationFix(current)) {
      setStatus('locating');
      setError(null);
      return;
    }

    void buildRoute(current, false);
  }, [
    active,
    buildRoute,
    routeTarget,
    driveSessionId,
    resetRoute,
  ]);

  useEffect(() => {
    if (!active || !driveSessionId || !routeTarget) return;
    if (!location) {
      // Permission revocation or unavailable GPS must never keep publishing
      // arrival/progress from an old position. Retain the road geometry only.
      setProjection(null);
      setStatus('locating');
      rerouteStateRef.current = { ...rerouteStateRef.current, offRouteConfirmations: 0 };
      projectionHistoryRef.current = null;
      return;
    }
    handleLocation(location);
  }, [
    active,
    routeTarget,
    driveSessionId,
    handleLocation,
    location,
  ]);

  useEffect(() => {
    if (!active || !driveSessionId || !routeTarget) return;
    // Native location callbacks may stop entirely when GPS is lost. Age the
    // last fix even without a render or a new callback; never retain turn
    // instructions or arrival progress from an expired fix.
    const timer = setInterval(() => {
      const current = locationRef.current;
      if (!isReliableNavigationFix(current)) {
        setProjection(null);
        setStatus('locating');
        rerouteStateRef.current = { ...rerouteStateRef.current, offRouteConfirmations: 0 };
        projectionHistoryRef.current = null;
        return;
      }
      if (!routeRef.current && !routingPromiseRef.current
        && Date.now() - lastRouteAttemptAtRef.current >= QUICK_DRIVE_REROUTE_COOLDOWN_MS) {
        void buildRoute(current, false);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [active, driveSessionId, routeTarget, buildRoute]);

  const retry = useCallback(() => {
    const current = locationRef.current;
    if (current) void buildRoute(current, true);
  }, [buildRoute]);

  return {
    route,
    location,
    projection,
    status,
    error,
    retry,
  };
}
