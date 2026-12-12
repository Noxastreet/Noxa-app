import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const status = JSON.parse(input);
const api = new URL(status.API_URL);
assert.equal(api.origin, 'http://127.0.0.1:54321', 'Local CLI endpoint only');
const key = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
assert.ok(key, 'Local public client key is required');
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const pub = 'vehicle-images', priv = 'vehicle-images-private';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHv8AAAAASUVORK5CYII=', 'base64');
const anonymous = createClient(api.href, key, options);

function ok(result, label) {
  assert.equal(result.error, null, label + ': ' + (result.error?.message ?? ''));
  return result.data;
}
function denied(result, label) {
  assert.ok(result.error || !result.data, label + ' unexpectedly succeeded');
}
async function account(label) {
  const client = createClient(api.href, key, options);
  const credentials = { email: label + '-' + randomUUID() + '@example.test', password: 'LocalTest-' + randomUUID() };
  const signed = ok(await client.auth.signUp(credentials), 'local synthetic signup');
  assert.ok(signed.session && signed.user, 'Local email confirmation must be disabled');
  return { client, id: signed.user.id };
}
async function upload(client, bucket, path) {
  const data = ok(await client.storage.from(bucket).upload(path, png, { contentType: 'image/png', upsert: false }), 'upload');
  assert.equal(data.path, path);
}
async function remove(client, bucket, path) {
  const removed = ok(await client.storage.from(bucket).remove([path]), 'remove');
  assert.equal(removed.length, 1, 'Expected one confirmed deletion');
}
async function checkUrl(url, expected, label) {
  const target = new URL(url);
  assert.equal(target.origin, api.origin);
  const response = await fetch(target, { cache: 'no-store' });
  assert.equal(response.ok, expected, label + ' HTTP ' + response.status);
  if (expected) assert.ok(Buffer.from(await response.arrayBuffer()).equals(png));
}
const owner = await account('owner');
const other = await account('other');
const oldPath = owner.id + '/old.png';
const newPath = owner.id + '/private.png';
const orphanPath = owner.id + '/unlinked.png';

await upload(owner.client, pub, oldPath);
const oldUrl = owner.client.storage.from(pub).getPublicUrl(oldPath).data.publicUrl;
await checkUrl(oldUrl, true, 'public photo accessible');
const vehicle = ok(await owner.client.from('vehicles').insert({
  owner_id: owner.id, brand: 'QA', model: 'Synthetic', horsepower: 100, color: 'Black',
  cover_image_url: oldUrl, is_public: true,
}).select('id').single(), 'create vehicle');
const visible = ok(await other.client.from('vehicles').select('id').eq('id', vehicle.id).maybeSingle(), 'public row');
assert.equal(visible.id, vehicle.id);
const attack = await other.client.storage.from(pub).remove([oldPath]);
assert.ok(attack.error || attack.data?.length === 0, 'Foreign public deletion');
await checkUrl(oldUrl, true, 'public photo survived foreign delete');

// Exercise the real public-to-private byte copy, not a second synthetic upload.
const legacyHide = await owner.client.from('vehicles').update({ is_public: false }).eq('id', vehicle.id).select('id').single();
assert.equal(legacyHide.error?.code, '23514', 'Legacy clients must not hide a vehicle while retaining a public photo');
const publicResponse = await fetch(oldUrl);
assert.ok(publicResponse.ok);
const originalBytes = await publicResponse.arrayBuffer();
assert.ok(Buffer.from(originalBytes).equals(png));
ok(await owner.client.storage.from(priv).upload(newPath, originalBytes, { contentType: 'image/png', upsert: false }), 'copy public photo to private storage');
denied(await owner.client.storage.from(priv).createSignedUrl(newPath, 60), 'unlinked photo signing');
const saved = ok(await owner.client.from('vehicles').update({
  cover_image_url: 'private://' + newPath, is_public: false,
}).eq('id', vehicle.id).select('id').single(), 'switch private');
assert.equal(saved.id, vehicle.id);
await remove(owner.client, pub, oldPath);
await checkUrl(oldUrl, false, 'former public URL unavailable');
const hidden = ok(await other.client.from('vehicles').select('id').eq('id', vehicle.id).maybeSingle(), 'private row hidden');
assert.equal(hidden, null);
const signed = ok(await owner.client.storage.from(priv).createSignedUrl(newPath, 60), 'owner signing');
await checkUrl(signed.signedUrl, true, 'signed URL works');
denied(await other.client.storage.from(priv).createSignedUrl(newPath, 60), 'foreign private signing');
denied(await anonymous.storage.from(priv).download(newPath), 'anonymous private download');
denied(await other.client.storage.from(priv).download(newPath), 'foreign private download');
const privateAttack = await other.client.storage.from(priv).remove([newPath]);
assert.ok(privateAttack.error || privateAttack.data?.length === 0, 'Foreign private deletion');
await checkUrl(signed.signedUrl, true, 'private photo survived foreign delete');
const legacyExpose = await owner.client.from('vehicles').update({ is_public: true }).eq('id', vehicle.id).select('id').single();
assert.equal(legacyExpose.error?.code, '23514', 'Legacy client cannot expose a private reference');
const foreignReference = await owner.client.from('vehicles').update({ cover_image_url: 'private://' + other.id + '/foreign.png' }).eq('id', vehicle.id).select('id').single();
assert.equal(foreignReference.error?.code, '23514');
const restoredPublicPath = owner.id + '/restored.png';
const copiedPrivate = ok(await owner.client.storage.from(priv).download(newPath), 'authenticated private download');
const privateBytes = await copiedPrivate.arrayBuffer();
assert.ok(Buffer.from(privateBytes).equals(png));
ok(await owner.client.storage.from(pub).upload(restoredPublicPath, privateBytes, { contentType: 'image/png', upsert: false }), 'copy private to public storage');
const restoredUrl = owner.client.storage.from(pub).getPublicUrl(restoredPublicPath).data.publicUrl;
ok(await owner.client.from('vehicles').update({ cover_image_url: restoredUrl, is_public: true }).eq('id', vehicle.id).select('id').single(), 'switch public');
await remove(owner.client, priv, newPath);
await checkUrl(signed.signedUrl, false, 'previous private photo removed');
await checkUrl(restoredUrl, true, 'restored public photo works');
await upload(owner.client, priv, newPath);
ok(await owner.client.from('vehicles').update({ cover_image_url: 'private://' + newPath, is_public: false }).eq('id', vehicle.id).select('id').single(), 'switch private again');
await remove(owner.client, pub, restoredPublicPath);
await checkUrl(restoredUrl, false, 'restored public URL removed');
const finalSigned = ok(await owner.client.storage.from(priv).createSignedUrl(newPath, 60), 'final owner signing');

await upload(owner.client, priv, orphanPath);
denied(await owner.client.storage.from(priv).createSignedUrl(orphanPath, 60), 'orphan signing');
const listed = ok(await owner.client.storage.from(priv).list(owner.id), 'private list');
assert.ok(!listed.some(x => x.name === 'unlinked.png'), 'Unlinked object leaked into listing');
await remove(owner.client, priv, orphanPath);
const deleted = ok(await owner.client.from('vehicles').delete().eq('id', vehicle.id).select('id').single(), 'delete row');
assert.equal(deleted.id, vehicle.id);
await remove(owner.client, priv, newPath);
await checkUrl(finalSigned.signedUrl, false, 'deleted signed object');
console.log('PASS: real local Auth + Storage API, public/private transition, cross-account isolation and object cleanup');
