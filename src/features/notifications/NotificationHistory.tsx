import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { useLanguage } from '@/src/i18n/language';
import { supabase } from '@/src/lib/supabase';
import { colors, spacing, typography } from '@/src/theme';
import { openNotificationData } from './PushNotificationBridge';

type AlertRow = { id: string; kind: string; title: string; body: string; data: Record<string, unknown>; read_at: string | null; created_at: string; actor_id: string | null };
export function NotificationHistory() {
  const { t, locale } = useLanguage();
  const [rows, setRows] = useState<AlertRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const owner = useRef<string | null>(null);
  const revision = useRef(0);
  const writing = useRef(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    const refresh = async () => {
      const current = ++revision.current;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!alive || current !== revision.current) return;
        const userId = session?.user.id ?? null;
        if (owner.current !== userId) { owner.current = userId; setRows([]); }
        if (!userId) { setLoading(false); return; }
        const { data, error: loadError } = await supabase.from('notifications')
          .select('id,kind,title,body,data,read_at,created_at,actor_id')
          .eq('user_id', userId).order('read_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }).limit(50);
        if (!alive || current !== revision.current) return;
        if (loadError) throw loadError;
        setRows((data ?? []) as AlertRow[]); setError(false);
      } catch { if (alive && current === revision.current) setError(true); }
      finally { if (alive && current === revision.current) setLoading(false); }
    };
    void refresh();
    const incoming = Platform.OS === 'web' ? null : Notifications.addNotificationReceivedListener(() => { if (!writing.current) void refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active' && !writing.current) void refresh(); }, 30_000);
    const foreground = AppState.addEventListener('change', state => { if (state === 'active' && !writing.current) void refresh(); });
    const { data: auth } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        owner.current = null; revision.current += 1; setRows([]);
        setTimeout(() => { if (alive) void refresh(); }, 0);
      }
    });
    return () => { alive = false; revision.current += 1; owner.current = null; clearInterval(timer); foreground.remove(); incoming?.remove(); auth.subscription.unsubscribe(); };
  }, []));
  const markRead = async (ids: string[]) => {
    const userId = owner.current;
    if (!userId || writing.current) return false;
    writing.current = true; setBusy(true); revision.current += 1;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== userId || owner.current !== userId) return false;
      if (!ids.length) return true;
      const readAt = new Date().toISOString();
      const { error: saveError } = await supabase.from('notifications').update({ read_at: readAt })
        .eq('user_id', userId).in('id', ids).is('read_at', null);
      if (saveError) throw saveError;
      if (owner.current !== userId) return false;
      setRows(previous => previous.map(row => ids.includes(row.id) ? { ...row, read_at: row.read_at ?? readAt } : row));
      setError(false); return true;
    } catch { if (owner.current === userId) setError(true); return false; }
    finally { writing.current = false; setBusy(false); }
  };
  return <View style={styles.section}>
    <View style={styles.header}>
      <Text style={styles.title}>{t('Recent alerts')}</Text>
      <NoxaMotionPressable accessibilityRole="button" disabled={busy || !rows.some(row => !row.read_at)}
        onPress={() => void markRead(rows.filter(row => !row.read_at).map(row => row.id))}>
        <Text style={styles.action}>{t('Mark shown as read')}</Text>
      </NoxaMotionPressable>
    </View>
    {loading ? <ActivityIndicator color={colors.primary} /> : null}
    {error ? <Text style={styles.body}>{t('Notification history could not be updated.')}</Text> : null}
    {!loading && !error && !rows.length ? <Text style={styles.body}>{t('No recent alerts')}</Text> : null}
    {rows.map(row => <NoxaMotionPressable key={row.id} accessibilityRole="button" disabled={busy}
      onPress={() => { void (async () => {
        if (await markRead(row.read_at ? [] : [row.id])) openNotificationData({ ...row.data, kind: row.kind, actor_id: row.actor_id ?? row.data?.actor_id });
      })(); }} style={styles.row}>
      <View style={[styles.dot, { opacity: row.read_at ? 0 : 1 }]} />
      <View style={styles.copy}>
        <Text style={styles.rowTitle}>{t(row.title)}</Text>
        <Text style={styles.body}>{row.body}</Text>
        <Text style={styles.body}>{new Date(row.created_at).toLocaleString(locale)}</Text>
      </View>
    </NoxaMotionPressable>)}
  </View>;
}
const styles = StyleSheet.create({
  section: { gap: spacing.sm, paddingVertical: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { color: colors.text, fontSize: typography.subtitle, fontWeight: '700', flex: 1 },
  action: { color: colors.textAccent, fontSize: typography.caption, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#C8102E' },
  copy: { flex: 1, gap: spacing.xxs },
  rowTitle: { color: colors.text, fontSize: typography.subtitle, fontWeight: '700' },
  body: { color: colors.textMuted, fontSize: typography.caption },
});
