import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const cache = new Map();
function load(file) {
  file=path.resolve(file);
  if(cache.has(file)) return cache.get(file).exports;
  const module={exports:{}}; cache.set(file,module);
  const compiled=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','exports','module',compiled)(id=>load(path.resolve(path.dirname(file),id+'.ts')),module.exports,module);
  return module.exports;
}
const c=load('src/data/completeVehicleCatalog.ts');
assert.deepEqual(c.findVehicleCatalogIdentityIssues(),[]);
for (const [make,models] of [['byd',['atto-3','dolphin','seal','seal-u','han','tang']],['mg',['zs-ev','mg4']],['polestar',['2','3','4']]]) {
  assert.ok(c.getCompleteVehicleMake(make));
  for(const model of models) {assert.ok(c.getCompleteVehicleModel(make,model));assert.ok(c.getCompleteVehicleYears(make,model).length>0);}
}
console.log('Expanded catalog PASS: '+c.completeVehicleCatalog.length+' makes, no duplicate IDs; 11 new models available');

const greek=load('src/data/vehicleCatalogPhase5.ts').vehicleCatalogPhase5;
assert.equal(greek.length,20);
assert.equal(greek.reduce((sum,make)=>sum+make.models.length,0),63);
const registry=load('src/data/vehicleCatalogRegistry.ts');
assert.equal(registry.getCatalogForVehicleType('car').length,90);
for (const make of greek) {
  assert.equal(registry.getCatalogVehicleMake('car',make.id)?.name,make.name);
  for (const model of make.models) {
    assert.equal(registry.getCatalogVehicleModel('car',make.id,model.id)?.name,model.name);
    const years=registry.getCatalogVehicleYears('car',make.id,model.id);
    assert.ok(years.length>0,make.id+'/'+model.id);
    assert.ok(years.includes(model.yearRanges[0].from));
    const last=model.yearRanges[0].to;
    if(last!==null) { assert.ok(years.includes(last)); assert.ok(!years.includes(last+1)); }
  }
}
console.log('Greek catalog PASS: 20 additional makes, 63 models; registry and year ranges verified');

const global=load('src/data/vehicleCatalogPhase6.ts').vehicleCatalogPhase6;
assert.equal(global.length,20);
assert.equal(global.reduce((sum,make)=>sum+make.models.length,0),90);
for (const make of global) {
  assert.equal(registry.getCatalogVehicleMake('car',make.id)?.name,make.name);
  for(const model of make.models){
    assert.equal(registry.getCatalogVehicleModel('car',make.id,model.id)?.name,model.name);
    const years=registry.getCatalogVehicleYears('car',make.id,model.id);
    assert.ok(years.length>0,make.id+'/'+model.id);
    assert.equal(new Set(years).size,years.length);
    for (const range of model.yearRanges) {
      assert.ok(years.includes(range.from));
      if(range.to!==null) assert.ok(years.includes(range.to));
    }
    for(const year of years) assert.ok(model.yearRanges.some(r=>year>=r.from&&year<=(r.to??c.VEHICLE_CATALOG_YEAR)));
  }
}
console.log('Global catalog PASS: 20 additional makes, 90 new models, 90 total car makes');

// The expansion must preserve the identity and exact contents of every curated model.
const baseCatalog=['vehicleCatalog','vehicleCatalogPhase2','vehicleCatalogPhase3','vehicleCatalogPhase4','vehicleCatalogPhase5','vehicleCatalogPhase6'].flatMap(name=>load('src/data/'+name+'.ts')[name]);
const expansion=load('src/data/vehicleModelExpansion.ts').vehicleModelExpansion;
// Preserve a meaningful plus sign in model names (C-HR vs C-HR+).
const normalize=s=>s.normalize('NFKD').toLowerCase().replace(/\+/g,'plus').replace(/[^a-z0-9]/g,'');
assert.equal(baseCatalog.length,90);
assert.equal(baseCatalog.reduce((n,m)=>n+m.models.length,0),594);
assert.equal(Object.keys(expansion).length,64);
assert.equal(Object.values(expansion).reduce((n,m)=>n+m.length,0),942);
assert.equal(c.completeVehicleCatalog.reduce((n,m)=>n+m.models.length,0),1536);
assert.deepEqual(c.findVehicleCatalogIdentityIssues(),[]);
for(const make of baseCatalog){
  const final=registry.getCatalogVehicleMake('car',make.id);
  assert.ok(final);
  assert.deepEqual(final.models.slice(0,make.models.length),make.models);
  const known=new Set(make.models.flatMap(model=>[normalize(model.id),normalize(model.name)]));
  for(const model of expansion[make.id]??[]){
    assert.ok(!known.has(normalize(model.name)),make.id+'/'+model.name);
    known.add(normalize(model.name));
    assert.deepEqual(registry.getCatalogVehicleModel('car',make.id,model.id),model);
    const available=registry.getCatalogVehicleYears('car',make.id,model.id);
    assert.ok(available.length>0);
    assert.ok(available.every(y=>Number.isInteger(y)&&y>=1886&&y<=c.VEHICLE_CATALOG_YEAR));
    assert.equal(new Set(available).size,available.length);
    for(const range of model.yearRanges) {
      assert.ok(Number.isInteger(range.from)&&Number.isInteger(range.to)&&range.from<=range.to);
      assert.ok(available.includes(range.from)&&available.includes(range.to));
    }
  }
}
assert.ok(Object.keys(expansion).every(id=>baseCatalog.some(m=>m.id===id)));
console.log('Model expansion PASS: 90 makes, 1536 total models, 942 additions across 64 makes; all 594 previous models preserved.');

const greekNameplates = [
  ['fiat', 'grande-panda', 'Grande Panda', [2026, 2025]],
  ['opel', 'frontera', 'Frontera', [2026, 2025, ...Array.from({ length: 14 }, (_, index) => 2004 - index)]],
  ['toyota', 'c-hr-plus', 'C-HR+', [2026]],
  ['mg', 'zs-max', 'ZS Max', [2026, 2025]],
];
for (const [make, id, label, expectedYears] of greekNameplates) {
  assert.equal(registry.getCatalogVehicleModel('car', make, id)?.name, label);
  assert.deepEqual([...registry.getCatalogVehicleYears('car', make, id)].sort((a, b) => b - a), expectedYears);
  assert.equal(registry.getCatalogVehicleMake('car', make).models.filter((model) => model.name === label).length, 1);
}
assert.equal(registry.getCatalogVehicleModel('car', 'toyota', 'c-hr')?.name, 'C-HR');
assert.equal(registry.getCatalogVehicleModel('car', 'mg', 'zs')?.name, 'ZS');
assert.ok(registry.getCatalogVehicleModel('car', 'mg', 'zs-ev'));
console.log('Greek nameplates PASS: all four selectable; C-HR, ZS and ZS EV unchanged.');
