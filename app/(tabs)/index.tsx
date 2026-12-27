import { useVerifiedMeets } from "@/src/features/mapbox/useVerifiedMeets";
import { DriveLight, DriveStatusLine } from "@/src/features/group-drive/components/DriveMoments";
import { useLanguage, getLanguage, translate, localeFor } from '@/src/i18n/language';
import { NotificationBell } from '@/src/features/notifications/NotificationBell';
import { equalScalarRows, retainEqualSnapshot } from '@/src/features/mapbox/stableSnapshot';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { HomeEvents } from "@/src/features/mapbox/HomeEvents";
import { takeLink } from "@/src/features/social/links";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  NoxaButton,
  NoxaConfirmationSheet,
  NoxaIconButton,
  NoxaSurface,
} from "@/src/components/ui";
import { LiveDrivePermissionRecoverySheet } from "@/src/features/map/LiveDrivePermissionRecoverySheet";
import { MapDriverCard } from "@/src/features/map/MapDriverCard";
import {
  createDriverBroadcastTopic,
  DRIVER_BROADCAST_ANIMATION_MS,
  DRIVER_BROADCAST_ANIMATION_TICK_MS,
  DRIVER_BROADCAST_EVENT,
  DRIVER_BROADCAST_LEAVE_EVENT,
  DRIVER_BROADCAST_SEND_MS,
  driverSnapshotJitterMs,
  interpolateDriverPoint,
  selectLiveDriverPeers,
  parseDriverBroadcastPayload,
} from "@/src/features/map/liveDriverBroadcast";
import {
  DriveTogetherMapLayer,
  type DriveTogetherDestinationSeed,
  type DriveTogetherNavigationOverlay,
} from "@/src/features/group-drive/DriveTogetherMapLayer";
import {
  prepareDriveRoute,
  isReliableNavigationFix,
  isPlausibleRoadGeometry,
  isConfirmedNavigationArrival,
  projectContinuousNavigationLocation,
  type NavigationProjectionHistory,
  type PreparedDriveRoute,
} from "@/src/features/group-drive/runtime/routeProgress";
import { emptyQuickRerouteState, QUICK_DRIVE_REROUTE_METERS } from "@/src/features/group-drive/runtime/quickNavigation";
import {
  endNoxaNavigationLiveActivity,
  endOrphanedNoxaRouteLiveActivities,
  syncNoxaNavigationLiveActivity,
} from "@/src/features/group-drive/liveActivity";
import { MapboxLiveMapCompat } from "@/src/features/mapbox/MapboxLiveMapCompat";
import { useNavigationVoice } from "@/src/features/group-drive/runtime/useNavigationVoice";
import { emptyEventArrival, eventGuidanceAt, prepareEventGuidance, updateEventArrival, eventRouteRetryDelay, eventRouteFailureRetryable, updateEventRerouteState, type ArrivalState } from "@/src/features/mapbox/eventGuidance";
import type {
  LiveMapHandle,
  MapRegion,
  MapboxDriver,
  MapboxEvent,
} from "@/src/features/mapbox/types";
import {
  getLiveDriveSession,
  hasLiveDriveRuntimeAccess,
  isLiveDriveSessionOwnedByCurrentProcess,
  startLiveDriveBackgroundUpdates,
  startLiveDriveSession,
  stopLiveDriveBackgroundUpdates,
  stopLiveDriveSession,
  updateLiveDriveVisibility,
  type LiveDriveVisibilityMode,
} from "@/src/lib/liveDrive";
import { getEventLifecycle, type EventCategory } from "@/src/lib/eventExperience";
import {
  getSafeLiveDriveStartMessage,
  shouldOfferLiveDriveSettings,
} from "@/src/lib/liveDriveError";
import { requestRequiredLiveDrivePermissions } from "@/src/lib/liveDrivePermissionFlow";
import {
  isJwtValidationError,
  refreshSupabaseSessionOnce,
  supabase,
} from "@/src/lib/supabase";
import { geometry, animations, colors, radius, shadows, spacing, typography } from "@/src/theme";

type ProfileMarkerRow = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};
type ActiveDriverRow = {
  user_id: string;
  latitude: number;
  longitude: number;
  updated_at: string;
  broadcast_key: string;
  profiles: ProfileMarkerRow | ProfileMarkerRow[] | null;
};
type ActiveDriver = {
  user_id: string;
  latitude: number;
  longitude: number;
  updated_at: string;
  broadcast_key: string;
  profile: ProfileMarkerRow | null;
};
type DriverBroadcastAnimationTarget = {
  from: LatLng;
  to: LatLng;
  startedAt: number;
  updatedAt: string;
};
type PrimaryVehicleRow = {
  owner_id: string;
  brand: string | null;
  model: string | null;
};

type EventMarkerRow = {
  id: string;
  title: string;
  category: EventCategory;
  starts_at: string;
  ends_at: string | null;
  status: string;
  location_name: string | null;
  latitude: number;
  longitude: number;
};
type LatLng = { latitude: number; longitude: number; timestamp?: number; accuracy?: number | null };
type PresenceLocationPayload = {
  latitude: number;
  longitude: number;
  heading: number | null;
  speed_mps: number | null;
  accuracy_meters: number | null;
  visibility_mode: LocationVisibilityMode;
  share_expires_at: string;
};
type RouteManeuver = {
  instruction: string;
  type: string;
  modifier: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  durationSeconds: number;
};
type RouteResult = {
  provider?: string;
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  maneuvers?: RouteManeuver[];
};
type RouteStatus = "idle" | "loading" | "ready" | "rerouting" | "error";
type MapDataRequestState = "loading" | "ready" | "error";

type MapCameraOwner =
  | "free"
  | "selection"
  | "recenter"
  | "route-context"
  | "route-follow"
  | "drive-context"
  | "drive-follow";
type MapLens = "all" | "mine";
type LocationVisibilityMode = "crew" | "friends" | "global" | "ghost";

const THESSALONIKI: LatLng = { latitude: 40.6401, longitude: 22.9444 };
const DEFAULT_DELTA = { latitudeDelta: 0.075, longitudeDelta: 0.075 };
const ACTIVE_DRIVER_WINDOW_MS = 2 * 60 * 1000;
const DRIVER_LOCATION_MIN_WRITE_MS = 30_000;
const DRIVER_LIST_REFRESH_MS = 15 * 1000;
const ROUTE_REQUEST_TIMEOUT_MS = 14_000;
const MAPBOX_LOCATION_STATE_MIN_MS = 750;
const MAPBOX_FRESH_LOCATION_MS = 10_000;
const MAPBOX_FRESH_LOCATION_ACCURACY_METERS = 100;
const ROUTE_ARRIVAL_METERS = 45;
const NEARBY_RADIUS_METERS = 25_000;
const MAX_MAP_DRIVERS = 200;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TAB_BAR_HEIGHT = 64;
const FLOATING_GAP = spacing.sm;
const VISIBILITY_MODES: {
  id: LocationVisibilityMode;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: "crew",
    label: "Crew",
    description: "Visible to drivers in your crews",
    icon: "people-outline",
  },
  {
    id: "friends",
    label: "Friends",
    description: "Visible to mutual followers",
    icon: "person-add-outline",
  },
  {
    id: "global",
    label: "Public",
    description: "Visible to everyone while Live Drive is active",
    icon: "earth-outline",
  },
  {
    id: "ghost",
    label: "Ghost",
    description: "Location sharing is off",
    icon: "eye-off-outline",
  },
];

function eventRegion(event: EventMarkerRow): MapRegion {
  return {
    latitude: event.latitude,
    longitude: event.longitude,
    ...DEFAULT_DELTA,
  };
}
function pointRegion(point: LatLng): MapRegion {
  return { ...point, ...DEFAULT_DELTA };
}

function distanceBetweenMeters(a: LatLng, b: LatLng) {
  const earthRadius = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const latitudeA = toRadians(a.latitude);
  const latitudeB = toRadians(b.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeA) *
      Math.cos(latitudeB) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(haversine));
}

function formatEventTime(value: string, locale: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time TBA";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function normalizeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatLiveDriveRemaining(expiresAt: string | null, nowMs: number) {
  if (!expiresAt) return null;
  const remainingMs = Math.max(0, Date.parse(expiresAt) - nowMs);
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function finiteOrNull(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function hasValidLatLng(latitude: number, longitude: number) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function normalizeActiveDriver(row: ActiveDriverRow): ActiveDriver | null {
  if (!hasValidLatLng(row.latitude, row.longitude)) return null;
  const profile = Array.isArray(row.profiles)
    ? (row.profiles[0] ?? null)
    : row.profiles;
  if (!uuidPattern.test(row.broadcast_key)) return null;
  return {
    user_id: row.user_id,
    latitude: row.latitude,
    longitude: row.longitude,
    updated_at: row.updated_at,
    broadcast_key: row.broadcast_key,
    profile,
  };
}

function driverLabel(driver: ActiveDriver) {
  return (
    driver.profile?.display_name?.trim() ||
    driver.profile?.username?.trim() ||
    "NOXA driver"
  );
}

function hasValidCoordinates(
  event: EventMarkerRow | null,
): event is EventMarkerRow {
  return Boolean(
    event &&
    Number.isFinite(event.latitude) &&
    Number.isFinite(event.longitude) &&
    event.latitude >= -90 &&
    event.latitude <= 90 &&
    event.longitude >= -180 &&
    event.longitude <= 180,
  );
}

function nearbyBounds(point: LatLng, radiusMeters: number) {
  const latitudeDelta = radiusMeters / 111_320;
  const longitudeMetersPerDegree =
    111_320 * Math.max(Math.cos((point.latitude * Math.PI) / 180), 0.2);
  const longitudeDelta = radiusMeters / longitudeMetersPerDegree;

  return {
    minLatitude: Math.max(-90, point.latitude - latitudeDelta),
    maxLatitude: Math.min(90, point.latitude + latitudeDelta),
    minLongitude: Math.max(-180, point.longitude - longitudeDelta),
    maxLongitude: Math.min(180, point.longitude + longitudeDelta),
  };
}

function mapDataErrorCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return "REQUEST_FAILED";
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code.trim() ? code : "REQUEST_FAILED";
}

function logMapDataFailure(resource: "events" | "drivers", error: unknown) {
  console.warn("[map-data] request failed", {
    resource,
    code: mapDataErrorCode(error),
  });
}

function formatDistance(meters: number) {
  if (!Number.isFinite(meters)) return "—";
  const language = getLanguage();
  if (meters < 1000) return translate("{value} m", language, { value: String(Math.max(0, Math.round(meters))) });
  const digits = meters < 10000 ? 1 : 0;
  const value = new Intl.NumberFormat(localeFor(language), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(meters / 1000);
  return translate("{value} km", language, { value });
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds)) return "—";
  const language = getLanguage();
  const totalMinutes = seconds <= 0 ? 0 : Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return translate("{value} min", language, { value: String(totalMinutes) });
  return translate("{hours} hr {minutes} min", language, {
    hours: String(Math.floor(totalMinutes / 60)), minutes: String(totalMinutes % 60).padStart(2, "0"),
  });
}

function formatArrivalTime(seconds: number, locale: string) {
  if (!Number.isFinite(seconds)) return "—";
  const arrival = new Date(Date.now() + Math.max(0, seconds) * 1000);
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(arrival);
}

function prepareEventRoute(route: RouteResult | null): PreparedDriveRoute | null {
  if (!route) return null;
  return prepareDriveRoute(
    {
      type: "LineString",
      coordinates: route.coordinates.map(
        (point) => [point.longitude, point.latitude] as [number, number],
      ),
    },
    route.distanceMeters,
  );
}

const MAP_HEADER_ENTER = FadeIn.duration(animations.step).reduceMotion(ReduceMotion.System);
const MAP_HEADER_EXIT = FadeOut.duration(animations.fast).reduceMotion(ReduceMotion.System);

const DRIVE_REVEAL = FadeInDown
  .withInitialValues({ opacity: 0.7, transform: [{ translateY: 10 }] })
  .duration(animations.sheetRise)
  .reduceMotion(ReduceMotion.System);

const MAP_CONTEXT_ENTER = FadeInDown
  .withInitialValues({ opacity: 0, transform: [{ translateY: 72 }] })
  .delay(animations.fast)
  .duration(animations.sheetRise)
  .reduceMotion(ReduceMotion.System);
const MAP_CONTEXT_EXIT = FadeOutDown
  .withInitialValues({ opacity: 1, transform: [{ translateY: 0 }] })
  .duration(animations.step)
  .reduceMotion(ReduceMotion.System);
const ROUTE_STATE_ENTER = FadeIn
  .duration(animations.micro)
  .reduceMotion(ReduceMotion.System);
const VISIBILITY_MENU_ENTER = FadeIn
  .duration(animations.rootTab)
  .withInitialValues({
    opacity: 0,
    transform: [{ translateY: -6 }, { scale: 0.985 }],
  })
  .reduceMotion(ReduceMotion.System);
const VISIBILITY_MENU_EXIT = FadeOut
  .duration(animations.fast)
  .reduceMotion(ReduceMotion.System);

function EventCard({
  event,
  bottomOffset,
  onMeasure,
  onClose,
  onRoute,
}: {
  event: EventMarkerRow;
  bottomOffset: number;
  onMeasure: (height: number) => void;
  onClose: () => void;
  onRoute: () => void;
}) {
  const { t, locale } = useLanguage();
  const canRoute = hasValidCoordinates(event);
  return (
    <Animated.View
      entering={MAP_CONTEXT_ENTER}
      onLayout={({ nativeEvent }) => onMeasure(nativeEvent.layout.height)}
      exiting={MAP_CONTEXT_EXIT}
      style={[styles.contextualSheetPosition, { bottom: bottomOffset }]}>
      <NoxaSurface
        roundedRadius={geometry.sheet.floatingRadius}
        level="sheet"
        style={styles.eventCard}>
      <View style={styles.eventCardHeader}>
        <View style={styles.eventCardCopy}>
          <Text style={styles.cardKicker}>{getEventLifecycle(event) === "live" ? t("Live event") : t("Upcoming event")}</Text>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {event.title}
          </Text>
          <Text style={styles.cardSubtitle}>
            {formatEventTime(event.starts_at, locale)}
          </Text>
          <Text style={styles.cardLocation} numberOfLines={1}>
            {event.location_name ?? t("Exact location selected")}
          </Text>
        </View>
        <View style={styles.eventCardHeaderActions}>
          <View style={styles.eventCardIcon}>
            <Ionicons name="calendar-outline" size={18} color={colors.text} />
          </View>
          <NoxaIconButton
            accessibilityLabel={t("Close event preview")}
            icon="close"
            iconSize={18}
            onPress={onClose}
            size={44}
            variant="ghost"
          />
        </View>
      </View>
      <View style={styles.eventActions}>
        <NoxaButton
          onPress={() =>
            router.push({
              pathname: "/event-details",
              params: { id: event.id },
            })
          }
          size="md"
          style={styles.eventDetailsButton}
          title={t("View details")}
          variant="ghost"
        />
        <NoxaButton
          accessibilityLabel={t("Route to event")}
          disabled={!canRoute}
          leadingIcon={<Ionicons name="navigate" size={15} color={colors.text} />}
          onPress={onRoute}
          size="md"
          style={styles.eventPrimaryButton}
          title={t("Route")}
        />
      </View>
      </NoxaSurface>
    </Animated.View>
  );
}

function RouteCard({
  event,
  route,
  status,
  message,
  bottomOffset,
  following,
  canFollow,
  onClose,
  onFollowToggle,
  onRetry,
  onAddDriver,
  remainingDistanceMeters,
  remainingDurationSeconds,
}: {
  event: EventMarkerRow;
  route: RouteResult | null;
  status: RouteStatus;
  message: string | null;
  bottomOffset: number;
  following: boolean;
  canFollow: boolean;
  remainingDistanceMeters: number | null;
  remainingDurationSeconds: number | null;
  onClose: () => void;
  onFollowToggle: () => void;
  onRetry: () => void;
  onAddDriver: () => void;
}) {
  const { t } = useLanguage();
  const loading = status === "loading";
  return (
    <Animated.View
      entering={MAP_CONTEXT_ENTER}
      exiting={MAP_CONTEXT_EXIT}
      style={[styles.contextualSheetPosition, { bottom: bottomOffset }]}>
      <NoxaSurface
        roundedRadius={geometry.sheet.floatingRadius}
        level="sheet"
        style={styles.routeCard}>
      <View style={styles.routeHeader}>
        <View style={styles.routeTitleWrap}>
          <Text style={styles.cardKicker}>{t("NOXA route")}</Text>
          <Text style={styles.routeTitle} numberOfLines={1}>
            {event.title}
          </Text>
        </View>
        <NoxaIconButton
          accessibilityLabel={t("Exit route mode")}
          icon="close"
          iconSize={18}
          onPress={onClose}
          size={40}
          variant="ghost"
        />
      </View>
      <View style={styles.routeStateSlot}>
        {loading ? (
          <Animated.View
            entering={ROUTE_STATE_ENTER}
            key="route-loading"
            style={styles.routeStatusRow}>
            <ActivityIndicator color={colors.primary} size="small" />
            <Text style={styles.routeStatusTextInline}>{t("Building road route…")}</Text>
          </Animated.View>
        ) : route ? (
          <Animated.View
            entering={ROUTE_STATE_ENTER}
            key="route-ready"
            style={styles.routeMetrics}>
            <Text style={styles.routeMetric}>
              {formatDistance(remainingDistanceMeters ?? route.distanceMeters)}
            </Text>
            <Text style={styles.routeMetricMuted}>•</Text>
            <Text style={styles.routeMetric}>
              ~{formatDuration(remainingDurationSeconds ?? route.durationSeconds)}
            </Text>
          </Animated.View>
        ) : (
          <Animated.View entering={ROUTE_STATE_ENTER} key="route-error">
            <Text style={styles.routeStatusText}>
              {t(message ?? "Route unavailable. Keep exploring the NOXA map.")}
            </Text>
          </Animated.View>
        )}
      </View>
      {route && canFollow ? (
        <NoxaButton
          accessibilityLabel={
            following ? t("Stop following current location") : t("Follow route")
          }
          leadingIcon={
            <Ionicons
              name={following ? "navigate" : "navigate-outline"}
              size={16}
              color={colors.text}
            />
          }
          onPress={onFollowToggle}
          size="md"
          style={styles.routeFollowButton}
          title={following ? t("Following") : t("Start navigation")}
          variant="primary"
        />
      ) : null}
      {route ? (
        <NoxaButton
          accessibilityLabel={t("Add a driver to this event route")}
          leadingIcon={<Ionicons name="people-outline" size={16} color={colors.text} />}
          onPress={onAddDriver}
          size="md"
          style={styles.routeFollowButton}
          title={t("Add driver")}
          variant="secondary"
        />
      ) : null}
      {status === "error" ? (
        <NoxaButton
          onPress={onRetry}
          size="sm"
          style={styles.routeRetryButton}
          title={t("Retry route")}
          variant="secondary"
        />
      ) : null}
      </NoxaSurface>
    </Animated.View>
  );
}

