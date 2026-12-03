import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '@/src/theme';

type NoxaTopBarProps = {
  title?: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  centered?: boolean;
};

export function NoxaTopBar({ centered = false, left, right, subtitle, title }: NoxaTopBarProps) {
  return (
    <View style={styles.bar}>
      {left || centered ? <View style={styles.side}>{left}</View> : null}
      <View style={[styles.copy, centered && styles.copyCentered]}>
        {title ? (
          <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, centered && styles.centeredText]}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text numberOfLines={2} style={[styles.subtitle, centered && styles.centeredText]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right || centered ? <View style={[styles.side, styles.right]}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  side: { width: 44, minHeight: 44, justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  copy: { flex: 1, minWidth: 0 },
  copyCentered: { alignItems: 'center' },
  centeredText: { textAlign: 'center' },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.v2.section.fontSize,
    lineHeight: typography.v2.section.lineHeight,
    letterSpacing: typography.v2.section.letterSpacing,
    fontWeight: '900',
  },
  subtitle: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '600',
    lineHeight: 17,
  },
});
