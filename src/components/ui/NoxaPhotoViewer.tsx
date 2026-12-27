import { useState, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Modal, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from './NoxaMotionPressable';
import { remoteImageCachePolicy } from './remoteImageCachePolicy';
import { animations, colors, typography, radius } from '@/src/theme';

export type ViewerPhoto = { id: string; uri: string; postId?: string };

type Props = {
  photos: readonly ViewerPhoto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  overlay?: ReactNode;
  tools?: ReactNode;
  title?: string;
  onOpenPost?: (id: string) => void;
};

function ZoomablePhoto({ photo, width, height, onStep, overlay }: {
  overlay?: ReactNode;
  photo: ViewerPhoto; width: number; height: number; onStep: (offset: number) => void;
}) {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const panScale = useSharedValue(1);
  const duration = reduced ? 0 : animations.micro;
  const reset = () => {
    'worklet';
    scale.value = withTiming(1, { duration });
    x.value = withTiming(0, { duration });
    y.value = withTiming(0, { duration });
  };
  const zoom = Gesture.Pinch()
    .onStart(() => { cancelAnimation(scale); cancelAnimation(x); cancelAnimation(y); startScale.value = scale.value; })
    .onUpdate(event => {
      scale.value = Math.max(1, Math.min(4, startScale.value * event.scale));
      const bx = width * (scale.value - 1) / 2;
      const by = height * (scale.value - 1) / 2;
      x.value = Math.max(-bx, Math.min(bx, x.value));
      y.value = Math.max(-by, Math.min(by, y.value));
    })
    .onEnd(() => { if (scale.value <= 1.01) reset(); });
  const pan = Gesture.Pan().maxPointers(1).minDistance(10)
    .onStart(() => { cancelAnimation(x); cancelAnimation(y); startX.value = x.value; startY.value = y.value; panScale.value = scale.value; })
    .onUpdate(event => {
      if (panScale.value <= 1.01 || scale.value <= 1.01) return;
      const bx = width * (scale.value - 1) / 2;
      const by = height * (scale.value - 1) / 2;
      x.value = Math.max(-bx, Math.min(bx, startX.value + event.translationX));
      y.value = Math.max(-by, Math.min(by, startY.value + event.translationY));
    })
    .onEnd(event => {
      if (panScale.value > 1.01 || scale.value > 1.01) return;
      if (Math.abs(event.translationX) >= 70 && Math.abs(event.translationX) > Math.abs(event.translationY) * 1.5) {
        runOnJS(onStep)(event.translationX < 0 ? 1 : -1);
      }
    });
  const doubleTap = Gesture.Tap().numberOfTaps(2).onEnd((_event, success) => {
    if (!success) return;
    if (scale.value > 1.01) reset();
    else scale.value = withTiming(2.5, { duration });
  });
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));
  return (
    <View style={[styles.canvas, { width, height }]}>
      {failed ? (
        <View style={styles.failure}>
          <Ionicons name="image-outline" size={40} color="#A1A1AA" />
          <Text style={styles.label}>{t('Photo unavailable')}</Text>
          <NoxaMotionPressable accessibilityRole="button" onPress={() => { setFailed(false); setAttempt(value => value + 1); }} style={styles.control}>
            <Text style={styles.label}>{t('Retry')}</Text>
          </NoxaMotionPressable>
        </View>
      ) : (
        <>
          <GestureDetector gesture={Gesture.Simultaneous(zoom, pan, doubleTap)}>
            <View collapsable={false} style={[styles.canvas, { width, height }]}>
              <Animated.View style={[styles.imageFrame, motion]}>
                <Image key={attempt} source={{ uri: photo.uri }} contentFit="contain"
                  cachePolicy={remoteImageCachePolicy(photo.uri)} recyclingKey={photo.uri}
                  transition={reduced ? 0 : animations.fast}
                  onError={() => setFailed(true)} style={styles.photo} />
              </Animated.View>
            </View>
          </GestureDetector>
          {overlay}
          <View style={styles.zoomActions}>
            <NoxaMotionPressable accessibilityRole="button" accessibilityLabel={t('Zoom in')} onPress={() => {
              scale.value = withTiming(Math.min(4, scale.value + 0.75), { duration });
            }} style={styles.control}><Ionicons name="add" size={23} color="white" /></NoxaMotionPressable>
            <NoxaMotionPressable accessibilityRole="button" accessibilityLabel={t('Reset zoom')} onPress={reset}
              style={styles.control}><Ionicons name="contract-outline" size={22} color="white" /></NoxaMotionPressable>
          </View>
        </>
      )}
    </View>
  );
}

export function NoxaPhotoViewer({ photos, selectedId, onSelect, onClose, onOpenPost, overlay, tools, title }: Props) {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [toolsHeight, setToolsHeight] = useState(0);
  const index = photos.findIndex(photo => photo.id === selectedId);
  const photo = photos[index];
  if (!photo) return null;
  const step = (offset: number) => {
    const next = photos[index + offset];
    if (next) onSelect(next.id);
  };
  const button = (icon: keyof typeof Ionicons.glyphMap, label: string, action: () => void, disabled = false) => (
    <NoxaMotionPressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled }} disabled={disabled} onPress={action} style={[styles.control, disabled && styles.disabled]}>
      <Ionicons name={icon} size={25} color="white" />
    </NoxaMotionPressable>
  );
  return (
    <Modal visible animationType={reduced ? 'none' : 'fade'} presentationStyle="fullScreen"
      onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        <View accessibilityViewIsModal style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.header}>
            {button('close', t('Close photo'), onClose)}
            <Text numberOfLines={1} accessibilityLiveRegion="polite" style={[styles.label, styles.title]}>
              {title ? title + '  ·  ' : ''}{index + 1} / {photos.length}
            </Text>
            <View style={styles.spacer} />
          </View>
          <View style={styles.stage}>
            <ZoomablePhoto key={photo.id + ':' + photo.uri} photo={photo} width={width}
              height={Math.max(100, height - insets.top - insets.bottom - 120 - (tools ? toolsHeight : 0))} overlay={overlay} onStep={step} />
          </View>
          {tools ? <View onLayout={e => setToolsHeight(e.nativeEvent.layout.height)}>{tools}</View> : null}
          <View style={styles.footer}>
            {button('chevron-back', t('Previous photo'), () => step(-1), index === 0)}
            {photo.postId && onOpenPost ? (
              <NoxaMotionPressable accessibilityRole="button" onPress={() => onOpenPost(photo.postId!)} style={styles.control}>
                <Text style={styles.label}>{t('Open post')}</Text>
              </NoxaMotionPressable>
            ) : <Text style={styles.hint}>{t('Pinch or double tap to zoom')}</Text>}
            {button('chevron-forward', t('Next photo'), () => step(1), index === photos.length - 1)}
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  title: { flex: 1, ...typography.v2.row, fontWeight: '700' },
  header: { height: 56, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footer: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  stage: { flex: 1, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  canvas: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  imageFrame: { width: '100%', height: '100%' },
  zoomActions: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', gap: 8 },
  photo: { width: '100%', height: '100%' },
  failure: { alignItems: 'center', gap: 12 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  hint: { flex: 1, color: colors.textQuiet, fontSize: typography.caption, textAlign: 'center', paddingHorizontal: 8 },
  control: { minWidth: 48, minHeight: 48, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
  spacer: { width: 48 },
  disabled: { opacity: 0.3 },
});
