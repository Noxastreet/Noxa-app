import type { DriveSessionStatus } from './types';

export const STALE_GROUP_DRIVE_DRAFT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type GroupDriveLifecycleFlags = {
  isExpired: boolean;
  isStaleDraft: boolean;
};

export function getGroupDriveLifecycleFlags(
  status: DriveSessionStatus,
  scheduledStartAt: string | null,
  updatedAt: string,
  nowMs = Date.now(),
): GroupDriveLifecycleFlags {
  const scheduledAtMs = scheduledStartAt ? Date.parse(scheduledStartAt) : Number.NaN;
  const updatedAtMs = Date.parse(updatedAt);

  return {
    isExpired: status === 'scheduled'
      && Number.isFinite(scheduledAtMs)
      && scheduledAtMs < nowMs,
    // Old drafts remain recoverable; flag them rather than deleting user data.
    isStaleDraft: status === 'draft'
      && Number.isFinite(updatedAtMs)
      && nowMs - updatedAtMs > STALE_GROUP_DRIVE_DRAFT_AGE_MS,
  };
}
