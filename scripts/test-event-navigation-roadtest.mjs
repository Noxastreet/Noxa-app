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
const {prepareEventGuidance,eventGuidanceAt,emptyEventArrival,updateEventArrival,eventRouteRetryDelay,eventRouteFailureRetryable,updateEventRerouteState} =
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

const time = 1_800_000_000_000;
let reroute = {offRouteConfirmations: 0, lastRerouteAtMs: 0};
let attempt = updateEventRerouteState(reroute, 55, time, {timestamp: time, accuracy: 10});
assert.equal(attempt.shouldReroute, false);
assert.equal(updateEventRerouteState(attempt.state, 55, time, {timestamp: time, accuracy: 10}).shouldReroute, false);
attempt = updateEventRerouteState(attempt.state, 55, time + 1000, {timestamp: time + 1000, accuracy: 10});
assert.equal(attempt.shouldReroute, true);
assert.equal(updateEventRerouteState(attempt.state, 100, time + 2000, {timestamp: time + 2000, accuracy: 90}).shouldReroute, false);
assert.equal(updateEventRerouteState(reroute, 100, time, {timestamp: time - 40_000, accuracy: 10}).state.offRouteConfirmations, 0);
assert.equal(updateEventRerouteState(reroute, 55, time, {timestamp: time, accuracy: 45}).state.offRouteConfirmations, 0);
console.log('PASS: earlier accurate wrong-turn confirmation, duplicate and coarse GPS rejection');

// Shared client geometry guard: synthetic road points, no live location data.
const start = {latitude:40,longitude:22};
const end = {latitude:40.01,longitude:22.01};
const mid = {latitude:40.005,longitude:22.005};
const line = [start,mid,end];
const distance = progress.geodesicDistanceMeters(start.latitude,start.longitude,end.latitude,end.longitude);
assert.equal(progress.isPlausibleRoadGeometry([start,end],line,distance),true);
assert.equal(progress.isPlausibleRoadGeometry([start,end],[...line].reverse(),distance),false);
assert.equal(progress.isPlausibleRoadGeometry([start,end],[{...start,latitude:40.002},end],distance),false);
assert.equal(progress.isPlausibleRoadGeometry([start,end],line,distance*3),false);
assert.equal(progress.isPlausibleRoadGeometry([start,end],[start,{latitude:42,longitude:24},end],distance),false);
assert.equal(progress.isPlausibleRoadGeometry([start,start],[start,start],1),false);
assert.equal(progress.isPlausibleRoadGeometry([start,end],[start,{latitude:NaN,longitude:22},end],distance),false);
assert.equal(progress.isPlausibleRoadGeometry([start,end],line,0),false);
console.log('PASS: 8 client geometry checks, wrong endpoint, reverse line, major length discrepancy and invalid GPS');
