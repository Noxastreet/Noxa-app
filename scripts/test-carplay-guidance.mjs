// Run with Node 24.
import assert from 'node:assert/strict';
import { carPlayGuidance } from '../src/features/group-drive/runtime/carPlayGuidance.ts';

const projection = {
  remainingDistanceMeters: 905.4,
  distanceToNextManeuverMeters: 89.9,
  nextManeuver: { instruction: ' Left ', latitude: 40, longitude: 23 },
  arrived: false,
};
const fix = { routeRevision: 'A', capturedAtMs: 1000, projection };
const read = (changes = {}, time = 1100) =>
  carPlayGuidance('A', { ...fix, projection: { ...projection, ...changes } }, false, time);

assert.deepEqual(read(), {
  state: 'guiding', remainingMeters: 905, expiresAtMs: 16000,
  turn: { instruction: 'Left', meters: 90 },
});
assert.deepEqual(carPlayGuidance(null, fix, false, 1100), { state: 'idle' });
assert.deepEqual(carPlayGuidance('B', fix, false, 1100), { state: 'waiting' });
assert.deepEqual(carPlayGuidance('A', null, false, 1100), { state: 'waiting' });
assert.deepEqual(carPlayGuidance('A', fix, true, 1100), { state: 'rerouting' });
for (const time of [999, 16000, NaN]) assert.deepEqual(read({}, time), { state: 'waiting' });
assert.deepEqual(read({ arrived: true }), { state: 'arrived' });
assert.equal(read({ nextManeuver: null }).turn, null);
assert.equal(read({ distanceToNextManeuverMeters: -1 }).turn, null);
assert.equal(read({ remainingDistanceMeters: Infinity }).state, 'waiting');
