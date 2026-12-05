// Offline deterministic synthetic workload. No credentials, real accounts,
// network calls, database writes or production traffic. Measures JavaScript
// feature construction/serialization, NOT native Mapbox GPU/FPS or Supabase.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';

function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  return module.exports;
}
const { createDriverFeatureCollection } = load('src/features/mapbox/geojson.ts');
const broadcast = load('src/features/map/liveDriverBroadcast.ts');
const motion = load('src/features/group-drive/runtime/peerMarkerMotion.ts');
const home = fs.readFileSync('app/(tabs)/index.tsx','utf8');
const map = fs.readFileSync('src/features/mapbox/MapboxLiveMap.tsx','utf8');
const integer = (source, name) => Number(source.match(new RegExp('const '+name+' = ([\\d_]+);'))?.[1].replaceAll('_',''));
const cap = integer(home, 'MAX_MAP_DRIVERS');
const clusterLimit = integer(map, 'DRIVER_CLUSTER_LIMIT');
const channels = broadcast.MAX_LIVE_DRIVER_CHANNELS;
const sendMs = broadcast.DRIVER_BROADCAST_SEND_MS;
const tickMs = broadcast.DRIVER_BROADCAST_ANIMATION_TICK_MS;
const dbWriteMs = integer(home,'DRIVER_LOCATION_MIN_WRITE_MS');
const pollMs = 15000;
assert.equal(cap,200);
assert.equal(clusterLimit,80);
assert.equal(channels,80);
assert.equal(sendMs,2000);
assert.equal(tickMs,100);
assert.equal(dbWriteMs,30000);
assert.match(home,/DRIVER_LIST_REFRESH_MS = 15 \* 1000/);
assert.match(home,/\.limit\(MAX_MAP_DRIVERS\)/);
assert.match(home,/\.slice\(0, MAX_LIVE_DRIVER_CHANNELS\)/);
assert.match(map,/cluster=\{shouldClusterDrivers\}/);
assert.match(map,/activeDrivers\.length >= DRIVER_CLUSTER_LIMIT/);

const baseTime = Date.UTC(2026,0,1);
const id = n => '00000000-0000-4000-8000-'+String(n+1).padStart(12,'0');
function driver(n, timeMs) {
  const t = timeMs / 1000;
  // Fictional grid, no actual users or observed movement.
  return {user_id:id(n),label:'Synthetic '+n,avatar_url:null,
    latitude: 0.1 + (n%20)*0.0007 + Math.sin(t*0.015+n)*0.002,
    longitude: 0.1 + Math.floor(n/20)*0.0007 + Math.cos(t*0.015+n)*0.002};
}
function summary(samples) {
  const sorted = [...samples].sort((a,b)=>a-b);
  const at = p => +sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))].toFixed(3);
  return { p50Ms: at(.50), p95Ms: at(.95), p99Ms: at(.99), maxMs: +sorted.at(-1).toFixed(3) };
}
function benchmark(users, allFast = false) {
  const visible = Math.min(cap, users);
  const fast = allFast ? visible : Math.min(channels,visible);
  let rows = Array.from({length:visible},(_,n)=>driver(n,0));
  let motions = new Map(), payloads=0, bytes=0;
  const samples=[];
  const selected=id(0);
  for(let time=0;time<=60000;time+=tickMs) {
    const start = performance.now();
    if(time%pollMs===0) rows = Array.from({length:visible},(_,n)=>driver(n,time));
    if(time%sendMs===0) {
      for(let n=0;n<fast;n++) {
        const d=driver(n,time);
        const wire=JSON.stringify({user_id:d.user_id,latitude:d.latitude,longitude:d.longitude,updated_at:new Date(baseTime+time).toISOString()});
        const parsed=broadcast.parseDriverBroadcastPayload(JSON.parse(wire));
        assert.ok(parsed);
        const from=rows[n];
        motions.set(n,{from,to:parsed,start:time});
        payloads++;
      }
    }
    const next=rows.slice();
    for(const [n,target] of motions) {
      const progress=Math.min(1,(time-target.start)/broadcast.DRIVER_BROADCAST_ANIMATION_MS);
      const point=broadcast.interpolateDriverPoint(target.from,target.to,progress);
      next[n]={...next[n],...point};
      if(progress>=1) motions.delete(n);
    }
    rows=next;
    const features=createDriverFeatureCollection(rows,selected);
    assert.equal(features.features.length, visible);
    assert.equal(features.features.filter(f=>f.properties.selected).length,1);
    bytes=Buffer.byteLength(JSON.stringify(features));
    // Include payload parsing, interpolation, feature allocation and bridge
    // serialization; assertions add a small amount of overhead.
    samples.push(performance.now()-start);
  }
  assert.equal(new Set(rows.map(r=>r.user_id)).size,visible);
  assert.ok(rows.every(r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)));
  return {users,mode:allFast?'stress: all visible move at broadcast cadence':'configured client',
    visible,fast,clustered:visible>=clusterLimit,simulatedSeconds:60,ticks:samples.length,receivedPayloads:payloads,
    featureCollectionBytes:bytes, ...summary(samples)};
}
const cases=[50,200,500,1000].map(n=>benchmark(n));
cases.push(benchmark(200,true));

const peerSamples=[];
let prior=new Map();
for(let t=0;t<=10000;t+=motion.PEER_MARKER_TICK_MS) {
  const start=performance.now();
  if(t===0 || t%400===0) prior=motion.reconcilePeerMarkers(prior,Array.from({length:8},(_,n)=>driver(n,t)),t,false);
  const display=motion.samplePeerMarkers(prior,t);
  assert.equal(display.length,8);
  peerSamples.push(performance.now()-start);
}
assert.equal(motion.reconcilePeerMarkers(prior,[],11000,false).size,0);

const fanout=[50,200,500,1000].map(users=>({
  users,
  maxRemoteSubscriptionsPerClient:Math.min(channels,users-1),
  approximateBroadcastPublishesPerSecond:users/(sendMs/1000),
  theoreticalMaxBroadcastDeliveriesPerSecond:users*Math.min(channels,users-1)/(sendMs/1000),
  configuredForegroundPresenceWritesPerSecond:users/(dbWriteMs/1000),
  scheduledDriverListPollsPerSecond:users/(pollMs/1000),
  caveat:'Upper-bound fully co-located visible foreground scenario; ignores protocol/authorization overhead, reconnects, initial loads, other features and background publishing. Not a measured hosted service result.'
}));
const report={scope:'offline JavaScript only',cases,peer8:{...summary(peerSamples)},fanout,
  nativeDevice:'NOT TESTED',hostedBackend:'NOT TESTED',networkLatency:'NOT TESTED'};
console.log(JSON.stringify(report,null,2));
fs.writeFileSync('noxa-load-report.json',JSON.stringify(report,null,2)+'\n');
console.log('PASS: deterministic capacity and data-path assertions. No native FPS or backend throughput claim.');
