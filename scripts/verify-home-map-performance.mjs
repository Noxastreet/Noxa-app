import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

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
// Execute the exact production snapshot helper, not a duplicate algorithm.
const snapshotCode = ts.transpileModule(fs.readFileSync('src/features/mapbox/stableSnapshot.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const snapshotModule = { exports: {} };
new Function('module', 'exports', snapshotCode)(snapshotModule, snapshotModule.exports);
const { retainEqualSnapshot, equalScalarRows } = snapshotModule.exports;
const original = [
  { user_id: 'a', latitude: 40.1, longitude: 22.1, updated_at: 't1', broadcast_key: 'key1' },
  { user_id: 'b', latitude: 40.2, longitude: 22.2, updated_at: 't1', broadcast_key: 'key2' },
];
const same = original.map(row => ({ ...row }));
assert.equal(retainEqualSnapshot(original, same, equalScalarRows), original);
for (const field of ['latitude', 'longitude', 'updated_at', 'broadcast_key']) {
  const changed = same.map(row => ({ ...row }));
  changed[0][field] = typeof changed[0][field] === 'number' ? 42 : 'changed';
  assert.equal(retainEqualSnapshot(original, changed, equalScalarRows), changed, field + ' must invalidate the snapshot');
}
for (const changed of [same.slice(1), [...same].reverse(), []]) {
  assert.equal(retainEqualSnapshot(original, changed, equalScalarRows), changed, 'Removal and ordering must never be ignored');
}
assert.equal(equalScalarRows({ id: 'a', avatar_url: null }, { id: 'a', avatar_url: 'changed' }), false);
assert.equal(equalScalarRows({ id: 'a' }, { id: 'a', avatar_url: undefined }), false);
assert.match(source, /retainEqualSnapshot\(eventsRef\.current, rows, equalScalarRows\)/);
assert.match(source, /retainEqualSnapshot\(activeDriversRef\.current, mergedDrivers,[\s\S]*?equalScalarRows\(aPresence, bPresence\)[\s\S]*?equalScalarRows\(aProfile, bProfile\)/);
assert.match(source, /setActiveDriversRequestState\(current => current === "ready" \? current : "loading"\)/);
// Execute the actual URL-based cache policy, including signed and unknown sources.
const imagePolicyCode = ts.transpileModule(fs.readFileSync('src/components/ui/remoteImageCachePolicy.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const imagePolicyModule = { exports: {} };
new Function('module', 'exports', imagePolicyCode)(imagePolicyModule, imagePolicyModule.exports);
const { remoteImageCachePolicy } = imagePolicyModule.exports;
const publicImage = 'https://example.supabase.co/storage/v1/object/public/vehicle-images/photo.jpg';
assert.equal(remoteImageCachePolicy(publicImage), 'memory');
for (const uri of [
  publicImage + '?token=secret',
  publicImage + '#private',
  publicImage.replace('/public/', '/sign/'),
  publicImage.replace('/public/', '/authenticated/'),
  publicImage.replace('example.supabase.co', 'example.supabase.co.evil.example'),
  publicImage.replace('example.supabase.co', 'another.example'),
  publicImage.replace('https:', 'http:'),
  'file:///local/photo.jpg', 'invalid',
]) assert.equal(remoteImageCachePolicy(uri), 'none', 'Do not add cache for non-public sources');
for (const path of ['src/features/crews-events/CanonicalPrimitives.tsx', 'app/(tabs)/garage.tsx', 'app/(tabs)/profile.tsx']) {
  const artwork = fs.readFileSync(path, 'utf8');
  assert.match(artwork, /import \{[^}]*ImageBackground[^}]*\} from 'expo-image'/);
  assert.match(artwork, /cachePolicy=\{remoteImageCachePolicy\([^}]+\)\}/);
  assert.match(artwork, /recyclingKey=\{[^}]+\}/);
  assert.match(artwork, /allowDownscaling/);
  assert.doesNotMatch(artwork, /cachePolicy="(?:disk|memory-disk)"/, 'Do not introduce a persistent image cache on these screens.');
}
// Run the actual screen read guard with real AbortControllers.
const readGateCode = ts.transpileModule(fs.readFileSync('src/lib/latestReadGate.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const readGateModule = { exports: {} };
new Function('module', 'exports', readGateCode)(readGateModule, readGateModule.exports);
const { createLatestReadGate } = readGateModule.exports;
const gate = createLatestReadGate();
const first = gate.start();
assert.equal(gate.isCurrent(first), true);
const second = gate.start();
assert.equal(first.signal.aborted, true);
assert.equal(gate.isCurrent(first), false);
gate.finish(first);
assert.equal(gate.isCurrent(second), true, 'An obsolete completion cannot clear a newer request');
gate.cancel();
assert.equal(second.signal.aborted, true);
assert.equal(gate.isCurrent(second), false, 'Blur invalidates the response even if the transport ignores cancellation');
const third = gate.start();
gate.finish(third);
assert.equal(gate.isCurrent(third), false);
assert.equal(third.signal.aborted, false, 'Do not abort an already completed request');
for (const [path, queries] of [['app/(tabs)/garage.tsx', 1], ['app/(tabs)/profile.tsx', 5]]) {
  const screen = fs.readFileSync(path, 'utf8');
  assert.match(screen, /useState\(createLatestReadGate\)/);
  assert.match(screen, /if \(!focusedRef\.current\) return;\s*const request = readGate\.start\(\)/);
  assert.equal((screen.match(/\.abortSignal\(request\.signal\)/g) ?? []).length, queries);
  assert.ok((screen.match(/if \(!readGate\.isCurrent\(request\)\) return;/g) ?? []).length >= 2);
  assert.match(screen, /focusedRef\.current = false;\s*readGate\.cancel\(\)/);
  assert.match(screen, /loadedUserIdRef\.current !== \(user\?\.id \?\? null\)/);
  assert.match(screen, /retainEqualSnapshot\(previous,/);
  assert.match(screen, /finally \{\s*if \(readGate\.isCurrent\(request\)\)/);
}
// Home Map must cancel outstanding reads, not merely discard their results.
assert.match(source, /const cancelActiveDriverRefresh = useCallback\(\(\) => \{\s*activeDriversRequestIdRef.current \+= 1;\s*activeDriversRefreshQueuedRef.current = false;\s*activeDriversAbortRef.current\?\.abort\(\)/);
assert.match(source, /const refreshActiveDrivers = useCallback\(async \(\) => \{\s*if \(!isMountedRef.current \|\| !mapFocusedRef.current \|\| !isAppForegroundRef.current\) return;/);
assert.match(source, /\.abortSignal\(controller.signal\)\s*\.limit\(MAX_MAP_DRIVERS\)/);
assert.match(source, /if \(controller.signal.aborted \|\| activeDriversRequestIdRef.current !== requestId\) return;/);
assert.match(source, /if \(queued && isMountedRef.current && mapFocusedRef.current && isAppForegroundRef.current\) \{\s*void refreshActiveDrivers\(\)/);
assert.match(source, /if \(changedAccount \|\| event === "SIGNED_OUT"\) \{\s*cancelActiveDriverRefresh\(\);\s*activeDriversRef.current = \[\];\s*driverBroadcastTargetsRef.current.clear\(\)/);
assert.match(source, /if \(refreshInterval\) clearTimeout\(refreshInterval\);\s*cancelActiveDriverRefresh\(\)/);
assert.match(source, /if \(nextState === "inactive" \|\| nextState === "background"\) \{\s*cancelActiveDriverRefresh\(\)/);
assert.match(source, /timedOut = true;\s*controller\.abort\(\);\s*\}, 8_000\)/);
assert.match(source, /DRIVER_LIST_REFRESH_MS \+ driverSnapshotJitterMs\(activeDriversOwnerRef\.current\)/);
console.log('Map, image rendering and cancelable account reads: PASS');

await import('./test-map-load-200.mjs');
await import('./test-map-render-budget.mjs');
