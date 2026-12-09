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
import { useReducedMotion } from 'react-native-reanimated';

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

const COLLAPSED_HEIGHT = 108;
const MEDIUM_HEIGHT = 286;
const EXPANDED_MAX_HEIGHT = 480;

export function DriveTogetherSheet({
  bottomOffset,
  bottomInset,
  topOffset,
  snap,
  onSnapChange,
  visible,
  onHidden,
  children,
}: Props) {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const heights = useMemo(() => {
    // Respect the actual viewport even on compact or rotated devices.
    const available = Math.max(0, windowHeight - topOffset - bottomOffset);
    const expanded = Math.min(EXPANDED_MAX_HEIGHT, available);
    const collapsed = Math.min(COLLAPSED_HEIGHT, expanded);
    const medium = Math.min(
      expanded,
      MEDIUM_HEIGHT,
      Math.max(collapsed, collapsed + 110, expanded - 140),
    );

    return {
      collapsed,
      medium,
      expanded,
    } satisfies Record<DriveTogetherSheetSnap, number>;
  }, [bottomOffset, topOffset, windowHeight]);

  const translateForSnap = useCallback(
    (target: DriveTogetherSheetSnap) => heights.expanded - heights[target],
    [heights],
  );

  const translateY = useRef(
    new Animated.Value(
      reduceMotion ? translateForSnap(snap) : heights.expanded,
    ),
  ).current;
  const startTranslateRef = useRef(reduceMotion ? translateForSnap(snap) : heights.expanded);
  const visibleRef = useRef(visible);
  const motionEpoch = useRef(0);
  const lastVisibleContent = useRef(children);
  useLayoutEffect(() => {
    visibleRef.current = visible;
    if (visible) lastVisibleContent.current = children;
  }, [children, visible]);

  const settleTo = useCallback(
    (target: DriveTogetherSheetSnap) => {
      if (!visibleRef.current) return;
      const next = translateForSnap(target);
      startTranslateRef.current = next;
      translateY.stopAnimation();

      if (reduceMotion) {
        translateY.setValue(next);
        return;
      }

      Animated.spring(translateY, {
        toValue: next,
        ...animations.spring.sheet,
        useNativeDriver: true,
      }).start();
    },
    [reduceMotion, translateForSnap, translateY],
  );

  useEffect(() => {
    const epoch = ++motionEpoch.current;
    if (visible) {
      settleTo(snap);
    } else {
      translateY.stopAnimation();
      const finish = () => {
        if (motionEpoch.current === epoch && !visibleRef.current) onHidden();
      };
      if (reduceMotion) {
        translateY.setValue(heights.expanded);
        finish();
      } else {
        Animated.timing(translateY, {
          toValue: heights.expanded,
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
  }, [heights.expanded, onHidden, reduceMotion, settleTo, snap, translateY, visible]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          visibleRef.current && Math.abs(gesture.dy) > 5 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          if (!visibleRef.current) return;
          startTranslateRef.current = translateForSnap(snap);
          translateY.stopAnimation((value) => {
            startTranslateRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          if (!visibleRef.current) return;
          const next = Math.max(
            0,
            Math.min(
              translateForSnap('collapsed'),
              startTranslateRef.current + gesture.dy,
            ),
          );
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          if (!visibleRef.current) return;
          const projected = Math.max(
            0,
            Math.min(
              translateForSnap('collapsed'),
              startTranslateRef.current + gesture.dy + gesture.vy * 64,
            ),
          );
          const candidates: DriveTogetherSheetSnap[] = [
            'expanded',
            'medium',
            'collapsed',
          ];
          const closest = candidates.reduce((best, candidate) => {
            const bestDistance = Math.abs(projected - translateForSnap(best));
            const candidateDistance = Math.abs(
              projected - translateForSnap(candidate),
            );
            return candidateDistance < bestDistance ? candidate : best;
          }, 'medium' as DriveTogetherSheetSnap);
          settleTo(closest);
          if (closest !== snap) {
            if (Platform.OS === 'ios') {
              void Haptics.selectionAsync().catch(() => undefined);
            }
            onSnapChange(closest);
          }
        },
        onPanResponderTerminate: () => {
          settleTo(snap);
        },
      }),
    [onSnapChange, settleTo, snap, translateForSnap, translateY],
  );

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.sheet,
        {
          bottom: bottomOffset,
          height: heights.expanded,
          transform: [{ translateY }],
        },
      ]}>
      <NoxaSurface corners="top" cut={geometry.cut.lg} level="sheet" style={styles.shell}>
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
      <View
        style={[
          styles.content,
          { paddingBottom: Math.max(spacing.md, bottomInset + spacing.sm) },
        ]}>
        {visible ? children : lastVisibleContent.current}
      </View>
      </NoxaSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 55,
    overflow: 'hidden',

  },
  shell: { flex: 1 },
  handleArea: {
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: geometry.sheet.handleWidth,
    height: geometry.sheet.handleHeight,
    borderRadius: 2,
    backgroundColor: colors.neutralStrong,
  },
  content: {
    flex: 1,
    paddingHorizontal: geometry.sheet.gutter,
  },
});
