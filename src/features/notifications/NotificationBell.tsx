import { useFocusEffect } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useState, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/src/lib/supabase';

export function NotificationBell({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  useFocusEffect(useCallback(() => {
    let alive = true;
    let revision = 0;
    const refresh = async () => {
      const current = ++revision;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!alive || current !== revision) return;
        if (!session?.user) { setCount(0); return; }
        const { count: total, error } = await supabase.from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', session.user.id).is('read_at', null);
        if (alive && current === revision && !error) setCount(total ?? 0);
      } catch { /* Retain the last successful count on transient network failures. */ }
    };
    void refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 30_000);
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    const incoming = Platform.OS === 'web' ? null : Notifications.addNotificationReceivedListener(() => { void refresh(); });
    const { data: auth } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
        revision += 1;
        setCount(0);
        setTimeout(() => { if (alive) void refresh(); }, 0);
      }
    });
    return () => {
      alive = false;
      clearInterval(timer);
      foreground.remove();
      incoming?.remove();
      auth.subscription.unsubscribe();
      setCount(0);
    };
  }, []));
  return <View style={styles.shell}>{children}{count > 0 ? (
    <View pointerEvents="none" style={styles.badge} accessible accessibilityLabel={String(count)}>
      <Text style={styles.text}>{count > 99 ? '99+' : count}</Text>
    </View>
  ) : null}</View>;
}
const styles = StyleSheet.create({
  shell: { position: 'relative' },
  badge: { position: 'absolute', top: -2, right: -3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#C8102E', alignItems: 'center', justifyContent: 'center' },
  text: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
});
