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

const state = compile('src/features/group-drive/runtime/locationState.ts');
const simulationModule = compile('src/features/group-drive/runtime/simulation.ts', {
  './locationState': state,
});

const row = (id, userId, driveSessionId = 'drive-a') => ({
  id,
  driveSessionId,
  userId,
  latitude: 34.7,
  longitude: 33.0,
  heading: null,
  status: 'moving',
  updatedAt: '2026-08-20T12:00:00.000Z',
});

let snapshot = state.emptyGroupDriveLocationSnapshot('drive-a');
snapshot = state.reduceGroupDriveLocationState(snapshot, {
  type: 'snapshot', rows: [row('opaque-a', 'user-a'), row('opaque-b', 'user-b')],
});
assert.equal(state.groupDriveLocations(snapshot).length, 2);
assert.equal(snapshot.opaqueIdByUserId['user-a'], 'opaque-a');

const unchanged = state.reduceGroupDriveLocationState(snapshot, {
  type: 'upsert', row: row('foreign', 'user-c', 'drive-b'),
});
assert.equal(unchanged, snapshot, 'cross-drive rows must be ignored');

snapshot = state.reduceGroupDriveLocationState(snapshot, {
  type: 'upsert', row: row('opaque-a2', 'user-a'),
});
assert.equal(snapshot.byOpaqueId['opaque-a'], undefined);
assert.equal(snapshot.opaqueIdByUserId['user-a'], 'opaque-a2');
snapshot = state.reduceGroupDriveLocationState(snapshot, { type: 'delete', opaqueId: 'opaque-a2' });
assert.equal(snapshot.opaqueIdByUserId['user-a'], undefined);

const simulation = simulationModule.createGroupDriveSimulation('drive-a', [
  { userId: 'user-a', path: [{ latitude: 1, longitude: 1 }, { latitude: 2, longitude: 2 }] },
  { userId: 'user-b', path: [{ latitude: 3, longitude: 3 }] },
]);
simulation.tick(new Date('2026-08-20T12:00:00.000Z'));
assert.equal(simulation.snapshot.byOpaqueId['sim-user-a'].status, 'moving');
assert.equal(simulation.snapshot.byOpaqueId['sim-user-b'].status, 'arrived');
simulation.tick(new Date('2026-08-20T12:00:15.000Z'));
assert.equal(simulation.snapshot.byOpaqueId['sim-user-a'].status, 'arrived');
simulation.remove('user-b');
simulation.tick(new Date('2026-08-20T12:00:30.000Z'));
assert.equal(simulation.snapshot.opaqueIdByUserId['user-b'], undefined, 'removed users stay removed');
simulation.reset();
assert.equal(state.groupDriveLocations(simulation.snapshot).length, 0);

let releaseReconcile;
const reconcileGate = new Promise((resolve) => { releaseReconcile = resolve; });
const databaseRows = [
  [row('opaque-live', 'user-a')],
  [row('opaque-live', 'user-a')],
];
let snapshotIndex = -1;
let activeSnapshotIndex = 0;
const handlers = {};
let subscriptionStatus;
let lifecycleTick = null;
let channelCreations = 0;
let failLocationRead = false;
const tableReads = {
  drive_sessions: 0,
  drive_participants: 0,
  drive_location_state: 0,
};

function resultFor(table, index) {
  if (table === 'drive_location_state' && failLocationRead) {
    return Promise.resolve({ data: null, error: { message: 'Simulated network interruption' } });
  }
  const value = table === 'drive_sessions'
    ? { data: { status: 'active', active_expires_at: '2026-08-20T20:00:00.000Z' }, error: null }
    : table === 'drive_participants'
      ? { data: [{ user_id: 'user-a', status: 'active' }], error: null }
      : { data: (databaseRows[index] ?? databaseRows.at(-1)).map((item) => ({
          id: item.id,
          drive_session_id: item.driveSessionId,
          user_id: item.userId,
          latitude: item.latitude,
          longitude: item.longitude,
          heading: item.heading,
          status: item.status,
          updated_at: item.updatedAt,
        })), error: null };
  return index === 1 ? reconcileGate.then(() => value) : Promise.resolve(value);
}

