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
