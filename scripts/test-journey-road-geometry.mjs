import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync('src/features/onboarding/journeyRouteGeometry.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function('exports', 'module', js)(mod.exports, mod);
const { DEMO_ORIGIN: a, DEMO_DESTINATION: b, parseJourneyRoute, positionAtDistance, convoyPositions } = mod.exports;
// Synthetic L-shaped unit test, NOT displayed on the map.
const corner = [b[0], a[1]];
const coords = [a, corner, b];
const payload = { code:'Ok', routes:[{geometry:{type:'LineString', coordinates:coords},distance:810}], waypoints:[{location:a},{location:b}] };
const r = parseJourneyRoute(payload);
assert.ok(r, 'valid bent geometry accepted');
assert.deepEqual(positionAtDistance(r,0), a);
assert.deepEqual(positionAtDistance(r,r.length), b);
assert.deepEqual(positionAtDistance(r,r.cumulative[1]), corner);
for(let i=0;i<=100;i++){
  const points=convoyPositions(r,i/100);
  assert.equal(points.length,3);
  for (const {heading} of points) assert.ok(Number.isFinite(heading) && heading >= 90 && heading <= 180);
  assert.equal(new Set(points.map(p => p.coordinate.join(','))).size, 3);
  for(const {coordinate:p} of points) assert.ok(Math.abs(p[1]-a[1])<1e-10 || Math.abs(p[0]-b[0])<1e-10,'marker never cuts diagonal across the turn');
}
assert.equal(convoyPositions(r,0)[1].heading,90);
assert.equal(convoyPositions(r,1)[1].heading,180);
assert.equal(parseJourneyRoute({...payload,code:'NoRoute'}),null);
assert.equal(parseJourneyRoute({...payload,routes:[{geometry:{type:'LineString',coordinates:[a,b]},distance:810}]}),null);
assert.equal(parseJourneyRoute({...payload,waypoints:[{location:[0,0]},{location:b}]}),null);
const loader=fs.readFileSync('src/features/onboarding/loadJourneyRoute.ts','utf8');
for(const parameter of ['mapbox/driving/','geometries=geojson','overview=full','radiuses=80;80','DEMO_ORIGIN','DEMO_DESTINATION']) assert.ok(loader.includes(parameter),parameter);
assert.ok(!/LocationPuck|supabase|request.*Permissions|getCurrentPosition|watchPosition/i.test(loader));
console.log('Journey road geometry: full route, snapped endpoints, no shortcuts, invalid data rejection PASS');
