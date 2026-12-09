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