const channel = {
  on(_type, config, callback) { handlers[config.event] = callback; return this; },
  subscribe(callback) { subscriptionStatus = callback; return this; },
};
const supabase = {
  auth: {
    getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  from(table) {
    tableReads[table] += 1;
    if (table === 'drive_sessions') activeSnapshotIndex = ++snapshotIndex;
    const index = activeSnapshotIndex;
    return {
      select() { return this; },
      eq() { return this; },
      maybeSingle() { return resultFor(table, index); },
      then(resolve, reject) { return resultFor(table, index).then(resolve, reject); },
    };
  },
  channel: () => { channelCreations += 1; return channel; },
  removeChannel: async () => 'ok',
};
const realtime = compile('src/features/group-drive/runtime/realtime.ts', {
  '@/src/lib/supabase': { supabase },
  './locationState': state,
});
const originalSetInterval = globalThis.setInterval;
const originalClearInterval = globalThis.clearInterval;
globalThis.setInterval = (callback) => {
  lifecycleTick = callback;
  return Symbol('test-interval');
};
globalThis.clearInterval = () => undefined;

try {
  const published = [];
  const teardown = await realtime.subscribeToActiveDriveRealtime('drive-a', {
    onSnapshot: (value) => published.push(value),
  });
  subscriptionStatus('SUBSCRIBED');
  await Promise.resolve();
  handlers.UPDATE({ new: {
    id: 'opaque-live', drive_session_id: 'drive-a', user_id: 'user-a',
    latitude: 35.5, longitude: 33, heading: null, status: 'moving',
    updated_at: '2026-08-20T12:00:15.000Z',
  } });
  releaseReconcile();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(
    published.at(-1).locations.byOpaqueId['opaque-live'].latitude,
    35.5,
    'in-flight Realtime events must be applied after a late snapshot response',
  );

  const locationReadsBeforeHeartbeat = tableReads.drive_location_state;
  const sessionReadsBeforeHeartbeat = tableReads.drive_sessions;
  const participantReadsBeforeHeartbeat = tableReads.drive_participants;
  assert.equal(typeof lifecycleTick, 'function', 'lifecycle heartbeat should be scheduled');
  lifecycleTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(
    tableReads.drive_location_state,
    locationReadsBeforeHeartbeat,
    'periodic lifecycle reconciliation must not re-read drive_location_state',
  );
  assert.equal(tableReads.drive_sessions, sessionReadsBeforeHeartbeat + 1);
  assert.equal(tableReads.drive_participants, participantReadsBeforeHeartbeat + 1);

  // A degraded channel must reconcile missed GPS rows without extra reads
  // once it has successfully subscribed again.
  subscriptionStatus('CHANNEL_ERROR');
  const disconnectedReads = tableReads.drive_location_state;
  lifecycleTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  lifecycleTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tableReads.drive_location_state, disconnectedReads + 2,
    'degraded connection must recover missed peer rows on each bounded heartbeat');
  subscriptionStatus('SUBSCRIBED');
  await new Promise((resolve) => setTimeout(resolve, 0));
  const recoveredReads = tableReads.drive_location_state;
  lifecycleTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tableReads.drive_location_state, recoveredReads,
    'healthy connection must return to lifecycle-only polling');

  const channelsBeforeClose = channelCreations;
  subscriptionStatus('CLOSED');
  lifecycleTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(channelCreations, channelsBeforeClose + 1,
    'closed realtime channel must be recreated');
  await teardown();

  // Failure of the initial HTTP snapshot must not permanently prevent recovery.
  failLocationRead = true;
  const recovered = [];
  const teardownOffline = await realtime.subscribeToActiveDriveRealtime('drive-a', {
    onSnapshot: (value) => recovered.push(value),
  });
  assert.equal(recovered.length, 0, 'initial network error cannot fabricate a snapshot');
  failLocationRead = false;
  subscriptionStatus('SUBSCRIBED');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(recovered.at(-1)?.locations.byOpaqueId['opaque-live'],
    'subscription must recover after the first snapshot failed');
  await teardownOffline();
} finally {
  globalThis.setInterval = originalSetInterval;
  globalThis.clearInterval = originalClearInterval;
}

console.log('Group Drive Phase 3A simulation/state and reconnect smoke: PASS');
