import { useLanguage } from '@/src/i18n/language';
import Mapbox, {
  Camera,
  CircleLayer,
  Image as MapboxImage,
  Images,
  LineLayer,
  LocationPuck,
  MapView,
  MarkerView,
  ShapeSource,
  StyleImport,
  SymbolLayer,
  UserTrackingMode,
} from "@rnmapbox/maps";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import {
  type ElementRef,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { cityFrame, previewPadding, selectionFrame, type CityFrame } from "./selectionCamera";
import { animations } from "@/src/theme/animations";
import Svg, { Path as SvgPath } from "react-native-svg";

import { geometry, colors, radius, spacing } from "@/src/theme";

import {
  createDriverFeatureCollection,
  createEventFeatureCollection,
  createRouteFeature,
  toPosition,
} from "./geojson";
import {
  MAPBOX_ACCESS_TOKEN,
  isValidCoordinate,
  NOXA_MAPBOX_DEFAULT_ZOOM,
  NOXA_MAPBOX_LIVE_STYLE_URL,
} from "./config";
import type {
  LiveMapHandle,
  MapRegion,
  MapboxLiveMapProps,
} from "./types";

const DEFAULT_ZOOM = NOXA_MAPBOX_DEFAULT_ZOOM;
const ROUTE_FOLLOW_ZOOM = 16.5;
const ROUTE_FOLLOW_PITCH = 54;
const ROUTE_MODE_PITCH = 48;
const DRIVER_CLUSTER_LIMIT = 80;
const COURSE_BEARING_ENTER_SPEED_MPS = 1.5;
const COURSE_BEARING_EXIT_SPEED_MPS = 0.8;
const FOLLOW_RECOVERY_DELAY_MS = 350;
const FOLLOW_REARM_MS = 100;
const FOLLOW_RECOVERY_LIMIT = 2;
const STANDARD_BASEMAP_CONFIG = {
  lightPreset: "night" as const,
  // Keep the aggregate flag for older Standard behavior, and explicitly
  // enable each supported 3D family so a Standard style update cannot
  // silently leave the basemap visually flat.
  show3dObjects: true,
  show3dBuildings: true,
  show3dFacades: true,
  show3dLandmarks: true,
  show3dTrees: true,
};
// Keep the familiar 3D Home Map; simplify only the active driving presentation.
const DRIVING_BASEMAP_CONFIG = {
  ...STANDARD_BASEMAP_CONFIG,
  show3dObjects: false,
  show3dBuildings: false,
  show3dFacades: false,
  show3dLandmarks: false,
  show3dTrees: false,
  showPointOfInterestLabels: false,
  showTransitLabels: false,
  showRoadLabels: true,
};

const NOXA_LOCATION_ARROW_IMAGE = "noxa-location-arrow";
const NOXA_LOCATION_TRANSPARENT_IMAGE = "noxa-location-transparent";

function NoxaNavigationArrowAsset() {
  return (
    <View
      collapsable={false}
      style={{
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg height={44} width={44} viewBox="0 0 44 44">
        <SvgPath
          d="M22 3.5L37 37L22 31.8L7 37L22 3.5Z"
          fill={colors.routeActive}
          stroke={colors.white}
          strokeLinejoin="round"
          strokeWidth={2.5}
        />
        <SvgPath
          d="M22 12L28 29L22 26.8L16 29L22 12Z"
          fill={colors.text}
        />
      </Svg>
    </View>
  );
}

function eventIconName(
  category: string | null | undefined,
): keyof typeof Ionicons.glyphMap {
  switch (category) {
    case "social":
      return "people";
    case "meet":
      return "car-sport";
    case "drive":
      return "navigate";
    case "track":
      return "speedometer";
    case "drift":
      return "flame";
    case "drag":
      return "flash";
    case "rally":
      return "map";
    case "offroad":
      return "trail-sign";
    case "show":
      return "trophy";
    default:
      return "flag";
  }
}

function distanceBetweenMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const earthRadius = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const latitude1 = toRadians(a.latitude);
  const latitude2 = toRadians(b.latitude);
  const h =
    Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

function formatDriverDistance(distanceMeters: number) {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return null;
  if (distanceMeters < 1000) {
    const rounded = Math.max(10, Math.round(distanceMeters / 10) * 10);
    return `${rounded} m`;
  }
  if (distanceMeters < 10_000) return `${(distanceMeters / 1000).toFixed(1)} km`;
  return `${Math.round(distanceMeters / 1000)} km`;
}

if (MAPBOX_ACCESS_TOKEN) {
  Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);
}

export const MapboxLiveMap = forwardRef<LiveMapHandle, MapboxLiveMapProps>(
  (
    {
      initialRegion,
      driverLocation,
      activeDrivers,
      events,
      route,
      routeDestination = null,
      isDestinationPicking = false,
      onMapPress,
      selectedEventId,
      selectedDriverId = null,
      selectionFocusEnabled = false,
      selectionReturnEnabled = false,
      selectionBottomExcess = 0,
      mapFilter,
      isRouteMode,
      drivingMode = false,
      drivingOrnamentBottom = 84,
      followUserLocation,
      onFollowUserLocationChange,
      onUserPan,
      onUserLocationChange,
      onLocalMotion,
      onDriverPress,
      onEventPress,
    },
    ref,
  ) => {
    const { t } = useLanguage();
    const reduced = useReducedMotion();
    const viewportHeight = useRef(0);
    const cameraPose = useRef<Parameters<typeof cityFrame>[0] | null>(null);
    const beforePreview = useRef<CityFrame | null>(null);
    const framedSelection = useRef<string | null>(null);
    const selectionKey = selectedDriverId ? 'driver:' + selectedDriverId : selectedEventId ? 'event:' + selectedEventId : null;
    const cameraRef = useRef<ElementRef<typeof Camera> | null>(null);
    const [isLoaded, setIsLoaded] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [useCourseBearing, setUseCourseBearing] = useState(false);
    const pendingCameraCommand = useRef<(() => void) | null>(null);
    const [nativeFollowSuspended, setNativeFollowSuspended] = useState(false);
    const followRecoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const followRecoveryAttempts = useRef(0);
    const followIntent = useRef(false);
    const userGestureActive = useRef(false);
    const wantsNativeFollow = followUserLocation && Boolean(driverLocation);

    const cancelFollowRecovery = useCallback(() => {
      if (followRecoveryTimer.current !== null) clearTimeout(followRecoveryTimer.current);
      followRecoveryTimer.current = null;
      setNativeFollowSuspended(false);
    }, []);

    useEffect(() => {
      followIntent.current = wantsNativeFollow;
      followRecoveryAttempts.current = 0;
      userGestureActive.current = false;
      cancelFollowRecovery();
      return () => {
        followIntent.current = false;
        if (followRecoveryTimer.current !== null) clearTimeout(followRecoveryTimer.current);
        followRecoveryTimer.current = null;
      };
    }, [wantsNativeFollow, cancelFollowRecovery]);

    const recoverNativeFollow = useCallback(() => {
      if (!followIntent.current || userGestureActive.current || pendingCameraCommand.current
          || followRecoveryTimer.current !== null || followRecoveryAttempts.current >= FOLLOW_RECOVERY_LIMIT) return;
      followRecoveryTimer.current = setTimeout(() => {
        followRecoveryTimer.current = null;
        if (!followIntent.current || userGestureActive.current || pendingCameraCommand.current) return;
        followRecoveryAttempts.current += 1;
        setNativeFollowSuspended(true);
        followRecoveryTimer.current = setTimeout(() => {
          followRecoveryTimer.current = null;
          setNativeFollowSuspended(false);
        }, FOLLOW_REARM_MS);
      }, FOLLOW_RECOVERY_DELAY_MS);
    }, []);


    useEffect(() => {
      if (followUserLocation) return;
      const command = pendingCameraCommand.current;
      pendingCameraCommand.current = null;
      if (!command) return;
      const frame = requestAnimationFrame(command);
      return () => cancelAnimationFrame(frame);
    }, [followUserLocation]);

    // React has committed the selected card and released native follow.
    // Realtime coordinates may change while the card stays open. Never chase them.
    useEffect(() => {
      const blocked = isRouteMode || drivingMode || isDestinationPicking || followUserLocation;
      if (!selectionKey || !selectionFocusEnabled || blocked) {
        const previous = beforePreview.current;
        beforePreview.current = null;
        framedSelection.current = selectionKey;
        if (!selectionKey && selectionReturnEnabled && previous && !blocked && isLoaded) {
          cameraRef.current?.setCamera({
            ...previous,
            padding: previewPadding(0, viewportHeight.current),
            animationMode: reduced ? "none" : "easeTo",
            animationDuration: reduced ? 0 : animations.entrance,
          });
        }
        return;
      }
      if (!isLoaded || framedSelection.current === selectionKey || selectionBottomExcess === null) return;
      const driver = selectedDriverId ? activeDrivers.find(row => row.user_id === selectedDriverId) : null;
      const target = selectedDriverId ? driver : events.find(row => row.id === selectedEventId);
      if (!target || !isValidCoordinate(target)) return;
      const frame = requestAnimationFrame(() => {
        if (framedSelection.current === selectionKey || !cameraRef.current) return;
        // Preserve the city framing across A → B, not the intermediate view of A.
        if (!beforePreview.current && cameraPose.current) {
          beforePreview.current = cityFrame(cameraPose.current);
        }
        framedSelection.current = selectionKey;
        const subject = driver ? (driver.is_relevant ? "friend" : "driver") : "event";
        cameraRef.current.setCamera({
          centerCoordinate: toPosition(target),
          padding: previewPadding(selectionBottomExcess, viewportHeight.current),
          ...selectionFrame(subject, cameraPose.current?.zoom ?? DEFAULT_ZOOM, reduced),
        });
      });
      return () => cancelAnimationFrame(frame);
    }, [activeDrivers, drivingMode, events, followUserLocation, isDestinationPicking, isLoaded, isRouteMode,
      reduced, selectedDriverId, selectedEventId, selectionBottomExcess, selectionFocusEnabled, selectionKey, selectionReturnEnabled]);

    const driverFeatures = useMemo(
      () => createDriverFeatureCollection(activeDrivers, selectedDriverId),
      [activeDrivers, selectedDriverId],
    );
    const eventFeatures = useMemo(
      () => createEventFeatureCollection(events, selectedEventId),
      [events, selectedEventId],
    );
    // Drive Together refreshes its overlay as GPS changes. Serialize the path
    // only when the routing engine actually replaces the coordinate array.
    const routeCoordinates = route?.coordinates;
    const routeFeature = useMemo(() => createRouteFeature(
      routeCoordinates ? { coordinates: routeCoordinates } : null,
    ), [routeCoordinates]);
    const routeShape = useMemo<
      GeoJSON.FeatureCollection<GeoJSON.LineString> | null
    >(
      () =>
        routeFeature
          ? {
              type: "FeatureCollection",
              features: [routeFeature],
            }
          : null,
      [routeFeature],
    );
    const routeRenderKey = useMemo(() => {
      const coordinates = routeFeature?.geometry.coordinates;
      if (!coordinates || coordinates.length < 2) return null;
      const first = coordinates[0];
      const last = coordinates[coordinates.length - 1];
      return [
        coordinates.length,
        first[0],
        first[1],
        last[0],
        last[1],
      ].join(":");
    }, [routeFeature]);
    const shouldClusterDrivers = activeDrivers.length >= DRIVER_CLUSTER_LIMIT;
    // Native marker children retain their element identity across unrelated UI ticks.
    // GPS metadata (timestamp/accuracy) does not affect a marker's displayed distance.
    const driverLatitude = driverLocation?.latitude;
    const driverLongitude = driverLocation?.longitude;
    const driverMarkers = useMemo(() => (
      mapFilter !== "events" && !shouldClusterDrivers
            ? activeDrivers.map((driver) => {
                const distanceLabel = driverLatitude !== undefined && driverLongitude !== undefined
                  ? formatDriverDistance(distanceBetweenMeters({ latitude: driverLatitude, longitude: driverLongitude }, driver))
                  : null;
                return (
                  <MarkerView
                    allowOverlap
                    allowOverlapWithPuck
                    anchor={{ x: 0.2, y: 0.5 }}
                    coordinate={toPosition(driver)}
                    isSelected={selectedDriverId === driver.user_id}
                    key={driver.user_id}
                  >
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedDriverId === driver.user_id }}
                      accessibilityLabel={`${driver.label} is visible on the NOXA map`}
                      activeOpacity={0.82}
                      onPress={() => onDriverPress(driver.user_id)}
                      style={styles.driverHitTarget}
                    >
                      <View style={styles.driverMarkerShell}>
                        {distanceLabel ? (
                          <View pointerEvents="none" style={styles.driverDistancePill}>
                            <Text numberOfLines={1} style={styles.driverDistanceText}>
                              {distanceLabel}
                            </Text>
                          </View>
                        ) : null}
                        <View style={[
                          styles.driverMarker,
                          driver.is_relevant && styles.driverMarkerRelevant,
                          selectedDriverId === driver.user_id && styles.driverMarkerSelected,
                          driver.is_dimmed && selectedDriverId !== driver.user_id && styles.driverMarkerDimmed,
                        ]}>
                          <View style={styles.driverMarkerAccent} />
                          {driver.avatar_url ? (
                            <Image
                              contentFit="cover"
                              source={{ uri: driver.avatar_url }}
                              style={styles.driverAvatar}
                            />
                          ) : (
                            <Ionicons name="person" size={15} color={colors.text} />
                          )}
                        </View>
                      </View>
                    </TouchableOpacity>
                  </MarkerView>
                );
              })
            : null
    ), [activeDrivers, driverLatitude, driverLongitude, mapFilter, onDriverPress, selectedDriverId, shouldClusterDrivers]);
    const eventMarkers = useMemo(() => (
      mapFilter !== "drivers" || isRouteMode
            ? events.map((event) => (
                <MarkerView
                  allowOverlap
                  anchor={{ x: 0.5, y: 0.5 }}
                  coordinate={toPosition(event)}
                  isSelected={selectedEventId === event.id}
                  key={event.id}
                >
                  <TouchableOpacity accessibilityRole="button"
                    accessibilityLabel={event.title}
                    accessibilityState={{ selected: selectedEventId === event.id }}
                    activeOpacity={0.82}
                    onPress={() => onEventPress(event)}
                    style={styles.eventMarkerPressTarget}
                  >
                    <View
                      style={[
                        styles.markerDot,
                        selectedEventId === event.id && styles.markerDotSelected,
                        isRouteMode && selectedEventId && selectedEventId !== event.id && styles.secondaryEvent,
                      ]}
                    >
                      <Ionicons
                        name={isRouteMode && selectedEventId === event.id ? "flag" : eventIconName(event.category)}
                        size={15}
                        color={colors.text}
                      />
                    </View>
                  </TouchableOpacity>
                </MarkerView>
              ))
            : null
    ), [events, isRouteMode, mapFilter, onEventPress, selectedEventId]);


    const animateToRegion = useCallback(
      (region: MapRegion, duration = 550) => {
        const command = () => cameraRef.current?.setCamera({
          centerCoordinate: toPosition(region),
          padding: previewPadding(0, viewportHeight.current),
          zoomLevel: DEFAULT_ZOOM,
          pitch: isRouteMode ? ROUTE_MODE_PITCH : 28,
          animationDuration: reduced ? 0 : duration,
          animationMode: reduced ? "none" : "easeTo",
        });
        if (followUserLocation) {
          pendingCameraCommand.current = command;
          onFollowUserLocationChange(false);
          return;
        }
        pendingCameraCommand.current = null;
        command();
      },
      [followUserLocation, isRouteMode, onFollowUserLocationChange, reduced],
    );

    const fitToCoordinates: LiveMapHandle["fitToCoordinates"] = useCallback(
      (points, options) => {
        const validPoints = points.filter(
          (point) =>
            Number.isFinite(point.latitude) &&
            point.latitude >= -90 &&
            point.latitude <= 90 &&
            Number.isFinite(point.longitude) &&
            point.longitude >= -180 &&
            point.longitude <= 180,
        );
        if (validPoints.length < 2) return;
        const longitudes = validPoints.map((point) => point.longitude);
        const latitudes = validPoints.map((point) => point.latitude);
        const command = () => cameraRef.current?.setCamera({
          bounds: {
            ne: [Math.max(...longitudes), Math.max(...latitudes)],
            sw: [Math.min(...longitudes), Math.min(...latitudes)],
          },
          padding: {
            paddingTop: options?.edgePadding?.top ?? 96,
            paddingRight: options?.edgePadding?.right ?? spacing.xl,
            paddingBottom: options?.edgePadding?.bottom ?? 210,
            paddingLeft: options?.edgePadding?.left ?? spacing.xl,
          },
          pitch: isRouteMode ? 50 : 26,
          animationDuration: reduced || options?.animated === false ? 0 : 650,
          animationMode: reduced || options?.animated === false ? "none" : "easeTo",
        });
        if (followUserLocation) {
          pendingCameraCommand.current = command;
          onFollowUserLocationChange(false);
          return;
        }
        pendingCameraCommand.current = null;
        command();
      },
      [followUserLocation, isRouteMode, onFollowUserLocationChange, reduced],
    );

    useImperativeHandle(
      ref,
      () => ({
        animateToRegion,
        fitToCoordinates,
      }),
      [animateToRegion, fitToCoordinates],
    );

    const onDriverSourcePress = useCallback(
      (feature: GeoJSON.Feature) => {
        if (feature.geometry.type !== "Point") return;
        const id = feature.properties?.id;
        if (typeof id === "string") onDriverPress(id);
      },
      [onDriverPress],
    );

    const onEventSourcePress = useCallback(
      (feature: GeoJSON.Feature) => {
        if (feature.geometry.type !== "Point") return;
        const id = feature.properties?.id;
        const event = typeof id === "string"
          ? events.find((candidate) => candidate.id === id)
          : null;
        if (event) onEventPress(event);
      },
      [events, onEventPress],
    );

    if (!MAPBOX_ACCESS_TOKEN) {
      return (
        <View style={styles.stateView}>
          <Text style={styles.stateTitle}>{t("Mapbox token missing")}</Text>
          <Text style={styles.stateBody}>
            {t("Set EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN for the native map runtime.")}
          </Text>
        </View>
      );
    }

    return (
      <View style={StyleSheet.absoluteFillObject}
        onLayout={({ nativeEvent }) => { viewportHeight.current = nativeEvent.layout.height; }}>
        <MapView
          attributionEnabled
          attributionPosition={{ bottom: drivingMode ? drivingOrnamentBottom : 84, left: 8 }}
          compassEnabled={false}
          logoEnabled
          logoPosition={{ bottom: drivingMode ? drivingOrnamentBottom : 84, right: 8 }}
          onDidFinishLoadingMap={() => {
            setHasError(false);
            setIsLoaded(true);
          }}
          onDidFinishLoadingStyle={() => {
            setHasError(false);
            setIsLoaded(true);
          }}
          onMapLoadingError={() => {
            if (!isLoaded) setHasError(true);
          }}
          onPress={(event) => {
            if (!isDestinationPicking || !onMapPress) return;
            const coordinates = event.geometry?.coordinates;
            if (!Array.isArray(coordinates) || coordinates.length < 2) return;
            const longitude = Number(coordinates[0]);
            const latitude = Number(coordinates[1]);
            if (
              !Number.isFinite(latitude)
              || !Number.isFinite(longitude)
              || latitude < -90
              || latitude > 90
              || longitude < -180
              || longitude > 180
            ) {
              return;
            }
            onMapPress({ latitude, longitude });
          }}
          onUserLocationUpdate={(location) => {
            const latitude = Number(location.coords.latitude);
            const longitude = Number(location.coords.longitude);
            const speed = Number(location.coords.speed);

            if (Number.isFinite(speed) && speed >= 0) {
              setUseCourseBearing((current) =>
                current
                  ? speed >= COURSE_BEARING_EXIT_SPEED_MPS
                  : speed >= COURSE_BEARING_ENTER_SPEED_MPS,
              );
            }

            if (
              (!onUserLocationChange && !onLocalMotion)
              || !Number.isFinite(latitude)
              || !Number.isFinite(longitude)
              || latitude < -90
              || latitude > 90
              || longitude < -180
              || longitude > 180
            ) {
              return;
            }
            const rawTimestamp = Number(location.timestamp);
            const timestamp = Number.isFinite(rawTimestamp) && rawTimestamp > 0
              ? (rawTimestamp < 1e12 ? rawTimestamp * 1000 : rawTimestamp)
              : undefined;
            const accuracy = location.coords.accuracy;
            if (onUserLocationChange) onUserLocationChange({ latitude, longitude, timestamp, accuracy });
            // Keep the device's speed separate from points passed to routing or shared with others.
            if (onLocalMotion && AppState.currentState === 'active' && timestamp && typeof accuracy === 'number'
              && typeof location.coords.speed === 'number') {
              onLocalMotion({ timestamp, accuracy, metersPerSecond: location.coords.speed });
            }
          }}
          onCameraChanged={(state) => {
            cameraPose.current = state.properties;
            if (state.gestures.isGestureActive) {
              beforePreview.current = null;
              framedSelection.current = selectionKey;
              userGestureActive.current = true;
              followIntent.current = false;
              cancelFollowRecovery();
              pendingCameraCommand.current = null;
              onUserPan();
              if (followUserLocation) {
                onFollowUserLocationChange(false);
              }
            }
          }}
          pitchEnabled
          projection="mercator"
          rotateEnabled
          scaleBarEnabled={false}
          style={StyleSheet.absoluteFillObject}
          styleURL={NOXA_MAPBOX_LIVE_STYLE_URL}
        >
          <StyleImport
            key={isLoaded ? "noxa-standard-3d-loaded" : "noxa-standard-3d-initial"}
            config={drivingMode ? DRIVING_BASEMAP_CONFIG : STANDARD_BASEMAP_CONFIG}
            existing={true}
            id="basemap"
          />

          <Images>
            <MapboxImage name={NOXA_LOCATION_ARROW_IMAGE}>
              <NoxaNavigationArrowAsset />
            </MapboxImage>

            <MapboxImage name={NOXA_LOCATION_TRANSPARENT_IMAGE}>
              <View
                collapsable={false}
                style={{
                  width: 2,
                  height: 2,
                  backgroundColor: "transparent",
                }}
              />
            </MapboxImage>
          </Images>

          <Camera
            ref={cameraRef}
            animationDuration={reduced ? 0 : 650}
            animationMode={reduced ? "none" : "easeTo"}
            defaultSettings={{
              centerCoordinate: toPosition(initialRegion),
              zoomLevel: DEFAULT_ZOOM,
              pitch: isRouteMode ? ROUTE_MODE_PITCH : 28,
            }}
            followPadding={{
              paddingTop: isRouteMode ? 220 : 100,
              paddingRight: spacing.xl,
              paddingBottom: isRouteMode ? 110 : 100,
              paddingLeft: spacing.xl,
            }}
            followPitch={isRouteMode ? ROUTE_FOLLOW_PITCH : 28}
            followUserLocation={followUserLocation && Boolean(driverLocation) && !nativeFollowSuspended}
            followUserMode={isRouteMode && useCourseBearing ? UserTrackingMode.FollowWithCourse : UserTrackingMode.Follow}
            followZoomLevel={isRouteMode ? ROUTE_FOLLOW_ZOOM : DEFAULT_ZOOM}
            onUserTrackingModeChange={(event) => {
              // Native transitions (including a course-mode change) are not user intent.
              // Only explicit camera commands and actual gestures release app-level follow.
              if (!event.nativeEvent.payload.followUserLocation && isLoaded) {
                recoverNativeFollow();
              }
            }}
          />

          <LocationPuck
            bearingImage={NOXA_LOCATION_ARROW_IMAGE}
            puckBearing={isRouteMode && useCourseBearing ? "course" : "heading"}
            puckBearingEnabled
            pulsing={{ color: colors.primary, isEnabled: !reduced && !drivingMode, radius: 34 }}
            scale={drivingMode ? 1 : isRouteMode ? 0.84 : 0.74}
            shadowImage={NOXA_LOCATION_TRANSPARENT_IMAGE}
            topImage={NOXA_LOCATION_TRANSPARENT_IMAGE}
            visible={Boolean(driverLocation)}
          />

          {mapFilter !== "events" ? (
            <ShapeSource
              cluster={shouldClusterDrivers}
              clusterMaxZoomLevel={14}
              clusterRadius={42}
              hitbox={{ width: 48, height: 48 }}
              id="noxa-drivers-source"
              onPress={(event) => {
                const feature = event.features[0];
                if (feature?.properties?.cluster) return;
                if (feature?.geometry.type === "Point") {
                  onDriverSourcePress(feature);
                }
              }}
              shape={driverFeatures}
            >
              <CircleLayer
                filter={["has", "point_count"]}
                id="noxa-driver-clusters"
                style={{
                  circleColor: "rgba(200,16,46,0.88)",
                  circleRadius: ["step", ["get", "point_count"], 18, 12, 23, 40, 29],
                  circleStrokeColor: "rgba(255,255,255,0.28)",
                  circleStrokeWidth: 1.5,
                }}
              />
              <SymbolLayer
                filter={["has", "point_count"]}
                id="noxa-driver-cluster-count"
                style={{
                  textColor: colors.text,
                  textField: ["get", "point_count_abbreviated"],
                  textSize: 11,
                  textFont: ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
                }}
              />
              <CircleLayer
                filter={["!", ["has", "point_count"]]}
                id="noxa-driver-glow"
                style={{
                  circleColor: [
                    "case",
                    ["==", ["get", "selected"], true],
                    "rgba(255,255,255,0.18)",
                    "rgba(200,16,46,0.22)",
                  ],
                  circleRadius: [
                    "case",
                    ["==", ["get", "selected"], true],
                    22,
                    18,
                  ],
                  circleStrokeColor: [
                    "case",
                    ["==", ["get", "selected"], true],
                    "rgba(255,255,255,0.64)",
                    "rgba(200,16,46,0.34)",
                  ],
                  circleStrokeWidth: [
                    "case",
                    ["==", ["get", "selected"], true],
                    2,
                    1,
                  ],
                }}
              />
            </ShapeSource>
          ) : null}

          {driverMarkers}

          {mapFilter !== "drivers" || isRouteMode ? (
            <ShapeSource
              hitbox={{ width: 48, height: 48 }}
              id="noxa-events-source"
              onPress={(event) => {
                const feature = event.features[0];
                if (feature?.geometry.type === "Point") onEventSourcePress(feature);
              }}
              shape={eventFeatures}
            >
              <CircleLayer
                id="noxa-event-halo"
                style={{
                  circleColor: [
                    "case",
                    ["==", ["get", "selected"], true],
                    "rgba(255,255,255,0.20)",
                    "rgba(200,16,46,0.24)",
                  ],
                  circleRadius: [
                    "case",
                    ["==", ["get", "selected"], true],
                    24,
                    16,
                  ],
                  circleStrokeColor: colors.text,
                  circleStrokeWidth: ["case", ["==", ["get", "selected"], true], 1, 0],
                  circleStrokeOpacity: 0.6,
                }}
              />
            </ShapeSource>
          ) : null}

          {eventMarkers}
          {routeDestination ? (
            <MarkerView
              allowOverlap
              anchor={{ x: 0.5, y: 1 }}
              coordinate={toPosition(routeDestination)}
            >
              <View
                accessibilityLabel={t("Drive Together destination")}
                collapsable={false}
                style={styles.destinationMarker}
              >
                <Ionicons name="flag" size={17} color={colors.text} />
              </View>
            </MarkerView>
          ) : null}

          {routeShape && routeRenderKey ? (
            <ShapeSource
              id="noxa-route-source"
              lineMetrics
              key={`noxa-route-source:${routeRenderKey}`}
              shape={routeShape}
            >
              <LineLayer
                id="noxa-route-casing"
                slot="top"
                style={{
                  lineEmissiveStrength: 1,
                  lineCap: "round",
                  lineColor: "rgba(6,6,10,0.94)",
                  lineJoin: "round",
                  ...(drivingMode ? { lineWidth: 13 } : {
                    lineWidth: ["interpolate", ["linear"], ["zoom"], 10, 7, 14, 10, 16.5, 13],
                  }),
                }}
              />
              <LineLayer
                key={drivingMode ? "guidance" : "preview"}
                id="noxa-route-line"
                slot="top"
                style={{
                  lineEmissiveStrength: 1,
                  lineCap: "round",
                  lineColor: colors.routeActive,
                  lineJoin: "round",
                  lineOpacity: 1,
                  ...(drivingMode ? { lineWidth: 8.5 } : {
                    lineGradient: [
                      "interpolate", ["linear"], ["line-progress"],
                      0, colors.textAccent, 0.35, colors.routeActive, 1, colors.primaryHover,
                    ],
                    lineWidth: ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 6, 16.5, 8.5],
                  }),
                }}
              />
            </ShapeSource>
          ) : null}

        </MapView>

        {!isLoaded && !hasError ? (
          <View pointerEvents="none" style={styles.loadingOverlay}>
            <ActivityIndicator color={colors.primary} size="small" />
          </View>
        ) : null}

        {hasError ? (
          <View pointerEvents="box-none" style={styles.errorOverlay}>
            <View style={styles.errorCard}>
              <Text style={styles.stateTitle}>{t("Map unavailable")}</Text>
              <Text style={styles.stateBody}>
                {t("Check the Mapbox token and native build configuration.")}
              </Text>
            </View>
          </View>
        ) : null}

      </View>
    );
  },
);

