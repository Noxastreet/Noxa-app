import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run the real Edge handlers with synthetic provider responses. No network or user coordinates.
const origin = {latitude:40,longitude:22};
const destination = {latitude:40.01,longitude:22.01};
const valid = [[22,40],[22.005,40.005],[22.01,40.01]];
const distant = [[22.02,40],[22.01,40.01]];
const malformed = [[null,40],[22.01,40.01]];
for (const name of ['drive-route','event-route']) {
  let handler;
  let primary, secondary, calls;
  const code = ts.transpileModule(fs.readFileSync('supabase/functions/'+name+'/index.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const env = {SUPABASE_URL:'https://synthetic.invalid',SUPABASE_ANON_KEY:'synthetic',MAPBOX_ACCESS_TOKEN:'synthetic',OPENROUTESERVICE_API_KEY:'synthetic'};
  const mockFetch = async (input, options) => {
    const url = new URL(input);
    if(url.hostname==='synthetic.invalid') return new Response('{}',{status:200});
    calls.push(url.href);
    if(url.hostname==='api.mapbox.com'){
      assert.ok(url.pathname.startsWith('/directions/v5/mapbox/driving-traffic/'));
      assert.equal(url.searchParams.get('radiuses'),'80;80');
      return Response.json(primary);
    }
    assert.equal(url.hostname,'api.openrouteservice.org');
    assert.equal(url.pathname,'/v2/directions/driving-car/geojson');
    assert.deepEqual(JSON.parse(options.body).radiuses,[80,80]);
    return Response.json(secondary);
  };
  new Function('require','exports','Deno','fetch',code)(
    id=>{assert.equal(id,'@supabase/supabase-js/cors');return {corsHeaders:{}};},
    {}, {env:{get:k=>env[k]},serve:fn=>{handler=fn;}}, mockFetch
  );
  const mapbox = (coords, distance=1400, duration=100)=>({code:'Ok',routes:[{geometry:{type:'LineString',coordinates:coords},distance,duration}]});
  const ors = (coords)=>({features:[{geometry:{type:'LineString',coordinates:coords},properties:{summary:{distance:1400,duration:100}}}]});
  const run = async (p,s)=>{
    primary=p;secondary=s;calls=[];
    const body = name==='drive-route'?{points:[origin,destination]}:{origin,destination};
    const res = await handler(new Request('https://synthetic.invalid',{method:'POST',headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'},body:JSON.stringify(body)}));
    return {status:res.status,data:await res.json(),count:calls.length};
  };
  let r = await run(mapbox(valid),ors(valid));
  assert.equal(r.status,200);assert.equal(r.data.provider,'mapbox-driving-traffic');assert.equal(r.count,1);
  r=await run(mapbox(distant),ors(valid));
  assert.equal(r.status,200);assert.equal(r.data.provider,'openrouteservice-fastest');assert.equal(r.count,2);
  r=await run({code:'NoSegment'},ors(distant));
  assert.equal(r.status,404);assert.equal(r.count,2);
  r=await run(mapbox(malformed),ors(malformed));
  assert.equal(r.status,404);
  r=await run(mapbox(valid,0),ors(distant));
  assert.equal(r.status,404);
  r=await run(mapbox(valid,1400,-1),ors(distant));
  assert.equal(r.status,404);
  r=await run(mapbox([...valid].reverse()),ors(distant));
  assert.equal(r.status,404);
  console.log(name+' driving-route safety: PASS (7 mocked scenarios)');
}
