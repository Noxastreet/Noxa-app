import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  return module.exports;
}
const motion = load('src/features/group-drive/runtime/peerMarkerMotion.ts');
const voice = load('src/features/group-drive/runtime/navigationVoice.ts');
const a = { user_id: 'a', latitude: 40.64, longitude: 22.94, label: 'A', avatar_url: null };
const b = { ...a, latitude: 40.6408 };
const c = { ...a, latitude: 40.641 };
let state = motion.reconcilePeerMarkers(new Map(), [a], 1000, false);
assert.deepEqual(motion.samplePeerMarkers(state, 1000), [a]);
state = motion.reconcilePeerMarkers(state, [b], 1100, false);
assert.deepEqual(motion.samplePeerMarkers(state, 1100), [a]);
const mid = motion.samplePeerMarkers(state, 1340)[0];
assert.ok(mid.latitude > a.latitude && mid.latitude < b.latitude);
assert.ok(motion.hasPeerMarkerMotion(state, 1340));
const repeated = motion.reconcilePeerMarkers(state, [{ ...b }], 1340, false);
assert.equal(repeated.get('a').start, 1100, 'Identical snapshots must not restart motion');
assert.deepEqual(motion.samplePeerMarkers(repeated, 1580), [b]);
assert.equal(motion.hasPeerMarkerMotion(repeated, 1580), false);
const interrupted = motion.reconcilePeerMarkers(state, [c], 1340, false);
assert.equal(motion.samplePeerMarkers(interrupted, 1340)[0].latitude, mid.latitude);
assert.deepEqual(motion.samplePeerMarkers(interrupted, 2000), [c]);
assert.deepEqual(motion.samplePeerMarkers(motion.reconcilePeerMarkers(state, [], 1340, false), 1340), []);
assert.deepEqual(motion.samplePeerMarkers(motion.reconcilePeerMarkers(state, [c], 1340, true), 1340), [c]);
const stale = { ...c, is_dimmed: true };
assert.deepEqual(motion.samplePeerMarkers(motion.reconcilePeerMarkers(state, [stale], 1340, false), 1340), [stale]);
const jump = { ...a, latitude: 41 };
assert.deepEqual(motion.samplePeerMarkers(motion.reconcilePeerMarkers(state, [jump], 1340, false), 1340), [jump]);
const before = { ...a, longitude: 179.9999 };
const after = { ...a, longitude: -179.9999 };
assert.deepEqual(motion.samplePeerMarkers(motion.reconcilePeerMarkers(motion.reconcilePeerMarkers(new Map(), [before], 0, false), [after], 100, false), 100), [after]);

const base = { sessionKey: 'group:room:1', available: true, arrived: false, maneuver: { key: 'turn', instruction: 'Turn left', distanceMeters: 200 } };
const prompt = (guidance, language) => voice.selectVoicePrompt(voice.emptyVoiceHistory(), guidance, true, language).prompt;
assert.equal(prompt(base, 'ru').language, 'en', 'English provider instructions must retain a suitable voice');
assert.equal(prompt({ ...base, maneuver: { ...base.maneuver, instruction: 'Поверните налево' } }, 'ru').text, 'Через 200 метров, Поверните налево');
assert.equal(prompt({ ...base, maneuver: { ...base.maneuver, instruction: 'Στρίψτε αριστερά' } }, 'el').text, 'Σε 200 μέτρα, Στρίψτε αριστερά');
assert.equal(prompt({ ...base, arrived: true }, 'ru').text, 'Вы прибыли.');
assert.equal(prompt({ ...base, arrived: true }, 'el').language, 'el');
assert.equal(voice.voiceLocale('el'), 'el-GR');
const layer = fs.readFileSync('src/features/group-drive/DriveTogetherMapLayer.tsx', 'utf8');
assert.match(layer, /location\.driveSessionId === roomId/);
assert.match(layer, /participant\.status === 'active'/);
assert.match(layer, /peerMotionRef\.current\.motions !== motions/);
assert.match(layer, /searchMapboxPlaces\(query, searchLocationRef\.current, \{ signal: controller\.signal, language \}\)/);
assert.match(layer, /controller\.abort\(\)/);
assert.match(layer, /\[composerMode, language, searchQuery, t\]/);
const nav = fs.readFileSync('src/features/group-drive/runtime/useQuickDriveNavigation.ts', 'utf8');
assert.match(nav, /if \(progressInFlightRef\.current\) return;/);
assert.match(nav, /finally \{\s*progressInFlightRef\.current = false;/);
assert.match(nav, /!publishProgressEnabled/);
console.log('Navigation stability: bounded peer rendering, cancellation, single-flight publishing and localized speech checks passed.');

assert.match(nav, /routingAbortRef\.current\?\.abort\(\)/);
assert.match(nav, /\], controller\.signal\)/);
assert.match(nav, /setProjection\(onRoad \? nextProjection : null\)/);
assert.match(nav, /if \(onRoad\) void publishProgressRef\.current/);
assert.match(nav, /Math\.min\(60_000, 8_000 \* 2 \*\*/);
const api = fs.readFileSync('src/features/group-drive/api.ts','utf8');
assert.match(api, /setTimeout\(abort, 15_000\)/);
assert.match(api, /!isPlausibleRoadGeometry\(points, data\.coordinates, data\.distanceMeters\)/);
const map = fs.readFileSync('app/(tabs)/index.tsx','utf8');
assert.match(map,/navigationActive \? 50 : 100/);
assert.match(map,/isPlausibleRoadGeometry\(\[origin, selectedEvent\], data\.coordinates, data\.distanceMeters\)/);
console.log('PASS: group cancellation, timeout, retry bounds, off-route progress and shared route validation contracts');
