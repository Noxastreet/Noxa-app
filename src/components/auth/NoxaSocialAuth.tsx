import { useLanguage } from '@/src/i18n/language';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { NoxaAppleAuthButton } from '@/src/components/auth/NoxaAppleAuthButton';
import { NoxaGoogleAuthButton } from '@/src/components/auth/NoxaGoogleAuthButton';
import {
  getSocialAuthErrorMessage,
  signInWithApple,
  signInWithGoogle,
} from '@/src/lib/socialAuth';
import { colors, spacing, typography } from '@/src/theme';

type SocialProvider = 'apple' | 'google';

type Props = { disabled?: boolean; onBusyChange?: (busy: boolean) => void; placement?: 'last' | 'first' };
export function NoxaSocialAuth({ disabled = false, onBusyChange, placement = 'last' }: Props) {
  const { t } = useLanguage();
  const [activeProvider, setActiveProvider] = useState<SocialProvider | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    if (Platform.OS === 'ios') {
      void AppleAuthentication.isAvailableAsync().then((available) => {
        if (mounted) setAppleAvailable(available);
      });
    }

    if (Platform.OS === 'android') {
      void WebBrowser.warmUpAsync();
    }

    return () => {
      mounted = false;
      if (Platform.OS === 'android') {
        void WebBrowser.coolDownAsync();
      }
    };
  }, []);

  const continueAfterAuth = (_userId: string) => {
    // Root route resolves server-backed first-run state for both new and
    // returning accounts, including installs with no local onboarding flag.
    router.replace('/');
  };

  const handleProvider = async (provider: SocialProvider) => {
    if (activeProvider || disabled) return;

    onBusyChange?.(true);
    setActiveProvider(provider);
    setErrorMessage(null);

    try {
      const result = provider === 'google'
        ? await signInWithGoogle()
        : await signInWithApple();

      if (result.status === 'success') {
        continueAfterAuth(result.userId);
      }
    } catch (error) {
      setErrorMessage(getSocialAuthErrorMessage(provider, error));
    } finally {
      setActiveProvider(null);
      onBusyChange?.(false);
    }
  };

  const isBusy = activeProvider !== null || disabled;
  const divider = <View style={styles.divider}><View style={styles.dividerLine} /><Text style={styles.dividerText}>{placement === 'first' ? 'or use email' : t("or continue with")}</Text><View style={styles.dividerLine} /></View>;

  return (
    <View style={[styles.section, placement === 'first' && styles.firstSection]}>
      {placement === 'last' ? divider : null}

      <NoxaGoogleAuthButton
        disabled={isBusy}
        loading={activeProvider === 'google'}
        onPress={() => void handleProvider('google')}
      />

      {appleAvailable ? (
        <NoxaAppleAuthButton
          disabled={isBusy}
          onPress={() => void handleProvider('apple')}
        />
      ) : null}

      {placement === 'first' ? divider : null}
      {errorMessage ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t(errorMessage)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  firstSection: { marginTop: 0 },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xxs,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderStrong,
  },
  dividerText: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontSize: 11,
    lineHeight: 16,
  },
  error: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    fontWeight: '600',
    lineHeight: typography.lineHeight.caption,
  },
});
