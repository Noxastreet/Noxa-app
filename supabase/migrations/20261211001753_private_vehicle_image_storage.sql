-- Private vehicle covers must never be served from the public vehicle-images bucket.
-- Public vehicles continue to use vehicle-images; private vehicles use this bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vehicle-images-private',
  'vehicle-images-private',
  false,
  6291456,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "private_vehicle_images_authenticated_insert_own_folder" on storage.objects;
create policy "private_vehicle_images_authenticated_insert_own_folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vehicle-images-private'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "private_vehicle_images_authenticated_select_own_private_vehicle" on storage.objects;
create policy "private_vehicle_images_authenticated_select_own_private_vehicle"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'vehicle-images-private'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.vehicles as vehicle
    where vehicle.owner_id = (select auth.uid())
      and vehicle.is_public = false
      and vehicle.cover_image_url = 'private://' || storage.objects.name
  )
);

-- Storage remove() needs SELECT as well as DELETE, even after the vehicle
-- reference is gone. Permit that lookup only in the actual delete operation.
-- Public vehicle covers also require SELECT for remove(), including after
-- moving a cover to the private bucket. Never grant bucket listing.
drop policy if exists "vehicle_images_authenticated_select_for_delete" on storage.objects;
create policy "vehicle_images_authenticated_select_for_delete"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'vehicle-images'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and storage.allow_only_operation('storage.object.delete_many')
);

drop policy if exists "private_vehicle_images_authenticated_select_for_delete" on storage.objects;
create policy "private_vehicle_images_authenticated_select_for_delete"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'vehicle-images-private'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and storage.allow_only_operation('storage.object.delete_many')
);

drop policy if exists "private_vehicle_images_authenticated_delete_own_object" on storage.objects;
create policy "private_vehicle_images_authenticated_delete_own_object"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'vehicle-images-private'
  and owner_id = (select auth.uid())::text
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

comment on policy "private_vehicle_images_authenticated_select_own_private_vehicle" on storage.objects is
  'A private vehicle cover is downloadable only by its owner while the vehicle remains private and references that exact object.';

-- Old clients must not restore a public URL on a private vehicle or expose a
-- private storage reference on a public vehicle. Existing production rows were
-- checked before rollout; validate the constraint rather than ignore violations.
alter table public.vehicles
  drop constraint if exists vehicles_cover_visibility_consistent;

alter table public.vehicles
  add constraint vehicles_cover_visibility_consistent check (
    cover_image_url is null
    or (
      is_public is true
      and not starts_with(cover_image_url, 'private://')
      and cover_image_url not like '%/storage/v1/object/sign/vehicle-images-private/%'
    )
    or (
      is_public is false
      and starts_with(cover_image_url, 'private://' || owner_id::text || '/')
      and length(cover_image_url) > length('private://' || owner_id::text || '/')
    )
  );

comment on constraint vehicles_cover_visibility_consistent on public.vehicles is
  'Private vehicle photos require an owner-scoped private reference; legacy clients must upgrade before changing a photographed vehicle to private.';
