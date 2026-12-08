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

const straight = progress.prepareDriveRoute({type: 'LineString', coordinates: [[0, 0], [0.002, 0]]}, 222);
assert.ok(straight);
const match = (route, latitude, longitude, accuracy = 12, course = 90, speed = 10) =>
  progress.eventRouteDisplayMatch(route, latitude, longitude, accuracy, course, speed);
const goodMatch = match(straight, 0.00005, 0.001);
assert.ok(goodMatch, 'a precise, moving fix close to the route should snap');
assert.ok(Math.abs(goodMatch.latitude) < 1e-10);
assert.ok(Math.abs(goodMatch.longitude - 0.001) < 1e-9);
assert.equal(goodMatch.bearing, 90);
assert.equal(match(straight, 0.0003, 0.001), null, 'do not snap a wrong street');
assert.equal(match(straight, 0.00005, 0.001, 25), null, 'inaccurate GPS stays raw');
assert.equal(match(straight, 0.00005, 0.001, 12, 270), null, 'reverse direction stays raw');
assert.equal(match(straight, 0.00005, 0.001, 12, 90, 0), null, 'stationary puck stays native');
assert.equal(match(straight, 0.00005, 0.001, null), null, 'unknown accuracy stays raw');
assert.equal(match(straight, 0.00005, 0.001, 12, null), null, 'unknown course stays raw');
const parallel = progress.prepareDriveRoute({type: 'LineString', coordinates: [[0, 0], [0.002, 0], [0.002, 0.00009], [0, 0.00009]]}, 455);
assert.equal(match(parallel, 0.00004, 0.001), null, 'ambiguous parallel segments stay raw');
const crossing = progress.prepareDriveRoute({type: 'LineString', coordinates: [[-0.001, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, -0.001]]}, 660);
assert.equal(match(crossing, 0, 0), null, 'crossing segments stay raw');
const north = progress.prepareDriveRoute({type: 'LineString', coordinates: [[0, 0], [0, 0.002]]}, 222);
assert.ok(match(north, 0.001, 0.00005, 12, 359), 'bearing wraps correctly at north');
const dateLine = progress.prepareDriveRoute({type: 'LineString', coordinates: [[179.999, 0], [-179.999, 0]]}, 222);
assert.ok(match(dateLine, 0.00005, 180), 'projection wraps at the antimeridian');
assert.ok(progress.projectDriveLocation(straight, 0.0003, 0.001).distanceFromRouteMeters > 30, 'raw off-route detection is unchanged');
console.log('PASS: conservative route matching, heading wrap, ambiguous roads, GPS quality, raw fallback');

const { prepareEventGuidance, eventGuidanceAt, eventVoiceCue, emptyEventArrival, updateEventArrival } = compile('src/features/mapbox/eventGuidance.ts', { '../group-drive/runtime/routeProgress': progress });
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
assert.equal(eventVoiceCue({arrived: false, guidanceAvailable: true, nextManeuver: eventGuidanceAt(guidance, 0).nextManeuver}), null);
assert.equal(eventVoiceCue({arrived: false, guidanceAvailable: true, nextManeuver: eventGuidanceAt(guidance, 0.1).nextManeuver}).text, 'Turn right');
assert.equal(eventVoiceCue({arrived: false, guidanceAvailable: false, nextManeuver: eventGuidanceAt(guidance, 0.1).nextManeuver}), null);
assert.equal(eventVoiceCue({arrived: true, guidanceAvailable: false, nextManeuver: null}).key, 'arrival');
const near = { sample: 1000, valid: true, accuracyMeters: 10, remainingMeters: 10, offRouteMeters: 8,
  latitude: 0, longitude: 0.0001, destinationLatitude: 0, destinationLongitude: 0 };
let arrival = updateEventArrival(emptyEventArrival(), near);
assert.equal(arrival.arrived, false);
assert.equal(updateEventArrival(arrival, near).count, 1, 'same GPS measurement cannot confirm arrival');
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, accuracyMeters: 40}).count, 0);
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, longitude: 0.01}).count, 0, 'route projection alone cannot imply arrival');
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, remainingMeters: 1000}).count, 0, 'nearby passing road must not imply arrival');
assert.equal(updateEventArrival(arrival, {...near, sample: 1001, valid: false}).count, 0);
arrival = updateEventArrival(arrival, {...near, sample: 1001});
assert.equal(arrival.arrived, true);
assert.equal(updateEventArrival(arrival, {...near, sample: 1002, valid: false}).arrived, true, 'arrival remains latched');
console.log('PASS: ordered turn distance, step ETA, voice cues, duplicate/poor/far GPS, confirmed arrival');
