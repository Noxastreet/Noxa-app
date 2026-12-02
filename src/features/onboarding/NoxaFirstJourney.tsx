import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { NoxaCompactLogo } from '@/src/components/brand';
import { NoxaButton, NoxaSurface } from '@/src/components/ui';
import { colors, radius, spacing, typography } from '@/src/theme';

type Icon = keyof typeof Ionicons.glyphMap;
type SceneId = 'opening' | 'map' | 'drive' | 'community' | 'garage' | 'privacy';
type Chapter = { id: SceneId; label: string; title: string; body: string };

export const FIRST_JOURNEY: readonly Chapter[] = [
  { id: 'opening', label: 'THE FIRST JOURNEY', title: 'Your world.\nOn the road.', body: 'A place for people who love cars, motorcycles and the road that brings them together.' },
  { id: 'map', label: 'LIVE MAP', title: 'Find your people.', body: 'Discover drivers who choose to share their location, and explore upcoming automotive events on the map.' },
  { id: 'drive', label: 'GROUP DRIVE', title: 'Take the road together.', body: 'Create a shared drive, invite friends and follow a common route. Share your position with participants when you choose.' },
  { id: 'community', label: 'CREWS & EVENTS', title: 'Find your crew.', body: 'Join communities, discover meets and connect with people using Quick Connect codes.' },
  { id: 'garage', label: 'GARAGE & PROFILE', title: 'More than a machine.', body: 'Make your profile your own. Add the cars or motorcycles that represent you, now or later.' },
  { id: 'privacy', label: 'YOUR PRIVACY', title: 'Your location.\nYour rules.', body: 'Choose Public, Friends, Crew or Ghost. Live Drive is optional, lasts up to four hours and can be stopped at any time.' },
];

type Props = {
  mode: 'welcome' | 'replay';
  onFinish: () => void;
  onSignIn?: () => void;
  onTerms?: () => void;
  onPrivacy?: () => void;
};