function routeManeuverIcon(modifier: string | null | undefined): keyof typeof Ionicons.glyphMap {
  switch (modifier) {
    case "left":
    case "slight left":
      return "return-up-back";
    case "right":
    case "slight right":
      return "return-up-forward";
    case "uturn":
      return "return-down-back";
    case "straight":
      return "arrow-up";
    default:
      return "navigate";
  }
}

// Both solo and shared navigation use the same glanceable guidance and trip metrics.
function DrivingGuidance({
  instruction, distance, modifier, arrived = false,
}: {
  instruction: string;
  distance: string | null;
  modifier?: string | null;
  arrived?: boolean;
}) {
  return (
    <NoxaSurface level="overlay" style={styles.routeFocusInstruction}>
      <Animated.View key={arrived ? "arrived" : "guidance"}
        entering={arrived ? ROUTE_STATE_ENTER : undefined}
        style={[styles.routeFocusTurnIcon, arrived && styles.arrivalIcon]}>
        <Ionicons name={arrived ? "checkmark" : routeManeuverIcon(modifier)}
          size={36} color={arrived ? colors.success : colors.text} />
      </Animated.View>
      <View style={styles.routeFocusInstructionCopy}>
        {distance ? <Text style={styles.routeFocusDistance}>{distance}</Text> : null}
        <Text numberOfLines={2} style={styles.routeFocusInstructionText}>{instruction}</Text>
      </View>
    </NoxaSurface>
  );
}

