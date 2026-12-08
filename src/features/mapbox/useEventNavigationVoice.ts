import { useEffect, useRef } from 'react';

type SpeechModule = typeof import('expo-speech');
type Cue = { key: string; text: string };

export function useEventNavigationVoice(enabled: boolean, route: object | null, cue: Cue | null) {
  const spokenRef = useRef(new Set<string>());
  const speechRef = useRef<SpeechModule | null>(null);
  const cueKey = cue?.key ?? null;
  const cueText = cue?.text ?? null;

  useEffect(() => { spokenRef.current.clear(); }, [route]);

  useEffect(() => {
    let cancelled = false;
    if (!enabled || !route || !cueKey || !cueText) {
      if (speechRef.current) void speechRef.current.stop().catch(() => undefined);
      return;
    }
    if (spokenRef.current.has(cueKey)) return;
    // Loading lazily keeps visual navigation available even on an older native build.
    void (async () => {
      try {
        const speech = await import('expo-speech');
        if (cancelled) return;
        speechRef.current = speech;
        await speech.stop();
        if (cancelled) return;
        speech.speak(cueText, { language: 'en-US' });
        spokenRef.current.add(cueKey);
      } catch {
        // Voice is optional; failure must not stop visual navigation.
      }
    })();
    return () => {
      cancelled = true;
      if (speechRef.current) void speechRef.current.stop().catch(() => undefined);
    };
  }, [enabled, route, cueKey, cueText]);
}
