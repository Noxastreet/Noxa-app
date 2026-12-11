import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = fs.readFileSync('supabase/migrations/20261211001753_private_vehicle_image_storage.sql', 'utf8');
const db = new PGlite();
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

async function asUser(userId, operation) {
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
  try { return await operation(); }
  finally {
    await db.exec('reset role');
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  }
}

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema storage;
    create or replace function auth.uid() returns uuid language sql stable set search_path = '' as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create or replace function storage.foldername(value text) returns text[] language sql immutable set search_path = '' as $$
      select coalesce(array_agg(part order by ord), '{}'::text[])
      from unnest(string_to_array(value, '/')) with ordinality as parts(part, ord)
      where ord < cardinality(string_to_array(value, '/'));
    $$;
    create function storage.allow_only_operation(expected_operation text) returns boolean language sql stable as $$
      select coalesce(current_setting('storage.operation', true) = expected_operation, false);
    $$;
    grant usage on schema auth, storage to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant execute on function storage.foldername(text) to authenticated;
    create table storage.buckets (
      id text primary key, name text not null, public boolean not null,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(), bucket_id text not null,
      name text not null, owner_id text
    );
    alter table storage.objects enable row level security;
    grant select, insert, delete on storage.objects to authenticated;
    -- Match the existing production public vehicle-images policies.
    create policy vehicle_images_authenticated_insert_own_folder on storage.objects for insert to authenticated
      with check (bucket_id = 'vehicle-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy vehicle_images_authenticated_delete_own_object on storage.objects for delete to authenticated
      using (bucket_id = 'vehicle-images' and owner_id = (select auth.uid())::text and (storage.foldername(name))[1] = (select auth.uid())::text);
    insert into storage.buckets(id,name,public) values ('vehicle-images','vehicle-images',true);

    create table public.vehicles (
      id uuid primary key default gen_random_uuid(), owner_id uuid not null,
      is_public boolean not null, cover_image_url text
    );
    alter table public.vehicles enable row level security;
    create policy vehicles_owner_select on public.vehicles for select to authenticated using (owner_id = (select auth.uid()));
    create policy vehicles_owner_insert on public.vehicles for insert to authenticated with check (owner_id = (select auth.uid()));
    create policy vehicles_owner_update on public.vehicles for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
    grant select, insert, update on public.vehicles to authenticated;
  `);
  await db.exec(migration);
  const bucket = await db.query("select public from storage.buckets where id='vehicle-images-private'");
  assert.deepEqual(bucket.rows, [{ public: false }]);

  const objectPath = `${owner}/cover.jpg`;
  await asUser(owner, async () => {
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('vehicle-images-private',$1,$2)", [objectPath, owner]);
    await db.query("insert into public.vehicles(owner_id,is_public,cover_image_url) values($1,false,$2)", [owner, `private://${objectPath}`]);
    const visible = await db.query("select name from storage.objects where bucket_id='vehicle-images-private'");
    assert.deepEqual(visible.rows, [{ name: objectPath }]);
  });

  await asUser(other, async () => {
    const invisible = await db.query("select name from storage.objects where bucket_id='vehicle-images-private'");
    assert.deepEqual(invisible.rows, []);
  });

  const unrelatedPath = `${owner}/not-linked.jpg`;
  await asUser(owner, async () => {
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('vehicle-images-private',$1,$2)", [unrelatedPath, owner]);
    const visible = await db.query("select name from storage.objects where bucket_id='vehicle-images-private' order by name");
    assert.deepEqual(visible.rows, [{ name: objectPath }]);
  });

  await asUser(other, async () => {
    await assert.rejects(
      db.query("insert into storage.objects(bucket_id,name,owner_id) values('vehicle-images-private',$1,$2)", [`${owner}/attack.jpg`, owner]),
      /row-level security/i,
    );
  });

  await asUser(owner, async () => {
    await assert.rejects(db.query("update public.vehicles set is_public=true where owner_id=$1", [owner]), /vehicles_cover_visibility_consistent/);
    await assert.rejects(db.query("update public.vehicles set cover_image_url='https://example.test/storage/v1/object/public/vehicle-images/old.jpg' where owner_id=$1", [owner]), /vehicles_cover_visibility_consistent/);
    await assert.rejects(db.query("update public.vehicles set cover_image_url=$1 where owner_id=$2", [`private://${other}/foreign.jpg`, owner]), /vehicles_cover_visibility_consistent/);
    await db.query("update public.vehicles set is_public=true, cover_image_url=null where owner_id=$1", [owner]);
    const noLongerPrivate = await db.query("select name from storage.objects where bucket_id='vehicle-images-private'");
    assert.deepEqual(noLongerPrivate.rows, []);
    await db.exec("select set_config('storage.operation', 'storage.object.delete_many', false)");
    const deletable = await db.query("select name from storage.objects where bucket_id='vehicle-images-private' order by name");
    assert.deepEqual(deletable.rows, [{ name: objectPath }, { name: unrelatedPath }]);
    const removed = await db.query("delete from storage.objects where bucket_id='vehicle-images-private' and name=$1 returning name", [objectPath]);
    assert.deepEqual(removed.rows, [{ name: objectPath }]);
    await db.exec("select set_config('storage.operation', '', false)");
    const hidden = await db.query("select name from storage.objects where bucket_id='vehicle-images-private'");
    assert.deepEqual(hidden.rows, []);
  });

  await asUser(other, async () => {
    await db.exec("select set_config('storage.operation', 'storage.object.delete_many', false)");
    const hidden = await db.query("select name from storage.objects where bucket_id='vehicle-images-private'");
    assert.deepEqual(hidden.rows, []);
    const removed = await db.query("delete from storage.objects where bucket_id='vehicle-images-private' and name=$1 returning name", [unrelatedPath]);
    assert.deepEqual(removed.rows, []);
    await db.exec("select set_config('storage.operation', '', false)");
  });
  await asUser(owner, async () => {
    await db.exec("select set_config('storage.operation', 'storage.object.delete_many', false)");
    const removed = await db.query("delete from storage.objects where bucket_id='vehicle-images-private' and name=$1 returning name", [unrelatedPath]);
    assert.deepEqual(removed.rows, [{ name: unrelatedPath }]);
    await db.exec("select set_config('storage.operation', '', false)");
  });

  // The old public photo must be deletable by its owner after moving a
  // vehicle to private storage, but not listable or deletable by others.
  const oldPublicPath = `${owner}/old-public.jpg`;
  const otherPublicPath = `${other}/other-public.jpg`;
  await asUser(owner, async () => {
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('vehicle-images',$1,$2)", [oldPublicPath, owner]);
    const hidden = await db.query("select name from storage.objects where bucket_id='vehicle-images'");
    assert.deepEqual(hidden.rows, []);
  });
  await asUser(other, async () => {
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('vehicle-images',$1,$2)", [otherPublicPath, other]);
    await db.exec("select set_config('storage.operation', 'storage.object.delete_many', false)");
    const removed = await db.query("delete from storage.objects where bucket_id='vehicle-images' and name=$1 returning name", [oldPublicPath]);
    assert.deepEqual(removed.rows, []);
    await db.exec("select set_config('storage.operation', '', false)");
  });
  await asUser(owner, async () => {
    await db.exec("select set_config('storage.operation', 'storage.object.delete_many', false)");
    const visible = await db.query("select name from storage.objects where bucket_id='vehicle-images'");
    assert.deepEqual(visible.rows, [{ name: oldPublicPath }]);
    const removed = await db.query("delete from storage.objects where bucket_id='vehicle-images' and name=$1 returning name", [oldPublicPath]);
    assert.deepEqual(removed.rows, [{ name: oldPublicPath }]);
    await db.exec("select set_config('storage.operation', 'storage.object.list', false)");
    const hidden = await db.query("select name from storage.objects where bucket_id='vehicle-images'");
    assert.deepEqual(hidden.rows, []);
    await db.exec("select set_config('storage.operation', '', false)");
  });
  const remaining = await db.query("select name from storage.objects where bucket_id='vehicle-images'");
  assert.deepEqual(remaining.rows, [{ name: otherPublicPath }]);

  console.log('Private vehicle image storage RLS: owner-only, row-linked access and private-bucket enforcement PASS (17 scenarios including legacy visibility consistency and delete-operation isolation).');
} finally {
  await db.close();
}
