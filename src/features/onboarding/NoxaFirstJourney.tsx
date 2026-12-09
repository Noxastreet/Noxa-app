import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';

import { NoxaCompactLogo } from '@/src/components/brand';
import { NoxaButton, NoxaIconButton, NoxaListRow, NoxaRootHeader, NoxaSegmentedControl, NoxaSurface } from '@/src/components/ui';
import { VehicleTypeCard } from '@/src/features/garage/vehicle-picker/components/VehicleTypeCard';
import { getVehicleTypePickerItems } from '@/src/features/garage/vehicle-picker/selectors';
import { colors, radius, spacing, typography } from '@/src/theme';
import { JourneyMap } from './JourneyMap';

type Props = {
  mode: 'welcome' | 'replay';
  onFinish: () => void;
  onLanguage?: () => void;
  onSignIn?: () => void;
  onTerms?: () => void;
  onPrivacy?: () => void;
};

const STEPS = ['Map', 'Drive Together', 'Your NOXA'] as const;
type Step = 0 | 1 | 2;
type Audience = 'global' | 'friends' | 'crew' | 'ghost';
type Section = 'crews' | 'events' | 'garage';
type Vehicle = 'car' | 'motorcycle';

const AUDIENCES = [
  { label: 'Public', value: 'global' }, { label: 'Friends', value: 'friends' },
  { label: 'Crew', value: 'crew' }, { label: 'Ghost', value: 'ghost' },
] as const;
const audienceDescription: Record<Audience, string> = {
  global: 'Share your live position with NOXA drivers.',
  friends: 'Share your live position with friends.',
  crew: 'Share your live position with your crew.',
  ghost: 'Keep personal location sharing off.',
};
const SECTIONS = [
  { label: 'Crews', value: 'crews' }, { label: 'Events', value: 'events' }, { label: 'Garage', value: 'garage' },
] as const;
const ENTER = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
const EXIT = FadeOut.duration(140).reduceMotion(ReduceMotion.System);