function Badge({ icon, label, active = false }: { icon: Icon; label: string; active?: boolean }) {
  return (
    <View style={[styles.badge, active && styles.badgeActive]}>
      <Ionicons name={icon} size={16} color={active ? colors.textAccent : colors.textMuted} />
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function DemoCard({ icon, title, detail }: { icon: Icon; title: string; detail: string }) {
  return (
    <NoxaSurface roundedRadius={radius.lg} style={styles.demoCard}>
      <View style={styles.demoIcon}><Ionicons name={icon} size={24} color={colors.text} /></View>
      <View style={styles.demoCopy}>
        <Text style={styles.demoTitle}>{title}</Text>
        <Text style={styles.demoDetail}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </NoxaSurface>
  );
}

// These are native, illustrative UI components. No photos, remote assets, real
// coordinates, network calls, or permission requests are used in the tour.
function RouteDiagram({ drive = false }: { drive?: boolean }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid slice">
      <Rect width="320" height="220" fill="#141820" />
      {[
        'M-15 25 L82 72 165 38 335 92', 'M-20 112 L85 70 171 145 340 117',
        'M-20 185 L88 126 186 195 340 162', 'M42 -20 L88 72 66 137 92 240',
        'M152 -20 L165 38 140 92 171 145 158 235', 'M263 -20 L237 62 258 115 223 160 254 240',
        'M0 56 L320 208', 'M5 210 L305 8', 'M-10 155 L330 15',
      ].map((d, index) => <Path key={index} d={d} stroke={index < 6 ? '#444C59' : '#2B313C'} strokeWidth={index < 6 ? 4 : 2} fill="none" strokeLinecap="round" />)}
      <Path d="M-20 220 L56 168 115 220Z" fill="#0B1423" />
      {drive ? <>
        <Path d="M48 182 L88 126 140 92 165 38 237 62 284 96" stroke="#351722" strokeWidth="13" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Path d="M48 182 L88 126 140 92 165 38 237 62 284 96" stroke={colors.routeActive} strokeWidth="5" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx="284" cy="96" r="9" stroke={colors.white} strokeWidth="2" fill={colors.primary} />
      </> : <>
        <Circle cx="88" cy="72" r="15" fill="#C8102E" opacity=".22" />
        <Circle cx="88" cy="72" r="7" stroke="#F0F0F4" strokeWidth="2" fill={colors.primary} />
        <Circle cx="237" cy="62" r="6" stroke="#F0F0F4" strokeWidth="2" fill="#30D158" />
        <Circle cx="171" cy="145" r="6" stroke="#F0F0F4" strokeWidth="2" fill={colors.primary} />
      </>}
    </Svg>
  );
}

function Scene({ id, active, page, width, offset, reduceMotion }: {
  id: SceneId; active: boolean; page: number; width: number; offset: SharedValue<number>; reduceMotion: boolean;
}) {
  const reveal = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    cancelAnimation(reveal);
    reveal.value = reduceMotion ? 1 : active
      ? withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) })
      : 0;
    return () => cancelAnimation(reveal);
  }, [active, reduceMotion, reveal]);
  const motion = useAnimatedStyle(() => {
    const distance = Math.max(-1, Math.min(1, (offset.value - page * width) / Math.max(width, 1)));
    return {
      opacity: reduceMotion ? 1 : interpolate(reveal.value, [0, 1], [0.82, 1]),
      transform: [
        { translateX: reduceMotion ? 0 : -distance * 15 },
        { scale: reduceMotion ? 1 : interpolate(Math.abs(distance), [0, 1], [1, 0.96]) },
      ],
    };
  });
  const marker = useAnimatedStyle(() => ({
    transform: [{ translateX: reduceMotion ? 0 : interpolate(reveal.value, [0, 1], [-28, 0]) },
      { translateY: reduceMotion ? 0 : interpolate(reveal.value, [0, 1], [22, 0]) }],
  }));

  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.scene, motion]}>
      {id === 'opening' ? (
        <View style={styles.openingScene}>
          <Svg width="100%" height="100%" viewBox="0 0 320 220" style={StyleSheet.absoluteFillObject}>
            <Path d="M-40 210 C38 210 66 164 112 120 S203 28 360 15" fill="none" stroke="#371421" strokeWidth="44" />
            <Path d="M-40 210 C38 210 66 164 112 120 S203 28 360 15" fill="none" stroke={colors.primary} strokeWidth="3" strokeDasharray="9 12" />
          </Svg>
          <Animated.View style={[styles.openingMark, marker]}><NoxaCompactLogo /></Animated.View>
          <View style={styles.openingBadges}><Badge icon="car-sport-outline" label="Cars" /><Badge icon="bicycle-outline" label="Motorcycles" /></View>
        </View>
      ) : id === 'map' || id === 'drive' ? (
        <View style={styles.mapScene}>
          <RouteDiagram drive={id === 'drive'} />
          <View style={styles.mapHeader}>
            <Badge icon={id === 'drive' ? 'navigate-outline' : 'map-outline'} label={id === 'drive' ? 'Shared route' : 'Live Map'} active />
          </View>
          <Animated.View style={[styles.mapMarker, marker]}><Ionicons name="navigate" size={20} color={colors.white} /></Animated.View>
          <View style={styles.mapFooter}>
            <DemoCard icon={id === 'drive' ? 'people-outline' : 'calendar-outline'} title={id === 'drive' ? 'Group Drive' : 'Explore events'} detail={id === 'drive' ? 'Invite friends · Follow the route' : 'Find a meet on the map'} />
          </View>
        </View>
      ) : id === 'community' ? (
        <View style={styles.stack}>
          <DemoCard icon="people-outline" title="Crews" detail="Find your community" />
          <DemoCard icon="calendar-outline" title="Events" detail="Explore upcoming meets" />
          <DemoCard icon="qr-code-outline" title="Quick Connect" detail="Connect using a code" />
        </View>
      ) : id === 'garage' ? (
        <View style={styles.stack}>
          <View style={styles.profileDemo}><View style={styles.avatar}><Ionicons name="person-outline" size={28} color={colors.text} /></View><View style={styles.demoCopy}><Text style={styles.demoTitle}>Your profile</Text><Text style={styles.demoDetail}>Your identity on NOXA</Text></View></View>
          <View style={styles.garageRow}>
            <View style={styles.garageTile}><Ionicons name="car-sport-outline" size={35} color={colors.text} /><Text style={styles.badgeText}>Car</Text></View>
            <View style={styles.garageTile}><Ionicons name="bicycle-outline" size={35} color={colors.text} /><Text style={styles.badgeText}>Motorcycle</Text></View>
          </View>
          <Badge icon="add-circle-outline" label="Add a vehicle when you're ready" active />
        </View>
      ) : (
        <View style={styles.stack}>
          <DemoCard icon="globe-outline" title="Public" detail="Visible to NOXA drivers" />
          <View style={styles.privacyRow}>
            <View style={styles.privacyTile}><Badge icon="people-outline" label="Friends" /></View>
            <View style={styles.privacyTile}><Badge icon="flag-outline" label="Crew" /></View>
          </View>
          <NoxaSurface roundedRadius={radius.lg} borderColor={colors.borderAccent} style={styles.ghostCard}>
            <Ionicons name="eye-off-outline" size={25} color={colors.textAccent} />
            <View style={styles.demoCopy}><Text style={styles.demoTitle}>Ghost</Text><Text style={styles.demoDetail}>Personal location sharing off</Text></View>
          </NoxaSurface>
        </View>
      )}
      <View style={styles.demoStamp}><Text style={styles.stampText}>{id === 'opening' ? 'NOXA / CAR & MOTO' : 'DEMO PREVIEW'}</Text></View>
    </Animated.View>
  );
}

