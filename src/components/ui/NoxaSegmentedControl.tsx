import { useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { NoxaSelectionTrack } from './NoxaSelectionTrack';
import { NoxaCutBackground } from './NoxaSurface';
import { animations, colors, geometry, radius, spacing, typography } from '@/src/theme';

type SegmentOption<T extends string> = {
  label: string;
  value: T;
  count?: number;
};

type NoxaSegmentedControlProps<T extends string> = {
  accessibilityLabel: string;
  onChange: (value: T) => void;
  onReselect?: (value: T) => void;
  options: readonly SegmentOption<T>[];
  value: T;
};

type SegmentItemProps<T extends string> = {
  onChange: (value: T) => void;
  onReselect?: (value: T) => void;
  option: SegmentOption<T>;
  selected: boolean;
};

function SegmentItem<T extends string>({
  onChange,
  onReselect,
  option,
  selected,
}: SegmentItemProps<T>) {
  const reduceMotion = useReducedMotion();
  const selectedProgress = useSharedValue(selected ? 1 : 0);
  const pressProgress = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(selectedProgress);
    cancelAnimation(pressProgress);
    pressProgress.value = 0;
    selectedProgress.value = reduceMotion
      ? selected ? 1 : 0
      : withSpring(selected ? 1 : 0, animations.spring.surface);
    return () => {
      cancelAnimation(selectedProgress);
      cancelAnimation(pressProgress);
    };
  }, [pressProgress, reduceMotion, selected, selectedProgress]);

  const contentMotion = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 - pressProgress.value * 0.22 : 1,
    transform: [
      {
        scale: reduceMotion ? 1 : interpolate(
          pressProgress.value,
          [0, 1],
          [1, animations.pressedScale],
        ),
      },
    ],
  }));

  const markMotion = useAnimatedStyle(() => ({
    opacity: selectedProgress.value,
    transform: [{ scaleX: reduceMotion ? 1 : Math.max(0.001, selectedProgress.value) }],
  }));

  const handlePressIn = () => {
    pressProgress.value = reduceMotion
      ? 1
      : withSpring(1, animations.spring.press);
  };

  const handlePressOut = () => {
    pressProgress.value = reduceMotion
      ? 0
      : withSpring(0, animations.spring.press);
  };

  return (
    <Pressable
      accessibilityLabel={typeof option.count === 'number' ? `${option.label}, ${option.count}` : option.label}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={() => {
        if (selected) {
          onReselect?.(option.value);
          return;
        }
        void Haptics.selectionAsync().catch(() => undefined);
        onChange(option.value);
      }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.segment}>
      <Animated.View pointerEvents="none" style={[styles.mark, markMotion]} />
      <Animated.View style={[styles.segmentContent, contentMotion]}>
        <Text style={[styles.label, selected && styles.labelSelected]}>
          {option.label}
        </Text>
        {typeof option.count === 'number' ? (
          <View style={[styles.count, selected && styles.countSelected]}>
            <Text style={[styles.countText, selected && styles.countTextSelected]}>
              {option.count}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function NoxaSegmentedControl<T extends string>({
  accessibilityLabel,
  onChange,
  onReselect,
  options,
  value,
}: NoxaSegmentedControlProps<T>) {
  const { width, fontScale } = useWindowDimensions();
  const space = width / Math.max(1, fontScale);
  // Four translated section names and counters need more room at large type.
  const columns = space < 245 ? 1 : options.length === 4 && space < 430 ? 2 : Math.max(1, options.length);
  const rows = [];
  for (let i = 0; i < options.length; i += columns) {
    const row = options.slice(i, i + columns);
    rows.push(
      <View key={row[0].value} style={styles.row}>
        <NoxaSelectionTrack count={row.length} index={row.findIndex(option => option.value === value)} />
        {row.map(option => (
          <SegmentItem key={option.value} onChange={onChange} onReselect={onReselect}
            option={option} selected={option.value === value} />
        ))}
      </View>,
    );
  }
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tablist"
      style={styles.control}>
      <NoxaCutBackground
        borderColor={colors.border}
        cut={geometry.cut.md}
        roundedRadius={radius.lg}
        fill={colors.surfaceBase}
      />
      {rows}
    </View>
  );
}

const styles = StyleSheet.create({
  control: {
    position: 'relative',
    minHeight: 52,
    padding: spacing.xxs,
    gap: spacing.xxs,
  },
  row: { flexDirection: 'row' },
  segment: {
    position: 'relative',
    minHeight: 44,
    flex: 1,
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  mark: {
    position: 'absolute', bottom: spacing.xxs, alignSelf: 'center',
    width: 18, height: 2, borderRadius: radius.pill, backgroundColor: colors.routeActive,
  },
  segmentContent: {
    minHeight: 44,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
  },
  label: {
    flexShrink: 1,
    color: colors.textQuiet,
    textAlign: 'center',
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
    letterSpacing: 0,
    fontWeight: '600',
  },
  labelSelected: { color: colors.text, fontWeight: '700' },
  count: {
    minWidth: 22,
    minHeight: 22,
    paddingVertical: spacing.xxs,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxs,
    borderRadius: 11,
    backgroundColor: colors.surfacePressed,
  },
  countSelected: { backgroundColor: colors.primaryMuted },
  countText: { color: colors.textQuiet, fontSize: 9, fontWeight: '900' },
  countTextSelected: { color: colors.text },
});
