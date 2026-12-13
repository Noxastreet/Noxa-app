import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run production memo and effect bodies with deterministic timers. These
// assertions count JS objects and scheduled callbacks, never device FPS.
const read = file => fs.readFileSync(file, 'utf8');
const home = read('app/(tabs)/index.tsx');
const layer = read('src/features/group-drive/DriveTogetherMapLayer.tsx');
function compile(source, scope = {}) {
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  new Function('exports', ...Object.keys(scope), code)(exports, ...Object.values(scope));
  return exports;
}
function effect(source, anchor) {
  const marker = source.indexOf(anchor);
  assert.ok(marker > 0, anchor);
  const start = source.lastIndexOf('  useEffect(() => {', marker);
  const end = source.indexOf('\n  }, [', marker);
  assert.ok(start >= 0 && end > marker);
  return source.slice(start, source.indexOf(']);', end) + 3);
}
const { createDriverFeatureCollection } = compile(read('src/features/mapbox/geojson.ts'));
const cache = [];
let cursor, labels = 0;
const { project } = compile(`
  export function project(activeDrivers, driveTogetherDrivers, myDriverIds, primaryVehicleByUserId, mapLens) {
    ${home.slice(home.indexOf('  const publicDriverMarker ='), home.indexOf('  const selectedDriver = useMemo'))}
    return mapboxDrivers;
  }`, {
  driverLabel: row => { labels++; return row.user_id; },
  useMemo: (build, deps) => {
    const i = cursor++;
    if (!cache[i] || deps.some((d, j) => !Object.is(d, cache[i].deps[j]))) {
      cache[i] = { deps, value: build() };
    }
    return cache[i].value;
  },
});
const drivers = Array.from({ length: 200 }, (_, i) =>
  Object.freeze({ user_id: String(i), latitude: 40, longitude: 22 }));
const friends = new Set(['8']);
const vehicles = new Map([['8', 'Coupe']]);
function render(peers, rows = drivers, trusted = friends, cars = vehicles, lens = 'all') {
  cursor = 0;
  return project(rows, peers, trusted, cars, lens);
}
const base = render([]);
let previous, created = 0;
for (let frame = 0; frame <= 300; frame++) {
  const peers = drivers.slice(0, 7).map(d => ({ ...d, latitude: 41 + frame / 100000, label: 'peer' }));
  const markers = render(peers);
  const points = createDriverFeatureCollection(markers, '50').features;
  assert.equal(points.length, 200);
  points.forEach((point, i) => {
    assert.equal(point.id, drivers[i].user_id);
    assert.deepEqual(point.geometry.coordinates, [22, peers[i]?.latitude ?? 40]);
    assert.equal(point.properties.selected, i === 50);
    if (previous && point !== previous[i]) created++;
  });
  previous = points;
}
assert.equal(created, 2100);
assert.equal(labels, 200);
assert.strictEqual(render([]), base);
assert.equal(base[0].latitude, 40);
const extra = { ...base[1], user_id: 'private' };
assert.deepEqual(render([extra, { ...extra, label: 'new' }]).slice(200), [{ ...extra, label: 'new' }]);
const selected = createDriverFeatureCollection(base, '8').features;
assert.equal(selected[8].properties.selected, true);
assert.equal(selected[50].properties.selected, false);
assert.equal(previous[50].properties.selected, true);
const moved = render([], [{ ...drivers[0], latitude: 43 }, ...drivers.slice(1)]);
assert.equal(moved[0].latitude, 43);
assert.strictEqual(moved[1], base[1]);
assert.equal(base[8].vehicle_label, 'Coupe');
assert.equal(render([], drivers, friends, new Map())[8].vehicle_label, null);
assert.equal(render([], drivers, new Set())[8].vehicle_label, null);
assert.equal(render([], drivers, friends, vehicles, 'mine')[9].is_dimmed, true);
assert.equal(render([], [drivers[1]]).length, 1);