export function NoxaFirstJourney({ mode, onFinish, onSignIn, onTerms, onPrivacy }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [pageWidth, setPageWidth] = useState(width);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const scrollRef = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const offset = useSharedValue(0);
  const scrollMotion = useAnimatedScrollHandler(event => { offset.value = event.contentOffset.x; });
  const isReplay = mode === 'replay';
  const compact = height < 740 || fontScale > 1.3;
  const last = index === FIRST_JOURNEY.length - 1;
  const selectIndex = useCallback((value: number) => {
    const next = Math.max(0, Math.min(FIRST_JOURNEY.length - 1, value));
    indexRef.current = next;
    setIndex(next);
  }, []);
  const go = useCallback((next: number) => {
    selectIndex(next);
    scrollRef.current?.scrollTo({ x: next * pageWidth, animated: !reduceMotion });
    if (reduceMotion) offset.value = next * pageWidth;
  }, [offset, pageWidth, reduceMotion, selectIndex]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: indexRef.current * pageWidth, animated: false });
    offset.value = indexRef.current * pageWidth;
  }, [offset, pageWidth]);
  const settled = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    selectIndex(Math.round(e.nativeEvent.contentOffset.x / Math.max(pageWidth, 1)));
  }, [pageWidth, selectIndex]);

  return (
    <View style={styles.screen} onLayout={e => setPageWidth(Math.max(1, e.nativeEvent.layout.width))}>
      <View style={styles.header}>
        <NoxaCompactLogo size="sm" />
        <Pressable accessibilityRole="button" onPress={onFinish} style={styles.linkTarget}>
          <Text style={styles.link}>{isReplay ? 'Close' : 'Skip tour'}</Text>
        </Pressable>
      </View>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={scrollMotion}
        onMomentumScrollEnd={settled}
        style={styles.scroll}>
        {FIRST_JOURNEY.map((chapter, page) => (
          <View key={chapter.id} style={{ width: pageWidth }} accessibilityElementsHidden={index !== page} importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
            <ScrollView style={styles.scroll} contentContainerStyle={[styles.page, compact && styles.pageCompact]} showsVerticalScrollIndicator={false}>
              <Scene id={chapter.id} active={index === page} page={page} width={pageWidth} offset={offset} reduceMotion={reduceMotion} />
              <View style={styles.copy}>
                <Text style={styles.eyebrow}>{chapter.label} · {String(page + 1).padStart(2, '0')}</Text>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[styles.title, compact && styles.titleCompact]}>{chapter.title}</Text>
                <Text style={styles.body}>{chapter.body}</Text>
              </View>
            </ScrollView>
          </View>
        ))}
      </Animated.ScrollView>
      <View style={styles.footer}>
        <View style={styles.progressRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous chapter" disabled={index === 0} onPress={() => go(index - 1)} style={[styles.back, index === 0 && styles.backHidden]}><Ionicons name="chevron-back" size={21} color={colors.text} /></Pressable>
          <View accessible accessibilityLabel={'Chapter ' + (index + 1) + ' of ' + FIRST_JOURNEY.length} style={styles.indicators}>
            {FIRST_JOURNEY.map((chapter, page) => <View key={chapter.id} style={[styles.indicator, page === index && styles.indicatorActive]} />)}
          </View>
          <Text style={styles.counter}>{index + 1}/{FIRST_JOURNEY.length}</Text>
        </View>
        <NoxaButton fullWidth onPress={last ? onFinish : () => go(index + 1)} title={last ? (isReplay ? 'Done' : 'Create Account') : index === 0 ? 'Explore NOXA' : 'Next'} trailingIcon={<Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={19} color={colors.white} />} />
        {!isReplay && <View style={styles.entryLinks}>
          <Pressable accessibilityRole="button" onPress={onSignIn} style={styles.linkTarget}><Text style={styles.signIn}>Already a member? Sign In</Text></Pressable>
          <View style={styles.legalRow}>
            <Pressable accessibilityRole="link" onPress={onTerms} style={styles.legalTarget}><Text style={styles.legal}>Terms of Service</Text></Pressable>
            <Text style={styles.legal}>·</Text>
            <Pressable accessibilityRole="link" onPress={onPrivacy} style={styles.legalTarget}><Text style={styles.legal}>Privacy Policy</Text></Pressable>
          </View>
        </View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, minHeight: 52 },
  scroll: { flex: 1 },
  page: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.xl },
  pageCompact: { justifyContent: 'flex-start', gap: spacing.md },
  scene: { minHeight: 224, borderRadius: radius.xxl, borderCurve: 'continuous', backgroundColor: colors.surfaceBase, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, overflow: 'hidden', justifyContent: 'center' },
  openingScene: { minHeight: 248, justifyContent: 'center', alignItems: 'center', gap: spacing.lg },
  openingMark: { padding: spacing.lg, backgroundColor: colors.glass, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.borderAccent },
  openingBadges: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: spacing.xs },
  mapScene: { minHeight: 252, height: 252, overflow: 'hidden' },
  mapHeader: { position: 'absolute', top: 12, left: 12 },
  mapMarker: { position: 'absolute', top: '39%', left: '48%', backgroundColor: colors.primary, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 2, borderColor: colors.white },
  mapFooter: { position: 'absolute', left: 10, right: 10, bottom: 30 },
  stack: { padding: spacing.md, paddingBottom: 36, gap: spacing.xs },
  demoCard: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  demoIcon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  demoCopy: { flex: 1, minWidth: 0, gap: 2 },
  demoTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  demoDetail: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, backgroundColor: colors.glass },
  badgeActive: { borderColor: colors.borderAccent },
  badgeText: { color: colors.text, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  profileDemo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm },
  avatar: { width: 48, height: 48, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  garageRow: { flexDirection: 'row', gap: spacing.xs },
  garageTile: { flex: 1, minHeight: 88, justifyContent: 'center', alignItems: 'center', gap: spacing.xs, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surfaceRaised },
  privacyRow: { flexDirection: 'row', gap: spacing.xs },
  privacyTile: { flex: 1 },
  ghostCard: { flexDirection: 'row', alignItems: 'center', minHeight: 60, padding: spacing.sm, gap: spacing.md },
  demoStamp: { position: 'absolute', bottom: 8, right: 12 },
  stampText: { color: colors.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.6 },
  copy: { gap: spacing.xs },
  eyebrow: { color: colors.textAccent, fontSize: 11, lineHeight: 16, letterSpacing: 1.1, fontWeight: '700' },
  title: { color: colors.text, fontFamily: typography.fontFamily.body, fontSize: 40, lineHeight: 45, letterSpacing: -1.2, fontWeight: '700' },
  titleCompact: { fontSize: 32, lineHeight: 37, letterSpacing: -0.8 },
  body: { color: colors.textMuted, fontSize: 16, lineHeight: 23, maxWidth: 480 },
  footer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.xs, backgroundColor: colors.background },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backHidden: { opacity: 0 },
  indicators: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  indicator: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.neutralStrong },
  indicatorActive: { width: 24, backgroundColor: colors.primary },
  counter: { minWidth: 44, textAlign: 'right', color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  entryLinks: { alignItems: 'center' },
  linkTarget: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  link: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  signIn: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  legalRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  legalTarget: { minHeight: 36, justifyContent: 'center' },
  legal: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
});
