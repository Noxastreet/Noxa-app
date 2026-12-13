import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Run the real showroom handlers and re-render with the updated hook state.
const compile = path => ts.transpileModule(fs.readFileSync(path, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const specs = {};
vm.runInNewContext(compile('src/features/garage/specifications.ts'), { exports: specs });
const t = (key, values) => key.replace('{value}', values?.value);
const vehicle = { id: 'a', is_primary: true, brand: 'A', horsepower: 225, zero_to_hundred: 6.7, color: '  black  ' };
const bike = { id: 'b', brand: 'B', vehicle_type: 'motorcycle' };
const rows = specs.vehicleSpecifications(vehicle, t, 'ru-RU');
assert.deepEqual(Array.from(rows, row => row.value), ['225 HP', '6,7 s', 'black']);
assert.equal(specs.vehicleSpecifications({ horsepower: -1, zero_to_hundred: Infinity, color: ' ' }, t, 'en').length, 0);

let cursor = 0, gestures, route, haptics = 0;
const state = [];
const react = {
  useState(initial) {
    const i = cursor++;
    if (!(i in state)) state[i] = initial;
    return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
  },
  useEffect: fn => fn(), useCallback: fn => fn, useMemo: fn => fn(), useRef: current => ({ current }),
};
const jsx = (type, props, key) => ({ type, props, key });
const token = new Proxy(() => token, { get: () => token });
const bindings = {
  react,
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': {
    ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: s => s },
    PanResponder: { create: handlers => { gestures = handlers; return { panHandlers: handlers }; } },
  },
  'react-native-reanimated': { default: { View: 'Animated.View' }, LinearTransition: token, ReduceMotion: token, useReducedMotion: () => true },
  'expo-haptics': { selectionAsync: async () => { haptics++; } },
  'expo-router': { router: { push: target => { route = target; } } },
  '@/src/i18n/language': { useLanguage: () => ({ t, locale: 'ru-RU' }) },
  '@/src/hooks/useResponsive': { useResponsive: () => ({ width: 320, height: 568, fontScale: 1 }) },
  '@/src/features/garage/specifications': specs,
  '@/src/components/ui': new Proxy({}, { get: (_, name) => name }),
};
const components = {};
vm.runInNewContext(compile('app/(tabs)/garage.tsx') +
  '\nObject.assign(exports, { GarageShowroom, VehicleArtwork, VehicleSpecifications });',
{ exports: components, require: name => bindings[name] ?? token });
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return tree?.props ? [tree, ...nodes(tree.props.children)] : [];
}
const primaryWrites = [];
function render(vehicles = [vehicle, bike]) {
  cursor = 0;
  const tree = nodes(components.GarageShowroom({ vehicles, busyId: null, onMakePrimary: v => primaryWrites.push(v.id) }));
  const heroes = tree.filter(n => n.type === components.VehicleArtwork);
  assert.equal(heroes.length, 1);
  return {
    hero: heroes[0].props,
    choices: tree.filter(n => n.props.accessibilityState?.selected !== undefined),
    lights: tree.find(n => n.type === 'NoxaSegmentedControl').props,
    open: tree.find(n => n.props.feedback === 'opacity').props.onPress,
    primary: tree.find(n => n.props.title === 'Make primary')?.props,
    details: tree.find(n => n.type === components.VehicleSpecifications),
  };
}
const captures = (dx, dy, numberActiveTouches = 1) =>
  gestures.onMoveShouldSetPanResponderCapture(null, { dx, dy, numberActiveTouches });
const swipe = dx => gestures.onPanResponderRelease(null, { dx, dy: 1 });
const first = render();
assert.equal(first.hero.vehicle.id, 'a');
assert.equal(first.hero.height, 250);
assert.equal(first.primary, undefined);
assert.equal(captures(10, 90), false);
assert.equal(captures(50, 40), false);
assert.equal(captures(50, 1, 2), false);
assert.equal(captures(-80, 5), true);
swipe(-20);
swipe(90);
assert.equal(render().hero.vehicle.id, 'a');
assert.equal(haptics, 0);
swipe(-90);
const second = render();
assert.equal(second.hero.vehicle.id, 'b');
assert.equal(second.details.key, 'b');
assert.equal(second.choices[1].props.accessibilityState.selected, true);
swipe(-90);
assert.equal(haptics, 1);
second.lights.onChange('night');
assert.equal(render().hero.mode, 'night');
assert.equal(render([bike, vehicle]).hero.vehicle.id, 'b');
second.open();
assert.equal(route.pathname, '/vehicle-details');
assert.equal(route.params.id, 'b');
render().choices[0].props.onPress();
assert.equal(render().hero.vehicle.id, 'a');
render().choices[1].props.onPress();
assert.equal(render().hero.vehicle.id, 'b');
assert.deepEqual(primaryWrites, []);
render().primary.onPress();
assert.deepEqual(primaryWrites, ['b']);
assert.equal(render([vehicle]).choices.length, 0);
assert.equal(captures(-90, 1), false);
assert.equal(render().hero.vehicle.id, 'a', 'removed selection stays cleared if the ID returns');

state.length = 0;
function details(item) {
  cursor = 0;
  return nodes(components.VehicleSpecifications({ vehicle: item }));
}
const toggle = item => details(item).find(n => n.props.accessibilityLabel === 'Specifications').props;
assert.equal(toggle(vehicle).accessibilityState.expanded, false);
toggle(vehicle).onPress();
assert.ok(details(vehicle).some(n => n.props.children === '6,7 s'));
details(vehicle).find(n => n.props.title === 'Edit vehicle').props.onPress();
assert.equal(route.pathname, '/vehicle-editor');
assert.equal(route.params.id, 'a');
toggle(vehicle).onPress();
assert.equal(details(vehicle).some(n => n.props.title === 'Edit vehicle'), false);
toggle(bike).onPress();
assert.ok(details(bike).some(n => n.props.children === 'No specifications added yet'));
console.log('Garage browsing, gestures, lighting, primary action and saved specifications passed.');
