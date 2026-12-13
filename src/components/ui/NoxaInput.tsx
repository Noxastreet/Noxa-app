import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { NoxaCutBackground } from './NoxaSurface';
import { animations, colors, geometry, radius, spacing, typography } from '@/src/theme';

const focusIn = FadeIn.duration(animations.fast).reduceMotion(ReduceMotion.System);
const focusOut = FadeOut.duration(animations.press).reduceMotion(ReduceMotion.System);

type NoxaInputProps = TextInputProps & {
  compact?: boolean;
  error?: string;
  hint?: string;
  label?: string;
  trailing?: ReactNode;
};

export function NoxaInput({
  compact = false,
  error,
  hint,
  label,
  onBlur,
  onFocus,
  placeholderTextColor = colors.textMuted,
  style,
  trailing,
  ...props
}: NoxaInputProps) {
  const [hasFocus, setFocused] = useState(false);
  const writable = props.editable !== false && !props.readOnly;
  const focused = hasFocus && writable;
  useEffect(() => { if (!writable) setFocused(false); }, [writable]);

  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, focused && styles.labelFocused]}>{label}</Text> : null}
      <View style={[styles.shell, compact && styles.shellCompact]}>
        <NoxaCutBackground
          borderColor={error ? colors.textCritical : focused ? colors.textQuiet : colors.border}
          cut={geometry.cut.sm}
          roundedRadius={radius.lg}
          fill={focused ? colors.surfaceRaised : colors.surfaceSoft}
        />
        <TextInput
          {...props}
          accessibilityLabel={props.accessibilityLabel ?? label ?? props.placeholder}
          accessibilityHint={[props.accessibilityHint, error ?? hint].filter(Boolean).join('. ') || undefined}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          placeholderTextColor={placeholderTextColor}
          selectionColor={colors.primary}
          style={[styles.input, compact && styles.inputCompact, style]}
        />
        {focused ? (
          <Animated.View pointerEvents="none" accessible={false} entering={focusIn} exiting={focusOut}
            style={[styles.focusBar, error && styles.focusError]} />
        ) : null}
        {trailing}
      </View>
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: {
    color: colors.textQuiet,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
    fontWeight: '600',
  },
  labelFocused: { color: colors.text },
  focusBar: {
    position: 'absolute', start: spacing.xs, height: 18, width: 2,
    borderRadius: radius.pill, backgroundColor: colors.text,
  },
  focusError: { backgroundColor: colors.textCritical },
  shell: {
    position: 'relative',
    minHeight: geometry.controlHeight.primary,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  shellCompact: {
    minHeight: geometry.controlHeight.compact,
  },
  input: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    minHeight: geometry.controlHeight.primary,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: typography.body,
  },
  inputCompact: {
    minHeight: geometry.controlHeight.compact,
  },
  error: { color: colors.textCritical, fontSize: typography.caption, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: typography.caption },
});
