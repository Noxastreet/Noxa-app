import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Run the actual TypeScript helpers on Node 20 as well as native development hosts.
function moduleAt(file, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function('exports', 'require', outputText)(result, name => {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  });
  return result;
}

const links = moduleAt('src/features/social/links.ts');
const id = 'aabbccdd-1111-4333-a222-aabbccddeeff';
const link = links.linkFor('vehicle', id);
assert.equal(links.stickerId(link), id);
assert.equal(new URL(link).pathname, '/open');
assert.equal(new URL(link).search, '');
assert.equal(links.linkFor('drive', id), 'https://noxastreetapp.com/open#drive/' + id);
for (const bad of [link + '?extra', link + '/x', link.replace('.com', '.com.evil'), 'noxa://open', links.linkFor('drive', id)]) {
  assert.equal(links.stickerId(bad), null);
}
for (const bad of ['1', id + '\n', id + '?a=1', '%00', [id], null]) assert.equal(links.sharedTarget('drive', bad), null);
assert.equal(links.sharedTarget('link', id), null);
links.queueLink(links.sharedTarget('drive', id));
assert.deepEqual(links.takeLink(), { kind: 'drive', id });
assert.equal(links.takeLink(), null);

const { redactPlan, storyPath, clearStory, localPlan, rememberPlan, invalidateChangedDestination } = moduleAt('src/features/social/storyShape.ts');
const line = points => ({ type: 'LineString', coordinates: points });
const plan = line([[22.90981, 40.62], [22.925, 40.64], [22.958, 40.61], [22.988, 40.639]]);
const shape = redactPlan(plan);
assert.ok(shape && shape.every(p => !p || p.every(Number.isInteger)));
assert.ok(!JSON.stringify(shape).includes('22.90981'));
const trimmed = storyPath(shape, 'trim', []);
assert.ok(trimmed.startsWith('M') && trimmed.includes('L'));
assert.notEqual(storyPath(shape, 'middle', []), trimmed);
assert.equal(storyPath(shape, 'hidden', []), '');
assert.equal(storyPath(shape, 'trim', [0,1,2,3,4]), '');
assert.equal(storyPath(shape, 'trim', [2]).split('M').length, 3, 'never reconnect a hidden section');
const loop = redactPlan(line([[23,40], [23.05,40], [23,40], [22.95,40], [23,40]]));
assert.equal(loop[100], null, 'mask a return near home');
for (const bad of [null, {}, line([[23,40], [23.001,40]]), line([[NaN,40],[22,40]]), line([[22,40],[22,95]])]) {
  assert.equal(redactPlan(bad), null);
}
rememberPlan('alice', id, 1, plan, 5700);
rememberPlan('alice', id, 1, plan, 1000);
assert.equal(localPlan('alice', id).meters, 5700, 'reroute cannot replace the original planned distance');
assert.equal(localPlan('bob', id), null);
assert.equal(localPlan('alice', 'elsewhere'), null);
invalidateChangedDestination('alice', id, 2);
assert.equal(localPlan('alice', id), null);
rememberPlan('alice', id, 2, plan, 2400);
clearStory();
assert.equal(localPlan('alice', id), null);

const { nearbyEvents } = moduleAt('src/features/mapbox/nearbyEvents.ts', {
  '../../lib/eventExperience': moduleAt('src/lib/eventExperience.ts'),
});
const { createEventFeatureCollection } = moduleAt('src/features/mapbox/geojson.ts');
const now = Date.parse('2026-12-27T13:00:00Z');
const fix = { latitude: 40.6, longitude: 22.9, timestamp: now, accuracy: 10 };
const next = { id, title: 'Gathering', latitude: 40.75, longitude: 23, starts_at: '2026-12-28T15:00:00Z',
  ends_at: null, status: 'scheduled', location_name: 'Venue, Θεσσαλονίκη' };
