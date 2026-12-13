import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  Platform,
  View,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoxaSelectionTrack } from '@/src/components/ui/NoxaSelectionTrack';
import { NoxaSurface } from '@/src/components/ui';
import { animations, colors, geometry } from '@/src/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const TAB_ICONS: Record<string, { active: IconName; inactive: IconName }> = {
  index: { active: 'map', inactive: 'map-outline' },
  crews: { active: 'people', inactive: 'people-outline' },
  events: { active: 'calendar', inactive: 'calendar-outline' },
  garage: { active: 'car-sport', inactive: 'car-sport-outline' },
  profile: { active: 'person', inactive: 'person-outline' },
};

type MotionTabItemProps = {
  focused: boolean;
  icons: { active: IconName; inactive: IconName };
  label: string;
  onLongPress: () => void;
  onPress: () => void;
};

function MotionTabItem({
  focused,
  icons,
  label,
  onLongPress,
  onPress,
}: MotionTabItemProps) {
  const reduceMotion = useReducedMotion();
  const focus = useSharedValue(focused ? 1 : 0);
  const press = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(focus);
    cancelAnimation(press);
    press.value = 0;
    focus.value = reduceMotion
      ? focused ? 1 : 0
      : withSpring(focused ? 1 : 0, animations.spring.tab);
    return () => {
      cancelAnimation(focus);
      cancelAnimation(press);
    };
  }, [focus, focused, press, reduceMotion]);

  const iconMotion = useAnimatedStyle(() => {
    const focusScale = interpolate(focus.value, [0, 1], [1, 1.08]);
    const pressScale = interpolate(press.value, [0, 1], [1, animations.iconPressedScale]);
    return {
      opacity: reduceMotion ? 1 - press.value * 0.22 : 1,
      transform: [
        { translateY: reduceMotion ? 0 : interpolate(focus.value, [0, 1], [0, -1.5]) },
        { scale: reduceMotion ? 1 : focusScale * pressScale },
      ],
    };
  });

  const indicatorMotion = useAnimatedStyle(() => ({
    opacity: focus.value,
    transform: [{ scaleX: reduceMotion ? 1 : Math.max(0.001, focus.value) }],
  }));

  const handlePressIn = () => {
    press.value = reduceMotion
      ? 1
      : withSpring(1, animations.spring.press);
  };

  const handlePressOut = () => {
    press.value = reduceMotion
      ? 0
      : withSpring(0, animations.spring.press);
  };

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.item}>
      <Animated.View style={iconMotion}>
        <Ionicons
          color={focused ? colors.text : colors.textQuiet}
          name={focused ? icons.active : icons.inactive}
          size={21}
        />
      </Animated.View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.4} style={[styles.label, focused && styles.labelActive]}>{label}</Text>
      <Animated.View style={[styles.indicator, indicatorMotion]} />
    </Pressable>
  );
}

export function NoxaBottomTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const activeRoute = state.routes[state.index];
  const activeOptions = activeRoute ? descriptors[activeRoute.key]?.options : undefined;
  const activeTabBarStyle = StyleSheet.flatten(
    activeOptions?.tabBarStyle as StyleProp<ViewStyle>,
  );

  const hidden = activeTabBarStyle?.display === 'none' || Boolean(activeOptions?.tabBarHideOnKeyboard && keyboardVisible);
  const visibility = useSharedValue(hidden ? 0 : 1);
  useEffect(() => {
    cancelAnimation(visibility);
    visibility.value = reduceMotion ? (hidden ? 0 : 1)
      : withTiming(hidden ? 0 : 1, { duration: hidden ? animations.fast : animations.sheetRise });
    return () => cancelAnimation(visibility);
  }, [hidden, reduceMotion, visibility]);
  const visibilityMotion = useAnimatedStyle(() => ({
    opacity: visibility.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - visibility.value) * (58 + insets.bottom + geometry.sheet.floatingBottomGap) }],
  }));

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.positioner,
        visibilityMotion,
        {
          bottom: insets.bottom + geometry.sheet.floatingBottomGap,
        },
      ]}>
      <NoxaSurface
        cut={geometry.cut.lg}
        roundedRadius={geometry.sheet.floatingRadius}
        level="overlay"
        style={styles.bar}>
        <View style={styles.rail}>
          <NoxaSelectionTrack index={state.index} count={state.routes.length} navigation />
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const options = descriptors[route.key]?.options ?? {};
            const icons = TAB_ICONS[route.name] ?? {
              active: 'ellipse',
              inactive: 'ellipse-outline',
            };
            const label =
              options.tabBarAccessibilityLabel ??
              (typeof options.title === 'string' ? options.title : route.name);

            const onPress = () => {
              if (hidden) return;
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });

              if (!focused && !event.defaultPrevented) {
                void Haptics.selectionAsync().catch(() => undefined);
                navigation.navigate(route.name, route.params);
              }
            };

            return (
              <MotionTabItem
                focused={focused}
                icons={icons}
                key={route.key}
                label={label}
                onLongPress={() =>
                  navigation.emit({ type: 'tabLongPress', target: route.key })
                }
                onPress={onPress}
              />
            );
          })}
        </View>
      </NoxaSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  positioner: {
    position: 'absolute',
    left: geometry.sheet.floatingInset,
    right: geometry.sheet.floatingInset,
    height: 58,
  },
  bar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  rail: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  item: {
    flex: 1,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: { fontSize: 10, fontWeight: '500', color: colors.textMuted },
  labelActive: { color: colors.text, fontWeight: '700' },
  indicator: {
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.routeActive,
  },
});
