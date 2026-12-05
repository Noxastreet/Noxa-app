// Pure policy: speech must never drive the camera, GPS, or location sharing.
export type VoiceLanguage = 'en' | 'ru' | 'el';
export const voiceLocale = (language: VoiceLanguage) =>
  language === 'ru' ? 'ru-RU' : language === 'el' ? 'el-GR' : 'en-US';

// A deployed provider may still return English. Never pronounce English
// directions using a Greek/Russian voice or invent a translated street name.
export function instructionLanguage(instruction: string): VoiceLanguage {
  if (/[\u0400-\u052f]/u.test(instruction)) return 'ru';
  if (/[\u0370-\u03ff\u1f00-\u1fff]/u.test(instruction)) return 'el';
  return 'en';
}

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
  language: VoiceLanguage;
};

export type VoiceHistory = {
  sessionKey: string | null;
  announcedStages: Readonly<Record<string, 'prepare' | 'now'>>;
  arrivalAnnounced: boolean;
};

export const emptyVoiceHistory = (): VoiceHistory => ({
  sessionKey: null, announcedStages: {}, arrivalAnnounced: false,
});

export function selectVoicePrompt(
  previous: VoiceHistory,
  guidance: VoiceGuidance,
  enabled: boolean,
  language: VoiceLanguage = 'en',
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
      prompt: enabled ? { key: guidance.sessionKey + ':arrival', text: language === 'ru' ? 'Вы прибыли.' : language === 'el' ? 'Φτάσατε στον προορισμό σας.' : 'You have arrived.', stage: 'arrival', language } : null,
    };
  }
  const maneuver = guidance.maneuver;
  if (!maneuver || !maneuver.instruction.trim() || !Number.isFinite(maneuver.distanceMeters)
    || maneuver.distanceMeters < 0) return { history, prompt: null };
  const announcedStage = history.announcedStages[maneuver.key];
  const stage = maneuver.distanceMeters <= 45 ? 'now'
    : maneuver.distanceMeters <= 250 ? 'prepare' : null;
  if (!stage || announcedStage === 'now' || announcedStage === stage) {
    return { history, prompt: null };
  }
  // Record stages even while muted. Unmuting does not replay old guidance.
  history = { ...history, announcedStages: { ...history.announcedStages, [maneuver.key]: stage } };
  const instruction = maneuver.instruction.trim();
  const spokenLanguage = instructionLanguage(instruction);
  const meters = Math.max(50, Math.round(maneuver.distanceMeters / 25) * 25);
  const prefix = spokenLanguage === 'ru' ? 'Через ' + meters + ' метров, '
    : spokenLanguage === 'el' ? 'Σε ' + meters + ' μέτρα, ' : 'In ' + meters + ' meters, ';
  const text = stage === 'now' ? instruction : prefix + instruction;
  return { history, prompt: enabled ? { key: guidance.sessionKey + ':' + maneuver.key + ':' + stage, text, stage, language: spokenLanguage } : null };
}
