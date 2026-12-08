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
    }, module, module.exports,
  );
  return module.exports;
}
const progress = compile('src/features/group-drive/runtime/routeProgress.ts');
const {prepareEventGuidance,eventGuidanceAt,emptyEventArrival,updateEventArrival,eventRouteRetryDelay,eventRouteFailureRetryable} =
  compile('src/features/mapbox/eventGuidance.ts', {'../group-drive/runtime/routeProgress': progress});
const turn = (type, distanceMeters, durationSeconds, instruction = 'Turn right') => ({
  type, distanceMeters, durationSeconds, instruction, modifier: 'right', latitude: 0, longitude: 0,
});
const guidance = prepareEventGuidance(1000, 100, [
  turn('depart', 200, 60), turn('turn', 800, 40), turn('arrive', 0, 0),
]);
assert.ok(guidance);
assert.equal(eventGuidanceAt(guidance, 0).nextManeuver.distanceMeters, 200);
assert.equal(eventGuidanceAt(guidance, 0.1).remainingDurationSeconds, 70);
assert.equal(eventGuidanceAt(guidance, 0.25).nextManeuver, null);
assert.equal(eventGuidanceAt(guidance, 0.6).remainingDurationSeconds, 20);
assert.equal(eventGuidanceAt(guidance, 1).remainingDurationSeconds, 0);
assert.equal(prepareEventGuidance(1000, 100, [turn('turn', 100, 10)]), null);
const near = { sample: 1000, valid: true, accuracyMeters: 10, remainingMeters: 10, offRouteMeters: 8,
  latitude: 0, longitude: 0.0001, destinationLatitude: 0, destinationLongitude: 0 };
let arrival = updateEventArrival(emptyEventArrival(), near);
assert.equal(arrival.arrived, false);
assert.equal(updateEventArrival(arrival, near).count, 1);
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, accuracyMeters: 40}).count, 0);
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, longitude: 0.01}).count, 0);
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, remainingMeters: 1000}).count, 0);
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, valid: false}).count, 0);
arrival = updateEventArrival(arrival, {...near, sample: 1001});
assert.equal(arrival.arrived, true);
assert.equal(updateEventArrival(arrival, {...near, sample: 1002, valid: false}).arrived, true);
assert.deepEqual([1,2,3,4,50].map(eventRouteRetryDelay),[8000,16000,32000,60000,60000]);
assert.equal(eventRouteFailureRetryable(401),false);
assert.equal(eventRouteFailureRetryable(403),false);
assert.equal(eventRouteFailureRetryable(429),true);
assert.equal(eventRouteFailureRetryable(503),true);
assert.equal(eventRouteFailureRetryable(null),true);
console.log('PASS: ordered guidance, arrival confirmation, bounded retry and auth failure handling');
