import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run the real UI handlers with synchronous motion endpoints and no device APIs.
let width = 320, fontScale = 1, reduced = false, keyboard = false, feedback = 0;
const state = [];
let cursor = 0;
const chain = new Proxy(() => chain, { get: (_, key) => key === Symbol.toPrimitive ? () => 4 : chain });
const jsx = (type, props, key) => ({ type, props, key });
const controls = new Proxy({}, { get: (_, property) => String(property) });
const modules = {
  react: {
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    },
    useEffect: fn => fn(),
  },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': {
    Pressable: 'Pressable', View: 'View', Text: 'Text', TextInput: 'TextInput',
    Keyboard: { isVisible: () => keyboard, addListener: () => ({ remove() {} }) },
    Platform: { OS: 'android' },
    StyleSheet: { create: obj => obj, flatten: obj => obj },
    useWindowDimensions: () => ({ width, fontScale }),
  },
  'react-native-reanimated': {
    default: { View: 'Animated.View' }, LinearTransition: chain, ReduceMotion: chain, Easing: chain,
    FadeIn: chain, FadeOut: chain, useReducedMotion: () => reduced,
    useSharedValue: value => ({ value }), cancelAnimation() {}, useAnimatedStyle: fn => fn(),
    withSpring: x => x, withTiming: x => x, interpolate: (x, _, [a, b]) => a + x * (b - a),
  },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
  '@/src/theme': chain,
  'expo-haptics': { selectionAsync: async () => { feedback++; } },
};

function subject(path, name) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function('exports', 'require', outputText + '\nexports.subject = ' + name)(
    result, id => modules[id] ?? controls,
  );
  return props => { cursor = 0; return result.subject(props); };
}
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  return node?.props ? [node, ...nodes(node.props.children)] : [];
}
const shared = 'src/components/ui/';
const track = subject(shared + 'NoxaSelectionTrack.tsx', 'NoxaSelectionTrack');
assert.equal(track({ count: 4, index: -1 }), null);
assert.equal(track({ count: 0, index: 0 }), null);
assert.equal(track({ count: 4, index: 4 }), null);
const last = track({ count: 4, index: 3 });
assert.equal(last.props.style[1].start, '75%');
assert.equal(last.props.style[1].width, '25%');
assert.equal(last.props.pointerEvents, 'none');
reduced = true;
assert.equal(track({ count: 2, index: 1 }).props.layout, undefined);

const options = ['a', 'b', 'c', 'd'].map(value => ({ value, label: value, count: 0 }));
const segments = subject(shared + 'NoxaSegmentedControl.tsx', 'NoxaSegmentedControl');
let changes = 0, explicitChoices = 0;
for (const [screen, scale, rows] of [[320, 1, 2], [320, 1.55, 4], [800, 1, 1]]) {
  width = screen;
  fontScale = scale;
  const list = nodes(segments({
    value: 'c', options, onChange: () => { changes++; },
    onReselect: value => { assert.equal(value, 'c'); explicitChoices++; },
  }));
  const tracks = list.filter(n => n.type === 'NoxaSelectionTrack');
  assert.equal(tracks.length, rows);
  assert.equal(tracks.filter(n => n.props.index >= 0).length, 1);
  const buttons = list.filter(n => typeof n.type === 'function').map(n => n.type(n.props));
  assert.equal(buttons.length, 4);
  assert.equal(buttons[2].props.accessibilityState.selected, true);
  assert.equal(buttons[2].props.accessibilityLabel, 'c, 0');
  buttons[2].props.onPress();
  buttons[1].props.onPress();
}
assert.equal(changes, 3);
assert.equal(explicitChoices, 3);
assert.equal(feedback, 3);

const tabs = subject('components/noxa-bottom-tab-bar.tsx', 'NoxaBottomTabBar');
const routes = ['index', 'events'].map(name => ({ name, key: name }));
let prevented = false;
const navigation = {
  emit: () => ({ defaultPrevented: prevented }),
  navigate: name => { assert.equal(name, 'events'); changes++; },
};
function bar() {
  state.length = 0;
  return nodes(tabs({
    state: { index: 0, routes }, navigation,
    descriptors: { index: { options: { tabBarHideOnKeyboard: true } } },
  })).filter(n => n.props.icons);
}
bar()[0].props.onPress();
prevented = true;
bar()[1].props.onPress();
prevented = false;
keyboard = true;
bar()[1].props.onPress();
assert.equal(feedback, 3);
keyboard = false;
bar()[1].props.onPress();
assert.equal(changes, 4);
assert.equal(feedback, 4);

const header = subject(shared + 'NoxaRootHeader.tsx', 'NoxaRootHeader');
const addAction = { accessibilityLabel: 'Create event', title: 'CREATE', onPress: () => {} };
for (const [screen, type] of [[320, 'NoxaIconButton'], [600, 'NoxaButton']]) {
  width = screen;
  const action = nodes(header({ title: 'ΕΚΔΗΛΩΣΕΙΣ', addAction })).find(n => n.type === type);
  assert.equal(action.props.accessibilityLabel, addAction.accessibilityLabel);
  assert.equal(action.props.onPress, addAction.onPress);
}

state.length = 0;
const input = subject(shared + 'NoxaInput.tsx', 'NoxaInput');
const events = [];
const field = { label: 'Name', hint: 'Hint', onFocus: () => events.push('in'), onBlur: () => events.push('out') };
const textInput = props => nodes(input(props)).find(n => n.type === 'TextInput').props;
const focused = props => nodes(input(props)).some(n => n.type === 'Animated.View');
assert.equal(focused(field), false);
textInput(field).onFocus({});
assert.equal(focused(field), true);
assert.equal(textInput({ ...field, error: 'Invalid' }).accessibilityHint, 'Invalid');
assert.equal(focused({ ...field, editable: false }), false);
assert.equal(focused(field), false);
textInput(field).onFocus({});
textInput(field).onBlur({});
assert.equal(focused(field), false);
assert.deepEqual(events, ['in', 'in', 'out']);
console.log('Selection, haptics, keyboard, reduced motion, header actions and input focus passed.');
