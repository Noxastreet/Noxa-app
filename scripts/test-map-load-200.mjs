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
assert.equal(broadcast.DRIVER_BROADCAST_SEND_MS, 2000);
assert.match(home, /\.slice\(0, MAX_LIVE_DRIVER_CHANNELS\)/);
assert.match(nativeMap, /cluster=\{shouldClusterDrivers\}/);
const uuid = n => '00000000-0000-4000-8000-' + String(n + 1).padStart(12, '0');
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
      const delayed = { ...row, latitude: 0, updatedAt: new Date(epoch + (tick - 1) * 2000).toISOString() };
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
    for (let frame = 1; frame <= 20; frame++) {
      for (let i = 0; i < cap; i++) {
        const point = broadcast.interpolateDriverPoint(previous[i], next[i], frame / 20);
        assert.ok(Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
        if (frame === 20) assert.ok(Math.abs(point.latitude - next[i].latitude) < 1e-10);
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
