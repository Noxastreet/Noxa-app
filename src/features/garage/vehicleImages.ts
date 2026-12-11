import { supabase } from '@/src/lib/supabase';

export const PUBLIC_VEHICLE_IMAGES_BUCKET = 'vehicle-images';
export const PRIVATE_VEHICLE_IMAGES_BUCKET = 'vehicle-images-private';
export const PRIVATE_VEHICLE_IMAGE_PREFIX = 'private://';
export const PRIVATE_VEHICLE_IMAGE_URL_TTL_SECONDS = 60 * 60;

export type VehicleImageStorageRef = {
  bucket: typeof PUBLIC_VEHICLE_IMAGES_BUCKET | typeof PRIVATE_VEHICLE_IMAGES_BUCKET;
  path: string;
};

export function getVehicleImageStorageRef(value: string | null): VehicleImageStorageRef | null {
  if (!value) return null;

  if (value.startsWith(PRIVATE_VEHICLE_IMAGE_PREFIX)) {
    const path = value.slice(PRIVATE_VEHICLE_IMAGE_PREFIX.length);
    return path ? { bucket: PRIVATE_VEHICLE_IMAGES_BUCKET, path } : null;
  }

  try {
    const url = new URL(value);
    const markers = [
      {
        marker: `/storage/v1/object/public/${PUBLIC_VEHICLE_IMAGES_BUCKET}/`,
        bucket: PUBLIC_VEHICLE_IMAGES_BUCKET,
      },
      {
        marker: `/storage/v1/object/sign/${PRIVATE_VEHICLE_IMAGES_BUCKET}/`,
        bucket: PRIVATE_VEHICLE_IMAGES_BUCKET,
      },
    ] as const;

    for (const { marker, bucket } of markers) {
      const markerIndex = url.pathname.indexOf(marker);
      if (markerIndex === -1) continue;
      const path = decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
      return path ? { bucket, path } : null;
    }
  } catch {
    return null;
  }

  return null;
}

export function getOwnedVehicleImageStorageRef(value: string | null, userId: string) {
  const ref = getVehicleImageStorageRef(value);
  if (!ref || ref.path.split('/')[0] !== userId) return null;
  return ref;
}

export async function resolveVehicleCoverUrl(value: string | null): Promise<string | null> {
  if (!value) return null;
  const ref = getVehicleImageStorageRef(value);
  if (!ref || ref.bucket === PUBLIC_VEHICLE_IMAGES_BUCKET) return value;

  const { data, error } = await supabase.storage
    .from(PRIVATE_VEHICLE_IMAGES_BUCKET)
    .createSignedUrl(ref.path, PRIVATE_VEHICLE_IMAGE_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.warn('Unable to sign private vehicle cover image.', error?.message);
    return null;
  }

  return data.signedUrl;
}

export async function resolveVehicleCoverUrls<T extends { cover_image_url: string | null }>(rows: T[]) {
  return Promise.all(rows.map(async (row) => ({
    ...row,
    cover_image_url: await resolveVehicleCoverUrl(row.cover_image_url),
  })));
}

export async function removeOwnedVehicleImage(value: string | null, userId: string): Promise<boolean> {
  const ref = getOwnedVehicleImageStorageRef(value, userId);
  if (!ref) return !getVehicleImageStorageRef(value);

  const { data, error } = await supabase.storage.from(ref.bucket).remove([ref.path]);
  if (error || data?.length !== 1) {
    console.warn('Unable to confirm removal of previous vehicle cover image.', error?.message);
    return false;
  }
  return true;
}
