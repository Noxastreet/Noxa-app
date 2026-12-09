import { useFocusEffect, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useCallback, useState } from 'react';
import { Alert, AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NoxaButton, NoxaIconButton, NoxaScreen, NoxaTopBar } from '@/src/components/ui';
import { NotificationPreferencesPanel } from '@/src/features/notifications/NotificationPreferencesPanel';
import { useLanguage } from '@/src/i18n/language';
import { requestAndRegisterCurrentPushDevice } from '@/src/lib/pushNotifications';
import { colors, spacing, typography } from '@/src/theme';

export default function NotificationSettingsScreen() {
  const { t } = useLanguage();
  const [permission, setPermission] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    const refresh = () => {
      void Notifications.getPermissionsAsync().then(value => {
        if (active) setPermission(value.granted);
      }).catch(() => { if (active) setPermission(null); });
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => { active = false; subscription.remove(); };
  }, []));
  const enablePush = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const token = await requestAndRegisterCurrentPushDevice();
      const current = await Notifications.getPermissionsAsync();
      setPermission(current.granted);
      if (token) {
        Alert.alert(t('Device connected'), t('Your account notification settings determine which push alerts you receive.'));
      } else if (!current.granted) {
        Alert.alert(t('Enable push notifications'), t('Allow notifications in your device settings to receive alerts.'), [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Open Settings'), onPress: () => { void Linking.openSettings().catch(() => undefined); } },
        ]);
      } else {
        Alert.alert(t('Notifications unavailable'), t('Please sign in to manage push notifications.'));
      }
    } catch {
      Alert.alert(t('Notifications unavailable'), t('Please try again.'));
    } finally { setBusy(false); }
  };
  return <NoxaScreen padded={false}>
    <View style={styles.shell}>
      <NoxaTopBar title={t('NOTIFICATIONS')} subtitle={t('Manage how NOXA notifies you')}
        left={<NoxaIconButton accessibilityLabel={t('Go back')} icon="chevron-back" onPress={() => router.back()} variant="ghost" />} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {Platform.OS !== 'web' ? <View style={styles.section}>
          <Text style={styles.heading}>{t('Device notifications')}</Text>
          <Text style={styles.hint}>{permission === null ? t('Checking notification permission…') : permission ? t('Notifications allowed by your device') : t('Notifications not allowed by your device')}</Text>
          <NoxaButton fullWidth title={t(permission ? 'Register push notifications again' : 'Enable push notifications')} loading={busy} onPress={() => void enablePush()} />
          <NoxaButton fullWidth title={t('Open Settings')} onPress={() => { void Linking.openSettings().catch(() => undefined); }} />
        </View> : null}
        <NotificationPreferencesPanel />
      </ScrollView>
    </View>
  </NoxaScreen>;
}
const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  content: { paddingTop: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  section: { gap: spacing.md },
  heading: { color: colors.text, fontSize: typography.subtitle, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: typography.caption },
});
