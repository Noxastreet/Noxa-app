import { useLanguage } from '@/src/i18n/language';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';

import { NoxaCompactLogo } from '@/src/components/brand';
import { useResponsive } from '@/src/hooks/useResponsive';
import { NoxaButton } from '@/src/components/ui';
import { colors, spacing, typography } from '@/src/theme';

const WELCOME_HERO_IMAGE =
  'https://images.unsplash.com/photo-1775935925972-8a2bbed63ce4?w=800&h=1200&fit=crop&auto=format';

export default function WelcomeScreen() {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const responsive = useResponsive();

  const headlineSize = Math.min(
    64,
    Math.max(44, responsive.width * 0.144),
  );

  const descriptionMaxWidth = responsive.isTablet
    ? 420
    : Math.min(
        300,
        responsive.width - responsive.gutter * 2,
      );

  return (
    <View style={styles.screen}>
      <Image
        accessibilityLabel={t("Performance car at night")}
        cachePolicy="memory-disk"
        contentFit="cover"
        source={{ uri: WELCOME_HERO_IMAGE }}
        style={StyleSheet.absoluteFillObject}
        transition={220}
      />
      <Svg height="100%" pointerEvents="none" style={StyleSheet.absoluteFillObject} width="100%">
        <Defs>
          <LinearGradient id="welcomeFade" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={colors.background} stopOpacity="0.3" />
            <Stop offset="0.25" stopColor={colors.background} stopOpacity="0.1" />
            <Stop offset="0.6" stopColor={colors.background} stopOpacity="0.65" />
            <Stop offset="1" stopColor={colors.background} stopOpacity="0.99" />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#welcomeFade)" height="100%" width="100%" />
      </Svg>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            width: '100%',
            maxWidth: responsive.contentMaxWidth,
            alignSelf: 'center',
            paddingHorizontal: responsive.gutter,
            paddingTop:
              Math.max(insets.top, spacing.md) +
              spacing.md,
            paddingBottom:
              Math.max(insets.bottom, spacing.md) +
              spacing.lg,
          },
        ]}
        showsVerticalScrollIndicator={false}>
        <NoxaCompactLogo />

        <View
          style={[
            styles.heroSpace,
            {
              flex: responsive.fontScale > 1.3 ? 0 : 1,
              minHeight: responsive.fontScale > 1.3
                ? spacing.lg
                : responsive.isCompactHeight
                ? 72
                : responsive.vertical(150),
            },
          ]}
        />

        <View style={styles.bottomContent}>
          <Text style={styles.eyebrow}>{t("Premium Automotive Community")}</Text>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.5}
            style={[
              styles.headline,
              {
                fontSize: headlineSize,
                lineHeight: headlineSize * 0.96,
              },
            ]}>
            {t("YOUR WORLD.")}{'\n'}
            <Text style={styles.headlineAccent}>{t("ON THE ROAD.")}</Text>
          </Text>
          <Text
            style={[
              styles.description,
              { maxWidth: descriptionMaxWidth },
            ]}>
            {t("Connect with passionate drivers. Discover exclusive events. Join crews that match your drive.")}
          </Text>

          <View style={styles.actions}>
            <NoxaButton fullWidth onPress={() => router.push('/sign-up')} title={t("Create Account")} />
            <NoxaButton fullWidth onPress={() => router.push('/sign-in')} title={t("Sign In")} variant="overlay" />
          </View>

          <Text style={styles.legal}>
            {t("By continuing you agree to our Terms of Service and Privacy Policy")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  heroSpace: {
    flex: 1,
  },
  bottomContent: {
    width: '100%',
  },
  eyebrow: {
    marginBottom: 8,
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.5,
    lineHeight: 14,
    textTransform: 'uppercase',
  },
  headline: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  headlineAccent: {
    color: colors.primary,
  },
  description: {
    marginTop: spacing.md,
    marginBottom: spacing.xxl,
    color: 'rgba(240,240,244,0.62)',
    fontFamily: typography.fontFamily.body,
    fontSize: 14,
    lineHeight: 22,
  },
  actions: {
    gap: 10,
  },
  legal: {
    marginTop: spacing.xs,
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
});