let now = 0, cleanup;
const timers = new Set();
const clock = {
  Date: { now: () => now },
  setInterval: callback => { timers.add(callback); return callback; },
  clearInterval: callback => timers.delete(callback),
  useEffect: setup => { cleanup = setup(); },
};
function tick(time) {
  now = time;
  assert.equal(timers.size, 1);
  [...timers][0]();
}
const broadcast = compile(read('src/features/map/liveDriverBroadcast.ts'));
const animation = effect(home, 'const point = interpolateDriverPoint(');
const wake = { current: null };
const targets = new Map();
const active = { current: [drivers[0]] };
const mount = (reduceMapMotion, focused = true) => compile(animation, {
  ...clock, ...broadcast, reduceMapMotion, isMapFocused: focused, isAppForeground: true,
  mapFocusedRef: { current: focused }, isAppForegroundRef: { current: true },
  wakeDriverAnimationRef: wake, driverBroadcastTargetsRef: { current: targets },
  activeDriversRef: active, setActiveDrivers: rows => assert.strictEqual(rows, active.current),
});
assert.match(home, /driverBroadcastTargetsRef.current.set\(expectedUserId,[\s\S]{1,550}wakeDriverAnimationRef.current\?\.\(\)/);
const target = { from: drivers[0], to: { latitude: 41, longitude: 22 }, startedAt: 0, updatedAt: 'new' };
mount(false);
assert.equal(timers.size, 0);
targets.set('0', target);
wake.current();
wake.current();
tick(500);
assert.ok(active.current[0].latitude > 40 && active.current[0].latitude < 41);
tick(broadcast.DRIVER_BROADCAST_ANIMATION_MS);
assert.equal(active.current[0].updated_at, 'new');
assert.equal(timers.size, 0);
targets.set('0', { ...target, from: target.to, startedAt: now, updatedAt: 'still' });
wake.current();
tick(now + 100);
assert.equal(active.current[0].updated_at, 'still');
assert.equal(timers.size, 0);
targets.set('removed', target);
wake.current();
tick(now + 100);
assert.equal(targets.size, 0);
assert.equal(timers.size, 0);
targets.set('0', { ...target, startedAt: now });
wake.current();
const late = [...timers][0];
cleanup();
mount(false, false);
late();
assert.equal(wake.current, null);
assert.equal(targets.size, 0);
assert.equal(timers.size, 0);
targets.set('0', { ...target, startedAt: now, from: target.to, to: drivers[0] });
mount(true);
tick(now + 100);
assert.equal(active.current[0].latitude, 40);
assert.equal(timers.size, 0);
cleanup();

const motion = compile(read('src/features/group-drive/runtime/peerMarkerMotion.ts'));
const overlay = effect(layer, 'const previous = peerMotionRef.current');
const peerMotionRef = { current: { roomId: null, motions: new Map() } };
let shown;
function group(driveDrivers, mapFocused = true, foreground = true) {
  cleanup?.();
  compile(overlay, { ...clock, ...motion, peerMotionRef, driveDrivers, roomId: 'trip',
    mapFocused, foreground, reduceMotion: false, onDriversChange: rows => { shown = rows; } });
}
group([base[0]]);
const peer = { ...base[0], latitude: 40.0002 };
group([peer]);
tick(now + 80);
const queued = [...timers][0];
assert.ok(shown[0].latitude > 40 && shown[0].latitude < peer.latitude);
group([peer], true, false);
assert.equal(timers.size, 0);
group([base[0]], false);
assert.equal(timers.size, 0);
assert.deepEqual(shown, [base[0]]);
group([], false);
queued();
assert.deepEqual(shown, []);
group([peer]);
assert.deepEqual(shown, [peer]);
assert.equal(timers.size, 0);
console.log('Map render budget PASS', { frames: 300, moving: 7, drivers: 200, created });
