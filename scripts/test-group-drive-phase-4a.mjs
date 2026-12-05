import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = process.cwd();

function compile(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: file,
  }).outputText;
  const module = { exports: {} };
  const localRequire = (id) => {
    if (id in dependencies) return dependencies[id];
    throw new Error(`Unexpected test dependency: ${id}`);
  };
  new Function('require', 'module', 'exports', output)(localRequire, module, module.exports);
  return module.exports;
}

const routeProgress = compile('src/features/group-drive/runtime/routeProgress.ts');
const participantStack = compile('src/features/group-drive/runtime/participantStack.ts', {
  './routeProgress': routeProgress,
});
const quickNavigation = compile('src/features/group-drive/runtime/quickNavigation.ts', {
  './routeProgress': routeProgress,
});

const navigationVoice = compile('src/features/group-drive/runtime/navigationVoice.ts');
const guidance = {
  sessionKey: 'solo:route-a', available: true, arrived: false,
  maneuver: { key: 'left-at-main', instruction: 'Turn left onto Main Street', distanceMeters: 200 },
};
let voice = navigationVoice.selectVoicePrompt(navigationVoice.emptyVoiceHistory(), guidance, true);
assert.equal(voice.prompt.stage, 'prepare');
assert.match(voice.prompt.text, /^In 200 meters, Turn left/);
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, maneuver: { ...guidance.maneuver, distanceMeters: 180 } }, true);
assert.equal(voice.prompt, null, 'Do not repeat a preparation prompt for each GPS fix');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, maneuver: { ...guidance.maneuver, distanceMeters: 40 } }, false);
assert.equal(voice.prompt, null, 'Muted guidance is silent');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, maneuver: { ...guidance.maneuver, distanceMeters: 35 } }, true);
assert.equal(voice.prompt, null, 'Unmuting must not replay a missed instruction');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, maneuver: { key: 'next-right', instruction: 'Turn right', distanceMeters: 200 } }, true);
assert.equal(voice.prompt.stage, 'prepare', 'A new maneuver gets its own prompt');
voice = navigationVoice.selectVoicePrompt(voice.history, guidance, true);
assert.equal(voice.prompt, null, 'GPS jitter returning to an announced maneuver stays silent');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, available: false, arrived: true }, true);
assert.equal(voice.prompt, null, 'Do not announce arrival without trustworthy route guidance');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, arrived: true }, true);
assert.equal(voice.prompt.stage, 'arrival');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, arrived: true }, true);
assert.equal(voice.prompt, null, 'Announce arrival once');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, sessionKey: 'group:room:2' }, true);
assert.equal(voice.prompt.stage, 'prepare', 'New destination/session resets speech history');
voice = navigationVoice.selectVoicePrompt(voice.history, { ...guidance, sessionKey: null }, true);
assert.equal(voice.history.sessionKey, null);

const geometry = {
  type: 'LineString',
  coordinates: [[0, 0], [0.01, 0], [0.02, 0]],
};
const route = routeProgress.prepareDriveRoute(geometry, 2_000);
assert.ok(route, 'valid LineString should produce a prepared route');
assert.equal(
  routeProgress.prepareDriveRoute(geometry, 2_000),
  route,
  'repeated snapshots with the same route object must reuse prepared geometry',
);
assert.equal(routeProgress.prepareDriveRoute({ type: 'LineString', coordinates: [[0, 0]] }, 1), null);
assert.equal(routeProgress.prepareDriveRoute(geometry, 0), null);

const start = routeProgress.projectDriveLocation(route, 0, 0);
const middle = routeProgress.projectDriveLocation(route, 0, 0.01);
const end = routeProgress.projectDriveLocation(route, 0, 0.02);
assert.ok(Math.abs(start.remainingMeters - 2_000) < 0.001);
assert.ok(Math.abs(middle.remainingMeters - 1_000) < 1);
assert.ok(end.remainingMeters < 0.001);
assert.ok(routeProgress.projectDriveLocation(route, 0.003, 0.01).distanceFromRouteMeters > 300);

const farPastRouteEnd = quickNavigation.projectQuickNavigation(
  route,
  [],
  { latitude: 3, longitude: 0.02, heading: null },
);
assert.ok(farPastRouteEnd, 'far off-route location should still produce a navigation projection');
assert.equal(
  farPastRouteEnd.arrived,
  false,
  'projection onto the route endpoint must never imply arrival while the device is geographically far away',
);
assert.ok(
  farPastRouteEnd.remainingDistanceMeters > 300_000,
  'remaining distance must preserve a truthful direct-distance floor when route projection snaps to the endpoint',
);

