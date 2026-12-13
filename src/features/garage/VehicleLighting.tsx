import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { animations, colors } from '@/src/theme';
import { vehicleColorOptions } from './vehicle-picker/vehicleColors';

const reveal = FadeIn.duration(animations.lightReveal)
  .easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

// The fixed scrim protects the name before the optional paint reflection fades in.
// Only the featured vehicle gets the second layer. Never animate the photo itself.
export const VehicleLighting = memo(function VehicleLighting({
  paint, featured = false,
}: { paint: string | null; featured?: boolean }) {
  const name = paint?.trim().toLowerCase();
  const tint = vehicleColorOptions.find(option => option.id === name)?.hex ?? colors.white;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={colors.background} stopOpacity={0.64} />
            <Stop offset="36%" stopColor={colors.background} stopOpacity={0.02} />
            <Stop offset="54%" stopColor={colors.background} stopOpacity={0.08} />
            <Stop offset="82%" stopColor={colors.background} stopOpacity={0.81} />
            <Stop offset="100%" stopColor={colors.surface} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#shade)" />
      </Svg>
      {featured ? (
        <Animated.View entering={reveal} style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="paint" cx="84%" cy="5%" rx="75%" ry="62%">
                <Stop offset="0%" stopColor={tint} stopOpacity={0.34} />
                <Stop offset="100%" stopColor={tint} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#paint)" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
});
