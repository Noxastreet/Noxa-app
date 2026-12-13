import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { NoxaCutBackground } from './NoxaSurface';
import { animations, colors, geometry, radius, spacing, typography } from '@/src/theme';

type NoxaListRowProps = {
  caption?: string;
  destructive?: boolean;
  disabled?: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  isLast?: boolean;
  label: string;
  onPress?: () => void;
  value?: string;
};

export function NoxaListRow({
  caption,
  destructive = false,
  disabled = false,
  icon,
  isLast = false,
  label,
  onPress,
  value,
}: NoxaListRowProps) {
  const { width, fontScale } = useWindowDimensions();
  const stackValue = Boolean(value && (caption || width < 360 || fontScale > 1.15));
  const reduceMotion = useReducedMotion();
  const press = useSharedValue(0);
  const enabled = !!onPress && !disabled;
  useEffect(() => {
    cancelAnimation(press);
    press.value = 0;
    return () => cancelAnimation(press);
  }, [enabled, press, reduceMotion]);
  const motion = useAnimatedStyle(() => ({
    opacity: 1 - press.value * 0.12,
    transform: [{ scale: reduceMotion ? 1 : 1 - press.value * 0.012 }],
  }));
  const arrowMotion = useAnimatedStyle(() => ({
    transform: [{ translateX: reduceMotion ? 0 : press.value * spacing.xxs }],
  }));
  return (
    <Pressable
      accessibilityLabel={[label, value, caption].filter(Boolean).join(', ')}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { disabled } : undefined}
      disabled={!onPress || disabled}
      onPress={onPress}
      onPressIn={() => { if (enabled) press.value = reduceMotion ? 1 : withSpring(1, animations.spring.press); }}
      onPressOut={() => { press.value = reduceMotion ? 0 : withSpring(0, animations.spring.press); }}
      style={[!isLast && styles.divider, disabled && styles.disabled]}>
      <Animated.View style={[styles.row, motion]}>
        <View style={styles.icon}>
          <NoxaCutBackground
            borderColor={destructive ? colors.borderAccent : colors.border}
            cut={geometry.cut.sm}
            roundedRadius={radius.md}
            fill={destructive ? colors.primarySubtle : colors.surfaceSoft}
          />
          <View><Ionicons name={icon} size={20} color={destructive ? colors.textAccent : colors.text} /></View>
        </View>
        <View style={styles.copy}>
          <Text style={[styles.label, destructive && styles.labelDestructive]}>{label}</Text>
          {stackValue ? <Text style={styles.stackedValue}>{value}</Text> : null}
          {caption ? <Text style={styles.caption}>{caption}</Text> : null}
        </View>
        {value && !stackValue ? <Text style={styles.value}>{value}</Text> : null}
        {onPress ? (
          <Animated.View style={arrowMotion}>
            <Ionicons name="chevron-forward" size={16} color={colors.textQuiet} />
          </Animated.View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  icon: {
    position: 'relative',
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0 },
  label: {
    color: colors.text,
    fontSize: typography.v2.row.fontSize,
    lineHeight: typography.v2.row.lineHeight,
    fontWeight: '600',
  },
  labelDestructive: { color: colors.textAccent },
  caption: { marginTop: 4, color: colors.textMuted, fontSize: 13, lineHeight: 18, fontWeight: '400' },
  stackedValue: { color: colors.textQuiet, fontSize: 14, lineHeight: 20, marginTop: spacing.xxs },
  value: { maxWidth: '36%', flexShrink: 1, color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '500', textAlign: 'right' },
  disabled: { opacity: 0.5 },
});
