import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NoxaButton, NoxaSurface } from "@/src/components/ui";
import { animations, colors, geometry, spacing } from "@/src/theme";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export type EntityAction = {
  key: string;
  label: string;
  icon?: IoniconName;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  title: string;
  actions: EntityAction[];
  onClose: () => void;
};

export function EntityActionSheet({ visible, title, actions, onClose }: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const [rendered, setRendered] = useState(visible);
  const translateY = useRef(new Animated.Value(reduceMotion && visible ? 0 : windowHeight)).current;
  const sheetHeight = useRef(windowHeight);
  const backdropOpacity = useRef(new Animated.Value(reduceMotion && visible ? 1 : 0)).current;
  const dragStartRef = useRef(0);
  const dismissingRef = useRef(false);
  const motionEpoch = useRef(0);

  const settleOpen = useCallback(() => {
    motionEpoch.current += 1;
    dismissingRef.current = false;
    translateY.stopAnimation();
    backdropOpacity.stopAnimation();

    if (reduceMotion) {
      translateY.setValue(0);
      backdropOpacity.setValue(1);
      return;
    }

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        ...animations.spring.sheet,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: animations.micro,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, reduceMotion, translateY]);

  const animateOut = useCallback(
    (after?: () => void) => {
      if (dismissingRef.current) return;
      dismissingRef.current = true;
      const epoch = ++motionEpoch.current;
      translateY.stopAnimation();
      backdropOpacity.stopAnimation();

      const complete = () => {
        if (motionEpoch.current !== epoch) return;
        setRendered(false);
        dismissingRef.current = false;
        after?.();
      };

      if (reduceMotion) {
        translateY.setValue(sheetHeight.current);
        backdropOpacity.setValue(0);
        complete();
        return;
      }

      Animated.parallel([
        Animated.timing(translateY, {
          toValue: sheetHeight.current,
          duration: animations.step,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: animations.step,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) complete();
      });
    },
    [backdropOpacity, reduceMotion, translateY],
  );

  const requestClose = useCallback(
    (after?: () => void) => {
      animateOut(() => {
        onClose();
        after?.();
      });
    },
    [animateOut, onClose],
  );

  useEffect(() => {
    if (visible) {
      if (!rendered) {
        translateY.setValue(reduceMotion ? 0 : sheetHeight.current);
        backdropOpacity.setValue(reduceMotion ? 1 : 0);
        setRendered(true);
      }
      return;
    }

    if (rendered && !dismissingRef.current) {
      animateOut();
    }
  }, [
    animateOut,
    backdropOpacity,
    reduceMotion,
    rendered,
    translateY,
    visible,
  ]);

  useEffect(() => {
    if (!rendered || !visible) return;
    settleOpen();
  }, [rendered, settleOpen, visible]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          translateY.stopAnimation((value) => {
            dragStartRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          if (reduceMotion) return;
          translateY.setValue(Math.max(0, dragStartRef.current + gesture.dy));
        },
        onPanResponderRelease: (_, gesture) => {
          if (reduceMotion) {
            if (gesture.dy > 44 || gesture.vy > 0.7) requestClose();
            return;
          }

          if (gesture.dy > 72 || gesture.vy > 0.85) {
            requestClose();
            return;
          }

          Animated.spring(translateY, {
            toValue: 0,
            ...animations.spring.sheet,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          if (reduceMotion) {
            translateY.setValue(0);
            return;
          }

          Animated.spring(translateY, {
            toValue: 0,
            ...animations.spring.sheet,
            useNativeDriver: true,
          }).start();
        },
      }),
    [reduceMotion, requestClose, translateY],
  );

  const run = (action: EntityAction) => {
    if (action.disabled) return;
    requestClose(action.onPress);
  };

  useEffect(() => () => {
    motionEpoch.current += 1;
    translateY.stopAnimation();
    backdropOpacity.stopAnimation();
  }, [backdropOpacity, translateY]);

  return (
    <Modal
      animationType="none"
      onRequestClose={() => requestClose()}
      statusBarTranslucent
      transparent
      visible={rendered}>
      <View accessibilityViewIsModal onAccessibilityEscape={() => requestClose()} style={styles.root}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOpacity }]}
        />
        <Pressable
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityLabel={t("Close actions")}
          accessibilityRole="button"
          onPress={() => requestClose()}
          style={StyleSheet.absoluteFill}
        />

        <Animated.View
          onLayout={({ nativeEvent }) => { sheetHeight.current = Math.max(1, nativeEvent.layout.height + insets.bottom + geometry.sheet.floatingBottomGap); }}
          style={[
            styles.motionLayer,
            {
              marginBottom: insets.bottom + geometry.sheet.floatingBottomGap,
              marginLeft: Math.max(insets.left, geometry.sheet.floatingInset),
              marginRight: Math.max(insets.right, geometry.sheet.floatingInset),
              transform: [{ translateY }],
            },
          ]}>
          <NoxaSurface
            roundedRadius={geometry.sheet.floatingRadius}
            level="sheet"
            style={[styles.sheet, { paddingBottom: spacing.xl }]}>
            <View {...panResponder.panHandlers} style={styles.dragArea}>
              <View style={styles.handle} />
              <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
                {title}
              </Text>
            </View>

            <ScrollView
              style={{ maxHeight: Math.max(120, windowHeight - insets.top - insets.bottom - 180) }}
              showsVerticalScrollIndicator={false}>
            <NoxaSurface
              corners="signature"
              level="content"
              maskChildren
              style={styles.actions}>
              {actions.map((action, index) => (
                <NoxaMotionPressable
                  key={action.key}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(action.disabled) }}
                  disabled={action.disabled}
                  onPress={() => run(action)}
                  style={[
                    styles.row,
                    action.destructive && index > 0 && !actions[index - 1].destructive && styles.destructiveDivider,
                    index < actions.length - 1 && styles.rowDivider,
                    action.disabled && styles.disabled,
                  ]}>
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name={action.icon ?? "ellipsis-horizontal"}
                      size={19}
                      color={action.destructive ? colors.primaryHover : colors.text}
                    />
                  </View>
                  <Text
                    style={[
                      styles.label,
                      action.destructive && styles.destructiveLabel,
                    ]}>
                    {action.label}
                  </Text>
                </NoxaMotionPressable>
              ))}
            </NoxaSurface>
            </ScrollView>

            <NoxaButton
              fullWidth
              onPress={() => requestClose()}
              size="md"
              title={t("Cancel")}
              variant="secondary"
            />
          </NoxaSurface>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
  },
  motionLayer: {
    alignSelf: 'stretch',
  },
  sheet: {
    paddingHorizontal: geometry.sheet.gutter,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  dragArea: {
    minHeight: 56,
    justifyContent: "center",
    paddingTop: spacing.xs,
  },
  handle: {
    width: geometry.sheet.handleWidth,
    height: geometry.sheet.handleHeight,
    alignSelf: "center",
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
  },
  title: {
    marginTop: spacing.md,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  actions: {
    overflow: "hidden",
  },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: "transparent",
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  iconWrap: {
    width: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
  },
  destructiveDivider: { marginTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong },
  destructiveLabel: { color: colors.textCritical },
  disabled: { opacity: 0.4 },
});
