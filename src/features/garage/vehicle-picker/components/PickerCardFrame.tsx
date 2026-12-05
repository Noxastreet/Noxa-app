import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';

import { colors, radius, spacing } from '@/src/theme';

import { pickerMotion } from '../motion';

type PickerCardFrameProps = {
  accessibilityLabel: string;
  children: ReactNode;
  compact?: boolean;
  motionKey: string;
  onPress: () => void;
  selected?: boolean;
};

/**
 * Private visual primitive only.
 * Semantic vehicle picker cards stay separate so each can own future motion.
 */
export function PickerCardFrame({
  accessibilityLabel,
  children,
  compact = false,
  motionKey,
  onPress,
  selected = false,
}: PickerCardFrameProps) {
  return (
    <Animated.View
      entering={pickerMotion.cardEnter}
      layout={pickerMotion.layout}>
      <NoxaMotionPressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        nativeID={motionKey}
        onPress={onPress}
        style={[
          styles.card,
          compact ? styles.compact : styles.regular,
          selected && styles.selected,
        ]}>
        <View pointerEvents="none" style={styles.content}>
          {children}
        </View>
      </NoxaMotionPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  regular: {
    minHeight: 92,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  compact: {
    minHeight: 54,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  selected: {
    borderColor: colors.borderAccent,
    backgroundColor: colors.primarySubtle,
  },
  pressed: {
    opacity: 0.9,
  },
  content: {
    flex: 1,
  },
});