import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { NoxaButton } from './NoxaButton';
import { NoxaIconButton } from './NoxaIconButton';
import { colors, spacing, typography } from '@/src/theme';

type Props = {
  title: string;
  subtitle?: string;
} & (
  | { actions?: ReactNode; addAction?: never }
  | { actions?: never; addAction: { title: string; accessibilityLabel: string; onPress: () => void } }
);

export function NoxaRootHeader({ title, subtitle, actions, addAction }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const available = width / Math.max(1, fontScale);
  const compact = available < 380 || title.length > 8;
  const iconOnly = available < 360 || (title.length > 8 && available < 400);
  const controls = addAction ? (
    iconOnly ? (
      <NoxaIconButton icon="add" accessibilityLabel={addAction.accessibilityLabel} onPress={addAction.onPress} />
    ) : (
      <NoxaButton {...addAction} size="sm" variant="secondary"
        leadingIcon={<Ionicons name="add" size={16} color={colors.text} />} />
    )
  ) : actions;
  return (
    <View style={styles.header}>
      <View style={styles.heading}>
        <View style={styles.titleRow}>
          <View style={styles.accent} />
          <Text accessibilityRole="header" style={[styles.title, compact && styles.compact]}>{title}</Text>
        </View>
        {controls ? <View style={styles.actions}>{controls}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 82, gap: spacing.xxs },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  titleRow: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  accent: { width: 4, height: 24, borderRadius: 2, backgroundColor: colors.routeActive, transform: [{ skewX: '-14deg' }] },
  compact: { ...typography.v2.value },
  title: {
    flexShrink: 1,
    color: colors.text,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.v2.hero.fontSize,
    lineHeight: typography.v2.hero.lineHeight,
    letterSpacing: typography.v2.hero.letterSpacing,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textQuiet,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  actions: {
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
