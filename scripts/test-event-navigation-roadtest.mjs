import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function compile(path, dependencies = {}) {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path,
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(
    (id) => {
      if (id in dependencies) return dependencies[id];
      throw new Error('Unexpected dependency: ' + id);
    },
    module, module.exports,
  );
  return module.exports;
}
const { normalizeMapboxLocationMetadata, isEventNavigationFixUsable, eventNavigationFixDeadline } =
  compile('src/features/mapbox/eventNavigationFix.ts');
const progress = compile('src/features/group-drive/runtime/routeProgress.ts');
const { emptyQuickRerouteState, updateQuickRerouteState } =
  compile('src/features/group-drive/runtime/quickNavigation.ts', { './routeProgress': progress });
const now = 1_800_000_000_000;
const good = normalizeMapboxLocationMetadata(12, now);
assert.deepEqual(good, { accuracyMeters: 12, timestampMs: now });
assert.deepEqual(normalizeMapboxLocationMetadata(12, now / 1000), good);
assert.deepEqual(normalizeMapboxLocationMetadata(-1, NaN), { accuracyMeters: null, timestampMs: null });
assert.equal(isEventNavigationFixUsable(good, now, now), true);
assert.equal(isEventNavigationFixUsable(good, now, now + 15_000), false);
assert.equal(isEventNavigationFixUsable({ accuracyMeters: 51, timestampMs: now }, now, now), false);
assert.equal(isEventNavigationFixUsable({ accuracyMeters: 15, timestampMs: now - 20_000 }, now, now), false);
assert.equal(eventNavigationFixDeadline({ accuracyMeters: 15, timestampMs: now + 100_000 }, now), now + 15_000);
assert.equal(isEventNavigationFixUsable({ accuracyMeters: null, timestampMs: null }, now, now + 15_000), false);
let state = emptyQuickRerouteState();
let result = updateQuickRerouteState(state, 80, now);
assert.equal(result.shouldReroute, false, 'one bad projection cannot trigger reroute');
result = updateQuickRerouteState(result.state, 10, now + 1000);
assert.equal(result.state.offRouteConfirmations, 0, 'return to route resets confirmations');
result = updateQuickRerouteState(result.state, 80, now + 2000);
result = updateQuickRerouteState(result.state, 90, now + 3000);
assert.equal(result.shouldReroute, true, 'two distinct off-route confirmations trigger reroute');
result = updateQuickRerouteState(result.state, 90, now + 4000);
result = updateQuickRerouteState(result.state, 90, now + 5000);
assert.equal(result.shouldReroute, false, 'cooldown prevents repeated reroute requests');
result = updateQuickRerouteState(result.state, 90, now + 11_000);
assert.equal(result.shouldReroute, true, 'persistent off-route condition can retry after cooldown');
console.log('PASS: GPS measurement freshness, accuracy, timestamp normalization, reroute confirmations and cooldown');
