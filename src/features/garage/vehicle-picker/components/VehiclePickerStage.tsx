import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { geometry, colors, spacing, typography } from '@/src/theme';

import { pickerMotion } from '../motion';

type VehiclePickerStageProps = {
  children: ReactNode;
  direction?: 'forward' | 'back';
  eyebrow: string;
  onBack?: () => void;
  subtitle: string;
  title: string;
};

export function VehiclePickerStage({
  children,
  direction = 'forward',
  eyebrow,
  onBack,
  subtitle,
  title,
}: VehiclePickerStageProps) {
  const { t } = useLanguage();
  return (
    <Animated.View
      collapsable={false}
      entering={direction === 'back' ? pickerMotion.stageBackEnter : pickerMotion.stageEnter}
      exiting={pickerMotion.stageExit}
      layout={pickerMotion.layout}
      style={styles.root}>
      <View style={styles.headerRow}>
        {onBack ? (
          <NoxaMotionPressable
            accessibilityLabel={t("Go back")}
            accessibilityRole="button"
            onPress={onBack}
            style={[styles.backButton]}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </NoxaMotionPressable>
        ) : <View style={styles.backSpacer} />}
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  backButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backSpacer: {
    width: 42,
  },
  pressed: {
    opacity: 0.72,
  },
  heading: {
    flex: 1,
    paddingRight: spacing.md,
  },
  eyebrow: {
    color: colors.textAccent,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  title: {
    marginTop: spacing.xxs,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 35,
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '700',
    lineHeight: 18,
  },
});