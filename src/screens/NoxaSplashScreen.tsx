import { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { animations } from '@/src/theme';

const BACKGROUND = '#0A0A0A';
const ACCENT = '#C30D2A';
// The branded reveal is not a loading meter. Never wait for simulated progress.
const SPLASH_FALLBACK_MS = 1000;

const logoSource = require('../../assets/images/icon.png');

type NoxaSplashScreenProps = {
  onFinish: () => void;
  onLayoutReady: () => void;
};

export function NoxaSplashScreen({ onFinish, onLayoutReady }: NoxaSplashScreenProps) {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.min(Math.max(width * 0.28, 104), 120);
  const reduceMotion = useReducedMotion();

  const logoOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0.6)).current;
  const logoScale = useRef(new Animated.Value(reduceMotion ? 1 : 0.94)).current;
  const logoTranslateY = useRef(new Animated.Value(reduceMotion ? 0 : 6)).current;
  const rootOpacity = useRef(new Animated.Value(1)).current;

  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  const hasStartedRef = useRef(false);
  const hasFinishedRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (hasFinishedRef.current) {
      return;
    }

    hasFinishedRef.current = true;
    onFinish();
  }, [onFinish]);

  const startAnimation = useCallback(() => {
    if (hasStartedRef.current) {
      return;
    }

    hasStartedRef.current = true;
    if (reduceMotion) {
      finishOnce();
      return;
    }
    const premiumEase = Easing.bezier(0.16, 1, 0.3, 1);

    animationRef.current = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: animations.entrance,
          easing: premiumEase,
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: animations.entrance,
          easing: premiumEase,
          useNativeDriver: true,
        }),
        Animated.timing(logoTranslateY, {
          toValue: 0,
          duration: animations.entrance,
          easing: premiumEase,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(rootOpacity, {
        toValue: 0,
        duration: animations.rootTab,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    animationRef.current.start(({ finished }) => {
      if (finished) {
        finishOnce();
      }
    });
  }, [finishOnce, logoOpacity, logoScale, logoTranslateY, reduceMotion, rootOpacity]);

  const handleLayout = useCallback(
    (_event: LayoutChangeEvent) => {
      onLayoutReady();
      startAnimation();
    },
    [onLayoutReady, startAnimation],
  );

  useEffect(() => {
    const timeout = setTimeout(finishOnce, SPLASH_FALLBACK_MS);

    return () => {
      clearTimeout(timeout);
      animationRef.current?.stop();
    };
  }, [finishOnce]);

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[styles.root, { minHeight: height, opacity: rootOpacity }]}
    >
      <View style={styles.vignette} pointerEvents="none" />

      <Animated.View
        style={[
          styles.logoContainer,
          {
            width: logoSize,
            height: logoSize,
            borderRadius: logoSize * 0.215,
            opacity: logoOpacity,
            transform: [{ translateY: logoTranslateY }, { scale: logoScale }],
          },
        ]}
      >
        <Image source={logoSource} resizeMode="cover" style={styles.logoImage} />
      </Animated.View>

    </Animated.View>
  );
}

export default NoxaSplashScreen;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BACKGROUND,
  },
  vignette: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(195,13,42,0.035)',
  },
  logoContainer: {
    overflow: 'hidden',
    backgroundColor: '#C8102E',
    shadowColor: ACCENT,
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
});
