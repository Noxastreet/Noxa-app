import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion } from 'react-native-reanimated';

import { NoxaButton } from '@/src/components/ui';
import { useSocialWords } from '@/src/features/social/words';
import { useLanguage } from '@/src/i18n/language';
import { animations, colors, radius, shadows, spacing, typography } from '@/src/theme';
import type { DriveParticipant } from '../types';
import type { DriveOutcome } from '../useDriveMoments';

const enter = FadeInDown.withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
  .duration(animations.sheetRise).reduceMotion(ReduceMotion.System);
const settle = LinearTransition.duration(animations.step).reduceMotion(ReduceMotion.System);
const reveal = FadeIn.duration(animations.lightReveal).reduceMotion(ReduceMotion.System);
const exit = FadeOut.duration(animations.base).reduceMotion(ReduceMotion.System);

function LobbyFace({ driver }: { driver: DriveParticipant }) {
  const { t } = useLanguage();
  const [failed, setFailed] = useState<string | null>(null);
  const uri = driver.profile?.avatarUrl;
  const name = driver.profile?.displayName?.trim() || driver.profile?.username?.trim() || t('Driver');
  const host = driver.role === 'host';
  const initials = name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return (
    <Animated.View entering={enter} layout={settle} accessible
      accessibilityLabel={host ? name + ' · ' + t('Host') : name}
      style={[styles.face, host && styles.host]}>
      {uri && failed !== uri ? (
        <Image source={{ uri }} style={styles.photo} cachePolicy="memory" contentFit="cover"
          recyclingKey={uri} onError={() => setFailed(uri)} />
      ) : <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.initials}>{initials}</Text>}
    </Animated.View>
  );
}

export function lobbyDrivers(participants: DriveParticipant[]) {
  return participants.filter(p => p.status === 'accepted' || p.status === 'active')
    .sort((a, b) => Number(b.role === 'host') - Number(a.role === 'host'));
}

export function LobbyLineup({ drivers, message }: { drivers: DriveParticipant[]; message: string }) {
  const { t } = useLanguage();
  return (
    <View style={styles.lineup}>
      <View style={styles.lineupHeader}>
        <View style={styles.faces}>
          {drivers.slice(0, 8).map(driver => <LobbyFace key={driver.userId} driver={driver} />)}
        </View>
        <Text style={styles.count} accessibilityLabel={t('Drivers') + ' · ' + drivers.length + '/8'}>
          {drivers.length}/8
        </Text>
      </View>
      <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
    </View>
  );
}

// The accent lives inside the existing surface and never substitutes for
// route progress. No frame loop, map camera change or navigation delay.
export function DriveLight({ finish = false }: { finish?: boolean }) {
  const id = finish ? 'driveFinish' : 'driveDeparture';
  const tint = finish ? colors.success : colors.routeActive;
  return (
    <Animated.View entering={reveal} exiting={exit} pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="4%" cy="92%" rx="86%" ry="96%">
            <Stop offset="0%" stopColor={tint} stopOpacity={0.19} />
            <Stop offset="100%" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" rx={radius.lg} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

export function DriveStatusLine({ arrived, departing, count }: {
  arrived?: boolean; departing?: boolean; count: number;
}) {
  const { t } = useLanguage();
  const phase = arrived ? 'arrived' : departing ? 'departure' : 'active';
  const label = arrived ? t('At destination · Group still active')
    : departing ? t('Drive started') : t('DRIVE TOGETHER');
  return (
    <Animated.View entering={reveal} key={phase} style={styles.status}>
      <Ionicons name={arrived ? 'flag' : departing ? 'navigate' : 'people-outline'} size={16}
        color={arrived ? colors.success : departing ? colors.textAccent : colors.textQuiet} />
      <Text style={styles.statusLabel}>{label}</Text>
      <Text style={styles.statusCount}>{t('Drivers')} · {count}</Text>
    </Animated.View>
  );
}

function StoryButton({ onPress }: { onPress: () => void }) {
  const words = useSocialWords();
  return <NoxaButton title={words.show} size="sm" onPress={onPress} />;
}

export function DriveOutcomeNotice({ outcome, top, onStory }: { outcome: DriveOutcome; top: number; onStory?: () => void }) {
  const { t } = useLanguage();
  const ended = outcome === 'ended';
  const label = ended ? t('Group drive ended') : outcome === 'left' ? t('You left the group')
    : outcome === 'cancelled' ? t('Lobby cancelled') : t('Group session closed');
  return (
    <Animated.View pointerEvents={onStory ? 'auto' : 'none'} entering={enter} exiting={exit} style={[styles.notice, { top }]}>
      {ended ? <DriveLight finish /> : null}
      <Ionicons name={ended ? 'flag' : outcome === 'left' ? 'exit-outline' : 'people-outline'}
        size={21} color={ended ? colors.success : colors.textQuiet} />
      {onStory ? <StoryButton onPress={onStory} /> : null}
      <Text accessibilityLiveRegion="polite" style={styles.noticeTitle}>{label}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lineup: { gap: spacing.xs, paddingBottom: spacing.xxs },
  lineupHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  faces: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', paddingLeft: spacing.xs },
  face: {
    width: 34, height: 34, borderRadius: radius.pill, overflow: 'hidden', marginLeft: -spacing.xs,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2,
    borderColor: colors.surface, backgroundColor: colors.surfaceRaised,
  },
  host: { borderColor: colors.textAccent },
  photo: { width: '100%', height: '100%' },
  initials: { color: colors.text, fontSize: 11, fontWeight: '800' },
  count: { ...typography.v2.row, color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  message: { color: colors.textQuiet, fontSize: 13, lineHeight: 18 },
  status: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statusLabel: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' },
  statusCount: { flexShrink: 1, fontSize: typography.caption, color: colors.textQuiet, fontVariant: ['tabular-nums'] },
  notice: {
    position: 'absolute', alignSelf: 'center', zIndex: 70, maxWidth: '90%',
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, ...shadows.card,
  },
  noticeTitle: { flexShrink: 1, ...typography.v2.row, color: colors.text, fontWeight: '700' },
});
