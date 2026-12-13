import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run the real component's selection effect against a controlled frame queue.
// This verifies camera commands, not Mapbox rendering or device performance.
function compile(file, imports = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  const require = name => {
    assert.ok(name in imports, 'Unknown import ' + name);
    return imports[name];
  };
  new Function('exports', 'require', 'requestAnimationFrame', 'cancelAnimationFrame', code)(
    exports, require, schedule, cancel,
  );
  return exports;
}

const queue = new Set();
function schedule(callback) { queue.add(callback); return callback; }
function cancel(callback) { queue.delete(callback); }
function flush() {
  const frames = Array.from(queue);
  queue.clear();
  frames.forEach(callback => callback());
}
const theme = compile('src/theme/animations.ts');
const camera = compile('src/features/mapbox/selectionCamera.ts', { '../../theme/animations': theme });
const config = compile('src/features/mapbox/config.ts', { '@/src/config/env': { clientEnv: { mapboxAccessToken: 'mock' } } });
const mock = new Proxy({}, { get: (_, property) => String(property) });
const hooks = [];
let cursor, reduced = false;
const react = {
  forwardRef: fn => fn,
  useImperativeHandle() {},
  useMemo: fn => fn(),
  useCallback: fn => fn,
  useRef(initial) { return hooks[cursor++] ??= { current: initial }; },
  useState(initial) { const state = react.useRef(initial); return [state.current, value => { state.current = value; }]; },
  useEffect(fn, deps) {
    const i = cursor++;
    const old = hooks[i];
    if (old && deps.every((item, index) => Object.is(old.deps[index], item))) return;
    old?.cleanup?.();
    hooks[i] = { deps, cleanup: fn() };
  },
};
const commands = [];
let map;
function jsx(type, props) {
  if (type === 'Camera') props.ref.current = { setCamera: command => commands.push(command) };
  if (type === 'MapView') map = props;
  return { type, props };
}
const { MapboxLiveMap } = compile('src/features/mapbox/MapboxLiveMap.tsx', {
  react, 'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { StyleSheet: { create: x => x } },
  'react-native-svg': {}, 'expo-image': {}, '@expo/vector-icons': {},
  '@rnmapbox/maps': { default: { setAccessToken() {} }, Camera: 'Camera', MapView: 'MapView', UserTrackingMode: {} },
  'react-native-reanimated': { useReducedMotion: () => reduced },
  '@/src/i18n/language': { useLanguage: () => ({ t: key => key }) },
  '@/src/theme': { colors: mock, geometry: mock, radius: mock, spacing: mock },
  './config': config, './geojson': compile('src/features/mapbox/geojson.ts'), './selectionCamera': camera,
});
const driver = { user_id: 'friend', is_relevant: true, latitude: 40, longitude: 23 };
const event = { id: 'event', latitude: 41, longitude: 22 };
const props = {
  activeDrivers: [driver], events: [event], initialRegion: event, mapFilter: 'all',
  selectionFocusEnabled: true, followUserLocation: false, onUserPan() {},
};
function render(change) {
  cursor = 0;
  Object.assign(props, change);
  MapboxLiveMap(props);
}
render({ selectedDriverId: 'friend' });
flush();
assert.equal(commands.length, 0, 'wait for loaded map');
map.onDidFinishLoadingMap();
render({});
render({ selectedDriverId: null, selectedEventId: 'event' });
flush();
assert.equal(commands.length, 1, 'last selection wins');
assert.deepEqual(commands[0].centerCoordinate, [22, 41]);
assert.equal(commands[0].zoomLevel, 16);
assert.ok(commands[0].animationDuration > 0 && commands[0].animationDuration <= 620);
render({ selectedDriverId: 'friend', selectedEventId: null });
map.onCameraChanged({ properties: { zoom: 17 }, gestures: { isGestureActive: true } });
flush();
render({ activeDrivers: [{ ...driver, latitude: 42 }] });
flush();
assert.equal(commands.length, 1, 'manual gesture wins over queued focus and realtime');
render({ selectedDriverId: null });
render({ selectedDriverId: 'friend' });
flush();
assert.equal(commands[1].zoomLevel, 17, 'retain a closer zoom');
assert.deepEqual(commands[1].centerCoordinate, [23, 42]);
render({ activeDrivers: [driver] });
flush();
assert.equal(commands.length, 2, 'GPS updates never chase the selected friend');
render({ selectedDriverId: null, selectedEventId: 'event' });
render({ isRouteMode: true });
flush();
assert.equal(commands.length, 2, 'route context cancels queued movement');
reduced = true;
render({ isRouteMode: false, selectedDriverId: 'friend', selectedEventId: null });
flush();
assert.equal(commands[2].animationDuration, 0);
assert.equal(commands[2].animationMode, 'none');
assert.equal(camera.selectionFrame('driver', 17, false).zoomLevel, 13);
assert.equal(camera.selectionFrame('friend', 13, false).zoomLevel, 15.6);
assert.equal(camera.selectionFrame('event', 1, false).animationDuration, 620);
render({ selectedEventId: 'bad', selectedDriverId: null, events: [{ ...event, id: 'bad', latitude: NaN }] });
flush();
assert.equal(commands.length, 3, 'ignore invalid coordinates');

const { completedDrives } = compile('src/features/group-drive/history.ts');
const drive = { driveSessionId: 'old', sessionStatus: 'completed', myParticipantStatus: 'active', completedAt: '2026-01-02T00:00:00Z' };
const rows = [
  drive, { ...drive, sessionStatus: 'cancelled' }, { ...drive, sessionStatus: 'active' },
  { ...drive, myParticipantStatus: 'removed' }, { ...drive, myParticipantStatus: 'left' },
  { ...drive, completedAt: null }, { ...drive, myInvitationStatus: 'invited' },
  { ...drive, driveSessionId: 'new', completedAt: '2026-01-01T22:15:00-03:00' },
];
assert.deepEqual(completedDrives(rows).map(row => row.driveSessionId), ['new', 'old']);
assert.equal(rows[0], drive);
console.log('PASS: camera interruption, selection, reduced motion and saved group drive history');
