import { StyleSheet, View } from 'react-native';
import Animated, { Easing, LinearTransition, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { animations, colors, radius, spacing } from '@/src/theme';

const travel = LinearTransition.duration(animations.step)
  .easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

// The track and its equal-width buttons share the same parent. Native layout
// handles rotation and fractional widths without measuring each button in JS.
export function NoxaSelectionTrack({ index, count, navigation = false }: {
  index: number;
  count: number;
  navigation?: boolean;
}) {
  const reduced = useReducedMotion();
  if (index < 0 || index >= count || count < 1) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      layout={reduced ? undefined : travel}
      style={[styles.slot, { start: `${100 * index / count}%`, width: `${100 / count}%` }]}>
      <View style={[styles.fill, navigation && styles.navigation]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { position: 'absolute', top: 0, bottom: 0, paddingHorizontal: spacing.xxs / 2 },
  fill: {
    flex: 1, borderCurve: 'continuous', borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised,
  },
  navigation: { borderRadius: radius.pill, backgroundColor: colors.surfaceSoft, borderColor: colors.border },
});
