// One-shot, in-memory consent for one quick-drive room and one signed-in driver.
// Joining or creating alone never creates this intent.
export type QuickDriveAutoShareIntent = {
  roomId: string;
  userId: string;
  acceptedAt: string;
};

export function canStartQuickDriveAutoShare(
  intent: QuickDriveAutoShareIntent | null,
  context: {
    roomId: string | null;
    userId: string | null;
    active: boolean;
    activeParticipant: boolean;
    foreground: boolean;
    busy: boolean;
    alreadySharing: boolean;
    cleanupPending: boolean;
  },
  now = Date.now(),
) {
  if (!intent || !context.roomId || !context.userId) return false;
  const accepted = Date.parse(intent.acceptedAt);
  return intent.roomId === context.roomId && intent.userId === context.userId
    && Number.isFinite(accepted) && accepted <= now && now - accepted <= 10 * 60 * 1000
    && context.active && context.activeParticipant && context.foreground
    && !context.busy && !context.alreadySharing && !context.cleanupPending;
}
