#!/usr/bin/env node

import fs from 'node:fs';

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exitCode = 1;
  }
}

const home = fs.readFileSync('app/(tabs)/index.tsx', 'utf8');
const mapTypes = fs.readFileSync('src/features/mapbox/types.ts', 'utf8');
const mapRuntime = fs.readFileSync('src/features/mapbox/MapboxLiveMap.tsx', 'utf8');
const eventRoute = fs.readFileSync('supabase/functions/event-route/index.ts', 'utf8');
const crews = fs.readFileSync('src/features/crews-events/CanonicalCrewsScreen.tsx', 'utf8');
const profile = fs.readFileSync('app/(tabs)/profile.tsx', 'utf8');

assert(
  /onUserLocationChange\?: \(point: LatLng\) => void/.test(mapTypes)
    && /onUserLocationUpdate=\{\(location\) =>/.test(mapRuntime)
    && /onUserLocationChange\(\{ latitude, longitude, timestamp, accuracy \}\)/.test(mapRuntime),
  'Route progress must use the existing Mapbox user-location stream.',
);

assert(
  !/watchPositionAsync|startLocationUpdatesAsync|TaskManager\.defineTask/.test(home),
  'Home route navigation must not create a second GPS watcher, background task, or native location pipeline.',
);

assert(
  /prepareDriveRoute/.test(home)
    && /projectContinuousNavigationLocation/.test(home)
    && /routeRemainingDistanceMeters/.test(home)
    && /routeRemainingDurationSeconds/.test(home)
    && /onUserLocationChange=\{handleMapboxUserLocation\}/.test(home),
  'Remaining route distance and ETA must derive from live GPS progress along the current route.',
);

assert(
  /remainingDistanceMeters=\{routeRemainingDistanceMeters\}/.test(home)
    && /remainingDurationSeconds=\{routeRemainingDurationSeconds\}/.test(home),
  'The pre-navigation RouteCard must display live remaining metrics instead of frozen initial totals.',
);

assert(
  /const \[isRouteFocusMode, setIsRouteFocusMode\] = useState\(false\)/.test(home)
    && /setIsRouteFocusMode\(true\)[\s\S]{0,100}setIsRouteFollowing\(true\)/.test(home)
    && /tabBarStyle: hideRootTabs \? \{ display: "none" \} : undefined/.test(home),
  'Following must enter Navigation Focus Mode and hide the root tabs.',
);

assert(
  /function RouteFocusOverlay/.test(home)
    && /routeFocusTop/.test(home)
    && /routeFocusBottom/.test(home)
    && /drivingMetricLabel}>\{t\("ETA"\)\}<\/Text>/.test(home)
    && /Resume route following/.test(home),
  'Navigation Focus Mode must move guidance and trip metrics to compact map-edge overlays.',
);

assert(
  /!isRouteFocusMode && !driveTogetherPanelVisible/.test(home)
    && /!isRouteFocusMode && !driveTogetherPanelVisible && !driveTogetherNavigation && selectedEvent/.test(home),
  'Normal map chrome and the old RouteCard/EventCard must stay out of Navigation Focus Mode.',
);

assert(
  /steps: "true"/.test(eventRoute)
    && /maneuvers: RouteManeuver\[\]/.test(eventRoute)
    && /instruction/.test(eventRoute),
  'event-route must add turn-by-turn maneuvers without replacing its existing route contract.',
);

