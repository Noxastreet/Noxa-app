import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run the real hook with deterministic commits and a manual clock.
const slots = [], timers = new Map();
let cursor, pending, changed;
function ref(initial) {
  return slots[cursor++] ??= { current: initial };
}
const react = {
  useCallback: fn => fn,
  useRef: ref,
  useState(initial) {
    const cell = ref(initial);
    return [cell.current, value => {
      if (typeof value === 'function') value = value(cell.current);
      if (value !== cell.current) changed = true;
      cell.current = value;
    }];
  },
  useEffect(fn, deps) {
    const cell = ref(null);
    if (!cell.current || deps.some((d, i) => d !== cell.current.deps[i])) {
      pending.push(() => {
        cell.current?.cleanup?.();
        cell.current = { deps, cleanup: fn() };
      });
    }
  },
};
function compile(file, modules = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync('src/features/group-drive/' + file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function('exports', 'require', 'setTimeout', 'clearTimeout', outputText)(
    result, name => name === 'react' ? react : modules[name],
    (fn, delay) => { timers.set(fn, delay); return fn; }, id => timers.delete(id),
  );
  return result;
}
const { useDriveMoments } = compile('useDriveMoments.ts');
function render(id, phase, visible = true) {
  for (let i = 0; i < 5; i++) {
    cursor = 0;
    pending = [];
    changed = false;
    const state = useDriveMoments(id, visible, phase === 'waiting', phase === 'verified');
    pending.forEach(fn => fn());
    if (!changed) return state;
  }
  assert.fail('Unexpected update loop');
}
function expire() {
  assert.equal(timers.size, 1);
  const [[fn, delay]] = timers;
  assert.ok(delay > 0 && delay < 5000);
  timers.delete(fn);
  fn();
}

assert.equal(render('a', 'verified').departing, false, 'restored drive');
render('b', 'waiting');
assert.equal(render('b', 'active').departing, false, 'no verified membership yet');
assert.equal(render('b', 'verified').departing, true);
const [timer] = timers.keys();
for (let i = 0; i < 50; i++) render('b', 'verified');
assert.equal(timers.keys().next().value, timer, 'GPS updates cannot restart the entrance');
expire();
assert.equal(render('b', 'verified').departing, false);
render('b', 'waiting');
assert.equal(render('b', 'verified').departing, false, 'reconnect');
render('c', 'waiting');
assert.equal(render('d', 'verified').departing, false, 'room changed');
render('e', 'waiting');
render('e', 'active', false);
assert.equal(render('e', 'verified').departing, false, 'no delayed start on foreground');
render('f', 'waiting');
const drive = render('f', 'verified');
drive.finish('f', 'ended');
assert.equal(render(null).outcome, 'ended');
expire();
assert.equal(render(null).outcome, null);
for (const reason of ['left', 'closed', 'cancelled']) {
  render('g', 'waiting').finish('g', reason);
  assert.equal(render(null).outcome, reason);
  assert.equal(render('new', 'waiting').outcome, null);
  assert.equal(timers.size, 0);
}
render('race', 'verified').finish('race', 'closed');
const closed = render(null);
closed.refineOutcome('old', 'ended');
assert.equal(render(null).outcome, 'closed');
closed.refineOutcome('race', 'left');
assert.equal(render(null).outcome, 'left');
expire();
closed.refineOutcome('race', 'left');
assert.equal(render(null).outcome, null, 'late replies cannot replay a dismissed notice');
render('h', 'waiting').finish('h', 'closed');
assert.equal(render(null, null, false).outcome, null);
assert.equal(render(null).outcome, null);

const chain = new Proxy(() => chain, { get: () => chain });
const jsx = (type, props, key) => ({ type, props, key });
const ui = compile('components/DriveMoments.tsx', {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { StyleSheet: { create: obj => obj }, View: 'View', Text: 'Text' },
  'react-native-reanimated': chain, 'react-native-svg': chain,
  '@expo/vector-icons': chain, 'expo-image': chain,
  '@/src/i18n/language': { useLanguage: () => ({ t: key => key }) },
  '@/src/theme': { colors: {}, animations: {}, spacing: { xs: 8 }, typography: { v2: {} }, radius: {}, shadows: {} },
});
const participants = Object.freeze([
  { userId: 'a', status: 'accepted' }, { userId: 'b', status: 'left' },
  { userId: 'c', status: 'removed' }, { userId: 'd', status: 'accepted', role: 'host' },
  { userId: 'e', status: 'active' },
]);
assert.deepEqual(ui.lobbyDrivers(participants).map(driver => driver.userId), ['d', 'a', 'e']);
assert.equal(ui.DriveStatusLine({ departing: true, arrived: true, count: 2 }).key, 'arrived');
assert.equal(ui.DriveStatusLine({ departing: true, count: 2 }).key, 'departure');
for (const [outcome, expected] of Object.entries({
  ended: 'Group drive ended', closed: 'Group session closed', left: 'You left the group', cancelled: 'Lobby cancelled',
})) {
  const notice = ui.DriveOutcomeNotice({ outcome, top: 0 });
  assert.equal(notice.props.pointerEvents, 'none');
  assert.equal(notice.props.children.at(-1).props.children, expected);
}
console.log('Drive Together lobby, verified departure, interruption and distinct outcomes passed.');
