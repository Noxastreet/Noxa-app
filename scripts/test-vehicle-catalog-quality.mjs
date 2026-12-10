import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const cache = new Map();
const inserts = [];
let authReads = 0, uploads = 0;
const mock = { supabase: {
  auth: { getUser: async () => { authReads++; return {data:{user:{id:'test-user'}},error:null}; } },
  from(table) { assert.equal(table,'vehicles'); return { insert(row) { inserts.push(row); return {select:()=>({single:async()=>({data:{id:'test-vehicle'},error:null})})}; } }; },
  storage: { from() { return { upload: async()=>{uploads++;return {error:null};}, getPublicUrl:()=>({data:{publicUrl:'https://synthetic.invalid/cover'}}),remove:async()=>({error:null}) }; } },
}};
function load(file) {
  file=path.resolve(file);
  if(cache.has(file)) return cache.get(file).exports;
  const module={exports:{}}; cache.set(file,module);
  const compiled=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','exports','module',compiled)(id=>{
    if(id==='@/src/lib/supabase')return mock;
    return load(id.startsWith('@/') ? path.resolve(id.slice(2)+'.ts') : path.resolve(path.dirname(file),id+'.ts'));
  },module.exports,module);
  return module.exports;
}
const registry=load('src/data/vehicleCatalogRegistry.ts');
const {VEHICLE_CATALOG_YEAR}=load('src/data/vehicleCatalog.ts');
const {normalizeManualVehicleIdentity,resolveVehiclePickerIdentity}=load('src/features/garage/vehicle-picker/identity.ts');
const {createVehicleFromPicker}=load('src/features/garage/vehicleQuickAdd.ts');
const {getVehicleMakeLogo}=load('src/data/vehicleMakeArtwork.ts');
let models=0, generations=0;
for(const type of registry.supportedVehicleTypes){
  const makes=registry.getCatalogForVehicleType(type);
  const makeIds=new Set();
  for(const make of makes){
    assert.ok(make.id && make.name && make.models.length);
    assert.ok(!makeIds.has(make.id));makeIds.add(make.id);
    const modelIds=new Set();
    for(const model of make.models){
      models++;
      assert.ok(model.id && model.name);
      assert.ok(!modelIds.has(model.id),make.id+'/'+model.id);modelIds.add(model.id);
      const years=registry.getCatalogVehicleYears(type,make.id,model.id);
      assert.ok(years.length>0,make.id+'/'+model.id);
      assert.equal(new Set(years).size,years.length);
      assert.ok(years.every(y=>Number.isInteger(y)&&y>=1886&&y<=VEHICLE_CATALOG_YEAR));
      for(const range of model.yearRanges) {
        assert.ok(Number.isInteger(range.from)&&range.from>=1886&&range.from<=VEHICLE_CATALOG_YEAR);
        assert.ok(range.to===null || (Number.isInteger(range.to)&&range.to>=range.from&&range.to<=VEHICLE_CATALOG_YEAR));
      }
      const genIds=new Set();
      for(const gen of model.generations??[]){
        generations++;
        assert.ok(!genIds.has(gen.id));genIds.add(gen.id);
        const genYears=registry.getCatalogVehicleYears(type,make.id,model.id,gen.id);
        assert.ok(genYears.length>0&&genYears.every(y=>y>=1886&&y<=VEHICLE_CATALOG_YEAR));
      }
    }
  }
}
assert.deepEqual(registry.getCatalogVehicleYears('car','volkswagen','golf','mk1'),Array.from({length:10},(_,i)=>1983-i));
assert.ok(registry.getCatalogVehicleYears('car','opel','astra','h').includes(2009));
assert.ok(!registry.getCatalogVehicleYears('car','opel','astra','h').includes(2015));
console.log('Catalog structural audit PASS: '+models+' models and '+generations+' generations across cars and motorcycles.');
for(const id of ['volkswagen','bmw','audi']){
  const uri=getVehicleMakeLogo(id);
  assert.ok(uri.startsWith('data:image/png;base64,'));
  const png=Buffer.from(uri.split(',')[1],'base64');
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),96);
  assert.ok(png.readUInt32BE(20)>0);
  assert.ok(png.subarray(-12,-8).equals(Buffer.from([0,0,0,0])));
  assert.equal(png.subarray(-8,-4).toString(),'IEND');
}
for(const id of ['unknown','toString','__proto__','opel'])assert.equal(getVehicleMakeLogo(id),null);
console.log('Three local emblems decode as PNG; unknown brands use fallback.');
assert.deepEqual(normalizeManualVehicleIdentity('  Opel  ','  Astra   Classic ', '2009'),{brand:'Opel',model:'Astra Classic',year:2009});
for(const v of [['','Astra','2009'],['Opel','','2009'],['Opel','Astra','2009.5'],['Opel','Astra','2100'],['Opel','Astra','1885'],['x'.repeat(61),'Astra','2009']])assert.equal(normalizeManualVehicleIdentity(...v),null);
const manual={vehicleType:'car',makeId:null,modelId:null,generationId:null,year:2009,manualIdentity:{brand:'  Opel ',model:'Astra Classic'}};
assert.equal(resolveVehiclePickerIdentity({...manual,makeId:'opel'}),null);
assert.equal(resolveVehiclePickerIdentity({...manual,vehicleType:'plane'}),null);
const input={color:{name:'Black',hex:'#000000'},coverAsset:null,selection:manual};
assert.equal(await createVehicleFromPicker(input),'test-vehicle');
assert.deepEqual([inserts[0].brand,inserts[0].model,inserts[0].year,inserts[0].catalog_make_id,inserts[0].catalog_model_id,inserts[0].catalog_generation_id],['Opel','Astra Classic',2009,null,null,null]);
assert.equal(inserts[0].owner_id,'test-user');
const catalog={vehicleType:'car',makeId:'opel',modelId:'astra',generationId:'h',year:2009};
await createVehicleFromPicker({...input,selection:catalog});
assert.deepEqual([inserts[1].brand,inserts[1].model,inserts[1].catalog_make_id,inserts[1].catalog_generation_id],['Opel','Astra','opel','h']);
const before=authReads;
await assert.rejects(createVehicleFromPicker({...input,selection:{...manual,year:1800}}),/no longer valid/);
assert.equal(authReads,before);
await assert.rejects(createVehicleFromPicker({...input,coverAsset:{uri:'fake',mimeType:'image/jpeg',fileSize:7*1024*1024}}),/smaller than 6 MB/);
assert.equal(uploads,0);assert.equal(inserts.length,2);
const picker=fs.readFileSync('src/features/garage/vehicle-picker/VehiclePicker.tsx','utf8');
assert.equal((picker.match(/<ManualEntryAction onPress=\{openManual\}/g)||[]).length,3);
assert.match(picker,/manualIdentity: \{ brand: manualValue.brand, model: manualValue.model \}/);
const finalize=fs.readFileSync('src/features/garage/vehicle-picker/VehicleFinalizeFlow.tsx','utf8');
assert.match(finalize,/if \(!selectedColor \|\| saving.current \|\| coverFailed\) return/);
assert.match(finalize,/onPhotoError=\{setFailedCoverUri\}/);
console.log('Manual identity, unchanged catalog IDs, authenticated save, missing-year fallback and photo rejection PASS.');
