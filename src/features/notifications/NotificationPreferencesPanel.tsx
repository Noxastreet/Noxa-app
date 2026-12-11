import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { supabase } from '@/src/lib/supabase';
import { colors, spacing, typography } from '@/src/theme';

const categories = [
  ['social_enabled', 'Social activity'],
  ['crews_enabled', 'Crew and Drive Together invitations'],
  ['events_enabled', 'Event alerts'],
  ['messages_enabled', 'Message alerts'],
] as const;
type Key = 'push_enabled' | typeof categories[number][0];
type Preferences = Record<Key, boolean>;
const defaults: Preferences = { push_enabled: true, social_enabled: true, crews_enabled: true, events_enabled: true, messages_enabled: true };

export function NotificationPreferencesPanel() {
  const { t } = useLanguage();
  const [values, setValues] = useState<Preferences | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const scope = useRef<{ userId: string; generation: number } | null>(null);
  const generation = useRef(0);
  const writing = useRef(false);
  useFocusEffect(useCallback(() => {
    // The retry token intentionally restarts this focus-scoped load.
    void reload;
    let alive = true;
    const load = async () => {
      const current = ++generation.current;
      scope.current = null;
      writing.current = false;
      setBusy(false); setValues(null); setError(false); setSignedOut(false);
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (!alive || current !== generation.current) return;
        if (sessionError) throw sessionError;
        if (!session?.user) { setSignedOut(true); return; }
        const userId = session.user.id;
        const { data, error: loadError } = await supabase.from('notification_preferences')
          .select('push_enabled,social_enabled,crews_enabled,events_enabled,messages_enabled').eq('user_id', userId).maybeSingle();
        if (!alive || current !== generation.current) return;
        if (loadError) throw loadError;
        scope.current = { userId, generation: current };
        setValues(data ?? defaults);
      } catch {
        if (alive && current === generation.current) setError(true);
      }
    };
    void load();
    const { data: auth } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        generation.current += 1; scope.current = null; setValues(null);
        setTimeout(() => { if (alive) void load(); }, 0);
      }
    });
    return () => { alive = false; generation.current += 1; scope.current = null; auth.subscription.unsubscribe(); };
  }, [reload]));
  const save = async (key: Key, enabled: boolean) => {
    const target = scope.current;
    if (!target || writing.current || !values) return;
    writing.current = true; setBusy(true); setError(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== target.userId || scope.current !== target) return;
      const { error: saveError } = await supabase.from('notification_preferences')
        .upsert({ user_id: target.userId, [key]: enabled }, { onConflict: 'user_id' });
      if (saveError) throw saveError;
      if (scope.current === target) setValues(previous => previous ? { ...previous, [key]: enabled } : previous);
    } catch { if (scope.current === target) setError(true); }
    finally { if (scope.current === target) { writing.current = false; setBusy(false); } }
  };
  return <View style={styles.panel}>
    <Text style={styles.title}>{t('Push notification categories')}</Text>
      {signedOut ? <NoxaMotionPressable accessibilityRole="button" onPress={() => router.push('/sign-in')}><Text style={styles.label}>{t('Please sign in to manage push notifications.')}</Text></NoxaMotionPressable> : null}
      {error ? <NoxaMotionPressable accessibilityRole="button" onPress={() => setReload(value => value + 1)}><Text style={styles.label}>{t('Notification settings could not be saved or loaded.')} {t('Tap to retry.')}</Text></NoxaMotionPressable> : null}
      {!values && !error && !signedOut ? <ActivityIndicator color={colors.primary} /> : null}
      {values ? <View style={styles.row}>
        <Text style={styles.label}>{t('Allow remote push notifications')}</Text>
        <Switch accessibilityLabel={t('Allow remote push notifications')} value={values.push_enabled} disabled={busy} onValueChange={enabled => void save('push_enabled', enabled)} />
      </View> : null}
      {values ? categories.map(([key, label]) => <View key={key} style={styles.row}>
        <Text style={styles.label}>{t(label)}</Text>
        <Switch accessibilityLabel={t(label)} value={values[key]} disabled={busy || !values.push_enabled} onValueChange={enabled => void save(key, enabled)} />
      </View>) : null}
      <Text style={styles.hint}>{t('Remote push settings apply to all your devices. In-app history and saved event reminders remain separate.')}</Text>
  </View>;
}
const styles = StyleSheet.create({
  panel: { paddingVertical: spacing.md, gap: spacing.sm },
  title: { color: colors.text, fontSize: typography.subtitle, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  label: { color: colors.text, flex: 1, fontSize: typography.caption },
  hint: { color: colors.textMuted, fontSize: typography.caption },
});