const rows = [next, { ...next, id: 'closed', status: 'cancelled' }, { ...next, id: 'invalid', longitude: 182 }];
const pin = { ...next, id: 'meets:one', latitude: 40.62, venue: 'Venue, Athens', start: now - 1, until: now + 20 };
const pins = [pin, { ...pin, id: 'ended', until: now - 1 }];
const distance = (a,b) => Math.abs(a.latitude - b.latitude) * 111000;
assert.deepEqual(nearbyEvents(rows, pins, fix, now, distance).map(r => r.event.id), [pin.id, id]);
for (const sample of [null, { ...fix, timestamp: now - 300001 }, { ...fix, timestamp: now + 5001 },
  { ...fix, accuracy: null }, { ...fix, accuracy: 201 }, { ...fix, latitude: NaN }]) {
  assert.deepEqual(nearbyEvents(rows, pins, sample, now, distance), [], 'No automatic card without a reliable fix');
}
for (const meters of [49_999, 50_000]) {
  assert.deepEqual(nearbyEvents(rows, pins, fix, now, () => meters).map(r => r.event.id), [pin.id, id]);
}
for (const meters of [50_001, 100_000, 308_000, NaN, -1]) {
  assert.deepEqual(nearbyEvents(rows, pins, fix, now, () => meters), [], 'Never widen the radius');
}
const remote = { ...pin, id: 'meets:remote', latitude: fix.latitude - 308 / 111 };
const remotePins = [remote];
assert.deepEqual(nearbyEvents([], remotePins, fix, now, distance), []);
assert.deepEqual(nearbyEvents(rows, remotePins, fix, now, distance).map(r => r.event.id), [id]);
const markers = createEventFeatureCollection([next, ...remotePins], remote.id);
assert.deepEqual(markers.features.map(f => [f.id, f.properties.selected]), [[id, false], [remote.id, true]]);
console.log('PASS · link isolation, QR, route redaction, privacy, 50 km suggestions, manual markers and expiry');

const { observeDriveMotion, driveMotion, clearDriveMotion, storyMetrics, elapsedSeconds, clockLabel } =
  moduleAt('src/features/social/driveMetrics.ts');
const start = new Date(now).toISOString();
const sample = (ms, metersPerSecond, accuracy = 8, received = ms) =>
  observeDriveMotion('me', id, start, { metersPerSecond, timestamp: now + ms, accuracy }, now + received);
sample(-500, 35);
sample(0, -1);
sample(100, NaN);
sample(200, 21, 31);
sample(0, 20, 8, 12000);
sample(6000, 20, 8, 0);
assert.equal(driveMotion('me', id, now), null);
sample(0, 20);
assert.equal(driveMotion('me', id, now).peakKmh, null, 'One fix is not a confirmed peak');
sample(5000, 20);
sample(5000, 90);
sample(2000, 90);
sample(6000, 95);
sample(7000, 20);
sample(8000, 25);
sample(30000, 25);
const motion = driveMotion('me', id, now + 30000);
assert.deepEqual(motion, { startedAt: start, peakKmh: 90, recordedMeters: 123, averageKmh: 74 });
assert.equal(driveMotion('other', id, now + 30000), null);
assert.equal(driveMotion('me', 'elsewhere', now + 30000), null);
assert.equal(elapsedSeconds(start, start), null);
assert.equal(elapsedSeconds(null, start), null);
assert.equal(clockLabel(3661), '01:01:01');
const input = { motion, startedAt: start, completedAt: new Date(now + 3661000).toISOString(), planMeters: 98300, planSeconds: 1000 };
const actual = storyMetrics(input, 'ru-RU');
assert.equal(actual.duration, '01:01:01');
assert.equal(actual.plannedTime, false);
assert.equal(actual.distance, '0,1');
assert.equal(actual.recorded, true);
assert.equal(actual.peak, 90);
const planned = storyMetrics({ ...input, motion: null, startedAt: null }, 'en');
assert.equal(planned.duration, '00:16:40');
assert.equal(planned.plannedTime, true);
assert.equal(planned.distance, '98.3');
assert.equal(planned.recorded, false);
assert.equal(planned.peak, null, 'Do not calculate a peak from a planned route');
assert.equal(planned.average, null);
assert.equal(driveMotion('me', id, now + 13 * 3600000), null, 'Statistics expire');
sample(40000, 12);
clearDriveMotion();
assert.equal(driveMotion('me', id, now + 41000), null, 'Sign out clears personal statistics');
assert.match(readFileSync('app/_layout.tsx', 'utf8'), /SIGNED_OUT[\s\S]{0,100}clearDriveMotion\(\)/);
const editor = readFileSync('src/features/social/DriveStory.tsx', 'utf8');
assert.match(editor, /displayed === photo.key/);
assert.match(editor, /<TransparencyGrid[\s\S]*ref=\{canvas\}[\s\S]*<Image [\s\S]*<DriveHud/);
assert.doesNotMatch(editor, /\.upload\(|requestMediaLibraryPermissionsAsync|exif: true/);
console.log('PASS · personal GPS statistics, peak outliers, gap handling, elapsed time, private PNG and planned data fallback');