function DrivingTripMetrics({
  destination, meters, seconds, participantCount, progress, arrived, departing,
}: {
  destination: string;
  meters: number | null;
  seconds: number | null;
  participantCount?: number;
  departing?: boolean;
  progress?: number | null;
  arrived?: boolean;
}) {
  const { t, locale } = useLanguage();
  return (
    <NoxaSurface level="overlay" style={styles.routeFocusMetrics}>
      {departing && !arrived ? <DriveLight /> : null}
      <Text numberOfLines={1} style={styles.routeFocusDestination}>{destination}</Text>
      <View style={styles.routeFocusMetricRow}>
        <View style={styles.drivingMetric}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={styles.routeFocusMetricStrong}>{seconds === null ? "—" : formatDuration(seconds)}</Text>
          <Text style={styles.drivingMetricLabel}>{t("Remaining")}</Text>
        </View>
        <View style={styles.drivingMetric}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={styles.routeFocusMetricStrong}>{meters === null ? "—" : formatDistance(meters)}</Text>
          <Text style={styles.drivingMetricLabel}>{t("Distance")}</Text>
        </View>
        <View style={styles.drivingMetric}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={styles.routeFocusMetricStrong}>{seconds === null ? "—" : formatArrivalTime(seconds, locale)}</Text>
          <Text style={styles.drivingMetricLabel}>{t("ETA")}</Text>
        </View>
      </View>
      {participantCount !== undefined ? (
        <View style={styles.drivingGroupStatus}>
          <View pointerEvents="none" style={styles.progressTrack}>
            {progress != null && Number.isFinite(progress) ? (
              <View style={[styles.progressFill, { width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` },
                arrived && styles.progressArrived]} />
            ) : null}
          </View>
          <DriveStatusLine arrived={arrived} departing={departing} count={participantCount} />
        </View>
      ) : null}
    </NoxaSurface>
  );
}

type NavigationVoiceControl = ReturnType<typeof useNavigationVoice>;
function DrivingVoiceButton({ voice }: { voice: NavigationVoiceControl }) {
  const { t } = useLanguage();
  return (
    <NoxaIconButton
      accessibilityLabel={voice.enabled ? t("Mute navigation voice") : t("Unmute navigation voice")}
      accessibilityHint={voice.enabled ? t("Voice guidance is on") : t("Voice guidance is off")}
      disabled={!voice.ready}
      icon={voice.enabled ? "volume-high" : "volume-mute"}
      iconSize={22}
      size={48}
      variant="overlay"
      onPress={voice.toggle}
    />
  );
}

function RouteFocusOverlay({
  event,
  remainingDistanceMeters,
  remainingDurationSeconds,
  nextManeuver,
  following,
  arrived,
  topInset,
  bottomInset,
  onRecenter,
  onExit,
  gpsUnavailable,
  routeUnavailable,
  routeUpdating,
  routeOffCourse,
  voice,
  onBottomHeightChange,
}: {
  event: EventMarkerRow;
  remainingDistanceMeters: number | null;
  remainingDurationSeconds: number | null;
  nextManeuver:
    | { maneuver: RouteManeuver; progress: number; distanceMeters: number }
    | null;
  following: boolean;
  arrived: boolean;
  topInset: number;
  bottomInset: number;
  onRecenter: () => void;
  onExit: () => void;
  gpsUnavailable: boolean;
  routeUnavailable: boolean;
  routeUpdating: boolean;
  routeOffCourse: boolean;
  voice: NavigationVoiceControl;
  onBottomHeightChange: (height: number) => void;
}) {
  const { t } = useLanguage();
  const unavailable = !arrived && (gpsUnavailable || routeUnavailable || routeUpdating || routeOffCourse);
  const instruction = arrived ? t("You have arrived") : gpsUnavailable ? t("Waiting for GPS") : routeUpdating ? t("Recalculating route…") : routeUnavailable ? t("Route unavailable") : routeOffCourse ? t("Off route · checking position")
    : nextManeuver?.maneuver.instruction || t("Continue to {name}", { name: event.title });
  const instructionDistance = unavailable ? null : arrived
    ? t("ARRIVED")
    : nextManeuver
      ? formatDistance(nextManeuver.distanceMeters)
      : null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFillObject}>
      <View style={[styles.routeFocusTop, { top: topInset + spacing.sm }]}>
        <DrivingGuidance instruction={instruction} distance={instructionDistance}
          modifier={unavailable ? null : nextManeuver?.maneuver.modifier} arrived={!unavailable && arrived} />

        <View style={styles.drivingTopControls}>
          <NoxaIconButton
            accessibilityLabel={t("End route navigation")}
            icon="close"
            iconSize={20}
            onPress={onExit}
            size={48}
            variant="overlay"
          />
          <DrivingVoiceButton voice={voice} />
        </View>
      </View>

      <View pointerEvents="box-none"
        onLayout={({ nativeEvent }) => onBottomHeightChange(nativeEvent.layout.height)}
        style={[styles.routeFocusBottom, { bottom: bottomInset + geometry.sheet.floatingBottomGap }]}>
        {!following && !arrived ? (
          <View pointerEvents="box-none" style={styles.drivingRecenterRow}>
            <NoxaIconButton
              accessibilityLabel={t("Resume route following")}
              icon="locate"
              iconSize={22}
              onPress={onRecenter}
              size={50}
              variant="overlay"
            />
          </View>
        ) : null}
        <DrivingTripMetrics destination={event.title} meters={unavailable ? null : remainingDistanceMeters}
          seconds={unavailable ? null : remainingDurationSeconds} />
      </View>
    </View>
  );
}

function DriveTogetherNavigationChrome({
  navigation,
  following,
  panelVisible,
  topInset,
  bottomInset,
  onRecenter,
  onOpenPanel,
  gpsUnavailable,
  voice,
  onBottomHeightChange,
}: {
  navigation: DriveTogetherNavigationOverlay;
  following: boolean;
  panelVisible: boolean;
  topInset: number;
  bottomInset: number;
  onRecenter: () => void;
  onOpenPanel: () => void;
  gpsUnavailable: boolean;
  voice: NavigationVoiceControl;
  onBottomHeightChange: (height: number) => void;
}) {
  const { t } = useLanguage();
  const arrived = !gpsUnavailable && navigation.status === "arrived";
  const waiting = gpsUnavailable || navigation.status === "locating" || navigation.status === "routing"
    || navigation.status === "rerouting" || navigation.status === "error";
  const instruction = arrived ? t("You have arrived")
    : gpsUnavailable || navigation.status === "locating" ? t("Waiting for GPS")
    : navigation.status === "routing" ? t("Finding your route…")
    : navigation.status === "rerouting" ? t("Recalculating route…")
    : navigation.status === "error" ? t("Route unavailable")
    : navigation.nextInstruction || t("Continue to {name}", { name: navigation.destinationTitle });
  const instructionDistance = arrived ? t("ARRIVED")
    : waiting || navigation.distanceToNextManeuverMeters === null
      ? null : formatDistance(navigation.distanceToNextManeuverMeters);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFillObject}>
      <View style={[styles.driveNavigationTop, { top: topInset + spacing.sm }]}>
        <DrivingGuidance instruction={instruction} distance={instructionDistance}
          modifier={waiting ? null : navigation.nextManeuverModifier} arrived={arrived} />

        <View style={styles.drivingTopControls}>
          {panelVisible && !following ? (
            <NoxaIconButton
              accessibilityLabel={t("Recenter Drive Together navigation")}
              icon="locate"
              iconSize={20}
              onPress={onRecenter}
              size={48}
              variant="overlay"
            />
          ) : (
            <NoxaIconButton
              accessibilityLabel={t("Open Drive Together")}
              icon="people-outline"
              iconSize={20}
              onPress={onOpenPanel}
              size={48}
              variant="overlay"
            />
          )}
          <DrivingVoiceButton voice={voice} />
        </View>
      </View>

      {!panelVisible ? (
        <Animated.View pointerEvents="box-none" entering={DRIVE_REVEAL}
          onLayout={({ nativeEvent }) => onBottomHeightChange(nativeEvent.layout.height)}
          style={[styles.driveNavigationBottom, { bottom: bottomInset + geometry.sheet.floatingBottomGap }]}>
          {!following ? (
            <View pointerEvents="box-none" style={styles.drivingRecenterRow}>
              <NoxaIconButton
                accessibilityLabel={t("Recenter Drive Together navigation")}
                icon="locate"
                iconSize={22}
                onPress={onRecenter}
                size={50}
                variant="overlay"
              />
            </View>
          ) : null}
          <NoxaMotionPressable
            accessibilityLabel={t("Open Drive Together details")}
            accessibilityRole="button"
            onPress={onOpenPanel}
            style={styles.driveNavigationSummaryPressable}
          >
            <DrivingTripMetrics destination={navigation.destinationTitle}
              meters={waiting ? null : navigation.remainingDistanceMeters}
              seconds={waiting ? null : navigation.remainingDurationSeconds}
              participantCount={navigation.participantCount}
              departing={navigation.departing}
              arrived={arrived}
              progress={arrived ? 1 : waiting || !navigation.voiceAvailable ? null : navigation.progress} />
          </NoxaMotionPressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

export default function LiveMapScreen() {
  const { t, locale } = useLanguage();
  const params = useLocalSearchParams<{
    focusEventId?: string | string[];
    mapMode?: string | string[];
    driveInvitationId?: string | string[];
    driveFriendId?: string | string[];
  }>();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const mapRef = useRef<LiveMapHandle | null>(null);
  const [driverLocation, setDriverLocation] = useState<LatLng | null>(null);
  const [driveTogetherOpen, setDriveTogetherOpen] = useState(false);
  const [driveTogetherPanelVisible, setDriveTogetherPanelVisible] = useState(false);
  const [driveTogetherDrivers, setDriveTogetherDrivers] = useState<MapboxDriver[]>([]);
  const updateDriveTogetherDrivers = useCallback((next: MapboxDriver[]) => {
    setDriveTogetherDrivers(previous => retainEqualSnapshot(previous, next, equalScalarRows));
  }, []);
  const [driveTogetherQuickStartFriendId, setDriveTogetherQuickStartFriendId] =
    useState<string | null>(null);
  const [driveTogetherInitialDestination, setDriveTogetherInitialDestination] =
    useState<DriveTogetherDestinationSeed | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [isRouteFocusMode, setIsRouteFocusMode] = useState(false);
  const [driveTogetherNavigation, setDriveTogetherNavigation] =
    useState<DriveTogetherNavigationOverlay | null>(null);

  const [isDriveTogetherFollowing, setIsDriveTogetherFollowing] = useState(false);
  const [isDriveTogetherDestinationPicking, setIsDriveTogetherDestinationPicking] =
    useState(false);
  const driveTogetherFollowSessionRef = useRef<string | null>(null);
  const driveTogetherMapPickHandlerRef = useRef<((point: LatLng) => void) | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [events, setEvents] = useState<EventMarkerRow[]>([]);
  const [eventsRequestState, setEventsRequestState] =
    useState<MapDataRequestState>("loading");
  const [selectedEvent, setSelectedEvent] = useState<EventMarkerRow | null>(
    null,
  );
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeStatus, setRouteStatus] = useState<RouteStatus>("idle");
  const [navigationClock, setNavigationClock] = useState(Date.now());
  const [drivingBottomHeight, setDrivingBottomHeight] = useState(132);
  const [routeMessage, setRouteMessage] = useState<string | null>(null);
  const [isRouteFollowing, setIsRouteFollowing] = useState(false);
  const [isCameraAwayFromUser, setIsCameraAwayFromUser] = useState(false);
  const routeRequestKeyRef = useRef<string | null>(null);
  const soloRerouteRef = useRef(emptyQuickRerouteState());
  const [eventArrival, setEventArrival] = useState<{eventId: string; state: ArrivalState} | null>(null);
  const [routeRetryAt, setRouteRetryAt] = useState<number | null>(null);
  const routeFailuresRef = useRef(0);
  const routeRetryBlockedRef = useRef(false);
  const soloProjectionHistoryRef = useRef<NavigationProjectionHistory | null>(null);
  const routeRequestIdRef = useRef(0);
  const routeAbortControllerRef = useRef<AbortController | null>(null);
  const eventRouteLiveActivityIdRef = useRef<string | null>(null);
  const quickDriveLiveActivityIdRef = useRef<string | null>(null);
  const driverLocationRef = useRef<LatLng | null>(null);
  const lastMapboxLocationCommitRef = useRef(0);
  const eventsRef = useRef<EventMarkerRow[]>([]);
  const isMountedRef = useRef(true);
  const locationRequestInFlightRef = useRef(false);
  const locationPositionRequestRef = useRef<Promise<Location.LocationObject> | null>(null);
  const liveDriveStartGenerationRef = useRef(0);
  const isAppForegroundRef = useRef(AppState.currentState === "active");
  const [isAppForeground, setIsAppForeground] = useState(
    AppState.currentState === "active",
  );
  const sharingUserIdRef = useRef<string | null>(null);
  const visibilityModeRef = useRef<LocationVisibilityMode>("ghost");
  const latestPresencePayloadRef = useRef<PresenceLocationPayload | null>(null);
  const lastPresenceWriteRef = useRef(0);
  const presenceWriteQueueRef = useRef(Promise.resolve());
  const activeDriversRequestIdRef = useRef(0);
  const activeDriversRefreshInFlightRef = useRef(false);
  const activeDriversRefreshQueuedRef = useRef(false);
  const activeDriversAbortRef = useRef<AbortController | null>(null);
  const activeDriversOwnerRef = useRef<string | null | undefined>(undefined);
  const activeDriversRef = useRef<ActiveDriver[]>([]);
  const mapFocusedRef = useRef(false);
  const [isMapFocused, setIsMapFocused] = useState(false);
  const [ownDriverBroadcastKey, setOwnDriverBroadcastKey] =
    useState<string | null>(null);
  const ownDriverBroadcastChannelRef = useRef<RealtimeChannel | null>(null);
  const lastDriverBroadcastSentRef = useRef(0);
  const livePeerChannelsRef = useRef(new Map<string, RealtimeChannel>());
  const [liveDriverBroadcastSignature, setLiveDriverBroadcastSignature] = useState('');
  const wakeDriverAnimationRef = useRef<(() => void) | null>(null);
  const driverBroadcastTargetsRef = useRef<
    Map<string, DriverBroadcastAnimationTarget>
  >(new Map());
  const [isVisibleOnMap, setIsVisibleOnMap] = useState(false);
  const [visibilityMode, setVisibilityMode] =
    useState<LocationVisibilityMode>("ghost");
  const [showGhostToast, setShowGhostToast] = useState(false);
  const [visibilityMenuOpen, setVisibilityMenuOpen] = useState(false);
  const reduceMapMotion = useReducedMotion();
  const identityScale = useSharedValue(1);
  const identityMotion = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMapMotion ? 1 : identityScale.value }],
  }));
  const [previewSize, setPreviewSize] = useState<{ key: string; height: number } | null>(null);
  const [mapHeaderHeight, setMapHeaderHeight] = useState(84);
  const [pendingVisibilityMode, setPendingVisibilityMode] =
    useState<LiveDriveVisibilityMode | null>(null);
  const [
    pendingLiveDrivePermissionRecovery,
    setPendingLiveDrivePermissionRecovery,
  ] = useState<{ mode: LiveDriveVisibilityMode; message: string } | null>(null);
  const [isStartingLiveDrive, setIsStartingLiveDrive] = useState(false);
  // Privacy: an already-active Live Drive audience never changes without an
  // explicit confirmation. This holds the proposed change only — nothing is
  // mutated until the user confirms.
  const [pendingAudienceChange, setPendingAudienceChange] = useState<{
    from: LiveDriveVisibilityMode;
    to: LiveDriveVisibilityMode;
  } | null>(null);
  const [isChangingAudience, setIsChangingAudience] = useState(false);
  const audienceChangeInFlightRef = useRef(false);
  const [liveDriveExpiresAt, setLiveDriveExpiresAt] = useState<string | null>(null);
  const [liveDriveClock, setLiveDriveClock] = useState(Date.now());
  const [sharingError, setSharingError] = useState<string | null>(null);
  const [activeDrivers, setActiveDrivers] = useState<ActiveDriver[]>([]);
  const [activeDriversRequestState, setActiveDriversRequestState] =
    useState<MapDataRequestState>("loading");
  const [hideHomeEvents, setHideHomeEvents] = useState(false);
  const [currentProfile, setCurrentProfile] = useState<ProfileMarkerRow | null>(null);
  const [myDriverIds, setMyDriverIds] = useState<Set<string>>(() => new Set());
  const [primaryVehicleByUserId, setPrimaryVehicleByUserId] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [mapLens] = useState<MapLens>("all");
  const normalizedFocusEventId = normalizeParam(params.focusEventId);
  const normalizedMapMode = normalizeParam(params.mapMode);
  const normalizedDriveInvitationId = normalizeParam(params.driveInvitationId);
  const normalizedDriveFriendId = normalizeParam(params.driveFriendId);
  const focusEventId =
    typeof normalizedFocusEventId === "string" &&
    uuidPattern.test(normalizedFocusEventId)
      ? normalizedFocusEventId
      : null;
  const isRouteMode = normalizedMapMode === "route" && Boolean(focusEventId);
  const mapObjectSelectionLocked =
    isRouteMode
    || isRouteFocusMode
    || driveTogetherPanelVisible
    || Boolean(driveTogetherNavigation);
  // The accepted location stream owns this ref. React renders must not roll it back.
  activeDriversRef.current = activeDrivers;

  useEffect(() => {
    if (!isMapFocused || !isAppForeground) {
      setLiveDriverBroadcastSignature('');
      return;
    }
    const reconcilePeers = () => {
      const origin = driverLocationRef.current;
      if (!origin) { setLiveDriverBroadcastSignature(''); return; }
      const candidates = activeDriversRef.current.map(driver => ({
        userId: driver.user_id,
        key: driver.broadcast_key,
        distance: distanceBetweenMeters(origin, driver),
        trusted: myDriverIds.has(driver.user_id),
      }));
      setLiveDriverBroadcastSignature(previous => selectLiveDriverPeers(candidates, new Set(previous.split('|')), selectedDriverId));
    };
    reconcilePeers();
    const timer = setInterval(reconcilePeers, DRIVER_BROADCAST_SEND_MS);
    return () => clearInterval(timer);
  }, [isMapFocused, isAppForeground, myDriverIds, selectedDriverId]);

  // Age the navigation fix independently of native camera/puck visibility.
  const routeArrived = Boolean(isRouteMode && focusEventId && eventArrival?.eventId === focusEventId && eventArrival.state.arrived);
  const navigationActive = (isRouteMode && !routeArrived) || Boolean(driveTogetherNavigation);
  useEffect(() => {
    if (!navigationActive || !isAppForeground || !isMapFocused) return;
    setNavigationClock(Date.now());
    const interval = setInterval(() => setNavigationClock(Date.now()), 5_000);
    return () => clearInterval(interval);
  }, [navigationActive, isAppForeground, isMapFocused]);
  const navigationLocation = !permissionDenied && !locationError
    && isReliableNavigationFix(driverLocation, Math.max(navigationClock, Date.now()), navigationActive ? 50 : 100)
    ? driverLocation : null;

  const preparedEventRoute = useMemo(
    () => prepareEventRoute(route),
    [route],
  );
  const eventRouteProjection = useMemo(
    () =>
      preparedEventRoute && navigationLocation
        ? projectContinuousNavigationLocation(
            preparedEventRoute, navigationLocation, soloProjectionHistoryRef.current,
          )
        : null,
    [navigationLocation, preparedEventRoute],
  );
  useEffect(() => {
    if (!preparedEventRoute || !navigationLocation) {
      soloProjectionHistoryRef.current = null;
      return;
    }
    if (eventRouteProjection && eventRouteProjection.distanceFromRouteMeters <= 45) {
      soloProjectionHistoryRef.current = {
        route: preparedEventRoute, fix: navigationLocation,
        progressFraction: eventRouteProjection.progressFraction,
        distanceFromRouteMeters: eventRouteProjection.distanceFromRouteMeters,
      };
    }
  }, [preparedEventRoute, navigationLocation, eventRouteProjection]);
  const eventGuidance = useMemo(() => route
    ? prepareEventGuidance(route.distanceMeters, route.durationSeconds, route.maneuvers ?? [])
    : null, [route]);
  const currentGuidance = useMemo(() => eventGuidance && eventRouteProjection
    ? eventGuidanceAt(eventGuidance, eventRouteProjection.progressFraction)
    : null, [eventGuidance, eventRouteProjection]);
  const routeRemainingDistanceMeters = routeArrived ? 0 : eventRouteProjection && eventRouteProjection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS && routeStatus === "ready" && navigationLocation && selectedEvent
    ? Math.max(eventRouteProjection.remainingMeters, distanceBetweenMeters(navigationLocation, selectedEvent))
    : isRouteFocusMode ? null : route?.distanceMeters ?? null;
  const routeRemainingDurationSeconds = routeArrived ? 0
    : routeStatus === "ready" && eventRouteProjection && eventRouteProjection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS
      ? currentGuidance?.remainingDurationSeconds ?? null
      : isRouteFocusMode ? null : route?.durationSeconds ?? null;
  const routeNextManeuver = routeStatus === "ready" && eventRouteProjection && eventRouteProjection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS
    ? currentGuidance?.nextManeuver ?? null : null;

  useEffect(() => {
    if (!isRouteFocusMode || !isRouteMode || !isAppForeground || !isMapFocused || driveTogetherNavigation
      || !focusEventId || !selectedEvent || selectedEvent.id !== focusEventId || routeArrived) return;
    if (!preparedEventRoute || !navigationLocation || !eventRouteProjection || routeStatus !== "ready") {
      setEventArrival(previous => previous?.eventId === focusEventId && previous.state.count > 0
        ? { eventId: focusEventId, state: { ...previous.state, count: 0 } } : previous);
      return;
    }
    const input = {
      sample: navigationLocation.timestamp ?? NaN,
      valid: isConfirmedNavigationArrival(preparedEventRoute, eventRouteProjection, navigationLocation, selectedEvent, ROUTE_ARRIVAL_METERS),
      accuracyMeters: navigationLocation.accuracy ?? null, remainingMeters: eventRouteProjection.remainingMeters,
      offRouteMeters: eventRouteProjection.distanceFromRouteMeters,
      latitude: navigationLocation.latitude, longitude: navigationLocation.longitude,
      destinationLatitude: selectedEvent.latitude, destinationLongitude: selectedEvent.longitude,
    };
    setEventArrival(previous => {
      const current = previous?.eventId === focusEventId ? previous.state : emptyEventArrival();
      const next = updateEventArrival(current, input);
      return current === next ? previous : { eventId: focusEventId, state: next };
    });
  }, [driveTogetherNavigation, eventRouteProjection, focusEventId, isAppForeground, isMapFocused,
    isRouteFocusMode, isRouteMode, navigationLocation, preparedEventRoute, routeArrived, routeStatus, selectedEvent]);

  useEffect(() => {
    if (routeArrived) setIsRouteFollowing(false);
  }, [routeArrived]);

  const liveActivityRouteProgress = eventRouteProjection?.progressFraction ?? null;
  const liveActivityRouteDistance = eventRouteProjection?.distanceFromRouteMeters ?? Infinity;
  const liveActivityOnRoute = liveActivityRouteDistance <= QUICK_DRIVE_REROUTE_METERS;

  useEffect(() => {
    const currentActivityId = eventRouteLiveActivityIdRef.current;

    if (!isRouteMode) {
      eventRouteLiveActivityIdRef.current = null;
      void endOrphanedNoxaRouteLiveActivities();
      return;
    }

    if (routeStatus === "error" || routeArrived) {
      if (currentActivityId) {
        eventRouteLiveActivityIdRef.current = null;
        void endNoxaNavigationLiveActivity("event-route", currentActivityId);
      }
      return;
    }

    if (routeStatus !== "ready" || !route || !selectedEvent) return;

    eventRouteLiveActivityIdRef.current = selectedEvent.id;
    void syncNoxaNavigationLiveActivity({
      kind: "event-route",
      id: selectedEvent.id,
      destinationTitle: selectedEvent.title,
      etaSeconds: liveActivityOnRoute ? routeRemainingDurationSeconds : null,
      remainingDistanceMeters: liveActivityOnRoute ? routeRemainingDistanceMeters : null,
      participantCount: 1,
      progress: liveActivityOnRoute ? liveActivityRouteProgress : null,
    });
  }, [
    liveActivityRouteProgress,
    liveActivityOnRoute,
    isRouteMode,
    route,
    routeRemainingDistanceMeters,
    routeRemainingDurationSeconds,
    routeStatus,
    routeArrived,
    selectedEvent,
  ]);
  const voice = useNavigationVoice(driveTogetherNavigation ? {
    sessionKey: "group:" + driveTogetherNavigation.voiceSessionKey,
    available: isAppForeground && isMapFocused && Boolean(navigationLocation) && driveTogetherNavigation.voiceAvailable,
    arrived: driveTogetherNavigation.status === "arrived",
    maneuver: driveTogetherNavigation.voiceManeuverKey && driveTogetherNavigation.nextInstruction
      && driveTogetherNavigation.distanceToNextManeuverMeters !== null ? {
        key: driveTogetherNavigation.voiceManeuverKey,
        instruction: driveTogetherNavigation.nextInstruction,
        distanceMeters: driveTogetherNavigation.distanceToNextManeuverMeters,
      } : null,
  } : {
    sessionKey: isRouteFocusMode && selectedEvent ? "solo:" + selectedEvent.id : null,
    available: isAppForeground && isMapFocused && isRouteFocusMode && (routeArrived || (routeStatus === "ready"
      && Boolean(navigationLocation) && Boolean(eventRouteProjection)
      && (eventRouteProjection?.distanceFromRouteMeters ?? Infinity) <= QUICK_DRIVE_REROUTE_METERS)),
    arrived: routeArrived,
    maneuver: routeNextManeuver ? {
      key: [routeNextManeuver.maneuver.latitude, routeNextManeuver.maneuver.longitude,
        routeNextManeuver.maneuver.type, routeNextManeuver.maneuver.instruction].join(":"),
      instruction: routeNextManeuver.maneuver.instruction,
      distanceMeters: routeNextManeuver.distanceMeters,
    } : null,
  });

  const initialRegion = useMemo(() => pointRegion(THESSALONIKI), []);

  const animateTo = useCallback(
    (region: MapRegion, duration = 550) =>
      mapRef.current?.animateToRegion(region, duration),
    [],
  );

  const fitRouteToMap = useCallback(
    (coordinates: LatLng[], destination: LatLng, origin: LatLng) => {
      const points = [origin, ...coordinates, destination];
      if (points.length < 2) return;
      mapRef.current?.fitToCoordinates(points, {
        animated: true,
        edgePadding: {
          top: insets.top + 96,
          right: spacing.xl,
          bottom: insets.bottom + TAB_BAR_HEIGHT + 190,
          left: spacing.xl,
        },
      });
    },
    [insets.bottom, insets.top],
  );

  const handleMapboxUserLocation = useCallback((point: LatLng) => {
    const now = Date.now();
    const previous = driverLocationRef.current;
    const timestamp = point.timestamp;
    if (!hasValidLatLng(point.latitude, point.longitude)) return;
    if (timestamp !== undefined && (!Number.isFinite(timestamp) || now - timestamp > 30_000 || timestamp > now + 5_000)) return;
    const reliable = isReliableNavigationFix(point, now);
    const previousReliable = isReliableNavigationFix(previous, now);
    // A coordinate-only or coarse native callback must not displace a usable
    // fix. A complete sample may upgrade an incomplete sample of the same age.
    if (previousReliable && !reliable) return;
    if (previous?.timestamp !== undefined && timestamp !== undefined &&
      (timestamp < previous.timestamp || (timestamp === previous.timestamp && (previousReliable || !reliable)))) return;
    if (point.accuracy != null && (!Number.isFinite(point.accuracy) || point.accuracy < 0)) return;
    if (point.accuracy != null && point.accuracy > 100 && previous?.timestamp !== undefined && now - previous.timestamp < 15_000 && previous.accuracy != null && previous.accuracy <= 100) return;
    driverLocationRef.current = point;

    const movedMeters = previous
      ? distanceBetweenMeters(previous, point)
      : Infinity;
    if (
      previous
      && !(reliable && !previousReliable)
      && now - lastMapboxLocationCommitRef.current < MAPBOX_LOCATION_STATE_MIN_MS
      && movedMeters < 2
    ) {
      return;
    }

    lastMapboxLocationCommitRef.current = now;
    if (isMountedRef.current) {
      setDriverLocation(point);
      if (reliable) setLocationError(null);
    }
  }, []);

    const invalidateDriverLocation = useCallback(
    (message: string, preserveEventRoute = false) => {
      driverLocationRef.current = null;
      if (preserveEventRoute && isRouteMode) {
        // Permission/services were independently rechecked; a transient GPS miss is not revocation.
        if (isMountedRef.current) setDriverLocation(null);
        return;
      }
      routeRequestIdRef.current += 1;
      routeAbortControllerRef.current?.abort();
      routeAbortControllerRef.current = null;
      routeRequestKeyRef.current = null;
      if (!isMountedRef.current) return;
      setDriverLocation(null);
      setIsRouteFollowing(false);
      setRoute(null);
      if (isRouteMode) {
        setRouteStatus("error");
        setRouteMessage(message);
      } else {
        setRouteStatus("idle");
        setRouteMessage(null);
      }
    },
    [isRouteMode],
  );

  const freshMapLocation = useCallback(() => {
    const point = driverLocationRef.current;
    if (!point || !hasValidLatLng(point.latitude, point.longitude)) return null;
    const age = Date.now() - (point.timestamp ?? 0);
    if (age < -5_000 || age > MAPBOX_FRESH_LOCATION_MS) return null;
    if (point.accuracy == null || !Number.isFinite(point.accuracy)
        || point.accuracy < 0 || point.accuracy > (isRouteMode ? 50 : MAPBOX_FRESH_LOCATION_ACCURACY_METERS)) return null;
    return point;
  }, [isRouteMode]);

  const loadDriverLocation = useCallback(
    async ({
      requestPermission,
      showLoading = false,
    }: {
      requestPermission: boolean;
      showLoading?: boolean;
    }) => {
      if (isMountedRef.current) setLocationError(null);
      if (showLoading) {
        locationRequestInFlightRef.current = true;
        if (isMountedRef.current) {
          setLocationLoading(true);
        }
      }

      try {
        const permission = requestPermission
          ? await Location.requestForegroundPermissionsAsync()
          : await Location.getForegroundPermissionsAsync();
        if (permission.status !== Location.PermissionStatus.GRANTED) {
          if (isMountedRef.current) {
            setPermissionDenied(
              permission.status === Location.PermissionStatus.DENIED,
            );
          }
          invalidateDriverLocation(
            "Location permission is off. Enable location, then retry.",
          );
          return null;
        }
        if (isMountedRef.current) setPermissionDenied(false);
        if (!(await Location.hasServicesEnabledAsync())) {
          invalidateDriverLocation("Location Services are off. Enable GPS, then retry.");
          if (isMountedRef.current) setLocationError("Location Services are off.");
          return null;
        }
        // The native stream is authoritative. Avoid making a second provider
        // compete with a current position just to focus or recenter the map.
        const fresh = freshMapLocation();
        if (fresh) {
          if (isMountedRef.current) setDriverLocation(fresh);
          return fresh;
        }
        // An OS-cached fix is useful only if it meets the same freshness and
        // accuracy checks as the native stream. Never invent GPS metadata.
        const cached = await Location.getLastKnownPositionAsync({
          maxAge: MAPBOX_FRESH_LOCATION_MS,
          requiredAccuracy: MAPBOX_FRESH_LOCATION_ACCURACY_METERS,
        }).catch(() => null);
        if (cached) {
          handleMapboxUserLocation({
            latitude: cached.coords.latitude,
            longitude: cached.coords.longitude,
            timestamp: cached.timestamp,
            accuracy: cached.coords.accuracy,
          });
          const accepted = freshMapLocation();
          if (accepted) {
            if (isMountedRef.current) setDriverLocation(accepted);
            return accepted;
          }
        }
        let positionRequest = locationPositionRequestRef.current;
        if (!positionRequest) {
          positionRequest = Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
          locationPositionRequestRef.current = positionRequest;
          void positionRequest.then(
            () => {
              if (locationPositionRequestRef.current === positionRequest)
                locationPositionRequestRef.current = null;
            },
            () => {
              if (locationPositionRequestRef.current === positionRequest)
                locationPositionRequestRef.current = null;
            },
          );
        }
        const position = await positionRequest;
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          timestamp: position.timestamp,
          accuracy: position.coords.accuracy,
        };
        handleMapboxUserLocation(point);
        return driverLocationRef.current;
      } catch {
        // A one-shot request can fail even while the Mapbox stream is healthy.
        // Retain a fresh sample only after revalidating OS permission/services.
        const canRetain = await Promise.all([
          Location.getForegroundPermissionsAsync(),
          Location.hasServicesEnabledAsync(),
        ]).then(([permission, enabled]) =>
          enabled && permission.status === Location.PermissionStatus.GRANTED,
        ).catch(() => false);
        const fresh = canRetain ? freshMapLocation() : null;
        if (fresh) return fresh;
        invalidateDriverLocation(
          "Current location is unavailable. Check GPS, then retry.",
          canRetain,
        );
        if (isMountedRef.current) {
          setLocationError(
            "Could not get your location. Check GPS and try again.",
          );
        }
        return null;
      } finally {
        if (showLoading) {
          locationRequestInFlightRef.current = false;
          if (isMountedRef.current) setLocationLoading(false);
        }
      }
    },
    [freshMapLocation, handleMapboxUserLocation, invalidateDriverLocation],
  );

  // If navigation starts without a fix, recover in the foreground without
  // requiring the driver to reopen the map or request permissions again.
  const navigationNeedsFix = navigationActive && !navigationLocation;
  useEffect(() => {
    if (!navigationNeedsFix || !isAppForeground || !isMapFocused || permissionDenied) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const recover = async () => {
      if (cancelled) return;
      if (!locationRequestInFlightRef.current && !locationPositionRequestRef.current) {
        try {
          await loadDriverLocation({ requestPermission: false });
        } finally {
          attempts += 1;
        }
      }
      if (!cancelled) timer = setTimeout(() => void recover(), Math.min(30_000, 10_000 * Math.max(1, attempts)));
    };
    void recover();
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [navigationNeedsFix, isAppForeground, isMapFocused, permissionDenied, loadDriverLocation]);

  const deletePresence = useCallback(async (userId?: string | null) => {
    const id = userId ?? sharingUserIdRef.current;
    if (!id) return;
    await supabase.from("driver_locations").delete().eq("user_id", id);
  }, []);

  const stopSharing = useCallback(
    async (deleteRow = true) => {
      liveDriveStartGenerationRef.current += 1;
      lastPresenceWriteRef.current = 0;
      lastDriverBroadcastSentRef.current = 0;
      latestPresencePayloadRef.current = null;
      driverBroadcastTargetsRef.current.clear();
      setOwnDriverBroadcastKey(null);
      const userId = sharingUserIdRef.current;
      sharingUserIdRef.current = null;
      visibilityModeRef.current = "ghost";
      if (isMountedRef.current) {
        setIsVisibleOnMap(false);
        setVisibilityMode("ghost");
        setVisibilityMenuOpen(false);
        setPendingVisibilityMode(null);
        setIsStartingLiveDrive(false);
        setLiveDriveExpiresAt(null);
        setSharingError(null);
      }
      await stopLiveDriveSession(deleteRow).catch(() => undefined);
      if (deleteRow && userId) await deletePresence(userId).catch(() => undefined);
    },
    [deletePresence],
  );

  const writePresencePayload = useCallback(
    (userId: string, payload: PresenceLocationPayload, force = false) => {
      const nowMs = Date.now();
      if (
        !force &&
        nowMs - lastPresenceWriteRef.current < DRIVER_LOCATION_MIN_WRITE_MS
      )
        return presenceWriteQueueRef.current;

      lastPresenceWriteRef.current = nowMs;
      const write = presenceWriteQueueRef.current.then(async () => {
        if (!isMountedRef.current || sharingUserIdRef.current !== userId)
          return;
        const { data, error } = await supabase
          .from("driver_locations")
          .upsert(
            {
              user_id: userId,
              ...payload,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" },
          )
          .select("broadcast_key")
          .maybeSingle();
        if (error) {
          lastPresenceWriteRef.current = 0;
          if (isMountedRef.current)
            setSharingError("Could not update visibility. Retrying soon.");
          return;
        }
        const broadcastKey = (data as { broadcast_key?: string } | null)
          ?.broadcast_key;
        if (
          broadcastKey &&
          uuidPattern.test(broadcastKey) &&
          isMountedRef.current
        ) {
          setOwnDriverBroadcastKey(broadcastKey);
        }
        if (isMountedRef.current) setSharingError(null);
      });
      presenceWriteQueueRef.current = write.catch(() => undefined);
      return presenceWriteQueueRef.current;
    },
    [],
  );

  const upsertPresence = useCallback(
    (userId: string, coords: Location.LocationObjectCoords) => {
      const latitude = finiteOrNull(coords.latitude);
      const longitude = finiteOrNull(coords.longitude);
      if (
        latitude === null ||
        longitude === null ||
        !hasValidLatLng(latitude, longitude)
      )
        return;
      const heading = finiteOrNull(coords.heading);
      const speed = finiteOrNull(coords.speed);
      const accuracy = finiteOrNull(coords.accuracy);
      const payload: PresenceLocationPayload = {
        latitude,
        longitude,
        heading:
          heading !== null && heading >= 0 && heading < 360 ? heading : null,
        speed_mps: speed !== null && speed >= 0 ? speed : null,
        accuracy_meters: accuracy !== null && accuracy >= 0 ? accuracy : null,
        visibility_mode: visibilityModeRef.current,
        share_expires_at:
          getLiveDriveSession()?.expiresAt ?? new Date().toISOString(),
      };
      latestPresencePayloadRef.current = payload;
      void writePresencePayload(userId, payload);
    },
    [writePresencePayload],
  );

  useEffect(() => {
    const userId = sharingUserIdRef.current;
    const session = getLiveDriveSession();
    if (
      !isAppForegroundRef.current
      || !isVisibleOnMap
      || !userId
      || !session
      || !driverLocation
    ) {
      return;
    }

    // Reuse the existing Mapbox user-location stream. Personal social presence
    // never owns a background GPS task; it only publishes while NOXA is active.
    const payload: PresenceLocationPayload = {
      latitude: driverLocation.latitude,
      longitude: driverLocation.longitude,
      heading: null,
      speed_mps: null,
      accuracy_meters: null,
      visibility_mode: visibilityModeRef.current,
      share_expires_at: session.expiresAt,
    };
    latestPresencePayloadRef.current = payload;
    void writePresencePayload(userId, payload);
  }, [driverLocation, isVisibleOnMap, writePresencePayload]);

  useEffect(() => {
    const userId = sharingUserIdRef.current;
    const topic =
      userId && ownDriverBroadcastKey
        ? createDriverBroadcastTopic(userId, ownDriverBroadcastKey)
        : null;

    if (
      !topic ||
      !isVisibleOnMap ||
      !isAppForeground
    ) {
      return;
    }

    const channel = supabase.channel(topic, {
      config: { private: true },
    });
    ownDriverBroadcastChannelRef.current = channel;
    lastDriverBroadcastSentRef.current = 0;
    channel.subscribe();

    return () => {
      if (ownDriverBroadcastChannelRef.current === channel) {
        ownDriverBroadcastChannelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [
    isAppForeground,
    isVisibleOnMap,
    ownDriverBroadcastKey,
  ]);

  useEffect(() => {
    const userId = sharingUserIdRef.current;
    const channel = ownDriverBroadcastChannelRef.current;
    if (
      !driverLocation ||
      !userId ||
      !channel ||
      !ownDriverBroadcastKey ||
      !isVisibleOnMap ||
      !isAppForeground ||
      !getLiveDriveSession()
    ) {
      return;
    }

    const fresh = freshMapLocation();
    if (!fresh) return;
    const now = Date.now();
    if (now - lastDriverBroadcastSentRef.current < DRIVER_BROADCAST_SEND_MS) {
      return;
    }
    lastDriverBroadcastSentRef.current = now;

    void channel
      .send({
        type: "broadcast",
        event: DRIVER_BROADCAST_EVENT,
        payload: {
          user_id: userId,
          latitude: fresh.latitude,
          longitude: fresh.longitude,
          updated_at: new Date(fresh.timestamp ?? now).toISOString(),
        },
      })
      .catch(() => undefined); // Keep the rate limit even during network errors.
  }, [
    driverLocation,
    isAppForeground,
    isVisibleOnMap,
    ownDriverBroadcastKey,
    freshMapLocation,
  ]);

  const startSharing = useCallback(
    async (mode: LiveDriveVisibilityMode) => {
      const startGeneration = ++liveDriveStartGenerationRef.current;
      setSharingError(null);
      setPendingLiveDrivePermissionRecovery(null);
      setIsStartingLiveDrive(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (
        !isMountedRef.current ||
        liveDriveStartGenerationRef.current !== startGeneration
      )
        return;
      const userId = sessionData.session?.user.id;
      if (!userId) {
        visibilityModeRef.current = "ghost";
        setSharingError("Sign in to become visible on the map.");
        setIsVisibleOnMap(false);
        setVisibilityMode("ghost");
        setIsStartingLiveDrive(false);
        return;
      }
      try {
        const initialLocation = await requestRequiredLiveDrivePermissions();
        if (
          !isMountedRef.current ||
          liveDriveStartGenerationRef.current !== startGeneration
        )
          return;
        const liveDriveSession = await startLiveDriveSession(
          userId,
          mode,
          initialLocation,
        );
        if (
          !isMountedRef.current ||
          liveDriveStartGenerationRef.current !== startGeneration
        ) {
          const currentSession = getLiveDriveSession();
          if (currentSession?.expiresAt === liveDriveSession.expiresAt)
            await stopLiveDriveSession(true).catch(() => undefined);
          return;
        }
        visibilityModeRef.current = mode;
        sharingUserIdRef.current = userId;
        setVisibilityMode(mode);
        setLiveDriveExpiresAt(liveDriveSession.expiresAt);
        upsertPresence(userId, initialLocation.coords);
        if (isMountedRef.current) setIsVisibleOnMap(true);
      } catch (error) {
        if (liveDriveStartGenerationRef.current !== startGeneration) return;
        sharingUserIdRef.current = null;
        visibilityModeRef.current = "ghost";
        latestPresencePayloadRef.current = null;
        await stopLiveDriveSession(true).catch(() => undefined);
        await deletePresence(userId).catch(() => undefined);
        if (isMountedRef.current) {
          const safeMessage = getSafeLiveDriveStartMessage(error);
          setIsVisibleOnMap(false);
          setVisibilityMode("ghost");
          setLiveDriveExpiresAt(null);
          setSharingError(safeMessage);
          if (shouldOfferLiveDriveSettings(error)) {
            setPendingLiveDrivePermissionRecovery({
              mode,
              message: safeMessage,
            });
          }
        }
      } finally {
        if (
          isMountedRef.current &&
          liveDriveStartGenerationRef.current === startGeneration
        ) {
          setIsStartingLiveDrive(false);
          setPendingVisibilityMode(null);
        }
      }
    },
    [deletePresence, upsertPresence],
  );

  // Applies an audience change to an already-active Live Drive. Only ever
  // called after the user has explicitly confirmed it. The existing session
  // expiry is preserved: updateLiveDriveVisibility keeps `expiresAt` as-is, so
  // sharing still ends at the original time and no new 4-hour window is opened.
  const applyAudienceChange = useCallback(
    async (mode: LiveDriveVisibilityMode) => {
      if (audienceChangeInFlightRef.current) return;
      audienceChangeInFlightRef.current = true;
      if (isMountedRef.current) setIsChangingAudience(true);
      try {
        // The session can expire while the confirmation is open. Re-check it
        // rather than trusting the state captured when the sheet was opened.
        const activeSession = getLiveDriveSession();
        const userId = sharingUserIdRef.current ?? activeSession?.userId;
        if (!activeSession || !userId) {
          await stopSharing(true);
          if (isMountedRef.current)
            setSharingError(
              "Your Live Drive session expired. Start a new 4-hour session.",
            );
          return;
        }

        const liveDriveSession = await updateLiveDriveVisibility(mode).catch(
          () => null,
        );
        if (!liveDriveSession) {
          await stopSharing(true);
          if (isMountedRef.current)
            setSharingError(
              "Your Live Drive session expired. Start a new 4-hour session.",
            );
          return;
        }
        // Only now does the active audience actually move.
        visibilityModeRef.current = mode;
        setVisibilityMode(mode);
        setIsVisibleOnMap(true);
        setLiveDriveExpiresAt(liveDriveSession.expiresAt);
        lastPresenceWriteRef.current = 0;
        const latestPayload = latestPresencePayloadRef.current;
        if (latestPayload) {
          const nextPayload = { ...latestPayload, visibility_mode: mode };
          latestPresencePayloadRef.current = nextPayload;
          await writePresencePayload(userId, nextPayload, true);
        } else {
          const { data } = await supabase
            .from("driver_locations")
            .update({ visibility_mode: mode })
            .eq("user_id", userId)
            .select("broadcast_key")
            .maybeSingle();
          const broadcastKey = (data as { broadcast_key?: string } | null)
            ?.broadcast_key;
          if (
            broadcastKey &&
            uuidPattern.test(broadcastKey) &&
            isMountedRef.current
          ) {
            setOwnDriverBroadcastKey(broadcastKey);
          }
        }
      } finally {
        audienceChangeInFlightRef.current = false;
        if (isMountedRef.current) {
          setIsChangingAudience(false);
          setPendingAudienceChange(null);
        }
      }
    },
    [stopSharing, writePresencePayload],
  );

  const changeVisibilityMode = useCallback(
    async (mode: LocationVisibilityMode) => {
      setVisibilityMenuOpen(false);
      // Revoking sharing is always immediate and needs no extra confirmation.
      if (mode === "ghost") {
        await stopSharing(true);
        return;
      }

      const activeSession = getLiveDriveSession();
      const userId = sharingUserIdRef.current ?? activeSession?.userId;
      // No active session: the existing start-a-session consent flow applies.
      if (!userId || !activeSession) {
        setPendingVisibilityMode(mode);
        return;
      }

      // Re-selecting the current audience changes nothing.
      if (activeSession.visibilityMode === mode) return;

      // An active audience is changing. Crew and Friends are different
      // audiences, not nested ones, so every non-Ghost to non-Ghost change is
      // treated as a new disclosure and requires explicit consent. Deliberately
      // mutates nothing here — applyAudienceChange owns every write.
      setPendingAudienceChange({ from: activeSession.visibilityMode, to: mode });
    },
    [stopSharing],
  );

  const restoreLiveDriveSession = useCallback(async () => {
    const activeSession = getLiveDriveSession();
    if (!activeSession) {
      if (sharingUserIdRef.current) await stopSharing(true);
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== activeSession.userId) {
      await stopSharing(true);
      return;
    }
    if (!(await hasLiveDriveRuntimeAccess())) {
      await stopSharing(true);
      if (isMountedRef.current) {
        setSharingError(
          "Live Drive stopped because location access or GPS is unavailable.",
        );
      }
      return;
    }
    sharingUserIdRef.current = activeSession.userId;
    visibilityModeRef.current = activeSession.visibilityMode;
    if (isMountedRef.current) {
      setVisibilityMode(activeSession.visibilityMode);
      setLiveDriveExpiresAt(activeSession.expiresAt);
      setIsVisibleOnMap(true);
      setSharingError(null);
      setLiveDriveClock(Date.now());
    }
  }, [stopSharing]);

  const loadCurrentProfile = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      if (isMountedRef.current) setCurrentProfile(null);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("id,display_name,username,avatar_url")
      .eq("id", userId)
      .maybeSingle();
    if (isMountedRef.current) {
      setCurrentProfile((data as ProfileMarkerRow | null) ?? null);
    }
  }, []);

  const loadMyDriverIds = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      if (isMountedRef.current) {
        setMyDriverIds(new Set());
        setPrimaryVehicleByUserId(new Map());
      }
      return;
    }

    const [outgoingResult, incomingResult, membershipResult] = await Promise.all([
      supabase.from("follows").select("following_id").eq("follower_id", userId),
      supabase.from("follows").select("follower_id").eq("following_id", userId),
      supabase.from("crew_members").select("crew_id").eq("user_id", userId),
    ]);
    const relationshipError =
      outgoingResult.error || incomingResult.error || membershipResult.error;
    if (relationshipError) {
      console.warn("[map-relationships] trusted-driver refresh failed", {
        code: mapDataErrorCode(relationshipError),
      });
      return;
    }

    const outgoing = new Set(
      ((outgoingResult.data ?? []) as { following_id: string }[]).map(
        (row) => row.following_id,
      ),
    );
    const mutualIds = ((incomingResult.data ?? []) as { follower_id: string }[])
      .map((row) => row.follower_id)
      .filter((id) => outgoing.has(id));
    const crewIds = ((membershipResult.data ?? []) as { crew_id: string }[]).map(
      (row) => row.crew_id,
    );

    let crewMemberIds: string[] = [];
    if (crewIds.length > 0) {
      const crewMembersResult = await supabase
        .from("crew_members")
        .select("user_id")
        .in("crew_id", crewIds)
        .neq("user_id", userId);
      if (crewMembersResult.error) {
        console.warn("[map-relationships] crew relationship refresh failed", {
          code: mapDataErrorCode(crewMembersResult.error),
        });
        return;
      }
      crewMemberIds = ((crewMembersResult.data ?? []) as { user_id: string }[]).map(
        (row) => row.user_id,
      );
    }

    const relevantIds = [...new Set([...mutualIds, ...crewMemberIds])];
    if (isMountedRef.current) setMyDriverIds(new Set(relevantIds));

    if (relevantIds.length === 0) {
      if (isMountedRef.current) setPrimaryVehicleByUserId(new Map());
      return;
    }

    const vehicleResult = await supabase
      .from("vehicles")
      .select("owner_id,brand,model")
      .in("owner_id", relevantIds)
      .eq("is_public", true)
      .eq("is_primary", true);
    if (vehicleResult.error) {
      console.warn("[map-relationships] primary vehicle refresh failed", {
        code: mapDataErrorCode(vehicleResult.error),
      });
      return;
    }

    const nextVehicles = new Map<string, string>();
    for (const row of (vehicleResult.data ?? []) as PrimaryVehicleRow[]) {
      const label = [row.brand?.trim(), row.model?.trim()].filter(Boolean).join(" ");
      if (label) nextVehicles.set(row.owner_id, label);
    }
    if (isMountedRef.current) setPrimaryVehicleByUserId(nextVehicles);
  }, []);

  const loadEvents = useCallback(async () => {
    if (isMountedRef.current) setEventsRequestState("loading");
    try {
      const now = new Date();
      const feedFloor = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const requestEvents = () =>
        supabase
          .from("events")
          .select("id,title,category,starts_at,ends_at,status,location_name,latitude,longitude")
          .eq("status", "scheduled")
          .or(`starts_at.gte.${feedFloor.toISOString()},ends_at.gt.${now.toISOString()}`)
          .not("latitude", "is", null)
          .not("longitude", "is", null)
          .order("starts_at", { ascending: true });

      let result = await requestEvents();

      if (isJwtValidationError(result.error)) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          const { error: refreshError } = await refreshSupabaseSessionOnce();
          if (!refreshError) result = await requestEvents();
        }
      }

      const { data, error } = result;

      if (error) {
        logMapDataFailure("events", error);
        if (isMountedRef.current) setEventsRequestState("error");
        return eventsRef.current;
      }

      const rows = (
        (data ?? []) as (
          | EventMarkerRow
          | (Omit<EventMarkerRow, "latitude" | "longitude"> & {
              latitude: number | null;
              longitude: number | null;
            })
        )[]
      )
        .filter(
          (event): event is EventMarkerRow =>
            typeof event.latitude === "number" &&
            typeof event.longitude === "number",
        )
        .filter((event) => {
          const lifecycle = getEventLifecycle(event);
          return lifecycle === "scheduled" || lifecycle === "live";
        });

      const stableRows = retainEqualSnapshot(eventsRef.current, rows, equalScalarRows);
      eventsRef.current = stableRows;
      if (isMountedRef.current) {
        setEvents(stableRows);
        setEventsRequestState("ready");
      }
      return stableRows;
    } catch (error) {
      logMapDataFailure("events", error);
      if (isMountedRef.current) setEventsRequestState("error");
      return eventsRef.current;
    }
  }, []);

  const cancelActiveDriverRefresh = useCallback(() => {
    activeDriversRequestIdRef.current += 1;
    activeDriversRefreshQueuedRef.current = false;
    activeDriversAbortRef.current?.abort();
  }, []);

  const refreshActiveDrivers = useCallback(async () => {
    if (!isMountedRef.current || !mapFocusedRef.current || !isAppForegroundRef.current) return;
    if (activeDriversRefreshInFlightRef.current) {
      activeDriversRefreshQueuedRef.current = true;
      return;
    }
    activeDriversRefreshInFlightRef.current = true;
    const controller = new AbortController();
    let readTimeout: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;
    activeDriversAbortRef.current = controller;
    const requestId = activeDriversRequestIdRef.current + 1;
    activeDriversRequestIdRef.current = requestId;
    // A background reconciliation must not flash the initial loading state.
    if (isMountedRef.current) setActiveDriversRequestState(current => current === "ready" ? current : "loading");

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (controller.signal.aborted || activeDriversRequestIdRef.current !== requestId) return;
      if (sessionError) {
        logMapDataFailure("drivers", sessionError);
        if (
          isMountedRef.current &&
          activeDriversRequestIdRef.current === requestId
        ) {
          setActiveDriversRequestState("error");
        }
        return;
      }

      const userId = sessionData.session?.user.id;
      if (activeDriversOwnerRef.current !== (userId ?? null)) {
        activeDriversOwnerRef.current = userId ?? null;
        activeDriversRef.current = [];
        driverBroadcastTargetsRef.current.clear();
        setActiveDrivers([]);
      }
      if (!userId) {
        if (
          isMountedRef.current &&
          activeDriversRequestIdRef.current === requestId
        ) {
          activeDriversRef.current = [];
          setActiveDrivers([]);
          setActiveDriversRequestState("ready");
        }
        return;
      }

      const origin = driverLocationRef.current;
      if (!origin) {
        if (
          isMountedRef.current &&
          activeDriversRequestIdRef.current === requestId
        ) {
          activeDriversRef.current = [];
          setActiveDrivers([]);
          setActiveDriversRequestState("ready");
        }
        return;
      }

      const since = new Date(
        Date.now() - ACTIVE_DRIVER_WINDOW_MS,
      ).toISOString();
      const bounds = nearbyBounds(origin, NEARBY_RADIUS_METERS);

      readTimeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 8_000);
      const { data, error } = await supabase
        .from("driver_locations")
        .select(
          "user_id,latitude,longitude,updated_at,broadcast_key,profiles(id,display_name,username,avatar_url)",
        )
        .gte("updated_at", since)
        .neq("user_id", userId)
        .gte("latitude", bounds.minLatitude)
        .lte("latitude", bounds.maxLatitude)
        .gte("longitude", bounds.minLongitude)
        .lte("longitude", bounds.maxLongitude)
        .order("updated_at", { ascending: false })
        .abortSignal(controller.signal)
        .limit(MAX_MAP_DRIVERS);

      if (
        !isMountedRef.current || controller.signal.aborted ||
        !mapFocusedRef.current || !isAppForegroundRef.current ||
        activeDriversRequestIdRef.current !== requestId
      ) {
        return;
      }

      if (error) {
        logMapDataFailure("drivers", error);
        setActiveDriversRequestState("error");
        return;
      }

      const drivers = ((data ?? []) as ActiveDriverRow[])
        .map(normalizeActiveDriver)
        .filter((driver): driver is ActiveDriver => driver !== null);
      const currentByUserId = new Map(
        activeDriversRef.current.map((driver) => [driver.user_id, driver]),
      );
      const mergedDrivers = drivers.map((driver) => {
        const current = currentByUserId.get(driver.user_id);
        if (!current || current.broadcast_key !== driver.broadcast_key) {
          driverBroadcastTargetsRef.current.delete(driver.user_id);
          return driver;
        }
        const currentUpdatedAt = Date.parse(current.updated_at);
        const fetchedUpdatedAt = Date.parse(driver.updated_at);
        const target = driverBroadcastTargetsRef.current.get(driver.user_id);
        const targetUpdatedAt = target ? Date.parse(target.updatedAt) : Number.NaN;
        const freshestLocalUpdatedAt = Math.max(
          Number.isFinite(currentUpdatedAt)
            ? currentUpdatedAt
            : Number.NEGATIVE_INFINITY,
          Number.isFinite(targetUpdatedAt)
            ? targetUpdatedAt
            : Number.NEGATIVE_INFINITY,
        );
        return freshestLocalUpdatedAt >
          (Number.isFinite(fetchedUpdatedAt)
            ? fetchedUpdatedAt
            : Number.NEGATIVE_INFINITY)
          ? {
              ...driver,
              latitude: current.latitude,
              longitude: current.longitude,
              updated_at: current.updated_at,
            }
          : driver;
      });

      const stableDrivers = retainEqualSnapshot(activeDriversRef.current, mergedDrivers, (a, b) => {
        const { profile: aProfile, ...aPresence } = a;
        const { profile: bProfile, ...bPresence } = b;
        return equalScalarRows(aPresence, bPresence)
          && (aProfile === bProfile || (aProfile !== null && bProfile !== null && equalScalarRows(aProfile, bProfile)));
      });
      activeDriversRef.current = stableDrivers;
      setActiveDrivers(stableDrivers);
      setActiveDriversRequestState("ready");
    } catch (error) {
      if (controller.signal.aborted) return;
      logMapDataFailure("drivers", error);
      if (
        isMountedRef.current &&
        activeDriversRequestIdRef.current === requestId
      ) {
        setActiveDriversRequestState("error");
      }
    } finally {
      if (readTimeout) clearTimeout(readTimeout);
      if (timedOut && isMountedRef.current && mapFocusedRef.current && isAppForegroundRef.current && activeDriversRequestIdRef.current === requestId) {
        setActiveDriversRequestState("error");
        activeDriversRefreshQueuedRef.current = false; // Let the next periodic tick retry, not a burst of queued requests.
      }
      activeDriversAbortRef.current = null;
      activeDriversRefreshInFlightRef.current = false;
      const queued = activeDriversRefreshQueuedRef.current;
      activeDriversRefreshQueuedRef.current = false;
      if (queued && isMountedRef.current && mapFocusedRef.current && isAppForegroundRef.current) {
        void refreshActiveDrivers();
      }
    }
  }, []);

  const retryMapData = useCallback(() => {
    void loadEvents();
    void refreshActiveDrivers();
  }, [loadEvents, refreshActiveDrivers]);

  useEffect(() => {
    let isActive = true;
    isMountedRef.current = true;
    const storedSession = getLiveDriveSession();
    if (storedSession && !isLiveDriveSessionOwnedByCurrentProcess()) {
      // A fresh JS process means the previous app instance ended. iOS does not
      // guarantee a force-quit callback, so cold launch fails safe to Ghost and
      // deletes any still-present server row before offering visibility again.
      void stopSharing(true);
    } else {
      void restoreLiveDriveSession();
    }
    void loadCurrentProfile();
    void loadMyDriverIds();
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!isActive) return;
        const nextUserId = session?.user.id ?? null;
        const changedAccount = activeDriversOwnerRef.current !== undefined && activeDriversOwnerRef.current !== nextUserId;
        if (changedAccount || event === "SIGNED_OUT") {
          cancelActiveDriverRefresh();
          activeDriversRef.current = [];
          driverBroadcastTargetsRef.current.clear();
          setActiveDrivers([]);
        }
        activeDriversOwnerRef.current = nextUserId;
        if (event === "SIGNED_OUT" || !session) {
          activeDriversRef.current = [];
          driverBroadcastTargetsRef.current.clear();
          setActiveDrivers([]);
          setOwnDriverBroadcastKey(null);
          setCurrentProfile(null);
          setMyDriverIds(new Set());
          setPrimaryVehicleByUserId(new Map());
          setTimeout(() => {
            if (isActive) void stopSharing(true);
          }, 0);
          return;
        }
        setTimeout(() => {
          if (!isActive) return;
          void loadCurrentProfile();
          void loadMyDriverIds();
          if (changedAccount && mapFocusedRef.current && isAppForegroundRef.current) void refreshActiveDrivers();
        }, 0);
      },
    );

    return () => {
      isActive = false;
      liveDriveStartGenerationRef.current += 1;
      isMountedRef.current = false;
      mapFocusedRef.current = false;
      cancelActiveDriverRefresh();
      activeDriversRef.current = [];
      latestPresencePayloadRef.current = null;
      sharingUserIdRef.current = null;
      authListener.subscription.unsubscribe();
    };
  }, [
    cancelActiveDriverRefresh,
    loadCurrentProfile,
    loadMyDriverIds,
    refreshActiveDrivers,
    restoreLiveDriveSession,
    stopSharing,
  ]);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      mapFocusedRef.current = true;
      setIsMapFocused(true);
      void loadMyDriverIds();
      void refreshActiveDrivers();

      let refreshInterval: ReturnType<typeof setTimeout> | null = null;
      const scheduleRefresh = () => {
        if (!isActive) return;
        refreshInterval = setTimeout(() => {
          if (isActive && isAppForegroundRef.current) void refreshActiveDrivers();
          scheduleRefresh();
        }, DRIVER_LIST_REFRESH_MS + driverSnapshotJitterMs(activeDriversOwnerRef.current));
      };
      scheduleRefresh();
      return () => {
        isActive = false;
        mapFocusedRef.current = false;
        setIsMapFocused(false);
        if (refreshInterval) clearTimeout(refreshInterval);
        cancelActiveDriverRefresh();
      };
    }, [cancelActiveDriverRefresh, loadMyDriverIds, refreshActiveDrivers]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      isAppForegroundRef.current = nextState === "active";
      setIsAppForeground(nextState === "active");

      // Keep the selected audience alive while NOXA is minimized. Foreground
      // Mapbox owns location while active; the existing personal background
      // task takes over only when the app leaves the foreground.
      if (nextState === "inactive" || nextState === "background") {
        cancelActiveDriverRefresh();
        if (getLiveDriveSession()) {
          void startLiveDriveBackgroundUpdates().catch(async () => {
            const accessStillValid = await hasLiveDriveRuntimeAccess();
            if (accessStillValid && getLiveDriveSession()) {
              if (isMountedRef.current) {
                setSharingError(
                  "Live Drive is reconnecting in the background. Your visibility setting is preserved.",
                );
              }
              setTimeout(() => {
                if (
                  !isMountedRef.current
                  || isAppForegroundRef.current
                  || !getLiveDriveSession()
                ) {
                  return;
                }
                void startLiveDriveBackgroundUpdates()
                  .then(() => {
                    if (isMountedRef.current) setSharingError(null);
                  })
                  .catch(() => undefined);
              }, 1_500);
              return;
            }

            await stopSharing(true);
            if (isMountedRef.current) {
              setSharingError(
                "Live Drive stopped because background location access is unavailable.",
              );
            }
          });
        }
        return;
      }

      if (nextState === "active") {
        void (async () => {
          await stopLiveDriveBackgroundUpdates();
          await loadDriverLocation({ requestPermission: false });
          await restoreLiveDriveSession();
          if (mapFocusedRef.current) {
            await Promise.all([loadMyDriverIds(), refreshActiveDrivers()]);
          }
          const recovery = pendingLiveDrivePermissionRecovery;
          if (recovery && isMountedRef.current) {
            setPendingLiveDrivePermissionRecovery(null);
            await startSharing(recovery.mode);
          }
        })();
      }
    });
    return () => subscription.remove();
  }, [
    cancelActiveDriverRefresh,
    loadDriverLocation,
    loadMyDriverIds,
    pendingLiveDrivePermissionRecovery,
    refreshActiveDrivers,
    restoreLiveDriveSession,
    startSharing,
    stopSharing,
  ]);

  useEffect(() => {
    const channels = livePeerChannelsRef.current;
    const desired = isMapFocused && isAppForeground ? liveDriverBroadcastSignature : '';
    const subscriptions = desired
      .split("|")
      .map((entry) => entry.split(","))
      .filter(
        (parts): parts is [string, string] =>
          parts.length === 2 &&
          uuidPattern.test(parts[0]) &&
          uuidPattern.test(parts[1]),
      );

    const desiredKeys = new Set(subscriptions.map(parts => parts.join(',')));
    for (const [key, channel] of channels) {
      if (!desiredKeys.has(key)) {
        channels.delete(key);
        driverBroadcastTargetsRef.current.delete(key.split(',')[0]);
        void supabase.removeChannel(channel);
      }
    }
    for (const [expectedUserId, broadcastKey] of subscriptions) {
      const key = expectedUserId + ',' + broadcastKey;
      if (channels.has(key)) continue;
      const topic = createDriverBroadcastTopic(expectedUserId, broadcastKey);
      if (!topic) continue;

      const channel = supabase.channel(topic, {
        config: { private: true },
      });

      channel.on(
        "broadcast",
        { event: DRIVER_BROADCAST_EVENT },
        (message) => {
          const payload = parseDriverBroadcastPayload(
            (message as { payload?: unknown }).payload,
          );
          if (!payload || payload.user_id !== expectedUserId || channels.get(key) !== channel) return;

          const current = activeDriversRef.current.find(
            (driver) => driver.user_id === expectedUserId,
          );
          if (!current || current.broadcast_key !== broadcastKey) return;

          const existingTarget =
            driverBroadcastTargetsRef.current.get(expectedUserId);
          const payloadUpdatedAt = Date.parse(payload.updated_at);
          const now = Date.now();
          if (payloadUpdatedAt <= Date.parse(current.updated_at) || payloadUpdatedAt > now + 5_000 || now - payloadUpdatedAt > ACTIVE_DRIVER_WINDOW_MS) return;
          const targetUpdatedAt = existingTarget
            ? Date.parse(existingTarget.updatedAt)
            : Number.NaN;

          if (
            Number.isFinite(targetUpdatedAt) &&
            Number.isFinite(payloadUpdatedAt) &&
            payloadUpdatedAt <= targetUpdatedAt
          ) {
            return;
          }

          driverBroadcastTargetsRef.current.set(expectedUserId, {
            from: {
              latitude: current.latitude,
              longitude: current.longitude,
            },
            to: {
              latitude: payload.latitude,
              longitude: payload.longitude,
            },
            startedAt: Date.now(),
            updatedAt: payload.updated_at,
          });
          wakeDriverAnimationRef.current?.();
        },
      );

      channel.on(
        "broadcast",
        { event: DRIVER_BROADCAST_LEAVE_EVENT },
        (message) => {
          const payload = (message as { payload?: unknown }).payload;
          if (!payload || typeof payload !== "object") return;
          const userId = (payload as { user_id?: unknown }).user_id;
          if (userId !== expectedUserId || channels.get(key) !== channel) return;
          if (!activeDriversRef.current.some(driver => driver.user_id === expectedUserId && driver.broadcast_key === broadcastKey)) return;

          driverBroadcastTargetsRef.current.delete(expectedUserId);
          const nextDrivers = activeDriversRef.current.filter(
            (driver) => driver.user_id !== expectedUserId,
          );
          if (nextDrivers.length === activeDriversRef.current.length) return;
          activeDriversRef.current = nextDrivers;
          setActiveDrivers(nextDrivers);
        },
      );

      channels.set(key, channel);
      channel.subscribe();
    }
  }, [
    isAppForeground,
    isMapFocused,
    liveDriverBroadcastSignature,
  ]);

  useEffect(() => () => {
    const channels = livePeerChannelsRef.current;
    for (const channel of channels.values()) void supabase.removeChannel(channel);
    channels.clear();
    driverBroadcastTargetsRef.current.clear();
  }, []);

  useEffect(() => {
    if (!isMapFocused || !isAppForeground) {
      driverBroadcastTargetsRef.current.clear();
      return;
    }

    // Only accepted peer updates need a visual clock. Publishing and GPS
    // have independent lifecycles and must never wait for this timer.
    let interval: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (interval !== null) clearInterval(interval);
      interval = null;
    };
    const tick = () => {
      if (interval === null || !mapFocusedRef.current || !isAppForegroundRef.current
        || !driverBroadcastTargetsRef.current.size) {
        stop();
        return;
      }

      const now = Date.now();
      const currentDrivers = activeDriversRef.current;
      // Track just the bounded broadcast targets, not the entire viewport.
      const missing = new Set(driverBroadcastTargetsRef.current.keys());
      let changed = false;

      const nextDrivers = currentDrivers.map((driver) => {
        const target = driverBroadcastTargetsRef.current.get(driver.user_id);
        if (!target) return driver;
        missing.delete(driver.user_id);

        const stationary = target.from.latitude === target.to.latitude
          && target.from.longitude === target.to.longitude;
        const progress = reduceMapMotion || stationary ? 1 : Math.min(
          1,
          Math.max(0, (now - target.startedAt) / DRIVER_BROADCAST_ANIMATION_MS),
        );
        const point = interpolateDriverPoint(target.from, target.to, progress);
        const complete = progress >= 1;

        if (complete) {
          driverBroadcastTargetsRef.current.delete(driver.user_id);
        }

        if (
          Math.abs(point.latitude - driver.latitude) < 0.0000001 &&
          Math.abs(point.longitude - driver.longitude) < 0.0000001 &&
          (!complete || driver.updated_at === target.updatedAt)
        ) {
          return driver;
        }

        changed = true;
        return {
          ...driver,
          latitude: point.latitude,
          longitude: point.longitude,
          updated_at: complete ? target.updatedAt : driver.updated_at,
        };
      });

      for (const userId of missing) driverBroadcastTargetsRef.current.delete(userId);
      if (!driverBroadcastTargetsRef.current.size) stop();

      if (changed) {
        activeDriversRef.current = nextDrivers;
        setActiveDrivers(nextDrivers);
      }
    };
    const wake = () => {
      if (interval === null && driverBroadcastTargetsRef.current.size) {
        interval = setInterval(tick, DRIVER_BROADCAST_ANIMATION_TICK_MS);
      }
    };
    wakeDriverAnimationRef.current = wake;
    wake();
    return () => {
      wakeDriverAnimationRef.current = null;
      stop();
    };
  }, [isAppForeground, isMapFocused, reduceMapMotion]);

  useEffect(() => {
    if (isVisibleOnMap || sharingError || locationError || permissionDenied) {
      setShowGhostToast(false);
      return;
    }

    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const showTimer = setTimeout(() => {
      if (!isMountedRef.current) return;
      setShowGhostToast(true);
      hideTimer = setTimeout(() => {
        if (isMountedRef.current) setShowGhostToast(false);
      }, 2800);
    }, 180);

    return () => {
      clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [isVisibleOnMap, locationError, permissionDenied, sharingError]);

  useEffect(() => {
    if (!liveDriveExpiresAt) return;
    const interval = setInterval(() => {
      const now = Date.now();
      setLiveDriveClock(now);
      if (now >= Date.parse(liveDriveExpiresAt)) void stopSharing(true);
    }, 30_000);
    return () => clearInterval(interval);
  }, [liveDriveExpiresAt, stopSharing]);

  // Slow location/event reads may finish after a gesture or marker selection.
  const homeInteraction = useRef(0);
  const allowInitialFrame = useRef(false);
  allowInitialFrame.current = !mapObjectSelectionLocked && !driveTogetherOpen
    && !selectedDriverId && !selectedEvent && !isCameraAwayFromUser && isAppForeground;
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      const interaction = homeInteraction.current;
      void (async () => {
        const [point, rows] = await Promise.all([
          loadDriverLocation({ requestPermission: false }),
          loadEvents(),
        ]);
        if (!isActive || !allowInitialFrame.current || point || focusEventId || interaction !== homeInteraction.current) return;
        if (rows[0]) animateTo(eventRegion(rows[0]));
        else animateTo(pointRegion(THESSALONIKI));
      })();
      return () => { isActive = false; };
    }, [animateTo, focusEventId, loadDriverLocation, loadEvents]),
  );

  useEffect(() => {
    if (!focusEventId || !isMapFocused || driveTogetherNavigation) return;
    if (!isRouteMode && mapObjectSelectionLocked) return;
    const focused = events.find((event) => event.id === focusEventId);
    if (focused) {
      setSelectedDriverId(null);
      setSelectedEvent(focused);
    }
  }, [events, focusEventId, isRouteMode, isMapFocused, mapObjectSelectionLocked, driveTogetherNavigation]);

  useEffect(() => {
    setIsRouteFollowing(false);
    setIsRouteFocusMode(false);
    routeAbortControllerRef.current?.abort();
    routeAbortControllerRef.current = null;
    routeRequestIdRef.current += 1;
    routeRequestKeyRef.current = null;
    setRoute(null);
    setRouteMessage(null);
    setRouteStatus(isRouteMode && focusEventId ? "loading" : "idle");
    routeRequestKeyRef.current = null;
    soloRerouteRef.current = emptyQuickRerouteState();
    soloProjectionHistoryRef.current = null;
    setEventArrival(null);
    routeFailuresRef.current = 0;
    routeRetryBlockedRef.current = false;
    setRouteRetryAt(null);
  }, [focusEventId, isRouteMode]);

  const requestRoute = useCallback(async (retry = false, rerouting = false) => {
    if (!isRouteMode || !focusEventId || !selectedEvent || !isAppForeground || !isMapFocused) return;
    if (selectedEvent.id !== focusEventId) return;
    if (!hasValidCoordinates(selectedEvent)) {
      setRoute(null);
      setRouteStatus("error");
      setRouteMessage("This event does not have a valid route location.");
      return;
    }
    const origin = driverLocationRef.current;
    if (!isReliableNavigationFix(origin, Date.now(), 50)) {
      if (rerouting) return;
      setRoute(null);
      setRouteStatus("error");
      setRouteMessage(
        permissionDenied
          ? "Location permission is off. Enable location, then retry."
          : "Current location is unavailable. Check GPS, then retry.",
      );
      return;
    }

    const requestKey = `${focusEventId}:` +
      `${selectedEvent.latitude.toFixed(5)},${selectedEvent.longitude.toFixed(5)}`;
    if (routeAbortControllerRef.current) return;
    if (!retry && routeRequestKeyRef.current === requestKey) return;

    const interaction = homeInteraction.current;
    const requestId = routeRequestIdRef.current + 1;
    const mayFrameRoute = () => routeRequestIdRef.current === requestId
      && interaction === homeInteraction.current && isMountedRef.current
      && mapFocusedRef.current && isAppForegroundRef.current;
    routeRequestIdRef.current = requestId;
    routeRequestKeyRef.current = requestKey;
    const controller = new AbortController();
    routeAbortControllerRef.current = controller;
    if (!rerouting) {
      setIsRouteFollowing(false);
      setRoute(null);
    }
    setRouteStatus(rerouting ? "rerouting" : "loading");
    setRouteMessage(null);

    let nextRoute: RouteResult | null = null;
    let nextMessage = "Route could not be built right now.";
    let didTimeout = false;
    let failureStatus: number | null = null;
    const timeout = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, ROUTE_REQUEST_TIMEOUT_MS);

    try {
      const { data, error } = await supabase.functions.invoke<RouteResult>(
        "event-route",
        {
          body: {
            language: getLanguage(),
            origin,
            destination: {
              latitude: selectedEvent.latitude,
              longitude: selectedEvent.longitude,
            },
          },
          signal: controller.signal,
        },
      );

      if (
        routeRequestIdRef.current !== requestId ||
        routeAbortControllerRef.current !== controller ||
        !isMountedRef.current
      ) {
        return;
      }
      if (controller.signal.aborted) {
        if (!didTimeout) return;
        console.warn("[event-route] request timed out", {
          code: "TIMEOUT",
          message: "Route request timed out.",
        });
        nextMessage = "Route request timed out. Please retry.";
      } else if (error) {
        const status =
          error.context instanceof Response ? error.context.status : undefined;
        failureStatus = status ?? null;
        console.warn("[event-route] request failed", {
          status,
          code: error.name,
          message: "Edge Function did not return a route.",
        });
        nextMessage =
          status === 401
            ? "Your session expired. Sign in again, then retry."
            : status === 429
              ? "Route service is busy. Wait a moment, then retry."
              : "Route is unavailable right now. Please retry.";
      } else if (
        data &&
        (data.provider === 'mapbox-driving-traffic' || data.provider === 'openrouteservice-fastest') &&
        Array.isArray(data.coordinates) &&
        data.coordinates.length >= 2 &&
        data.coordinates.every((point) =>
          hasValidLatLng(point.latitude, point.longitude),
        ) &&
        Number.isFinite(data.distanceMeters) && data.distanceMeters > 0 &&
        Number.isFinite(data.durationSeconds) && data.durationSeconds > 0 &&
        isPlausibleRoadGeometry([origin, selectedEvent], data.coordinates, data.distanceMeters)
      ) {
        nextRoute = data;
      } else {
        console.warn("[event-route] invalid response", {
          code: "MALFORMED_ROUTE",
          message: "Edge Function returned an invalid route.",
        });
        nextMessage = "The route response was invalid. Please retry.";
      }
    } catch {
      if (
        routeRequestIdRef.current !== requestId ||
        routeAbortControllerRef.current !== controller ||
        !isMountedRef.current ||
        (controller.signal.aborted && !didTimeout)
      ) {
        return;
      }
      console.warn("[event-route] request exception", {
        code: didTimeout ? "TIMEOUT" : "REQUEST_EXCEPTION",
        message: didTimeout
          ? "Route request timed out."
          : "Route request could not be completed.",
      });
      nextMessage = didTimeout
        ? "Route request timed out. Please retry."
        : "Route request failed. Check your connection and retry.";
    } finally {
      clearTimeout(timeout);
      if (routeAbortControllerRef.current === controller) {
        routeAbortControllerRef.current = null;
      }
      if (
        routeRequestIdRef.current !== requestId ||
        !isMountedRef.current
      ) {
        return;
      }
      if (nextRoute) {
        routeFailuresRef.current = 0;
        routeRetryBlockedRef.current = false;
        setRouteRetryAt(null);
      } else {
        routeFailuresRef.current += 1;
        routeRetryBlockedRef.current = !eventRouteFailureRetryable(failureStatus);
        setRouteRetryAt(routeRetryBlockedRef.current ? null : Date.now() + eventRouteRetryDelay(routeFailuresRef.current));
      }
      if (rerouting && !nextRoute) {
        // Keep the previous road geometry; do not jump to overview on failure.
        setRouteStatus("ready");
        setRouteMessage(nextMessage);
        return;
      }
      setRoute(nextRoute);
      setRouteStatus(nextRoute ? "ready" : "error");
      setRouteMessage(nextRoute ? null : nextMessage);
      if (nextRoute && !rerouting) {
        const readyRoute = nextRoute;
        requestAnimationFrame(() => {
          if (!mayFrameRoute()) return;
          fitRouteToMap(
            readyRoute.coordinates,
            {
              latitude: selectedEvent.latitude,
              longitude: selectedEvent.longitude,
            },
            origin,
          );
        });
      }
    }
  }, [
    fitRouteToMap,
    focusEventId,
    isRouteMode,
    isMapFocused,
    isAppForeground,
    permissionDenied,
    selectedEvent,
  ]);

  useEffect(() => {
    if (navigationLocation && !routeArrived && isMapFocused && isAppForeground) void requestRoute();
  }, [navigationLocation, requestRoute, routeArrived, isMapFocused, isAppForeground]);

  useEffect(() => {
    if (!isRouteMode || routeArrived || !isMapFocused || !isAppForeground || !navigationLocation
      || routeStatus !== "error" || routeRetryAt === null || navigationClock < routeRetryAt
      || routeRetryBlockedRef.current || routeAbortControllerRef.current) return;
    void requestRoute(true);
  }, [isRouteMode, routeArrived, isMapFocused, isAppForeground, navigationLocation, routeStatus, routeRetryAt, navigationClock, requestRoute]);

  useEffect(() => {
    if (!isRouteFocusMode || !navigationLocation || !eventRouteProjection || routeArrived) {
      soloRerouteRef.current = { ...soloRerouteRef.current, offRouteConfirmations: 0 };
      return;
    }
    if (routeStatus !== "ready" || routeAbortControllerRef.current || !isAppForeground || !isMapFocused
      || routeRetryBlockedRef.current || (routeRetryAt !== null && Date.now() < routeRetryAt)) return;
    const result = updateEventRerouteState(soloRerouteRef.current,
      eventRouteProjection.distanceFromRouteMeters, Date.now(), navigationLocation);
    soloRerouteRef.current = result.state;
    if (result.shouldReroute) void requestRoute(true, true);
  }, [isRouteFocusMode, navigationLocation, eventRouteProjection, routeArrived, routeStatus, isAppForeground, isMapFocused, routeRetryAt, requestRoute]);

  useEffect(() => {
    return () => {
      routeRequestIdRef.current += 1;
      routeAbortControllerRef.current?.abort();
      routeAbortControllerRef.current = null;
    };
  }, []);

  const closeRouteMode = useCallback(() => {
    setSelectedEvent(null);
    setIsCameraAwayFromUser(false);
    const activityId = eventRouteLiveActivityIdRef.current;
    if (activityId) {
      eventRouteLiveActivityIdRef.current = null;
      void endNoxaNavigationLiveActivity("event-route", activityId);
    }
    setIsRouteFollowing(false);
    setIsRouteFocusMode(false);
    routeRequestIdRef.current += 1;
    routeAbortControllerRef.current?.abort();
    routeAbortControllerRef.current = null;
    routeRequestKeyRef.current = null;
    setRoute(null);
    setRouteStatus("idle");
    setRouteMessage(null);
    setEventArrival(null);
    routeFailuresRef.current = 0;
    routeRetryBlockedRef.current = false;
    setRouteRetryAt(null);
    router.setParams({ mapMode: undefined, focusEventId: undefined });
  }, []);

  const retryRoute = useCallback(() => {
    setIsRouteFollowing(false);
    setIsRouteFocusMode(false);
    routeRequestIdRef.current += 1;
    routeAbortControllerRef.current?.abort();
    routeAbortControllerRef.current = null;
    routeFailuresRef.current = 0;
    routeRetryBlockedRef.current = false;
    setRouteRetryAt(null);
    void requestRoute(true);
  }, [requestRoute]);

  const routeToEvent = useCallback((event: EventMarkerRow) => {
    if (driveTogetherNavigation) return;
    setSelectedDriverId(null);
    setIsRouteFollowing(false);
    setIsRouteFocusMode(false);
    if (!hasValidCoordinates(event)) return;
    setSelectedEvent(event);
    setRoute(null);
    setRouteMessage(null);
    setRouteStatus("loading");
    router.setParams({ focusEventId: event.id, mapMode: "route" });
  }, [driveTogetherNavigation]);

  const selectEvent = useCallback(
    (event: EventMarkerRow) => {
      setSelectedDriverId(null);
      setSelectedEvent(event);
      setIsCameraAwayFromUser(true);
      homeInteraction.current += 1;
      void Haptics.selectionAsync().catch(() => undefined);
    },
    [],
  );

  const recenterMap = useCallback(async () => {
    if (locationRequestInFlightRef.current) return;
    const point = await loadDriverLocation({
      requestPermission: true,
      showLoading: true,
    });
    if (point) {
      setIsCameraAwayFromUser(false);
    }
  }, [loadDriverLocation]);

  const toggleRouteFollow = useCallback(() => {
    const point = driverLocationRef.current;

    if (isRouteFollowing) {
      setIsRouteFollowing(false);

      if (
        route &&
        point &&
        hasValidCoordinates(selectedEvent) &&
        hasValidLatLng(point.latitude, point.longitude)
      ) {
        requestAnimationFrame(() =>
          fitRouteToMap(
            route.coordinates,
            {
              latitude: selectedEvent.latitude,
              longitude: selectedEvent.longitude,
            },
            point,
          ),
        );
      }
      return;
    }

    if (
      !isRouteMode ||
      routeStatus !== "ready" ||
      !route ||
      !isReliableNavigationFix(point)
    ) {
      return;
    }

    homeInteraction.current += 1;
    // The native follow camera performs the transition; do not race it with setCamera.
    setIsCameraAwayFromUser(false);
    setIsRouteFocusMode(true);
    setIsRouteFollowing(true);
  }, [
    fitRouteToMap,
    isRouteFollowing,
    isRouteMode,
    route,
    routeStatus,
    selectedEvent,
  ]);

  const recenterRouteFocus = useCallback(() => {
    const point = driverLocationRef.current;
    if (!point || !hasValidLatLng(point.latitude, point.longitude)) return;
    setIsCameraAwayFromUser(false);
    setIsRouteFollowing(true);
  }, []);

  const recenterDriveTogether = useCallback(() => {
    const point = driverLocationRef.current;
    if (!point || !hasValidLatLng(point.latitude, point.longitude)) return;
    setIsCameraAwayFromUser(false);
    setIsDriveTogetherFollowing(true);
  }, []);

  const beginDriveTogetherMapPick = useCallback(
    (handler: (point: LatLng) => void) => {
      driveTogetherMapPickHandlerRef.current = handler;
      setIsDriveTogetherDestinationPicking(true);
      setIsDriveTogetherFollowing(false);
      setIsRouteFollowing(false);
    },
    [],
  );

  const endDriveTogetherMapPick = useCallback(() => {
    driveTogetherMapPickHandlerRef.current = null;
    setIsDriveTogetherDestinationPicking(false);
  }, []);

  const handleDriveTogetherMapPress = useCallback((point: LatLng) => {
    const handler = driveTogetherMapPickHandlerRef.current;
    if (!handler) return;
    driveTogetherMapPickHandlerRef.current = null;
    setIsDriveTogetherDestinationPicking(false);
    handler(point);
  }, []);

  const handleDriveTogetherPanelVisibilityChange = useCallback(
    (visible: boolean) => {
      setDriveTogetherPanelVisible(visible);
      if (!visible) {
        setDriveTogetherQuickStartFriendId(null);
        return;
      }

      setSelectedDriverId(null);
      setSelectedEvent(null);
      setIsRouteFollowing(false);
      setIsRouteFocusMode(false);
      routeRequestIdRef.current += 1;
      routeAbortControllerRef.current?.abort();
      routeAbortControllerRef.current = null;
      routeRequestKeyRef.current = null;
      setRoute(null);
      setRouteStatus("idle");
      setRouteMessage(null);
    },
    [],
  );

  const handleDriveTogetherNavigationChange = useCallback(
    (next: DriveTogetherNavigationOverlay | null) => {
      setDriveTogetherNavigation(next);
      if (next) {
        setSelectedDriverId(null);
        setSelectedEvent(null);

        const enteringDrive =
          driveTogetherFollowSessionRef.current !== next.driveSessionId;
        driveTogetherFollowSessionRef.current = next.driveSessionId;
        if (enteringDrive) {
          setIsCameraAwayFromUser(false);
          setIsDriveTogetherFollowing(true);
        } else {
          // GPS progress updates must not reset route state or root navigation.
          return;
        }

        setIsRouteFollowing(false);
        setIsRouteFocusMode(false);
        routeRequestIdRef.current += 1;
        routeAbortControllerRef.current?.abort();
        routeAbortControllerRef.current = null;
        routeRequestKeyRef.current = null;
        setRoute(null);
        setRouteStatus("idle");
        setRouteMessage(null);
        router.setParams({ mapMode: undefined, focusEventId: undefined });
      } else {
        const wasDriving = driveTogetherFollowSessionRef.current !== null;
        driveTogetherFollowSessionRef.current = null;
        setIsDriveTogetherFollowing(false);
        if (wasDriving) setIsCameraAwayFromUser(false);
      }
    },
    [],
  );

  useEffect(() => {
    const currentActivityId = quickDriveLiveActivityIdRef.current;

    if (!driveTogetherNavigation) {
      if (currentActivityId) {
        quickDriveLiveActivityIdRef.current = null;
        void endNoxaNavigationLiveActivity("quick-drive", currentActivityId);
      }
      return;
    }

    quickDriveLiveActivityIdRef.current = driveTogetherNavigation.driveSessionId;
    void syncNoxaNavigationLiveActivity({
      kind: "quick-drive",
      id: driveTogetherNavigation.driveSessionId,
      destinationTitle: driveTogetherNavigation.destinationTitle,
      etaSeconds: driveTogetherNavigation.remainingDurationSeconds,
      remainingDistanceMeters: driveTogetherNavigation.remainingDistanceMeters,
      participantCount: driveTogetherNavigation.participantCount,
      progress: driveTogetherNavigation.progress,
    });
  }, [driveTogetherNavigation]);

    const nearbyDrivers = useMemo(
    () =>
      driverLocation
        ? activeDrivers.filter(
            (driver) =>
              distanceBetweenMeters(driverLocation, driver) <=
              NEARBY_RADIUS_METERS,
          )
        : activeDrivers,
    [activeDrivers, driverLocation],
  );
  // Snapshot and animation updates replace changed rows. Discard the
  // projection cache whenever trust, vehicle visibility or the lens changes.
  const publicDriverMarker = useMemo(() => {
    const cache = new WeakMap<ActiveDriver, MapboxDriver>();
    return (driver: ActiveDriver) => {
      const existing = cache.get(driver);
      if (existing) return existing;
      const relevant = myDriverIds.has(driver.user_id);
      const marker: MapboxDriver = {
        user_id: driver.user_id,
        latitude: driver.latitude,
        longitude: driver.longitude,
        label: driverLabel(driver),
        avatar_url: driver.profile?.avatar_url ?? null,
        vehicle_label: relevant ? (primaryVehicleByUserId.get(driver.user_id) ?? null) : null,
        is_relevant: relevant,
        is_dimmed: mapLens === "mine" && !relevant,
      };
      cache.set(driver, marker);
      return marker;
    };
  }, [mapLens, myDriverIds, primaryVehicleByUserId]);
  const publicDrivers = useMemo(() => {
    const markers: MapboxDriver[] = [];
    const index = new Map<string, number>();
    for (const driver of activeDrivers) {
      const slot = index.get(driver.user_id) ?? markers.length;
      index.set(driver.user_id, slot);
      markers[slot] = publicDriverMarker(driver);
    }
    return { markers, index };
  }, [activeDrivers, publicDriverMarker]);
  const mapboxDrivers = useMemo<MapboxDriver[]>(() => {
    // A private marker replaces the public one without changing its order.
    if (!driveTogetherDrivers.length) return publicDrivers.markers;
    const merged = new Map<string, MapboxDriver>();
    for (const driver of driveTogetherDrivers) merged.set(driver.user_id, driver);
    const markers = publicDrivers.markers.slice();
    for (const [id, driver] of merged) {
      markers[publicDrivers.index.get(id) ?? markers.length] = driver;
    }
    return markers;
  }, [publicDrivers, driveTogetherDrivers]);
  const selectedDriver = useMemo(
    () => (selectedDriverId
      ? mapboxDrivers.find((driver) => driver.user_id === selectedDriverId) ?? null
      : null),
    [mapboxDrivers, selectedDriverId],
  );
  useEffect(() => {
    if (selectedDriverId && !selectedDriver) setSelectedDriverId(null);
  }, [selectedDriver, selectedDriverId]);

  const selectedDriverProfile = useMemo(
    () => {
      if (!selectedDriverId || !selectedDriver?.is_relevant) {
        return {
          displayName: "NOXA driver",
          username: null,
          avatarUrl: null,
        };
      }
      const driver = activeDrivers.find((candidate) => candidate.user_id === selectedDriverId);
      if (driver?.profile) {
        return {
          displayName: driver.profile.display_name,
          username: driver.profile.username,
          avatarUrl: driver.profile.avatar_url,
        };
      }
      return {
        displayName: selectedDriver.label,
        username: null,
        avatarUrl: selectedDriver.avatar_url,
      };
    },
    [activeDrivers, selectedDriver, selectedDriverId],
  );
  const selectedDriverIsInDrive = Boolean(
    selectedDriverId
    && driveTogetherDrivers.some((driver) => driver.user_id === selectedDriverId),
  );
  // Do not expose public presence metadata for anonymous markers or use it
  // as a substitute for private group-drive coordinates.
  const selectedPresence = selectedDriver?.is_relevant && !selectedDriverIsInDrive
    ? activeDrivers.find((driver) => driver.user_id === selectedDriverId)
    : undefined;
  const ownFreshLocation = selectedPresence ? freshMapLocation() : null;
  const selectedDistance = selectedPresence && ownFreshLocation
    ? distanceBetweenMeters(ownFreshLocation, selectedPresence)
    : null;

  const { pins: meetPins, open: openMeet } = useVerifiedMeets(
    isMapFocused && isAppForeground && !isRouteMode && !mapObjectSelectionLocked, locale,
  );
  const mapboxEvents = useMemo<MapboxEvent[]>(
    () =>
      events.map((event) => ({
        id: event.id,
        title: event.title,
        category: event.category,
        latitude: event.latitude,
        longitude: event.longitude,
      })).concat(meetPins),
    [events, meetPins],
  );
  const driveTogetherEventDestinations = useMemo<DriveTogetherDestinationSeed[]>(
    () =>
      events
        .filter((event) => {
          const lifecycle = getEventLifecycle(event);
          return (
            hasValidCoordinates(event)
            && (lifecycle === "scheduled" || lifecycle === "live")
          );
        })
        .map((event) => ({
          id: event.id,
          latitude: event.latitude,
          longitude: event.longitude,
          label: event.title,
          subtitle: [
            formatEventTime(event.starts_at, locale),
            event.location_name ?? null,
          ]
            .filter(Boolean)
            .join(" • "),
        })),
    [events, locale],
  );
  const openDriverCard = useCallback((driverId: string) => {
    if (mapObjectSelectionLocked) return;

    setVisibilityMenuOpen(false);
    setSelectedEvent(null);
    setSelectedDriverId(driverId);
    setIsCameraAwayFromUser(true);

    homeInteraction.current += 1;
    void Haptics.selectionAsync().catch(() => undefined);
  }, [mapObjectSelectionLocked]);

  const inviteDriverToDriveTogether = useCallback((driverId: string) => {
    setSelectedDriverId(null);
    setDriveTogetherQuickStartFriendId(driverId);
    setDriveTogetherOpen(true);
  }, []);

  useFocusEffect(useCallback(() => {
    const target = takeLink();
    if (!target || mapObjectSelectionLocked) return;
    if (target.kind === "vehicle") {
      router.push({ pathname: "/vehicle-details", params: { id: target.id } });
    } else {
      router.setParams({ driveInvitationId: target.id });
    }
  }, [mapObjectSelectionLocked]));

  useFocusEffect(useCallback(() => {
    if (!normalizedDriveFriendId) return;
    router.setParams({ driveFriendId: undefined });
    // The existing group-drive composer validates mutual friends server-side.
    // Do not interrupt an active route or an already open drive.
    if (!uuidPattern.test(normalizedDriveFriendId) || mapObjectSelectionLocked) return;
    inviteDriverToDriveTogether(normalizedDriveFriendId);
  }, [normalizedDriveFriendId, mapObjectSelectionLocked, inviteDriverToDriveTogether]));

  const startDriveTogetherForEvent = useCallback((event: EventMarkerRow) => {
    if (!hasValidCoordinates(event)) return;
    setSelectedDriverId(null);
    setDriveTogetherQuickStartFriendId(null);
    setDriveTogetherInitialDestination({
      id: event.id,
      latitude: event.latitude,
      longitude: event.longitude,
      label: event.title,
      subtitle: event.location_name,
    });
    setDriveTogetherOpen(true);
  }, []);
  const selectMapboxEvent = useCallback(
    (event: MapboxEvent) => {
      if (mapObjectSelectionLocked) return;
      if (openMeet(event)) return;
      const fullEvent = events.find((candidate) => candidate.id === event.id);
      if (fullEvent) selectEvent(fullEvent);
    },
    [events, mapObjectSelectionLocked, openMeet, selectEvent],
  );

  const handleHomeFollowChange = useCallback((following: boolean) => {
    setIsCameraAwayFromUser(!following);
  }, []);

  const handleUserPan = useCallback(() => {
    homeInteraction.current += 1;
    setIsCameraAwayFromUser(true);
    setIsRouteFollowing(false);
    setIsDriveTogetherFollowing(false);
  }, []);

  const headerTop = insets.top + spacing.sm;
  const headerBottom = headerTop + mapHeaderHeight;
  const activeVisibilityMode =
    VISIBILITY_MODES.find((mode) => mode.id === visibilityMode) ??
    VISIBILITY_MODES[VISIBILITY_MODES.length - 1];
  const liveDriveRemaining = formatLiveDriveRemaining(
    liveDriveExpiresAt,
    liveDriveClock,
  );
  const pendingVisibility = VISIBILITY_MODES.find(
    (mode) => mode.id === pendingVisibilityMode,
  );
  const pendingAudienceFromLabel = VISIBILITY_MODES.find(
    (mode) => mode.id === pendingAudienceChange?.from,
  )?.label;
  const pendingAudienceToLabel = VISIBILITY_MODES.find(
    (mode) => mode.id === pendingAudienceChange?.to,
  )?.label;
  const mapDataHasError =
    eventsRequestState === "error" || activeDriversRequestState === "error";
  const mapDataNoticeMessage =
    eventsRequestState === "error" && activeDriversRequestState === "error"
      ? "Events and drivers couldn't refresh. Existing markers are preserved."
      : eventsRequestState === "error"
        ? "Events couldn't refresh. Existing event markers are preserved."
        : "Drivers couldn't refresh. Existing driver markers are preserved.";
  const activeNotice = sharingError
    ? {
        icon: "warning-outline" as const,
        message: isVisibleOnMap
          ? "Live Drive is reconnecting. Your last visibility setting is preserved."
          : sharingError,
      }
    : locationError
      ? { icon: "warning-outline" as const, message: locationError }
      : permissionDenied
        ? {
            icon: "location-outline" as const,
            message: "Location is off. Use Recenter to request access.",
          }
        : null;
  const ghostToastVisible = !isVisibleOnMap && !activeNotice && showGhostToast;
  const noticesTop = headerBottom + spacing.sm;
  const mapDataNoticeTop =
    noticesTop + (activeNotice || ghostToastVisible ? 42 : 0);
  // Context cards replace, rather than stack above, the root tab bar.
  // Keep ownership through their exit animation; Drive Together owns its
  // own retained sheet and takes precedence over all contextual cards.
  const exclusiveDriveChrome = driveTogetherPanelVisible || driveTogetherOpen || Boolean(driveTogetherNavigation) || isRouteFocusMode;
  const contextualPanelVisible = !exclusiveDriveChrome && Boolean(selectedDriverId ? selectedDriver : selectedEvent);
  const [contextualPanelRetained, setContextualPanelRetained] = useState(false);
  useLayoutEffect(() => {
    if (contextualPanelVisible) {
      setContextualPanelRetained(true);
      return;
    }
    if (reduceMapMotion) {
      setContextualPanelRetained(false);
      return;
    }
    const timer = setTimeout(() => setContextualPanelRetained(false), animations.step);
    return () => clearTimeout(timer);
  }, [contextualPanelVisible, reduceMapMotion]);
  const hideRootTabs = exclusiveDriveChrome || contextualPanelVisible || contextualPanelRetained;
  useLayoutEffect(() => {
    navigation.setOptions({ tabBarStyle: hideRootTabs ? { display: "none" } : undefined });
  }, [hideRootTabs, navigation]);
  useLayoutEffect(() => () => {
    navigation.setOptions({ tabBarStyle: undefined });
  }, [navigation]);
  const floatingCardBottom = insets.bottom + geometry.sheet.floatingBottomGap;
  const previewKey = selectedDriverId ? "driver:" + selectedDriverId
    : selectedEvent && !isRouteMode ? "event:" + selectedEvent.id : null;
  const measurePreview = useCallback((height: number) => {
    if (!previewKey || height <= 0) return;
    setPreviewSize(previous => previous?.key === previewKey && previous.height === height
      ? previous : { key: previewKey, height });
  }, [previewKey]);
  // The driver card initially contains a short loading state. Reserve space
  // for its vehicle and actions so loading details never triggers a second move.
  const previewHeight = previewSize && previewSize.key === previewKey
    ? Math.max(previewSize.height, selectedDriverId ? 272 : 0) : null;
  const eventCardBottom = hideRootTabs
    ? floatingCardBottom
    : insets.bottom + geometry.sheet.floatingBottomGap + TAB_BAR_HEIGHT + FLOATING_GAP;
  const routeCardBottom = floatingCardBottom;
  const driveTogetherOwnsNavigation = Boolean(driveTogetherNavigation);
  const effectiveRoute = driveTogetherNavigation?.route ?? route;
  const effectiveRouteMode = driveTogetherOwnsNavigation || isRouteMode;
  const effectiveFollowing = driveTogetherOwnsNavigation
    ? isDriveTogetherFollowing
    : isRouteFollowing;
  const cameraOwner: MapCameraOwner =
    driveTogetherPanelVisible || Boolean(driveTogetherNavigation)
      ? (isDriveTogetherFollowing ? "drive-follow" : "drive-context")
      : isRouteMode || isRouteFocusMode
        ? (isRouteFollowing ? "route-follow" : "route-context")
        : selectedDriverId || selectedEvent
          ? "selection"
          : !isCameraAwayFromUser && Boolean(driverLocation)
            ? "recenter"
            : "free";
  const controlBottom =
    eventCardBottom +
    (isRouteMode && selectedEvent && !driveTogetherNavigation
      ? 276
      : selectedEvent && !driveTogetherNavigation
        ? 196
        : spacing.sm);
  const showRecenter =
    cameraOwner === "free"
    && !effectiveFollowing
    && (!driverLocation || isCameraAwayFromUser);

  return (
    <View style={styles.screen}>
      <MapboxLiveMapCompat
        ref={mapRef}
        activeDrivers={mapboxDrivers}
        driverLocation={driverLocation}
        events={mapboxEvents}
        initialRegion={initialRegion}
        isDestinationPicking={isDriveTogetherDestinationPicking}
        isRouteMode={effectiveRouteMode}
        drivingMode={isRouteFocusMode || driveTogetherOwnsNavigation}
        drivingOrnamentBottom={Math.ceil(drivingBottomHeight + insets.bottom + spacing.md + spacing.sm)}
        followUserLocation={effectiveFollowing || cameraOwner === "recenter"}
        selectionFocusEnabled={cameraOwner === "selection" && isMapFocused && isAppForeground
          && !driveTogetherOpen && !mapObjectSelectionLocked}
        selectionBottomExcess={previewHeight === null ? null : floatingCardBottom + previewHeight - headerBottom}
        selectionReturnEnabled={cameraOwner === "free" && isMapFocused && isAppForeground
          && !driveTogetherOpen && !mapObjectSelectionLocked}
        mapFilter="all"
        onFollowUserLocationChange={
          driveTogetherOwnsNavigation
            ? setIsDriveTogetherFollowing
            : isRouteMode
              ? setIsRouteFollowing
              : handleHomeFollowChange
        }
        onMapPress={handleDriveTogetherMapPress}
        onUserLocationChange={handleMapboxUserLocation}
        onLocalMotion={isMapFocused && isAppForeground && !permissionDenied && !locationError
          ? driveTogetherNavigation?.onLocalMotion : undefined}
        onUserPan={handleUserPan}
        onDriverPress={openDriverCard}
        onEventPress={selectMapboxEvent}
        route={effectiveRoute}
        routeDestination={driveTogetherNavigation?.destination ?? null}
        selectedEventId={selectedEvent?.id ?? null}
        selectedDriverId={selectedDriverId}
      />

      <View pointerEvents="box-none" style={StyleSheet.absoluteFillObject}>
        {!isRouteFocusMode && !driveTogetherNavigation ? (
          <Animated.View
            entering={MAP_HEADER_ENTER}
            exiting={MAP_HEADER_EXIT}
            onLayout={({ nativeEvent }) => setMapHeaderHeight(nativeEvent.layout.height)}
            pointerEvents="box-none"
            style={[styles.header, { top: headerTop }]}>
            <View pointerEvents="box-none" style={styles.headerControls}>
              <Pressable
                accessibilityLabel={`${
                  currentProfile?.display_name?.trim() ||
                  currentProfile?.username?.trim() ||
                  "Your identity"
                }. Visibility: ${t(activeVisibilityMode.label)}${
                  liveDriveRemaining ? `, ${liveDriveRemaining} remaining` : ""
                }`}
                accessibilityHint={t("Manage who can see your temporary live location")}
                accessibilityRole="button"
                accessibilityState={{ expanded: visibilityMenuOpen }}
                onPressIn={() => {
                  if (!reduceMapMotion) identityScale.value = withSpring(0.96, animations.spring.press);
                }}
                onPressOut={() => { identityScale.value = withSpring(1, animations.spring.press); }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setVisibilityMenuOpen((current) => !current);
                }}
                style={styles.identityHitTarget}
              >
                <Animated.View style={[styles.identityControl, visibilityMenuOpen && styles.identityControlExpanded, identityMotion]}>
                {currentProfile?.avatar_url ? (
                  <Image
                    contentFit="cover"
                    source={{ uri: currentProfile.avatar_url }}
                    style={styles.identityAvatar}
                  />
                ) : (
                  <Ionicons name={activeVisibilityMode.icon} size={20} color={colors.text} />
                )}
                <View style={styles.identityCopy}>
                  <Text style={styles.identityLabel}>{t(activeVisibilityMode.label)}</Text>
                  {isVisibleOnMap && liveDriveRemaining ? (
                    <Text style={styles.identityRemaining}>{t("{time} left", { time: liveDriveRemaining })}</Text>
                  ) : null}
                </View>
                <Ionicons
                  color={colors.textMuted}
                  name={visibilityMenuOpen ? "chevron-up" : "chevron-down"}
                  size={13}
                />
                </Animated.View>
              </Pressable>

              <View style={styles.headerActions}>
                <NoxaIconButton
                  accessibilityHint={t("Find people, Crews and Events")}
                  accessibilityLabel={t("Search NOXA")}
                  icon="search-outline"
                  iconSize={19}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    router.push("/search");
                  }}
                  size={48}
                  variant="overlay"
                />
                <NotificationBell>
                <NoxaIconButton
                  accessibilityHint={t("Open notifications and invitations")}
                  accessibilityLabel={t("Notifications")}
                  icon="notifications-outline"
                  iconSize={19}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    router.push("/notifications");
                  }}
                  size={48}
                  variant="overlay"
                />
                </NotificationBell>
              </View>
            </View>

            <View accessibilityLiveRegion="polite" pointerEvents="none" style={styles.livingPulse}>
              <Ionicons
                color={colors.textMuted}
                name={activeDriversRequestState === "error" ? "cloud-offline-outline" : "people-outline"}
                size={14}
              />
              <Text style={styles.livingPulseLabel}>
                {activeDriversRequestState === "loading" ? t("Finding drivers…")
                  : activeDriversRequestState === "error" ? t("Drivers unavailable")
                  : driverLocation ? t("{count} nearby", { count: String(nearbyDrivers.length) }) : t("{count} active", { count: String(nearbyDrivers.length) })}
              </Text>
            </View>
          </Animated.View>
        ) : null}

        {!isRouteFocusMode && !driveTogetherNavigation && visibilityMenuOpen ? (
          <Animated.View
            entering={VISIBILITY_MENU_ENTER}
            exiting={VISIBILITY_MENU_EXIT}
            style={[
              styles.visibilityMenuPosition,
              { top: headerBottom + spacing.xs },
            ]}>
            <NoxaSurface level="overlay" style={styles.visibilityMenu}>
              <Text style={styles.visibilityMenuEyebrow}>{t("WHO CAN SEE YOU")}</Text>
              {VISIBILITY_MODES.map((mode) => {
                const selected = visibilityMode === mode.id;
                return (
                  <NoxaMotionPressable
                    accessibilityLabel={`${mode.label}. ${mode.description}`}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={mode.id}
                    onPress={() => void changeVisibilityMode(mode.id)}
                    style={[
                      styles.visibilityOption,
                      selected && styles.visibilityOptionSelected,
                    ]}
                  >
                    <View
                      style={[
                        styles.visibilityOptionIcon,
                        selected && styles.visibilityOptionIconSelected,
                      ]}
                    >
                      <Ionicons
                        name={mode.icon}
                        size={16}
                        color={selected ? colors.primaryHover : colors.textMuted}
                      />
                    </View>
                    <View style={styles.visibilityOptionCopy}>
                      <Text
                        style={[
                          styles.visibilityOptionLabel,
                          selected && styles.visibilityOptionLabelSelected,
                        ]}
                      >
                        {t(mode.label)}
                      </Text>
                      <Text style={styles.visibilityOptionDescription}>
                        {t(mode.description)}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons
                        name="checkmark"
                        size={16}
                        color={colors.primaryHover}
                      />
                    ) : null}
                  </NoxaMotionPressable>
                );
              })}
            </NoxaSurface>
          </Animated.View>
        ) : null}

        {!selectedDriverId && !isRouteFocusMode && !selectedEvent && !driveTogetherPanelVisible && !driveTogetherNavigation ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.groupDriveControl,
              { bottom: eventCardBottom + spacing.sm },
            ]}
          >
            <NoxaIconButton
              accessibilityHint={t("Invite a friend to drive together")}
              accessibilityLabel={t("Drive Together")}
              icon="navigate-outline"
              iconSize={19}
              onPress={() => setDriveTogetherOpen(true)}
              size={44}
              variant="overlay"
            />
          </View>
        ) : null}

        {isMapFocused && isAppForeground && !hideHomeEvents && !hideRootTabs && !mapObjectSelectionLocked
          && !isCameraAwayFromUser && !selectedDriverId && !selectedEvent && !visibilityMenuOpen
          && !isDriveTogetherDestinationPicking && !isVisibleOnMap && !mapDataHasError ? (
            <HomeEvents rows={events} pins={meetPins} fix={permissionDenied ? null : driverLocation}
              distance={distanceBetweenMeters} bottom={controlBottom + 56}
              onSelect={selectMapboxEvent} onClose={() => setHideHomeEvents(true)} />
          ) : null}

        {showRecenter ? (
          <View
            pointerEvents="box-none"
            style={[styles.locationControlStack, { bottom: controlBottom }]}
          >
            <NoxaIconButton
              accessibilityLabel={t("Recenter map")}
              disabled={locationLoading}
              icon="locate"
              loading={locationLoading}
              onPress={recenterMap}
              variant="surface"
            />
          </View>
        ) : null}

        {!isRouteFocusMode && !driveTogetherNavigation && ghostToastVisible ? (
          <Animated.View
            entering={VISIBILITY_MENU_ENTER}
            exiting={VISIBILITY_MENU_EXIT}
            pointerEvents="none"
            style={[styles.ghostToastWrap, { top: noticesTop }]}
          >
            <NoxaSurface
              accessibilityLiveRegion="polite"
              level="overlay"
              style={styles.ghostToast}
            >
              <Ionicons
                name="eye-off-outline"
                size={14}
                color={colors.primaryHover}
              />
              <Text style={styles.ghostToastText}>
                {t("Ghost mode · Location sharing off")}
              </Text>
            </NoxaSurface>
          </Animated.View>
        ) : null}

        {!isRouteFocusMode && !driveTogetherNavigation && activeNotice ? (
          <NoxaSurface
            accessibilityLiveRegion="polite"
            level="overlay"
            pointerEvents="none"
            style={[styles.mapNotice, { top: noticesTop }]}>
            <Ionicons
              name={activeNotice.icon}
              size={15}
              color={colors.primaryHover}
            />
            <Text style={styles.mapNoticeText}>{t(activeNotice.message)}</Text>
          </NoxaSurface>
        ) : null}

        {!isRouteFocusMode && !driveTogetherNavigation && mapDataHasError ? (
          <NoxaSurface
            accessibilityLiveRegion="polite"
            level="overlay"
            style={[styles.mapDataNotice, { top: mapDataNoticeTop }]}>
            <View style={styles.mapDataNoticeCopy}>
              <Ionicons
                name="cloud-offline-outline"
                size={15}
                color={colors.primaryHover}
              />
              <Text style={styles.mapDataNoticeText}>
                {t(mapDataNoticeMessage)}
              </Text>
            </View>
            <NoxaButton
              accessibilityLabel={t("Retry map data")}
              onPress={retryMapData}
              size="sm"
              style={styles.mapDataRetryButton}
              title={t("Retry")}
              variant="secondary"
            />
          </NoxaSurface>
        ) : null}

        {!selectedDriverId && !exclusiveDriveChrome && selectedEvent && isRouteMode ? (
          <RouteCard
            event={selectedEvent}
            route={route}
            status={routeStatus}
            message={routeMessage}
            bottomOffset={routeCardBottom}
            following={isRouteFollowing}
            canFollow={routeStatus === "ready" && Boolean(navigationLocation)}
            onClose={closeRouteMode}
            onFollowToggle={toggleRouteFollow}
            onRetry={retryRoute}
            onAddDriver={() => startDriveTogetherForEvent(selectedEvent)}
            remainingDistanceMeters={routeRemainingDistanceMeters}
            remainingDurationSeconds={routeRemainingDurationSeconds}
          />
        ) : !selectedDriverId && !exclusiveDriveChrome && selectedEvent ? (
          <EventCard
            key={selectedEvent.id}
            onMeasure={measurePreview}
            event={selectedEvent}
            bottomOffset={floatingCardBottom}
            onClose={() => setSelectedEvent(null)}
            onRoute={() => routeToEvent(selectedEvent)}
          />
        ) : null}

        {selectedDriverId && selectedDriver && !exclusiveDriveChrome ? (
          <MapDriverCard
            key={`${selectedDriverId}:${Boolean(selectedDriver.is_relevant)}`}
            bottomOffset={floatingCardBottom}
            driverId={selectedDriverId}
            onMeasure={measurePreview}
            fallbackProfile={selectedDriverProfile}
            lastUpdatedAt={selectedPresence?.updated_at}
            distanceLabel={selectedDistance !== null && Number.isFinite(selectedDistance) ? formatDistance(selectedDistance) : null}
            isInDrive={selectedDriverIsInDrive}
            isRelevant={Boolean(selectedDriver.is_relevant)}
            onClose={() => setSelectedDriverId(null)}
            onInviteToDrive={inviteDriverToDriveTogether}
            onRelationshipChange={() => void loadMyDriverIds()}
          />
        ) : null}

        {driveTogetherNavigation ? (
          <DriveTogetherNavigationChrome
            bottomInset={insets.bottom}
            following={isDriveTogetherFollowing}
            navigation={driveTogetherNavigation}
            voice={voice}
            gpsUnavailable={!navigationLocation}
            onOpenPanel={() => setDriveTogetherOpen(true)}
            onBottomHeightChange={setDrivingBottomHeight}
            onRecenter={recenterDriveTogether}
            panelVisible={driveTogetherPanelVisible || driveTogetherOpen}
            topInset={insets.top}
          />
        ) : null}

        {isRouteFocusMode && selectedEvent && !driveTogetherNavigation && !driveTogetherPanelVisible && !driveTogetherOpen ? (
          <RouteFocusOverlay
            arrived={routeArrived}
            bottomInset={insets.bottom}
            event={selectedEvent}
            voice={voice}
            gpsUnavailable={!navigationLocation}
            routeUnavailable={!route || (routeRetryBlockedRef.current && (eventRouteProjection?.distanceFromRouteMeters ?? 0) > QUICK_DRIVE_REROUTE_METERS)}
            routeUpdating={routeStatus === "rerouting"}
            routeOffCourse={(eventRouteProjection?.distanceFromRouteMeters ?? 0) > QUICK_DRIVE_REROUTE_METERS}
            following={isRouteFollowing}
            nextManeuver={routeNextManeuver}
            onExit={closeRouteMode}
            onBottomHeightChange={setDrivingBottomHeight}
            onRecenter={recenterRouteFocus}
            remainingDistanceMeters={routeRemainingDistanceMeters}
            remainingDurationSeconds={routeRemainingDurationSeconds}
            topInset={insets.top}
          />
        ) : null}
      </View>

      <DriveTogetherMapLayer
        mapFocused={isMapFocused}
        bottomInset={insets.bottom}
        initialFriendId={driveTogetherQuickStartFriendId}
        initialDestination={driveTogetherInitialDestination}
        eventDestinations={driveTogetherEventDestinations}
        bottomOffset={0}
        currentLocation={navigationLocation}
        following={isDriveTogetherFollowing}
        invitationId={normalizedDriveInvitationId ?? null}
        onBeginMapPick={beginDriveTogetherMapPick}
        onDriversChange={updateDriveTogetherDrivers}
        onEndMapPick={endDriveTogetherMapPick}
        onFollowingChange={setIsDriveTogetherFollowing}
        onNavigationChange={handleDriveTogetherNavigationChange}
        onOpenChange={setDriveTogetherOpen}
        onInitialDestinationConsumed={() => setDriveTogetherInitialDestination(null)}
        onPanelVisibilityChange={handleDriveTogetherPanelVisibilityChange}
        open={driveTogetherOpen}
        topOffset={driveTogetherNavigation ? insets.top + 124 : headerBottom + spacing.md}
      />

      <LiveDrivePermissionRecoverySheet
        message={
          t(pendingLiveDrivePermissionRecovery?.message ?? "Live Drive needs background location access to keep you visible when NOXA is minimized.")
        }
        onCancel={() => setPendingLiveDrivePermissionRecovery(null)}
        visible={pendingLiveDrivePermissionRecovery !== null}
      />

      <NoxaConfirmationSheet
        body={t("NOXA collects and shares your precise location with {audience} while the app is in the background, so they can see you on the live map.", { audience: t(pendingVisibility?.label ?? "your selected audience") })}
        busy={isStartingLiveDrive}
        confirmDisabled={!pendingVisibilityMode}
        confirmTitle={t("Continue")}
        eyebrow={t("BACKGROUND LOCATION")}
        footnote={t("Sharing continues while NOXA is minimized. It stops after 4 hours, when you select Ghost, when you sign out, or after the app is fully closed and its live presence expires.")}
        icon="navigate"
        onCancel={() => setPendingVisibilityMode(null)}
        onConfirm={() => {
          if (pendingVisibilityMode) void startSharing(pendingVisibilityMode);
        }}
        title={t("Stay visible while driving?")}
        visible={pendingVisibilityMode !== null}
      />

      <NoxaConfirmationSheet
        body={t("Change who can see your precise location on the live map from {from} to {to}?", { from: t(pendingAudienceFromLabel ?? "your current audience"), to: t(pendingAudienceToLabel ?? "the selected audience") })}
        busy={isChangingAudience}
        confirmDisabled={!pendingAudienceChange}
        confirmTitle={
          pendingAudienceToLabel
            ? t("Change to {audience}", { audience: t(pendingAudienceToLabel) })
            : t("Change audience")
        }
        eyebrow={t("PRECISE LOCATION")}
        footnote={t("This does not extend your Live Drive. Sharing keeps the current end time{remaining} and stops earlier if you select Ghost or sign out.", { remaining: liveDriveRemaining ? ` (${t("{time} left", { time: liveDriveRemaining })})` : "" })}
        icon="eye-outline"
        onCancel={() => setPendingAudienceChange(null)}
        onConfirm={() => {
          if (pendingAudienceChange) void applyAudienceChange(pendingAudienceChange.to);
        }}
        title={t("Change Live Drive audience?")}
        visible={pendingAudienceChange !== null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden", backgroundColor: colors.background },
  header: {
    position: "absolute",
    zIndex: 40,
    elevation: 40,
    left: spacing.md,
    right: spacing.md,
    gap: spacing.xs,
  },
  headerControls: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  identityHitTarget: { flexShrink: 1, minWidth: 0 },
  identityControl: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    backgroundColor: colors.glass,
    ...shadows.control,
  },
  identityControlExpanded: { borderColor: colors.textMuted },
  identityCopy: { flexShrink: 1, minWidth: 0 },
  identityLabel: {
    color: colors.text,
    fontSize: typography.body,
    fontWeight: "700",
  },
  identityRemaining: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  identityAvatar: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
  },
  livingPulse: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.glass,
  },
  livingPulseLabel: {
    flexShrink: 1,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: "600",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: spacing.xs,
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
  markerDot: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: colors.primary,
    shadowColor: colors.black,
    shadowOpacity: 0.4,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  markerDotSelected: {
    borderColor: colors.white,
    backgroundColor: colors.primaryHover,
    transform: [{ scale: 1.1 }],
  },
  locationControlStack: {
    position: "absolute",
    zIndex: 40,
    elevation: 40,
    right: spacing.md,
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  groupDriveControl: {
    position: "absolute",
    zIndex: 40,
    elevation: 40,
    left: spacing.md,
  },
  visibilityControl: {
    minWidth: 104,
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: "rgba(12,12,16,0.88)",
    ...shadows.control,
  },
  visibilityControlActive: {
    borderColor: colors.borderAccent,
    backgroundColor: "rgba(200,16,46,0.14)",
  },
  visibilityTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  visibilityTitleActive: {
    color: colors.text,
  },
  visibilityMenuPosition: {
    position: "absolute",
    zIndex: 60,
    elevation: 60,
    left: spacing.md,
    width: 264,
  },
  visibilityMenu: {
    width: "100%",
    overflow: "hidden",
    padding: spacing.xs,
    backgroundColor: "transparent",
  },
  visibilityMenuEyebrow: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: 6,
    color: colors.textQuiet,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  visibilityOption: {
    minHeight: 47,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  visibilityOptionSelected: {
    backgroundColor: colors.primarySubtle,
  },
  visibilityOptionIcon: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  visibilityOptionIconSelected: {
    backgroundColor: colors.primaryMuted,
  },
  visibilityOptionCopy: { flex: 1, minWidth: 0 },
  visibilityOptionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
  },
  visibilityOptionLabelSelected: { color: colors.text },
  visibilityOptionDescription: {
    marginTop: 1,
    color: colors.textQuiet,
    fontSize: 8,
    fontWeight: "600",
  },
  ghostToastWrap: {
    position: "absolute",
    zIndex: 50,
    elevation: 50,
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: spacing.lg,
  },
  ghostToast: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: "transparent",
  },
  ghostToastText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  mapNotice: {
    position: "absolute",
    zIndex: 50,
    elevation: 50,
    left: spacing.md,
    right: spacing.md,
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    backgroundColor: "transparent",
  },
  mapNoticeText: {
    flexShrink: 1,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  mapDataNotice: {
    position: "absolute",
    zIndex: 50,
    elevation: 50,
    left: spacing.md,
    right: spacing.md,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 7,
    paddingLeft: spacing.sm,
    paddingRight: 7,
    backgroundColor: "transparent",
  },
  mapDataNoticeCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  mapDataNoticeText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 14,
  },
  mapDataRetryButton: {
    minWidth: 64,
  },
  mapDataRetryText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "800",
  },
  liveDriveCancelText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "800",
  },
  liveDriveStartText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  contextualSheetPosition: {
    position: "absolute",
    left: geometry.sheet.floatingInset,
    right: geometry.sheet.floatingInset,
  },
  eventCard: {
    padding: spacing.lg,
    backgroundColor: "transparent",
  },
  eventCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  eventCardCopy: {
    flex: 1,
  },
  eventCardIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  eventCardHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  cardKicker: {
    color: colors.textAccent,
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.3,
    textTransform: "uppercase",
  },
  cardTitle: {
    marginTop: 4,
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.3,
    lineHeight: 20,
  },
  cardSubtitle: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "500",
  },
  cardLocation: {
    marginTop: 2,
    color: colors.textQuiet,
    fontSize: 11,
    fontWeight: "500",
  },
  eventActions: {
    marginTop: spacing.sm,
    flexDirection: "row",
    gap: spacing.xs,
  },
  eventDetailsButton: {
    flex: 1,
  },
  eventPrimaryButton: {
    flex: 1.35,
  },
  driveNavigationTop: {
    position: "absolute",
    zIndex: 70,
    elevation: 70,
    left: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  driveNavigationInstruction: {
    flex: 1,
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: "transparent",
  },
  driveNavigationBottom: {
    position: "absolute",
    zIndex: 70,
    elevation: 70,
    left: spacing.md,
    right: spacing.md,
    gap: spacing.sm,
  },
  driveNavigationSummaryPressable: {
    alignSelf: "stretch",
    minWidth: 0,
  },
  driveNavigationSummary: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: "transparent",
  },
  driveNavigationDrivers: {
    marginLeft: "auto",
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "800",
  },
  routeFocusTop: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  routeFocusInstruction: {
    flex: 1,
    minHeight: 96,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: "transparent",
  },
  arrivalIcon: { backgroundColor: colors.successMuted },
  routeFocusTurnIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(200,16,46,0.18)",
  },
  routeFocusInstructionCopy: {
    flex: 1,
    minWidth: 0,
  },
  routeFocusDistance: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  routeFocusInstructionText: {
    marginTop: 2,
    color: colors.text,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "800",
  },
  routeFocusClose: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: "rgba(9,9,13,0.94)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    ...shadows.control,
  },
  routeFocusBottom: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    gap: spacing.sm,
  },
  drivingRecenterRow: { alignSelf: "flex-end" },
  drivingTopControls: { alignItems: "center", gap: spacing.sm },
  routeFocusMetrics: {
    alignSelf: "stretch",
    minWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: "transparent",
  },
  routeFocusDestination: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  routeFocusMetricRow: {
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  drivingMetric: { flex: 1, minWidth: 0 },
  drivingMetricLabel: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  drivingGroupStatus: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.sm, paddingTop: spacing.sm },
  progressTrack: { position: "absolute", left: 0, right: 0, top: 0, height: 3, borderRadius: radius.pill, backgroundColor: colors.borderStrong },
  progressFill: { height: 3, borderRadius: radius.pill, backgroundColor: colors.routeActive },
  progressArrived: { backgroundColor: colors.success },
  routeFocusMetricStrong: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  routeFocusDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.textQuiet,
  },
  routeFocusArrival: {
    marginLeft: "auto",
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  routeFocusRecenter: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    ...shadows.control,
  },
  routeCard: {
    padding: spacing.lg,
    backgroundColor: "transparent",
  },
  routeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  routeTitleWrap: { flex: 1 },
  routeTitle: {
    marginTop: 3,
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: -0.3,
  },
  routeStateSlot: {
    minHeight: 44,
    justifyContent: "center",
    marginTop: spacing.sm,
  },
  routeStatusRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  routeStatusText: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: "500",
    lineHeight: 18,
  },
  routeStatusTextInline: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: "500",
  },
  routeMetrics: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  routeMetric: {
    color: colors.text,
    fontSize: typography.body,
    fontWeight: "600",
  },
  routeMetricMuted: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: "600",
  },
  routeFollowButton: {
    marginTop: spacing.md,
  },
  routeFollowButtonActive: {
    backgroundColor: colors.primary,
  },
  routeFollowText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  routeRetryButton: {
    marginTop: spacing.md,
    alignSelf: "flex-start",
  },
  routeRetryText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: "600",
  },
});