const physicallyAtDestination = quickNavigation.projectQuickNavigation(
  route,
  [],
  { latitude: 0, longitude: 0.02, heading: null, accuracy: 5, timestamp: Date.now() },
);
assert.equal(
  physicallyAtDestination.arrived,
  true,
  'arrival is allowed when the device is physically at the route destination',
);

const accurateFix = { latitude: 0, longitude: 0.02, heading: null, accuracy: 5, timestamp: Date.now() };
for (const fix of [
  { ...accurateFix, accuracy: 150 },
  { ...accurateFix, accuracy: null },
  { ...accurateFix, timestamp: Date.now() - 60_000 },
  { ...accurateFix, timestamp: Date.now() + 60_000 },
]) {
  assert.equal(quickNavigation.projectQuickNavigation(route, [], fix).arrived, false,
    'Uncertain, stale or future GPS must never confirm arrival');
}
const offsetTarget = { latitude: 0.002, longitude: 0.02 };
const offsetProjection = quickNavigation.projectQuickNavigation(route, [], accurateFix, offsetTarget);
assert.equal(offsetProjection.arrived, false, 'Snapped route endpoint must not substitute for actual destination');
assert.ok(offsetProjection.remainingDistanceMeters > 200);
const loopRoute = routeProgress.prepareDriveRoute({
  type: 'LineString', coordinates: [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0]],
}, 3_500);
assert.equal(quickNavigation.projectQuickNavigation(loopRoute, [], {
  ...accurateFix, latitude: 0, longitude: 0,
}).arrived, false, 'A loop that starts at its destination must not complete immediately');
assert.equal(routeProgress.isReliableNavigationFix(accurateFix), true);
assert.equal(routeProgress.isReliableNavigationFix({ ...accurateFix, accuracy: 101 }), false);
assert.equal(routeProgress.isReliableNavigationFix({ ...accurateFix, latitude: 91 }), false);

const rerouteNow = Date.now();
const rerouteFix = { latitude: 0, longitude: 0.01, accuracy: 10, timestamp: rerouteNow };
let reroute = quickNavigation.updateQuickRerouteState(
  quickNavigation.emptyQuickRerouteState(), 100, rerouteNow, rerouteFix,
);
assert.equal(reroute.shouldReroute, false, 'One off-route fix is not enough');
reroute = quickNavigation.updateQuickRerouteState(reroute.state, 100, rerouteNow + 100, rerouteFix);
assert.equal(reroute.shouldReroute, false, 'Duplicate GPS sample must not count twice');
assert.equal(reroute.state.offRouteConfirmations, 1);
reroute = quickNavigation.updateQuickRerouteState(reroute.state, 100, rerouteNow + 1000, {
  ...rerouteFix, timestamp: rerouteNow + 1000,
});
assert.equal(reroute.shouldReroute, true, 'Second distinct accurate off-route fix triggers reroute');
for (const delta of [2000, 3000]) {
  reroute = quickNavigation.updateQuickRerouteState(reroute.state, 100, rerouteNow + delta, {
    ...rerouteFix, timestamp: rerouteNow + delta,
  });
  assert.equal(reroute.shouldReroute, false, 'Cooldown prevents request storms');
}
const uncertain = quickNavigation.updateQuickRerouteState(
  quickNavigation.emptyQuickRerouteState(), 100, rerouteNow, { ...rerouteFix, accuracy: 60 },
);
assert.equal(uncertain.state.offRouteConfirmations, 0, 'Distance within GPS uncertainty must not trigger reroute');

