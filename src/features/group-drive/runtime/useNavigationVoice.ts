import { useLanguage } from '@/src/i18n/language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import Storage from 'expo-sqlite/kv-store';
import { emptyVoiceHistory, selectVoicePrompt, voiceLocale, type VoiceGuidance } from './navigationVoice';

const PREFERENCE_KEY = 'noxa.navigation.voice.enabled.v1';
const nativeSupported = Platform.OS === 'ios' || Platform.OS === 'android';

// One owner for solo and group navigation. No GPS, network, or sharing side effects.
export function useNavigationVoice(guidance: VoiceGuidance) {
  const { language } = useLanguage();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const preference = useRef<boolean | null>(null);
  const history = useRef(emptyVoiceHistory());
  const generation = useRef(0);
  const currentContext = useRef<string | null>(null);
  const stopping = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef<Promise<void>>(Promise.resolve());

  const stop = useCallback(() => {
    generation.current += 1;
    if (!nativeSupported) return Promise.resolve();
    const previousStop = stopping.current;
    let requestedStop: Promise<void>;
    try {
      requestedStop = Speech.stop().catch(() => undefined);
    } catch {
      requestedStop = Promise.resolve();
    }
    stopping.current = Promise.all([previousStop, requestedStop]).then(() => undefined);
    return stopping.current;
  }, []);

  useEffect(() => {
    if (!nativeSupported) return;
    let mounted = true;
    void Storage.getItem(PREFERENCE_KEY).then(value => {
      if (!mounted) return;
      const next = value !== 'false';
      preference.current = next;
      setEnabled(next);
    }).catch(() => {
      if (!mounted) return;
      preference.current = false;
      setEnabled(false);
    });
    return () => {
      mounted = false;
      preference.current = null;
      currentContext.current = null;
      history.current = emptyVoiceHistory();
      void stop();
    };
  }, [stop]);

  const toggle = useCallback(() => {
    if (!nativeSupported || preference.current === null) return;
    const next = !preference.current;
    preference.current = next;
    setEnabled(next);
    if (!next) void stop(); // Cancel speaking and queued utterances immediately.
    saving.current = saving.current.catch(() => undefined)
      .then(() => Storage.setItem(PREFERENCE_KEY, String(next)))
      .catch(() => undefined);
  }, [stop]);

  useEffect(() => {
    if (!nativeSupported || enabled === null) return;
    const context = guidance.sessionKey && guidance.available
      ? guidance.sessionKey + ':' + language + ':' + (guidance.arrived ? 'arrival' : guidance.maneuver?.key ?? 'none')
      : null;
    if (context !== currentContext.current) {
      currentContext.current = context;
      void stop();
    }
    const result = selectVoicePrompt(history.current, guidance, preference.current === true, language);
    history.current = result.history;
    if (!result.prompt || !context || preference.current !== true) return;
    const prompt = result.prompt;
    // Do not queue stale instructions. A newer maneuver, mute, GPS loss,
    // route exit, or unmount invalidates any pending speech continuation.
    const pending = stop();
    const ticket = generation.current;
    void pending.then(() => {
      if (ticket !== generation.current || preference.current !== true || currentContext.current !== context) return;
      try {
        Speech.speak(prompt.text, {
          language: voiceLocale(prompt.language), rate: 0.95, useApplicationAudioSession: false,
          onError: () => undefined,
        });
      } catch {
        // Audio is optional; map guidance remains available.
      }
    });
  }, [enabled, guidance, language, stop]);

  return { enabled: enabled === true, ready: nativeSupported && enabled !== null, toggle };
}
