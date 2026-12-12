import { useLanguage } from '@/src/i18n/language';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Reanimated, {
  cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoxaSurface } from '@/src/components/ui';
import { animations, colors, geometry, spacing } from '@/src/theme';

export type DriveTogetherSheetSnap = 'collapsed' | 'medium' | 'expanded';

type Props = {
  bottomOffset: number;
  bottomInset: number;
  topOffset: number;
  snap: DriveTogetherSheetSnap;
  onSnapChange: (snap: DriveTogetherSheetSnap) => void;
  visible: boolean;
  onHidden: () => void;
  children: React.ReactNode;
};

export const COLLAPSED_HEIGHT = 108;
const MEDIUM_HEIGHT = 380;
const EXPANDED_MAX_HEIGHT = 560;

export function computeFloatingDetents(windowHeight: number, topOffset: number, floatingBottom: number) {
  const available = Math.max(0, windowHeight - topOffset - floatingBottom);
  const expanded = Math.min(EXPANDED_MAX_HEIGHT, available);
  const collapsed = Math.min(COLLAPSED_HEIGHT, expanded);
  const medium = Math.min(expanded, MEDIUM_HEIGHT, Math.max(collapsed, expanded - 120));
  return { collapsed, medium, expanded } satisfies Record<DriveTogetherSheetSnap, number>;
}

export function DriveTogetherSheet({
  bottomOffset, bottomInset, topOffset, snap, onSnapChange, visible, onHidden, children,
}: Props) {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const floatingBottom = Math.max(bottomOffset, bottomInset) + geometry.sheet.floatingBottomGap;
  const heights = useMemo(() => computeFloatingDetents(windowHeight, topOffset, floatingBottom), [floatingBottom, topOffset, windowHeight]);

  // Detents change real layout height, not a full-height sheet translated past
  // the bottom edge. This keeps both rounded corners and the safe-area gap
  // visible at every detent. The separate native transform handles entrances.
  const height = useSharedValue(heights[snap]);
  const heightStyle = useAnimatedStyle(() => ({ height: height.value }));
  const hiddenTravel = heights.expanded + floatingBottom + 16;
  const translateY = useRef(new Animated.Value(reduceMotion && visible ? 0 : hiddenTravel)).current;
  const visibleRef = useRef(visible);
  const motionEpoch = useRef(0);
  const lastVisibleContent = useRef(children);
  const dragStart = useRef(heights[snap]);

  useLayoutEffect(() => {
    visibleRef.current = visible;
    if (visible) lastVisibleContent.current = children;
  }, [children, visible]);

  const settleTo = useCallback((target: DriveTogetherSheetSnap) => {
    if (!visibleRef.current) return;
    cancelAnimation(height);
    height.value = reduceMotion ? heights[target] : withSpring(heights[target], animations.spring.sheet);
  }, [height, heights, reduceMotion]);

  useEffect(() => {
    if (visible) settleTo(snap);
    return () => cancelAnimation(height);
  }, [height, settleTo, snap, visible]);

  useEffect(() => {
    const epoch = ++motionEpoch.current;
    translateY.stopAnimation();
    if (visible) {
      if (reduceMotion) translateY.setValue(0);
      else Animated.spring(translateY, {
        toValue: 0, ...animations.spring.sheet, delay: animations.fast, useNativeDriver: true,
      }).start();
    } else {
      const finish = () => {
        if (motionEpoch.current === epoch && !visibleRef.current) onHidden();
      };
      if (reduceMotion) {
        translateY.setValue(hiddenTravel);
        finish();
      } else {
        Animated.timing(translateY, {
          toValue: hiddenTravel,
          duration: animations.step,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished }) => { if (finished) finish(); });
      }
    }
    return () => {
      motionEpoch.current += 1;
      translateY.stopAnimation();
    };
  }, [hiddenTravel, onHidden, reduceMotion, translateY, visible]);

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      visibleRef.current && Math.abs(gesture.dy) > 5 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      if (!visibleRef.current) return;
      cancelAnimation(height);
      dragStart.current = height.value;
    },
    onPanResponderMove: (_, gesture) => {
      if (!visibleRef.current) return;
      height.value = Math.max(heights.collapsed, Math.min(heights.expanded, dragStart.current - gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      if (!visibleRef.current) return;
      const projected = Math.max(heights.collapsed, Math.min(heights.expanded, dragStart.current - gesture.dy - gesture.vy * 64));
      const candidates: DriveTogetherSheetSnap[] = ['expanded', 'medium', 'collapsed'];
      const closest = candidates.reduce((best, candidate) =>
        Math.abs(projected - heights[candidate]) < Math.abs(projected - heights[best]) ? candidate : best, snap);
      settleTo(closest);
      if (closest !== snap) {
        if (Platform.OS === 'ios') void Haptics.selectionAsync().catch(() => undefined);
        onSnapChange(closest);
      }
    },
    onPanResponderTerminate: () => settleTo(snap),
  }), [height, heights, onSnapChange, settleTo, snap]);

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.sheet,
        {
          left: Math.max(insets.left, geometry.sheet.floatingInset),
          right: Math.max(insets.right, geometry.sheet.floatingInset),
          bottom: floatingBottom,
          transform: [{ translateY }],
        },
      ]}>
      <Reanimated.View style={[styles.heightFrame, heightStyle]}>
        <NoxaSurface roundedRadius={geometry.sheet.floatingRadius} level="sheet" style={styles.shell}>
          <View
            accessibilityLabel={t("Drive Together panel")}
            accessibilityRole="adjustable"
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            accessibilityValue={{ min: 0, max: 2, now: snap === 'collapsed' ? 0 : snap === 'medium' ? 1 : 2 }}
            onAccessibilityAction={({ nativeEvent }) => {
              if (!visibleRef.current) return;
              const target = nativeEvent.actionName === 'increment'
                ? snap === 'collapsed' ? 'medium' : 'expanded'
                : nativeEvent.actionName === 'decrement'
                  ? snap === 'expanded' ? 'medium' : 'collapsed'
                  : snap;
              if (target !== snap) onSnapChange(target);
            }}
            style={styles.handleArea}
            {...panResponder.panHandlers}>
            <View style={styles.handle} />
          </View>
          <View style={styles.content}>
            {visible ? children : lastVisibleContent.current}
          </View>
        </NoxaSurface>
      </Reanimated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', zIndex: 55 },
  heightFrame: { overflow: 'hidden', borderRadius: geometry.sheet.floatingRadius },
  shell: { flex: 1 },
  handleArea: { height: 26, alignItems: 'center', justifyContent: 'center' },
  handle: {
    width: geometry.sheet.handleWidth,
    height: geometry.sheet.handleHeight,
    borderRadius: 2,
    backgroundColor: colors.neutralStrong,
  },
  content: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: geometry.sheet.gutter,
    paddingBottom: spacing.sm,
  },
});
