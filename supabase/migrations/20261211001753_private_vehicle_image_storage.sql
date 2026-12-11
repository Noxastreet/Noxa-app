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
