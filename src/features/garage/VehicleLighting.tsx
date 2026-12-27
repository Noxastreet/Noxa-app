import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { animations, colors } from '@/src/theme';
import { vehicleColorOptions } from './vehicle-picker/vehicleColors';

export type VehicleLight = 'natural' | 'studio' | 'night';

const reveal = FadeIn.duration(animations.lightReveal)
  .easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);

// Keep the caption legible independently of the light. Only the reflection
// remounts on a mode change, leaving the image and its signed URL untouched.
export const VehicleLighting = memo(function VehicleLighting({
  paint, featured = false, mode = 'studio', focus,
}: { paint: string | null; featured?: boolean; mode?: VehicleLight; focus?: number }) {
  const name = paint?.trim().toLowerCase();
  const tint = vehicleColorOptions.find(option => option.id === name)?.hex ?? colors.white;
  const night = mode === 'night';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      {featured && mode !== 'natural' ? (
        <Animated.View key={mode} entering={reveal} style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="paint" cx={focus == null ? (night ? '0%' : '95%') : focus + '%'} cy={focus != null ? '45%' : night ? '56%' : '8%'} rx="82%" ry="62%">
                <Stop offset="0%" stopColor={night ? colors.primary : tint} stopOpacity={night ? 0.46 : 0.34} />
                <Stop offset="100%" stopColor={night ? colors.primary : tint} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id="rim" cx={focus == null ? (night ? '96%' : '28%') : (100 - focus) + '%'} cy="0%" rx="62%" ry="58%">
                <Stop offset="0%" stopColor={colors.white} stopOpacity={night ? 0.14 : 0.34} />
                <Stop offset="100%" stopColor={colors.white} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            {night ? <Rect width="100%" height="100%" fill={colors.background} opacity={0.28} /> : null}
            <Rect width="100%" height="100%" fill="url(#paint)" />
            <Rect width="100%" height="100%" fill="url(#rim)" />
          </Svg>
        </Animated.View>
      ) : null}
      {focus == null ? <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={colors.background} stopOpacity={0.65} />
            <Stop offset="28%" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="52%" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="80%" stopColor={colors.background} stopOpacity={0.82} />
            <Stop offset="100%" stopColor={colors.surface} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#shade)" />
      </Svg> : null}
    </View>
  );
});
