import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';

// Pure runtime stress simulation. No HTTP, Supabase, real accounts or device FPS.
function compile(source) {
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  return module.exports;
}
const read = file => fs.readFileSync(file, 'utf8');
const broadcast = compile(read('src/features/map/liveDriverBroadcast.ts'));
const state = compile(read('src/features/group-drive/runtime/locationState.ts'));
const { retainEqualSnapshot, equalScalarRows } = compile(read('src/features/mapbox/stableSnapshot.ts'));
const home = read('app/(tabs)/index.tsx');
const nativeMap = read('src/features/mapbox/MapboxLiveMap.tsx');
const number = (source, name) => Number(source.match(new RegExp('const ' + name + ' = ([\\d_]+);'))?.[1].replaceAll('_', ''));
const total = 200, groupSize = 8, groups = total / groupSize, ticks = 300;
const cap = broadcast.MAX_LIVE_DRIVER_CHANNELS;
assert.equal(number(home, 'MAX_MAP_DRIVERS'), total);
assert.equal(number(nativeMap, 'DRIVER_CLUSTER_LIMIT'), 80);
assert.ok(cap > 0 && cap < total);
assert.equal(broadcast.DRIVER_BROADCAST_SEND_MS, 10000);
assert.equal(cap, 2);
assert.ok(total / (broadcast.DRIVER_BROADCAST_SEND_MS / 1000) * (1 + cap) <= 60);
assert.match(home, /selectLiveDriverPeers\(candidates,/);
assert.match(nativeMap, /cluster=\{shouldClusterDrivers\}/);
const uuid = n => '00000000-0000-4000-8000-' + String(n + 1).padStart(12, '0');
// Periodic snapshots remain bounded and account-stable instead of all firing on a shared interval.
const jitters = Array.from({ length: total }, (_, i) => broadcast.driverSnapshotJitterMs(uuid(i)));
assert.ok(jitters.every(value => Number.isInteger(value) && value >= 0 && value < 5000));
assert.ok(new Set(jitters).size >= 100);
assert.equal(broadcast.driverSnapshotJitterMs(uuid(0)), jitters[0]);
assert.equal(broadcast.driverSnapshotJitterMs(null), 0);
const candidates = Array.from({length: total}, (_, i) => ({userId: uuid(i), key: uuid(i + 1000), distance: 100 + i * 10, trusted: false}));
const initial = broadcast.selectLiveDriverPeers(candidates, new Set(), null);
assert.equal(initial.split('|').length, 2);
assert.ok(initial.includes(candidates[0].userId + ','));
const preferred = candidates.map((row, i) => ({...row, trusted: i === 199}));
const selected = broadcast.selectLiveDriverPeers(preferred, new Set(initial.split('|')), candidates[198].userId);
assert.ok(selected.includes(candidates[198].userId + ','));
assert.ok(selected.includes(candidates[199].userId + ','));
const jittered = candidates.map((row, i) => ({...row, distance: i === 2 ? 110 : row.distance}));
assert.equal(broadcast.selectLiveDriverPeers(jittered, new Set(initial.split('|')), null), initial, 'small distance changes must not churn channels');
const rotated = candidates.map((row, i) => i === 0 ? {...row,key:uuid(9999)} : row);
const newKey = broadcast.selectLiveDriverPeers(rotated, new Set(initial.split('|')), null);
assert.ok(!newKey.includes(candidates[0].userId + ',' + candidates[0].key));
assert.ok(newKey.includes(rotated[0].userId + ',' + rotated[0].key));
const epoch = Date.UTC(2026, 0, 1);
const started = performance.now();
let snapshots = Array.from({ length: groups }, (_, i) => state.emptyGroupDriveLocationSnapshot('room-' + i));
let previous = [];
let parsed = 0, groupUpdates = 0, staleRejected = 0, foreignRejected = 0, animationSamples = 0;
for (let tick = 0; tick < ticks; tick++) {
  const time = new Date(epoch + tick * broadcast.DRIVER_BROADCAST_SEND_MS).toISOString();
  const next = Array.from({ length: total }, (_, i) => {
    const payload = {
      user_id: uuid(i), latitude: 40 + i * 0.00002 + tick * 0.00005,
      longitude: 22 + i * 0.00003 + tick * 0.00004, updated_at: time,
    };
    const accepted = broadcast.parseDriverBroadcastPayload(payload);
    assert.deepEqual(accepted, payload);
    parsed++;
    const room = Math.floor(i / groupSize);
    const row = { id: 'opaque-' + i, userId: payload.user_id, driveSessionId: 'room-' + room,
      latitude: payload.latitude, longitude: payload.longitude, heading: null, status: 'moving',
      updatedAt: time, remainingDistanceMeters: null, routeDestinationVersion: null };
    snapshots[room] = state.reduceGroupDriveLocationState(snapshots[room], { type: 'upsert', row });
    groupUpdates++;
    if (tick > 0) {
      const current = snapshots[room];
      const delayed = { ...row, latitude: 0, updatedAt: new Date(epoch + (tick - 1) * broadcast.DRIVER_BROADCAST_SEND_MS).toISOString() };
      assert.equal(state.reduceGroupDriveLocationState(current, { type: 'upsert', row: delayed }), current);
      staleRejected++;
    }
    const foreign = snapshots[(room + 1) % groups];
    assert.equal(state.reduceGroupDriveLocationState(foreign, { type: 'upsert', row }), foreign);
    foreignRejected++;
    return payload;
  });
  assert.equal(next.length, total);
  assert.equal(retainEqualSnapshot(next, next.map(row => ({ ...row })), equalScalarRows), next);
  if (previous.length) {
    assert.equal(retainEqualSnapshot(previous, next, equalScalarRows), next);
    for (let frame = 1; frame <= 50; frame++) {
      for (let i = 0; i < cap; i++) {
        const point = broadcast.interpolateDriverPoint(previous[i], next[i], frame / 50);
        assert.ok(Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
        if (frame === 50) assert.ok(Math.abs(point.latitude - next[i].latitude) < 1e-10);
        animationSamples++;
      }
    }
  }
  for (const snapshot of snapshots) assert.equal(state.groupDriveLocations(snapshot).length, groupSize);
  previous = next;
}
// Delete/rejoin and malformed payloads.
for (let room = 0; room < groups; room++) {
  const snap = snapshots[room];
  const id = 'opaque-' + room * groupSize;
  const row = snap.byOpaqueId[id];
  const deleted = state.reduceGroupDriveLocationState(snap, { type: 'delete', opaqueId: id });
  assert.equal(state.groupDriveLocations(deleted).length, groupSize - 1);
  assert.equal(deleted.opaqueIdByUserId[row.userId], undefined);
  const restored = state.reduceGroupDriveLocationState(deleted, { type: 'upsert', row });
  assert.equal(state.groupDriveLocations(restored).length, groupSize);
}
assert.equal(broadcast.parseDriverBroadcastPayload({ user_id: uuid(1), latitude: 999, longitude: 0, updated_at: new Date(epoch).toISOString() }), null);
const seconds = broadcast.DRIVER_BROADCAST_SEND_MS / 1000;
const model = {
  concurrentSyntheticDrivers: total, simultaneousRooms: groups, driversPerRoom: groupSize,
  simulatedSeconds: ticks * seconds, parsedMapUpdates: parsed, groupUpdates,
  staleUpdatesRejected: staleRejected, crossRoomUpdatesRejected: foreignRejected, interpolationSamples: animationSamples,
  maxFastPeersPerViewer: cap, modeledPublicSubscriptions: total * cap,
  modeledPublicMessagesPerSecond: total / seconds * (1 + cap),
  runtimeMs: Math.round(performance.now() - started),
};
console.log('200-driver offline simulation PASS: ' + JSON.stringify(model));
