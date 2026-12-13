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
let map, layout;
const layers = new Map();
function jsx(type, props) {
  if (type === 'Camera') props.ref.current = { setCamera: command => commands.push(command) };
  if (type === 'MapView') map = props;
  if (type === 'View' && props.onLayout) layout = props.onLayout;
  if (props.id) layers.set(props.id, props);
  return { type, props };
}
const { MapboxLiveMap } = compile('src/features/mapbox/MapboxLiveMap.tsx', {
  react, 'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { View: 'View', StyleSheet: { create: x => x } },
  'react-native-svg': {}, 'expo-image': {}, '@expo/vector-icons': {},
  '@rnmapbox/maps': { default: { setAccessToken() {} }, Camera: 'Camera', MapView: 'MapView', UserTrackingMode: {} },
  'react-native-reanimated': { useReducedMotion: () => reduced },
  '@/src/i18n/language': { useLanguage: () => ({ t: key => key }) },
  '@/src/theme/animations': theme,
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
  layers.clear();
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

// A closed card returns to the city view, including its bearing. Successive
// tap targets share one origin, and a manual gesture takes precedence.
const city = { center: [22.96, 40.62], zoom: 13.7, heading: 291, pitch: 32 };
const move = (properties, isGestureActive = false) =>
  map.onCameraChanged({ properties, gestures: { isGestureActive } });
function closeCard() {
  render({ selectedEventId: null, selectedDriverId: null, selectionFocusEnabled: false, selectionReturnEnabled: true });
  flush();
}
function selectFriend() {
  render({ selectedDriverId: 'friend', selectedEventId: null, selectionFocusEnabled: true,
    selectionReturnEnabled: false, selectionBottomExcess: 146 });
  flush();
}
closeCard();
commands.length = 0;
reduced = false;
layout({ nativeEvent: { layout: { height: 640 } } });
move(city);
render({ selectedEventId: 'event', events: [event], selectionFocusEnabled: true,
  selectionReturnEnabled: false, selectionBottomExcess: null });
flush();
assert.equal(commands.length, 0, 'wait for card layout');
render({ selectionBottomExcess: 128 });
flush();
assert.equal(commands[0].padding.paddingBottom, 128);
move({ ...city, center: [22, 41], zoom: 16 });
selectFriend();
assert.equal(commands[1].padding.paddingBottom, 146);
render({ selectionBottomExcess: 178 });
flush();
assert.equal(commands.length, 2, 'profile load does not move the camera a second time');
closeCard();
assert.equal(commands.length, 3);
assert.deepEqual(commands[2].centerCoordinate, city.center);
assert.equal(commands[2].zoomLevel, city.zoom);
assert.equal(commands[2].pitch, city.pitch);
assert.equal(commands[2].heading, city.heading);
assert.equal(commands[2].padding.paddingBottom, 0);
move(city);
selectFriend();
move(city, true);
closeCard();
assert.equal(commands.length, 4, 'dismiss after gesture preserves manually chosen view');
selectFriend();
render({ isRouteMode: true, selectionFocusEnabled: false });
closeCard();
render({ isRouteMode: false });
flush();
assert.equal(commands.length, 5, 'route ownership discards saved view');
reduced = true;
selectFriend();
closeCard();
assert.equal(commands.at(-1).animationDuration, 0);
assert.deepEqual(commands.at(-1).centerCoordinate, city.center);
assert.equal(camera.previewPadding(900, 400).paddingBottom, 288);
assert.equal(camera.previewPadding(-80, 400).paddingBottom, 0);
assert.equal(camera.cityFrame({ ...city, heading: NaN }), null);

const route = { coordinates: [driver, event] };
render({ route, isRouteMode: true });
assert.equal(layers.get('noxa-route-source').lineMetrics, true);
assert.deepEqual(layers.get('noxa-route-line').style.lineGradient[2], ['line-progress']);
render({ drivingMode: true });
assert.equal(layers.get('noxa-route-line').style.lineWidth, 8.5);
assert.equal(layers.get('noxa-route-line').style.lineGradient, undefined);
assert.equal(layers.get('noxa-route-casing').style.lineWidth, 13);
render({ route: null });
assert.equal(layers.has('noxa-route-line'), false);
console.log('PASS: measured framing, consecutive selections, gesture-safe return and route styling');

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
