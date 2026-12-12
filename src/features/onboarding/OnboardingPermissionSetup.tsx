import { useLanguage } from '@/src/i18n/language';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { NoxaButton } from '@/src/components/ui';
import { ensureAndroidNotificationChannel } from '@/src/lib/pushNotifications';
import { animations, colors, radius, spacing } from '@/src/theme';

const STEPS = [
  {
    key: 'location',
    icon: 'location-outline',
    title: 'Find your place on the map.',
    description: 'Location helps NOXA center the map, find nearby events and navigate to destinations.',
    privacy: 'Choose precise location for better navigation. Your position is not shared just because you grant location access.',
    request: true,
  },
  {
    key: 'notifications',
    icon: 'notifications-outline',
    title: 'Stay in the loop.',
    description: 'Get invitations to drives, event reminders and activity from your community.',
    privacy: 'Notifications are optional and can be changed in your device settings.',
    request: true,
  },
  {
    key: 'background',
    icon: 'shield-checkmark-outline',
    title: 'Share only when you choose.',
    description: 'Live Drive and Drive Together can share your position while the app is minimized, only after you explicitly start sharing.',
    privacy: 'NOXA asks for background location when you activate sharing. You can stay in Ghost mode and use the app without sharing.',
    request: false,
  },
  {
    key: 'media',
    icon: 'images-outline',
    title: 'Make NOXA yours.',
    description: 'Choose photos for your profile, garage and community, or use your camera to scan Quick Connect QR codes.',
    privacy: 'Photo and camera access is requested only when you use those features. No access is needed to finish setup.',
    request: false,
  },
] as const;

type Result = 'granted' | 'declined' | 'unavailable' | 'error';

export function OnboardingPermissionSetup({ onBack, onContinue }: {
  onBack: () => void;
  onContinue: () => void;
}) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const step = STEPS[index];

  function next() {
    if (inFlight.current) return;
    if (index === STEPS.length - 1) {
      onContinue();
      return;
    }
    setResult(null);
    setIndex(index + 1);
  }

  const back = useCallback(() => {
    if (inFlight.current) return;
    if (index === 0) { onBack(); return; }
    setResult(null);
    setIndex(index - 1);
  }, [index, onBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, [back]);

  async function requestCurrentPermission() {
    if (inFlight.current || !step.request) return;
    inFlight.current = true;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        setResult('unavailable');
        return;
      }
      if (step.key === 'location') {
        const current = await Location.getForegroundPermissionsAsync();
        const permission = current.granted || !current.canAskAgain
          ? current : await Location.requestForegroundPermissionsAsync();
        setResult(permission.granted ? 'granted' : 'declined');
      } else if (step.key === 'notifications') {
        await ensureAndroidNotificationChannel();
        const current = await Notifications.getPermissionsAsync();
        const permission = current.granted || !current.canAskAgain
          ? current : await Notifications.requestPermissionsAsync();
        setResult(permission.granted ? 'granted' : 'declined');
      }
    } catch {
      setResult('error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const status = result === 'granted' ? 'Access granted'
    : result === 'declined' ? 'Not enabled. You can change this in Settings.'
    : result === 'unavailable' ? 'This permission is not available here.'
    : result === 'error' ? 'Could not check access. You can try later.'
    : null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <NoxaButton title={t("Back")} variant="ghost" size="sm" disabled={busy} onPress={back} />
        <Text style={styles.stepLabel}>{t("PERMISSIONS ·")}{index + 1} / {STEPS.length}</Text>
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.progress}>
        {STEPS.map((item, i) => <View key={item.key} style={[styles.segment, i <= index && styles.segmentActive]} />)}
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View key={step.key} entering={FadeIn.duration(animations.step).reduceMotion(ReduceMotion.System)} style={styles.body}>
          <View style={styles.iconFrame}>
            <Ionicons name={step.icon} size={44} color={colors.textAccent} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>{step.title}</Text>
          <Text style={styles.description}>{step.description}</Text>
          <View style={styles.privacy}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} />
            <Text style={styles.privacyCopy}>{step.privacy}</Text>
          </View>
          {status ? <Text accessibilityLiveRegion="polite" style={[styles.status, result === 'granted' && styles.granted]}>{status}</Text> : null}
        </Animated.View>
      </ScrollView>
      <View style={styles.footer}>
        <NoxaButton title={step.request && !result ? t("Continue") : index === STEPS.length - 1 ? t("Continue setup") : t("Next")} loading={busy} onPress={step.request && !result ? () => void requestCurrentPermission() : next} fullWidth />
        {step.request && !result ? <NoxaButton title={t("Not now")} variant="ghost" disabled={busy} onPress={next} fullWidth /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.sm },
  stepLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  progress: { flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.sm },
  segment: { flex: 1, height: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
  segmentActive: { backgroundColor: colors.primary },
  content: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.xl },
  body: { gap: spacing.lg },
  iconFrame: { width: 84, height: 84, borderRadius: radius.xl, backgroundColor: colors.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 32, lineHeight: 38, fontWeight: '700' },
  description: { color: colors.text, fontSize: 16, lineHeight: 24 },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md },
  privacyCopy: { flex: 1, color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  status: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  granted: { color: colors.success },
  footer: { paddingVertical: spacing.md, gap: spacing.xs },
});