export function NoxaFirstJourney({ mode, onFinish, onSignIn, onTerms, onPrivacy, onLanguage }: Props) {
  const { t } = useLanguage();
  const { height, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const compact = height < 740 || fontScale > 1.3;
  const [step, setStep] = useState<Step>(0);
  const [audience, setAudience] = useState<Audience>('ghost');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [destinationSelected, setDestinationSelected] = useState(false);
  const [section, setSection] = useState<Section>('crews');
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const replay = mode === 'replay';

  function next() {
    if (step === 2) { onFinish(); return; }
    setPrivacyOpen(false);
    setStep(step === 0 ? 1 : 2);
  }

  function previous() {
    setPrivacyOpen(false);
    setStep(step === 2 ? 1 : 0);
  }

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        {step > 0 ? <NoxaIconButton icon="chevron-back" accessibilityLabel={t("Previous step")} variant="ghost" onPress={previous} /> : <NoxaCompactLogo />}
        {!replay && onLanguage && <NoxaIconButton icon="globe-outline" accessibilityLabel={t('Change language')} variant="ghost" onPress={onLanguage} />}
        <Text style={styles.progress} accessibilityLabel={t('Step {current} of {total}', {current: String(step + 1), total: String(STEPS.length)})}>{step + 1} / {STEPS.length}</Text>
        <NoxaMotionPressable accessibilityRole="button" onPress={onFinish} style={styles.linkTarget}><Text style={styles.link}>{replay ? t("Close") : t('Skip tour')}</Text></NoxaMotionPressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, compact && styles.pageCompact]} showsVerticalScrollIndicator={false}>
        {step < 2 ? (
          <>
            <View style={[styles.mapViewport, { height: compact ? 300 : Math.max(360, Math.min(490, height * 0.52)) }]}>
              {focused && <JourneyMap driving={step === 1} selected={destinationSelected} />}
              <View pointerEvents="box-none" style={styles.mapHeader}>
                <NoxaMotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Preview location visibility")}
                  accessibilityState={{ expanded: privacyOpen }}
                  onPress={() => setPrivacyOpen(open => !open)}
                  style={styles.identity}>
                  <Ionicons name="eye-off-outline" color={colors.text} size={19} />
                  <Text style={styles.identityText}>{t("Ghost")}</Text>
                  <Ionicons name={privacyOpen ? 'chevron-up' : 'chevron-down'} color={colors.textMuted} size={13} />
                </NoxaMotionPressable>
                <View style={styles.previewLabel}><Text style={styles.previewText}>{t("MAP PREVIEW")}</Text></View>
              </View>
              <View pointerEvents="box-none" style={styles.mapAction}>
                {step === 0
                  ? <NoxaIconButton icon="navigate-outline" accessibilityLabel={t("Preview Drive Together")} variant="overlay" onPress={next} />
                  : <NoxaIconButton icon={destinationSelected ? 'close-outline' : 'location-outline'} accessibilityLabel={destinationSelected ? t('Stop demo drive') : t('Preview group drive')} variant="overlay" onPress={() => setDestinationSelected(value => !value)} />}
              </View>
            </View>

            <View style={styles.details}>
              <Animated.View key={STEPS[step]} entering={ENTER} exiting={EXIT} style={styles.copy}>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.title}>{step === 0 ? t('Explore NOXA') : t("Drive together")}</Text>
                <Text style={styles.body}>{step === 0 ? t('Discover drivers, crews and events on the map.') : t('Invite friends, choose a destination and follow a shared route.')}</Text>
              </Animated.View>
              {privacyOpen ? (
                <Animated.View entering={ENTER} style={styles.copy}>
                  <Text style={styles.sectionLabel}>{t("Visibility preview")}</Text>
                  <NoxaSegmentedControl<Audience> accessibilityLabel={t("Preview audience")} value={audience} options={AUDIENCES.map(option => ({...option, label: t(option.label)}))} onChange={setAudience} />
                  <Text style={styles.body}>{t(audienceDescription[audience])} {t("Live Drive lasts up to four hours and can be stopped at any time.")}</Text>
                  <Text style={styles.note}>{t("Preview only. Your actual location sharing is unchanged.")}</Text>
                </Animated.View>
              ) : step === 1 ? (
                <NoxaButton variant="secondary" title={destinationSelected ? t('Stop demo drive') : t('Start demo drive')} onPress={() => setDestinationSelected(value => !value)} />
              ) : (
                <NoxaMotionPressable accessibilityRole="button" onPress={() => setPrivacyOpen(true)} style={styles.inlineAction}>
                  <Ionicons name="eye-off-outline" size={18} color={colors.textMuted} />
                  <Text style={styles.note}>{t("Location sharing is optional. See how it works.")}</Text>
                  <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                </NoxaMotionPressable>
              )}
              {step === 1 && destinationSelected && <Text style={styles.note}>{t("Demo only · route follows public roads; drivers are simulated. No live drive or invitation is created.")}</Text>}
            </View>
          </>
        ) : (
          <Animated.View entering={ENTER} style={styles.product}>
            <NoxaRootHeader title={t("Your NOXA")} subtitle={t("Explore the tools you'll use after signing in.")} />
            <NoxaSegmentedControl<Section> accessibilityLabel={t("Explore NOXA sections")} value={section} options={SECTIONS.map(option => ({...option, label: t(option.label)}))} onChange={setSection} />
            <Animated.View key={section} entering={ENTER} exiting={EXIT} style={styles.productContent}>
              {section === 'garage' ? (
                <>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>{t("What do you drive?")}</Text>
                  {getVehicleTypePickerItems().map(item => (
                    <VehicleTypeCard key={item.motionKey} item={item} selected={vehicle === item.vehicleType} onPress={() => setVehicle(item.vehicleType)} />
                  ))}
                  <Text style={styles.note}>{vehicle ? t('Selected for preview only. Add your vehicle after creating your account.') : t('Add a car or motorcycle whenever you are ready.')}</Text>
                </>
              ) : (
                <>
                  
                  <NoxaSurface style={styles.list}>
                    {section === 'crews' ? (
                      <>
                        <NoxaListRow icon="people-outline" label={t("Discover crews")} caption={t("Browse automotive communities")} />
                        <NoxaListRow icon="qr-code-outline" label={t("Quick Connect")} caption={t("Connect with friends by code")} isLast />
                      </>
                    ) : (
                      <>
                        <NoxaListRow icon="calendar-outline" label={t("Upcoming events")} caption={t("Browse car and motorcycle meets")} />
                        <NoxaListRow icon="navigate-outline" label={t("Group Drive")} caption={t("Make a shared trip with friends")} isLast />
                      </>
                    )}
                  </NoxaSurface>
                  <Text style={styles.note}>{t("Discover real communities and events after signing in.")}</Text>
                </>
              )}
            </Animated.View>
          </Animated.View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <NoxaButton fullWidth onPress={next} title={step === 2 ? (replay ? t("Done") : t("Create Account")) : step === 0 ? t("Drive Together") : t("Continue")} />
        {!replay && <>
          <NoxaMotionPressable accessibilityRole="button" onPress={onSignIn} style={styles.linkTarget}><Text style={styles.signIn}>{t("Sign In")}</Text></NoxaMotionPressable>
          <View style={styles.legalRow}>
            <NoxaMotionPressable accessibilityRole="link" onPress={onTerms} style={styles.legalTarget}><Text style={styles.note}>{t("Terms of Service")}</Text></NoxaMotionPressable>
            <Text style={styles.note}>·</Text>
            <NoxaMotionPressable accessibilityRole="link" onPress={onPrivacy} style={styles.legalTarget}><Text style={styles.note}>{t("Privacy Policy")}</Text></NoxaMotionPressable>
          </View>
        </>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  top: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, gap: spacing.sm },
  progress: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  linkTarget: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  link: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: spacing.md },
  pageCompact: { paddingBottom: spacing.sm },
  mapViewport: { width: '100%', backgroundColor: colors.surfaceBase, overflow: 'hidden' },
  mapHeader: { position: 'absolute', top: spacing.md, left: spacing.lg, right: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  identity: { minHeight: 48, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.glass, borderColor: colors.borderStrong, borderWidth: StyleSheet.hairlineWidth },
  identityText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  previewLabel: { backgroundColor: colors.glass, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  previewText: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  mapAction: { position: 'absolute', right: spacing.lg, bottom: 40 },
  details: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  copy: { gap: spacing.xs },
  title: { color: colors.text, fontFamily: typography.fontFamily.body, fontSize: 30, lineHeight: 35, fontWeight: '700', letterSpacing: -0.8 },
  body: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 17, flexShrink: 1 },
  inlineAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sectionTitle: { color: colors.text, fontSize: 23, fontWeight: '700' },
  product: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  productContent: { gap: spacing.md, paddingTop: spacing.md },
  list: { paddingHorizontal: spacing.md },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm, backgroundColor: colors.background, borderTopColor: colors.divider, borderTopWidth: StyleSheet.hairlineWidth },
  signIn: { color: colors.text, fontSize: 15, fontWeight: '600' },
  legalRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: spacing.xs },
  legalTarget: { minHeight: 44, justifyContent: 'center' },
});
