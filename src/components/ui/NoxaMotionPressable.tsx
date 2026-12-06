import { useEffect } from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, withSpring,
} from 'react-native-reanimated';
import { animations } from '@/src/theme';

// Use the same physical feedback for plain rows, text links and image tiles.
// Animate the pressable itself: no extra layout wrapper or delayed onPress.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  feedback?: 'subtle' | 'opacity';
};

export function NoxaMotionPressable({
  style, feedback = 'subtle', disabled, onPressIn, onPressOut, ...props
}: Props) {
  const reduceMotion = useReducedMotion();
  const baseStyle = StyleSheet.flatten(style);
  const baseOpacity = typeof baseStyle?.opacity === 'number' ? baseStyle.opacity : 1;
  const canScale = feedback === 'subtle' && !baseStyle?.transform && !reduceMotion;
  const interactive = !disabled && Boolean(props.onPress || props.onLongPress || onPressIn || onPressOut);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(scale);
    cancelAnimation(opacity);
    scale.value = 1;
    opacity.value = 1;
    return () => { cancelAnimation(scale); cancelAnimation(opacity); };
  }, [interactive, canScale, reduceMotion, scale, opacity]);
  const motion = useAnimatedStyle(() => ({
    opacity: baseOpacity * opacity.value,
    ...(canScale ? { transform: [{ scale: scale.value }] } : {}),
  }));
  return (
    <AnimatedPressable
      {...props}
      accessibilityRole={props.accessibilityRole ?? (props.onPress || props.onLongPress ? 'button' : undefined)}
      disabled={disabled}
      onPressIn={event => {
        if (!interactive) return;
        opacity.value = withTiming(reduceMotion ? 0.78 : animations.pressOpacity, { duration: reduceMotion ? 0 : animations.press });
        scale.value = !canScale ? 1 : withSpring(0.985, animations.spring.press);
        onPressIn?.(event);
      }}
      onPressOut={event => {
        if (!interactive) return;
        opacity.value = withTiming(1, { duration: reduceMotion ? 0 : animations.press });
        scale.value = !canScale ? 1 : withSpring(1, animations.spring.press);
        onPressOut?.(event);
      }}
      style={[style, motion]}
    />
  );
}
