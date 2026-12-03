import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('app/(tabs)/index.tsx', 'utf8');

function requireText(text, message) {
  assert.ok(source.includes(text), message);
}

requireText(
  'updated_at: string;\n  broadcast_key: string;\n  profile: ProfileMarkerRow | null;',
  'Active driver state must preserve server measurement time and its private Broadcast key.',
);
requireText(
  'const DRIVER_LOCATION_MIN_WRITE_MS = 30_000;',
  'Personal foreground Live Drive database writes must be throttled to 30 seconds.',
);
requireText(
  'const DRIVER_LIST_REFRESH_MS = 15 * 1000;',
  'Focused Map reconciliation must use the bounded 15 second polling cadence.',
);
requireText(
  'const MAX_MAP_DRIVERS = 200;',
  'Home Map payload must have a hard driver cap.',
);
requireText(
  'function nearbyBounds(point: LatLng, radiusMeters: number)',
  'Home Map must derive a server-side geographic bounding box.',
);
requireText(
  '.gte("latitude", bounds.minLatitude)',
  'Home Map driver query must filter minimum latitude on the server.',
);
requireText(
  '.lte("latitude", bounds.maxLatitude)',
  'Home Map driver query must filter maximum latitude on the server.',
);
requireText(
  '.gte("longitude", bounds.minLongitude)',
  'Home Map driver query must filter minimum longitude on the server.',
);
requireText(
  '.lte("longitude", bounds.maxLongitude)',
  'Home Map driver query must filter maximum longitude on the server.',
);
requireText(
  '.limit(MAX_MAP_DRIVERS);',
  'Home Map driver query must cap returned rows.',
);
requireText(
  'if (isActive && isAppForegroundRef.current) void refreshActiveDrivers();',
  'Home Map polling must stop doing network work while the app is backgrounded.',
);
requireText(
  'activeDriversRequestIdRef.current += 1;',
  'Focused Map cleanup must invalidate an in-flight driver request.',
);

assert.equal(
  source.includes('table: "driver_locations"'),
  false,
  'Home Map must not subscribe globally to driver_locations Postgres Changes.',
);
assert.equal(
  source.includes('createDriverLocationsMapTopic'),
  false,
  'Home Map must not create a dedicated Realtime topic for the global driver table.',
);
requireText(
  'config: { private: true }',
  'Any Home Map Realtime channels must use private Broadcast authorization.',
);
requireText(
  'void supabase.removeChannel(channel);',
  'Private Home Map Broadcast channels must be explicitly removed on cleanup.',
);

const runtime = fs.readFileSync('src/features/mapbox/MapboxLiveMap.tsx', 'utf8');
const compat = fs.readFileSync('src/features/mapbox/MapboxLiveMapCompat.tsx', 'utf8');
assert.match(compat, /MapboxLiveMapCompat = memo\(forwardRef</, 'Map must skip unrelated shell renders with unchanged props.');
assert.match(source, /const handleHomeFollowChange = useCallback\(\(following: boolean\) => \{\s*setIsCameraAwayFromUser\(!following\);\s*\}, \[\]\)/, 'Home follow handler must retain its identity.');
assert.match(source, /:\s*handleHomeFollowChange\s*\}/, 'Use stable home follow handler in native map props.');
assert.match(runtime, /const driverMarkers = useMemo\(\(\) => \([\s\S]*?\), \[activeDrivers, driverLatitude, driverLongitude, mapFilter, onDriverPress, selectedDriverId, shouldClusterDrivers\]\)/, 'Driver marker elements must update for actual coordinates, data, selection, and interaction changes, not unrelated GPS metadata.');
assert.match(runtime, /const eventMarkers = useMemo\(\(\) => \([\s\S]*?\), \[events, isRouteMode, mapFilter, onEventPress, selectedEventId\]\)/, 'Event markers must update for event, filter, selection and handler changes without rebuilding for GPS ticks.');
assert.match(runtime, /\{driverMarkers\}[\s\S]*\{eventMarkers\}/, 'Native map must render the cached marker elements.');
assert.match(runtime, /onUserLocationChange\(\{ latitude, longitude, timestamp, accuracy \}\)/, 'Map render optimization must preserve the complete native navigation sample.');
console.log('Home / Map scaling and marker rendering contract: PASS');