MapboxLiveMap.displayName = "MapboxLiveMap";

const styles = StyleSheet.create({
  driverHitTarget: { width: 110, height: geometry.controlHeight.compact, alignItems: 'flex-start', justifyContent: 'center' },
  driverMarkerShell: { width: 110, height: geometry.controlHeight.compact, alignItems: 'flex-start', justifyContent: 'center', paddingLeft: 4 },
  driverDistancePill: { position: 'absolute', left: 47, top: 10, minWidth: 44, maxWidth: 63, height: 24, justifyContent: 'center', paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: 'rgba(6,6,10,0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  driverDistanceText: { color: colors.text, fontSize: 10, fontWeight: '900', letterSpacing: 0.1 },
  stateView: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  stateTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },
  stateBody: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
  loadingOverlay: {
    position: "absolute",
    left: spacing.md,
    bottom: 118,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: "rgba(12,12,16,0.84)",
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  errorCard: {
    maxWidth: 280,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: "rgba(12,12,16,0.94)",
  },
  driverMarker: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: "rgba(17,17,22,0.96)",
    shadowColor: colors.black,
    shadowOpacity: 0.42,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  driverMarkerRelevant: {
    borderColor: colors.primaryHover,
    transform: [{ scale: 1.08 }],
  },
  driverMarkerSelected: {
    borderColor: colors.text,
    borderWidth: 2.5,
    transform: [{ scale: 1.16 }],
    shadowOpacity: 0.58,
    shadowRadius: 10,
    elevation: 7,
  },
  driverMarkerDimmed: {
    opacity: 0.38,
    borderColor: colors.borderStrong,
    shadowOpacity: 0.12,
    elevation: 1,
  },
  driverMarkerAccent: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.surface,
    backgroundColor: colors.success,
  },
  driverAvatar: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
  },
  destinationMarker: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: colors.primary,
    shadowColor: colors.black,
    shadowOpacity: 0.5,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  eventMarkerPressTarget: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  markerDot: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(17,17,22,0.96)",
    shadowColor: colors.black,
    shadowOpacity: 0.4,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  secondaryEvent: { opacity: 0.52 },
  markerDotSelected: {
    borderColor: "rgba(255,255,255,0.82)",
    backgroundColor: colors.primary,
    shadowColor: colors.primaryHover,
    shadowOpacity: 0.5,
    shadowRadius: 9,
    transform: [{ scale: 1.1 }],
  },
});