assert(
  !/accessibilityLabel=(?:"Quick Connect"|\{t\(["']Quick Connect["']\)\})/.test(crews)
    && /accessibilityLabel=(?:"Quick Connect"|\{t\(["']Quick Connect["']\)\})/.test(profile)
    && /pathname: '\/quick-connect'/.test(profile),
  'Quick Connect must be a global social action, not Crew-specific chrome.',
);

const groupLayer = fs.readFileSync('src/features/group-drive/DriveTogetherMapLayer.tsx', 'utf8');
assert(
  (home.match(/<MapboxLiveMapCompat\b/g) ?? []).length === 1
    && (home.match(/<DrivingGuidance\b/g) ?? []).length === 2
    && (home.match(/<DrivingTripMetrics\b/g) ?? []).length === 2,
  'Solo and shared guidance must reuse one Home Map and one shared guidance/metrics UI.',
);
assert(
  /title=\{following \? t\("Following"\) : t\("Start navigation"\)\}/.test(home)
    && /\[hideRootTabs, navigation\]/.test(home)
    && /if \(enteringDrive\)[\s\S]{0,450}else \{[\s\S]{0,240}return;/.test(home),
  'An explicit route start activates guidance; live progress must not reset tab or route state.',
);
assert(
  /gpsUnavailable \? t\("Waiting for GPS"\)/.test(home)
    && /meters === null \? "—" : formatDistance\(meters\)/.test(home)
    && /seconds === null \? "—" : formatDuration\(seconds\)/.test(home),
  'Driving UI must remain truthful when GPS, distance, or ETA is unavailable.',
);
assert(
  /compactActiveRoomRef\.current === roomId/.test(groupLayer)
    && /compactActiveRoomRef\.current = roomId;[\s\S]{0,100}setPanelOpen\(false\)/.test(groupLayer)
    && /distanceLabel: stale \? t\('No signal'\)/.test(groupLayer),
  'An active shared drive opens the full map once and labels stale participants honestly.',
);

assert(
  /drivingMode=\{isRouteFocusMode \|\| driveTogetherOwnsNavigation\}/.test(home)
    && /const DRIVING_BASEMAP_CONFIG = \{[\s\S]{0,600}show3dBuildings: false[\s\S]{0,300}showPointOfInterestLabels: false[\s\S]{0,180}showRoadLabels: true/.test(mapRuntime)
    && /config=\{drivingMode \? DRIVING_BASEMAP_CONFIG : STANDARD_BASEMAP_CONFIG\}/.test(mapRuntime),
  'Simplify the active navigation basemap while keeping normal Home 3D and essential road labels.',
);
assert(
  (home.match(/numberOfLines=\{1\} adjustsFontSizeToFit minimumFontScale=\{0\.78\} style=\{styles\.routeFocusMetricStrong\}/g) ?? []).length === 3
    && (home.match(/style=\{styles\.drivingRecenterRow\}/g) ?? []).length === 2
    && /drivingOrnamentBottom=\{Math\.ceil\(drivingBottomHeight \+ insets\.bottom/.test(home)
    && /attributionPosition=\{\{ bottom: drivingMode \? drivingOrnamentBottom : 84/.test(mapRuntime)
    && /logoPosition=\{\{ bottom: drivingMode \? drivingOrnamentBottom : 84/.test(mapRuntime),
  'Trip metrics must stay full width and single line; map ornaments must clear measured bottom controls.',
);

const voiceHook = fs.readFileSync('src/features/group-drive/runtime/useNavigationVoice.ts', 'utf8');
assert(
  (home.match(/<DrivingVoiceButton voice=\{voice\}/g) ?? []).length === 2
    && (home.match(/const voice = useNavigationVoice\(/g) ?? []).length === 1
    && /icon=\{voice\.enabled \? "volume-high" : "volume-mute"\}/.test(home)
    && /accessibilityLabel=\{voice\.enabled \? t\("Mute navigation voice"\) : t\("Unmute navigation voice"\)\}/.test(home),
  'Both driving overlays must share one accessible native voice toggle.',
);
assert(
  /Speech\.stop\(\)/.test(voiceHook)
    && /Speech\.speak\(prompt\.text/.test(voiceHook)
    && /ticket !== generation\.current/.test(voiceHook)
    && /Storage\.getItem\(PREFERENCE_KEY\)/.test(voiceHook)
    && /Storage\.setItem\(PREFERENCE_KEY, String\(next\)\)/.test(voiceHook)
    && /isAppForeground && isMapFocused/.test(home)
    && /voiceAvailable: Boolean/.test(groupLayer),
  'Speech must stop on mute/invalid guidance and preserve a local preference; no stale speech after context change.',
);

if (!process.exitCode) {
  console.log('Navigation focus and live progress contract passed.');
}
