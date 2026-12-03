// Pure policy: speech must never drive the camera, GPS, or location sharing.
export type VoiceManeuver = {
  instruction: string;
  distanceMeters: number;
  key: string;
};

export type VoiceGuidance = {
  sessionKey: string | null;
  available: boolean;
  arrived: boolean;
  maneuver: VoiceManeuver | null;
};

export type VoicePrompt = {
  key: string;
  text: string;
  stage: 'prepare' | 'now' | 'arrival';
};

export type VoiceHistory = {
  sessionKey: string | null;
  maneuverKey: string | null;
  announcedStage: 'prepare' | 'now' | null;
  arrivalAnnounced: boolean;
};

export const emptyVoiceHistory = (): VoiceHistory => ({
  sessionKey: null, maneuverKey: null, announcedStage: null, arrivalAnnounced: false,
});

export function selectVoicePrompt(
  previous: VoiceHistory,
  guidance: VoiceGuidance,
  enabled: boolean,
): { history: VoiceHistory; prompt: VoicePrompt | null } {
  if (!guidance.sessionKey) return { history: emptyVoiceHistory(), prompt: null };
  let history = previous.sessionKey === guidance.sessionKey
    ? previous : { ...emptyVoiceHistory(), sessionKey: guidance.sessionKey };
  if (!guidance.available) return { history, prompt: null };
  if (guidance.arrived) {
    if (history.arrivalAnnounced) return { history, prompt: null };
    history = { ...history, arrivalAnnounced: true };
    return {
      history,
      prompt: enabled ? { key: guidance.sessionKey + ':arrival', text: 'You have arrived.', stage: 'arrival' } : null,
    };
  }
  const maneuver = guidance.maneuver;
  if (!maneuver || !maneuver.instruction.trim() || !Number.isFinite(maneuver.distanceMeters)
    || maneuver.distanceMeters < 0) return { history, prompt: null };
  if (history.maneuverKey !== maneuver.key) {
    history = { ...history, maneuverKey: maneuver.key, announcedStage: null };
  }
  const stage = maneuver.distanceMeters <= 45 ? 'now'
    : maneuver.distanceMeters <= 250 ? 'prepare' : null;
  if (!stage || history.announcedStage === 'now' || history.announcedStage === stage) {
    return { history, prompt: null };
  }
  // Record stages even while muted. Unmuting does not replay old guidance.
  history = { ...history, announcedStage: stage };
  const instruction = maneuver.instruction.trim();
  const text = stage === 'now' ? instruction
    : 'In ' + Math.max(50, Math.round(maneuver.distanceMeters / 25) * 25) + ' meters, ' + instruction;
  return { history, prompt: enabled ? { key: guidance.sessionKey + ':' + maneuver.key + ':' + stage, text, stage } : null };
}
