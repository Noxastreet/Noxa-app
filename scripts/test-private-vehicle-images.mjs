import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync('src/features/garage/vehicleImages.ts', 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const calls = [];
let emptyRemove = false;
const fakeSupabase = {
  storage: {
    from(bucket) {
      return {
        async createSignedUrl(path, ttl) {
          calls.push({ bucket, path, ttl });
          return { data: { signedUrl: `https://signed.test/${bucket}/${path}?token=temporary` }, error: null };
        },
        async remove(paths) {
          calls.push({ bucket, paths });
          return { data: emptyRemove ? [] : paths.map(name => ({ name })), error: null };
        },
      };
    },
  },
};
const module = { exports: {} };
new Function('require', 'module', 'exports', output)(
  (id) => {
    assert.equal(id, '@/src/lib/supabase');
    return { supabase: fakeSupabase };
  },
  module,
  module.exports,
);
const {
  getVehicleImageStorageRef,
  getOwnedVehicleImageStorageRef,
  resolveVehicleCoverUrl,
  resolveVehicleCoverUrls,
  removeOwnedVehicleImage,
  PRIVATE_VEHICLE_IMAGES_BUCKET,
  PUBLIC_VEHICLE_IMAGES_BUCKET,
} = module.exports;

const userId = 'user-123';
const path = `${userId}/cover-1.jpg`;
const publicUrl = `https://project.test/storage/v1/object/public/${PUBLIC_VEHICLE_IMAGES_BUCKET}/${path}`;
const privateRef = `private://${path}`;

assert.deepEqual(getVehicleImageStorageRef(publicUrl), { bucket: PUBLIC_VEHICLE_IMAGES_BUCKET, path });
assert.deepEqual(getVehicleImageStorageRef(privateRef), { bucket: PRIVATE_VEHICLE_IMAGES_BUCKET, path });
assert.deepEqual(getOwnedVehicleImageStorageRef(privateRef, userId), { bucket: PRIVATE_VEHICLE_IMAGES_BUCKET, path });
assert.equal(getOwnedVehicleImageStorageRef(privateRef, 'another-user'), null);
assert.equal(await resolveVehicleCoverUrl(publicUrl), publicUrl);
assert.match(await resolveVehicleCoverUrl(privateRef), /vehicle-images-private\/user-123\/cover-1\.jpg\?token=temporary/);
assert.deepEqual(calls[0], { bucket: PRIVATE_VEHICLE_IMAGES_BUCKET, path, ttl: 3600 });
const rows = await resolveVehicleCoverUrls([{ id: 'private', cover_image_url: privateRef }, { id: 'public', cover_image_url: publicUrl }]);
assert.match(rows[0].cover_image_url, /token=temporary/);
assert.equal(rows[1].cover_image_url, publicUrl);
assert.equal(await removeOwnedVehicleImage(privateRef, userId), true);
assert.deepEqual(calls.at(-1), { bucket: PRIVATE_VEHICLE_IMAGES_BUCKET, paths: [path] });
emptyRemove = true;
assert.equal(await removeOwnedVehicleImage(privateRef, userId), false);
console.log('Private vehicle image resolver, signed URL and owner-scoped cleanup PASS (10 checks).');