// Out-and-back route: two nearly parallel roads, about 11 m apart.
const parallelRoute = routeProgress.prepareDriveRoute({
  type: 'LineString', coordinates: [[0, 0], [0.01, 0], [0.01, 0.0001], [0, 0.0001]],
}, 2_250);
const continuityNow = Date.now();
const earlyFix = { latitude: 0, longitude: 0.004, accuracy: 10, timestamp: continuityNow };
const earlyProjection = routeProgress.projectDriveLocation(parallelRoute, earlyFix.latitude, earlyFix.longitude);
const history = { route: parallelRoute, fix: earlyFix, ...earlyProjection };
const noisyFix = { ...earlyFix, latitude: 0.000065, timestamp: continuityNow + 1000 };
const nearestNoisy = routeProgress.projectDriveLocation(parallelRoute, noisyFix.latitude, noisyFix.longitude);
assert.ok(nearestNoisy.progressFraction > 0.7, 'Nearest geometry alone jumps to the return leg');
const stableNoisy = routeProgress.projectContinuousNavigationLocation(parallelRoute, noisyFix, history, continuityNow + 1000);
assert.ok(stableNoisy.progressFraction < 0.3, 'Nearby parallel roads must not jump progress');
const genuineDeviation = { ...noisyFix, latitude: 0.002, timestamp: continuityNow + 2000 };
const deviation = routeProgress.projectContinuousNavigationLocation(parallelRoute, genuineDeviation, history, continuityNow + 2000);
assert.ok(deviation.distanceFromRouteMeters > 100, 'Continuity must not conceal a real deviation');
const resetProjection = routeProgress.projectContinuousNavigationLocation(parallelRoute, noisyFix, null, continuityNow + 1000);
assert.equal(resetProjection.progressFraction, nearestNoisy.progressFraction, 'No route history must preserve normal nearest projection');
const staleProjection = routeProgress.projectContinuousNavigationLocation(parallelRoute, {
  ...noisyFix, timestamp: continuityNow + 60_000,
}, history, continuityNow + 60_000);
assert.equal(staleProjection.progressFraction, nearestNoisy.progressFraction, 'Old history cannot lock navigation onto an outdated segment');
const returnFix = { ...noisyFix, latitude: 0.0001, longitude: 0.004, timestamp: continuityNow + 2000 };
const returnProjection = routeProgress.projectDriveLocation(parallelRoute, returnFix.latitude, returnFix.longitude);
const returnHistory = { route: parallelRoute, fix: returnFix, ...returnProjection };
const reverseNoise = { ...returnFix, latitude: 0.000035, timestamp: continuityNow + 3000 };
assert.ok(routeProgress.projectContinuousNavigationLocation(parallelRoute, reverseNoise, returnHistory, continuityNow + 3000).progressFraction > 0.7,
  'Return-leg progress must remain stable in the opposite direction');

const row = (id, userId, longitude, latitude, updatedAt, status = 'moving') => ({
  id,
  driveSessionId: 'drive-a',
  userId,
  latitude,
  longitude,
  heading: null,
  status,
  updatedAt,
});

const atNoon = new Date('2026-08-20T12:00:00.000Z');
let progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a', 'user-b', 'user-c', 'user-d', 'user-e'],
  [
    row('a', 'user-a', 0.005, 0, '2026-08-20T12:00:00.000Z'),
    { ...row('foreign', 'user-a', 0.019, 0, '2026-08-20T12:00:01.000Z'), driveSessionId: 'drive-b' },
    row('b', 'user-b', 0.01, 0, '2026-08-20T11:59:14.000Z'),
    row('c', 'user-c', 0.02, 0, '2026-08-20T11:00:00.000Z', 'arrived'),
    row('e', 'user-e', 0.02, 0, '2026-08-20T12:00:00.000Z', 'arrived'),
  ],
  undefined,
  atNoon,
);
assert.equal(progress.byUserId['user-a'].status, 'fresh');
assert.ok(Math.abs(progress.byUserId['user-a'].remainingMeters - 1_500) < 1);
assert.equal(progress.byUserId['user-b'].status, 'stale');
assert.equal(progress.byUserId['user-b'].remainingMeters, null);
assert.equal(progress.byUserId['user-c'].status, 'stale', 'an old arrived row must not stay live forever');
assert.equal(progress.byUserId['user-c'].remainingMeters, null);
assert.equal(progress.byUserId['user-d'].status, 'unknown');
assert.equal(progress.byUserId['user-e'].status, 'arrived');
assert.equal(progress.byUserId['user-e'].remainingMeters, 0);

progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a'],
  [row('off-route-1', 'user-a', 0.005, 0.003, '2026-08-20T12:00:15.000Z')],
  progress,
  new Date('2026-08-20T12:00:15.000Z'),
);
assert.equal(progress.byUserId['user-a'].status, 'off_route');
assert.equal(progress.byUserId['user-a'].retainedFromLastStable, true);
assert.ok(Math.abs(progress.byUserId['user-a'].remainingMeters - 1_500) < 1);
assert.equal(progress.offRouteUpdatesByUserId['user-a'], 1);

progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a'],
  [row('off-route-1', 'user-a', 0.005, 0.003, '2026-08-20T12:00:15.000Z')],
  progress,
  new Date('2026-08-20T12:00:20.000Z'),
);
assert.equal(progress.offRouteUpdatesByUserId['user-a'], 1, 'reprocessing the same GPS sample must not count as a new confirmation');
assert.equal(progress.byUserId['user-a'].retainedFromLastStable, true);

progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a'],
  [row('off-route-2', 'user-a', 0.006, 0.003, '2026-08-20T12:00:30.000Z')],
  progress,
  new Date('2026-08-20T12:00:30.000Z'),
);
assert.equal(progress.byUserId['user-a'].status, 'off_route');
assert.equal(progress.offRouteUpdatesByUserId['user-a'], 2);
assert.equal(progress.byUserId['user-a'].remainingMeters, null);
assert.equal(progress.byUserId['user-a'].retainedFromLastStable, false);

progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a'],
  [row('fresh-2', 'user-a', 0.007, 0, '2026-08-20T12:00:45.000Z')],
  progress,
  new Date('2026-08-20T12:00:45.000Z'),
);
assert.equal(progress.byUserId['user-a'].status, 'fresh');
assert.ok(Math.abs(progress.byUserId['user-a'].remainingMeters - 1_300) < 1);

progress = routeProgress.deriveGroupDriveParticipantProgress(
  'drive-a',
  route,
  ['user-a'],
  [row('fresh-2', 'user-a', 0.007, 0, '2026-08-20T12:00:45.000Z')],
  progress,
  new Date('2026-08-20T12:01:31.000Z'),
);
assert.equal(progress.byUserId['user-a'].status, 'stale', 'cached location must age locally without a new server snapshot');
assert.equal(progress.byUserId['user-a'].remainingMeters, null);

const stackRow = (userId, remainingMeters, status = 'fresh') => ({
  userId,
  locationId: userId,
  status,
  remainingMeters,
  progressFraction: remainingMeters === null ? null : 1 - remainingMeters / 2_000,
  distanceFromRouteMeters: remainingMeters === null ? null : 0,
  updatedAt: '2026-08-20T12:00:00.000Z',
  retainedFromLastStable: false,
});

const retainedOrder = participantStack.reduceParticipantStackOrder(
  participantStack.emptyParticipantStackOrderState(),
  [
    stackRow('unknown-user', null, 'unknown'),
    { ...stackRow('settling-user', 700, 'off_route'), retainedFromLastStable: true },
  ],
);
assert.deepEqual(retainedOrder.order, ['settling-user', 'unknown-user']);

let order = participantStack.reduceParticipantStackOrder(
  participantStack.emptyParticipantStackOrderState(),
  [stackRow('user-a', 1_000), stackRow('user-b', 900), stackRow('user-c', null, 'unknown')],
);
assert.deepEqual(order.order, ['user-a', 'user-b', 'user-c'], 'sub-threshold noise preserves order');

order = participantStack.reduceParticipantStackOrder(order, [
  stackRow('user-a', 1_000), stackRow('user-b', 800), stackRow('user-c', null, 'unknown'),
]);
assert.deepEqual(order.order, ['user-a', 'user-b', 'user-c']);
assert.deepEqual(order.pendingOrder, ['user-b', 'user-a', 'user-c']);
assert.equal(order.pendingConfirmations, 1);

order = participantStack.reduceParticipantStackOrder(order, [
  stackRow('user-a', 990), stackRow('user-b', 790), stackRow('user-c', null, 'unknown'),
]);
assert.deepEqual(order.order, ['user-b', 'user-a', 'user-c']);
assert.equal(order.pendingOrder, null);

order = participantStack.reduceParticipantStackOrder(order, [
  stackRow('user-a', 980), stackRow('user-b', 780), stackRow('user-c', 0, 'arrived'),
]);
assert.deepEqual(order.order, ['user-b', 'user-a', 'user-c']);
order = participantStack.reduceParticipantStackOrder(order, [
  stackRow('user-a', 970), stackRow('user-b', 770), stackRow('user-c', 0, 'arrived'),
]);
assert.deepEqual(order.order, ['user-c', 'user-b', 'user-a']);

order = participantStack.reduceParticipantStackOrder(order, [
  stackRow('user-a', 960), stackRow('user-c', 0, 'arrived'),
]);
assert.equal(order.order.includes('user-b'), false, 'removed participants disappear immediately');

const window = participantStack.selectParticipantStackWindow(
  ['user-1', 'user-2', 'user-3', 'user-4', 'user-5', 'user-6', 'user-7'],
  'user-7',
);
assert.deepEqual(window.visibleUserIds, ['user-1', 'user-2', 'user-7']);
assert.equal(window.hiddenCount, 4);
assert.equal(window.currentUserReserved, true);

console.log('Group Drive Phase 4A route progress/stack smoke: PASS (arrival confidence and route progress checks)');
