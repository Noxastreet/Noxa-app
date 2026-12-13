import type { GroupDriveListItem } from './types';

// A completed group session is not evidence that the viewer drove a specific car.
// Keep summaries scoped to the user's existing participation, without GPS records.
export function completedDrives(drives: readonly GroupDriveListItem[]) {
  return drives.filter(drive =>
    drive.sessionStatus === 'completed' && drive.myInvitationStatus !== 'invited'
    && (drive.myRole === 'host' || drive.myParticipantStatus === 'active' || drive.myParticipantStatus === 'accepted')
    && drive.completedAt && Number.isFinite(Date.parse(drive.completedAt))
  ).sort((a, b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!));
}
