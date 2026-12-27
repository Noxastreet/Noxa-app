import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NoxaIconButton, NoxaMotionPressable } from '@/src/components/ui';
import { useSocialWords } from '@/src/features/social/words';
import { useLanguage } from '@/src/i18n/language';
import { colors, radius, shadows, spacing, typography } from '@/src/theme';
import type { LatLng, MapboxEvent } from './types';
import type { MeetPin } from './meetPins';
import { nearbyEvents, type HomeEvent } from './nearbyEvents';

type Props = {
  rows: HomeEvent[]; pins: MeetPin[]; fix: LatLng | null; bottom: number;
  distance: (a: LatLng, b: LatLng) => number; onSelect: (event: MapboxEvent) => void; onClose: () => void;
};

export function HomeEvents({ rows, pins, fix, bottom, distance, onSelect, onClose }: Props) {
  const words = useSocialWords();
  const { locale, t } = useLanguage();
  const [now, setNow] = useState(Date.now);
  const [selected, setSelected] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const items = useMemo(() => {
    // A GPS update can arrive between the 30-second clock ticks.
    const checkedAt = fix?.timestamp && fix.timestamp > now ? Date.now() : now;
    return nearbyEvents(rows, pins, fix, checkedAt, distance);
  }, [rows, pins, fix, now, distance]);
  const index = Math.max(0, items.findIndex(item => item.event.id === selected));
  if (!items.length) return null;
  const { event, start, km } = items[index];
  const date = new Date(start);
  const when = start <= now ? words.live : date.toDateString() === new Date(now).toDateString()
    ? words.today + ' ' + date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  const where = words.near + ' · ' +
    km.toLocaleString(locale, { maximumFractionDigits: km < 10 ? 1 : 0 }) + ' ' + words.unit;
  const next = items[(index + 1) % items.length];
  return (
    <View style={[styles.card, { bottom }]}>
      <View style={styles.marker} />
      <NoxaMotionPressable accessibilityRole="button" feedback="opacity" style={styles.copy} onPress={() => onSelect(event)}>
        <Text style={styles.meta} numberOfLines={1}>{[when, where].join(' · ')}</Text>
        <Text style={styles.title} numberOfLines={2}>{event.title}</Text>
      </NoxaMotionPressable>
      {items.length > 1 ? <NoxaIconButton icon="chevron-forward" variant="ghost"
        accessibilityLabel={t('Next') + ' · ' + next.event.title} onPress={() => setSelected(next.event.id)} /> : null}
      <NoxaIconButton variant="ghost" icon="close" iconSize={18} accessibilityLabel={words.close} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: spacing.md, right: spacing.md, maxWidth: 520, zIndex: 30,
    padding: spacing.xs, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, borderRadius: radius.hero, ...shadows.card },
  marker: { width: 3, height: 34, borderRadius: radius.pill, backgroundColor: colors.routeActive, marginLeft: spacing.xs },
  copy: { flex: 1, minHeight: 44, gap: spacing.xxs, paddingHorizontal: spacing.sm, justifyContent: 'center' },
  meta: { color: colors.textAccent, fontSize: typography.caption, fontWeight: '700' },
  title: { ...typography.v2.row, color: colors.text, fontWeight: '700' },
});
