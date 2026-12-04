import { useLanguage } from '@/src/i18n/language';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { NoxaCompactLogo } from '@/src/components/brand';
import { NoxaButton, NoxaScreen } from '@/src/components/ui';
import { LiveDrivePermissionRecoverySheet } from '@/src/features/map/LiveDrivePermissionRecoverySheet';
import {
  getLiveDriveSession,
  startLiveDriveSession,
  stopLiveDriveSession,
} from '@/src/lib/liveDrive';
import {
  getSafeLiveDriveStartMessage,
  shouldOfferLiveDriveSettings,
} from '@/src/lib/liveDriveError';
import { requestRequiredLiveDrivePermissions } from '@/src/lib/liveDrivePermissionFlow';
import { supabase } from '@/src/lib/supabase';
import {
  hasCompletedVisibilitySetup,
  markVisibilitySetupComplete,
  type VisibilitySetupChoice,
} from '@/src/lib/visibilitySetup';
import { colors, radius, spacing, typography } from '@/src/theme';

type PendingChoice = 'global' | 'ghost' | null;

export default function VisibilitySetupScreen() {
  const { t } = useLanguage();
  const [userId, setUserId] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [pendingChoice, setPendingChoice] = useState<PendingChoice>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionRecoveryMessage, setPermissionRecoveryMessage] =
    useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const { data, error } = await supabase.auth.getSession();
      if (!isMounted) return;

      const authenticatedUserId = data.session?.user.id;
      if (error || !authenticatedUserId) {
        router.replace('/welcome');
        return;
      }

      if (hasCompletedVisibilitySetup(authenticatedUserId)) {
        router.replace('/(tabs)');
        return;
      }

      const activeSession = getLiveDriveSession();
      if (activeSession?.userId === authenticatedUserId) {
        markVisibilitySetupComplete(
          authenticatedUserId,
          activeSession.visibilityMode,
        );
        router.replace('/(tabs)');
        return;
      }

      setUserId(authenticatedUserId);
      setIsCheckingSession(false);
    }

    void restoreSession();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  const completeSetup = useCallback(
    (choice: VisibilitySetupChoice) => {
      if (!userId) return;
      markVisibilitySetupComplete(userId, choice);
      router.replace('/(tabs)');
    },
    [userId],
  );

  const continueInGhost = useCallback(async () => {
    if (!userId || pendingChoice) return;

    setPendingChoice('ghost');
    setErrorMessage(null);
    await stopLiveDriveSession(true).catch(() => undefined);
    completeSetup('ghost');
  }, [completeSetup, pendingChoice, userId]);

  const goGlobal = useCallback(async () => {
    if (!userId || pendingChoice) return;

    setPendingChoice('global');
    setErrorMessage(null);
    setPermissionRecoveryMessage(null);

    try {
      const initialLocation = await requestRequiredLiveDrivePermissions();
      await startLiveDriveSession(userId, 'global', initialLocation);
      completeSetup('global');
    } catch (error) {
      await stopLiveDriveSession(true).catch(() => undefined);
      const safeMessage = getSafeLiveDriveStartMessage(error);
      setErrorMessage(safeMessage);
      if (shouldOfferLiveDriveSettings(error)) {
        setPermissionRecoveryMessage(safeMessage);
      }
      setPendingChoice(null);
    }
  }, [completeSetup, pendingChoice, userId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'active'
        && permissionRecoveryMessage
        && pendingChoice === null
      ) {
        setPermissionRecoveryMessage(null);
        void goGlobal();
      }
    });
    return () => subscription.remove();
  }, [goGlobal, pendingChoice, permissionRecoveryMessage]);

  if (isCheckingSession) {
    return (
      <NoxaScreen padded={false}>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </NoxaScreen>
    );
  }

  return (
    <NoxaScreen padded={false}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <NoxaCompactLogo size="sm" />
          <Text style={styles.headerLabel}>{t("VISIBILITY SETUP")}</Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}>
          <View style={styles.heroIcon}>
            <Ionicons name="navigate" size={34} color={colors.text} />
          </View>

          <View style={styles.copy}>
            <Text maxFontSizeMultiplier={1.4} style={styles.kicker}>
              {t("LIVE MAP")}
            </Text>
            <Text maxFontSizeMultiplier={1.5} style={styles.title}>
              {t("Be part of the live map")}
            </Text>
            <Text maxFontSizeMultiplier={1.6} style={styles.body}>
              {t("Let nearby drivers discover you while Live Drive is active. If you minimize NOXA, your selected visibility keeps updating in the background.")}
            </Text>
          </View>

          <View style={styles.detailsCard}>
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="time-outline" size={18} color={colors.primaryHover} />
              </View>
              <View style={styles.detailCopy}>
                <Text style={styles.detailTitle}>{t("Temporary by default")}</Text>
                <Text style={styles.detailBody}>{t("Sharing continues while NOXA is minimized, ends when you choose Ghost, and never lasts more than 4 hours.")}</Text>
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="eye-off-outline" size={18} color={colors.primaryHover} />
              </View>
              <View style={styles.detailCopy}>
                <Text style={styles.detailTitle}>{t("Ghost is always available")}</Text>
                <Text style={styles.detailBody}>{t("Switch off sharing whenever you choose.")}</Text>
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailRow}>
              <View style={styles.detailIcon}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.primaryHover} />
              </View>
              <View style={styles.detailCopy}>
                <Text style={styles.detailTitle}>{t("Nothing starts automatically")}</Text>
                <Text style={styles.detailBody}>{t("NOXA asks for foreground and background location access only after you choose Public.")}</Text>
              </View>
            </View>
          </View>

          {errorMessage ? (
            <View accessibilityLiveRegion="polite" style={styles.errorNotice}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.primaryHover} />
              <Text style={styles.errorText}>{t(errorMessage)}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <NoxaButton
            disabled={!userId || pendingChoice !== null}
            fullWidth
            loading={pendingChoice === 'global'}
            onPress={goGlobal}
            title={t("Go Public")}
          />
          <NoxaButton
            disabled={!userId || pendingChoice !== null}
            fullWidth
            loading={pendingChoice === 'ghost'}
            onPress={continueInGhost}
            title={t("Continue in Ghost")}
            variant="secondary"
          />
          <Text maxFontSizeMultiplier={1.5} style={styles.footerNote}>
            {t("You can change visibility from the Map at any time.")}
          </Text>
        </View>

        <LiveDrivePermissionRecoverySheet
          message={
            t(permissionRecoveryMessage ?? 'Live Drive needs additional iPhone location access.')
          }
          onCancel={() => setPermissionRecoveryMessage(null)}
          visible={permissionRecoveryMessage !== null}
        />
      </View>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  header: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  headerLabel: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: typography.letterSpacing.label,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  heroIcon: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.primaryMuted,
  },
  copy: {
    maxWidth: 520,
    gap: spacing.sm,
  },
  kicker: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: typography.letterSpacing.label,
  },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.h1,
    fontWeight: '900',
    lineHeight: typography.lineHeight.h1,
    letterSpacing: typography.letterSpacing.tight,
  },
  body: {
    maxWidth: 520,
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.body,
    lineHeight: typography.lineHeight.body,
  },
  detailsCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  detailIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.primaryMuted,
  },
  detailCopy: {
    flex: 1,
    gap: 3,
  },
  detailTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.body,
    fontSize: 14,
    fontWeight: '700',
  },
  detailBody: {
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    fontSize: 13,
    lineHeight: 19,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.primaryMuted,
  },
  errorText: {
    flex: 1,
    color: colors.text,
    fontFamily: typography.fontFamily.body,
    fontSize: 13,
    lineHeight: 19,
  },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  footerNote: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
});
