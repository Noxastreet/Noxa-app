import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  NoxaAvatar,
  NoxaDetailReveal,
  NoxaButton,
  NoxaIconButton,
  NoxaListRow as SettingsRow,
  NoxaLoadingState,
  NoxaScreen,
  NoxaTopBar,
} from '@/src/components/ui';
import { clearGroupDriveLocationBeforeSignOut } from '@/src/features/group-drive/runtime/nativeLocation';
import { SUPPORT_EMAIL } from '@/src/legal/legalDocuments';
import { stopLiveDriveSession } from '@/src/lib/liveDrive';
import { supabase } from '@/src/lib/supabase';
import { resetToSignedOutHome } from '@/src/navigation/authNavigation';
import { colors, radius, spacing, typography } from '@/src/theme';
import { languages, useLanguage } from '@/src/i18n/language';

type SettingsProfile = {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  city: string | null;
};

function getInitials(value: string) {
  return (
    value
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'NX'
  );
}

function formatHandle(username: string | null, fallback: string) {
  if (!username) return fallback;
  return username.startsWith('@') ? username : `@${username}`;
}

function SettingsGroup({ children, label, description }: { children: ReactNode; label: string; description?: string }) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHeading}>
        <Text style={styles.groupLabel}>{label}</Text>
        {description ? <Text style={styles.groupDescription}>{description}</Text> : null}
      </View>
      <View style={styles.groupList}>{children}</View>
    </View>
  );
}

export default function SettingsScreen() {
  const { language, t } = useLanguage();
  const selectedLanguage = languages.find(option => option.code === language) ?? languages[0];
  const [profile, setProfile] = useState<SettingsProfile | null>(null);
  const [vehiclesCount, setVehiclesCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<boolean>(false);

  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(false);

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      setErrorMessage(true);
      setIsLoading(false);
      return;
    }

    const user = authData.user;
    if (!user) {
      setProfile(null);
      setVehiclesCount(0);
      setIsLoading(false);
      return;
    }

    const [profileResult, vehiclesResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id,display_name,username,avatar_url,city')
        .eq('id', user.id)
        .single(),
      supabase
        .from('vehicles')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', user.id),
    ]);

    if (profileResult.error || vehiclesResult.error) {
      setErrorMessage(true);
      setIsLoading(false);
      return;
    }

    setProfile(profileResult.data as SettingsProfile);
    setVehiclesCount(vehiclesResult.count ?? 0);
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadSettings();
    }, [loadSettings]),
  );

  const signOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);

    await stopLiveDriveSession(true).catch(() => undefined);
    try {
      await clearGroupDriveLocationBeforeSignOut();
    } catch {
      setIsSigningOut(false);
      Alert.alert(
        t('Sign out paused'),
        t('NOXA could not clear your current Group Drive location. Check your connection and try again.'),
      );
      return;
    }

    const { error } = await supabase.auth.signOut({ scope: 'local' });
    setIsSigningOut(false);

    if (error) {
      Alert.alert(t('Sign out failed'), t('Please try again.'));
      return;
    }

    resetToSignedOutHome();
  };

  const confirmSignOut = () => {
    if (isSigningOut) return;

    Alert.alert(t('Sign out of NOXA?'), t('You will need to sign in again on this device.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Sign Out'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const contactSupport = async () => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t('NOXA Support'))}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('Email unavailable'), t('Contact us at {email}.', { email: SUPPORT_EMAIL }));
    }
  };

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const displayName = profile?.display_name ?? t('NOXA Guest');

  return (
    <NoxaScreen padded={false}>
      <View style={styles.shell}>
        <NoxaTopBar
          left={
            <NoxaIconButton
              accessibilityLabel={t('Go back')}
              icon="chevron-back"
              onPress={() => router.back()}
              variant="ghost"
            />
          }
          title={t('SETTINGS')}
          subtitle={t('Account, privacy and app controls')}
        />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <NoxaMotionPressable
            accessibilityRole={profile ? 'button' : undefined}
            disabled={!profile}
            onPress={() => router.push('/edit-profile')}
            style={styles.profileRow}>
            <View style={styles.avatarRing}>
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
              ) : (
                <NoxaAvatar initials={getInitials(displayName)} size={56} />
              )}
            </View>
            <View style={styles.profileCopy}>
              <Text numberOfLines={1} style={styles.profileName}>{displayName}</Text>
              <Text numberOfLines={1} style={styles.profileMeta}>
                {isLoading
                  ? t('Loading account…')
                  : profile
                    ? `${formatHandle(profile.username, t('Complete your profile'))}${profile.city ? ` · ${profile.city}` : ''}`
                    : t('Sign in to manage your account')}
              </Text>
            </View>
            {profile ? <Ionicons name="chevron-forward" size={17} color={colors.textQuiet} /> : null}
          </NoxaMotionPressable>

          {errorMessage ? (
            <NoxaMotionPressable
              accessibilityRole="button"
              onPress={() => void loadSettings()}
              style={styles.errorRow}>
              <Ionicons name="cloud-offline-outline" size={18} color={colors.primaryHover} />
              <Text style={styles.errorText}>{t('Account settings could not be loaded.')} {t('Tap to retry.')}</Text>
            </NoxaMotionPressable>
          ) : null}

          <SettingsGroup label={t('LANGUAGE')}>
            <SettingsRow
              icon="language-outline"
              isLast
              label={t('Languages')}
              value={selectedLanguage.name}
              onPress={() => router.push('/languages' as Href)}
            />
          </SettingsGroup>

          {isLoading ? (
            <NoxaLoadingState label={t('Loading account…')} />
          ) : (
            <NoxaDetailReveal style={styles.sections}>
              <SettingsGroup label={t('ACCOUNT')} description={t('Your public identity and Garage')}>
                <SettingsRow
                  caption={t('Name, username, bio, city and photo')}
                  icon="person-outline"
                  label={t('Edit Profile')}
                  onPress={profile ? () => router.push('/edit-profile') : undefined}
                />
                <SettingsRow
                  caption={t('Cars and motorcycles connected to your identity')}
                  icon="car-sport-outline"
                  isLast
                  label={t('Garage')}
                  onPress={() => router.push('/(tabs)/garage')}
                  value={String(vehiclesCount)}
                />
              </SettingsGroup>

              <SettingsGroup label={t('NOTIFICATIONS')}>
                <SettingsRow
                  caption={t('Manage how NOXA notifies you')}
                  icon="notifications-outline"
                  label={t('Notification settings')}
                  isLast
                  onPress={() => router.push('/notification-settings' as Href)}
                />
              </SettingsGroup>

              <SettingsGroup label={t('PRIVACY & SAFETY')} description={t('Visibility, moderation and legal controls')}>

                <SettingsRow
                  caption={t('People hidden from your NOXA experience')}
                  icon="ban-outline"
                  label={t('Blocked Users')}
                  onPress={profile ? () => router.push('/blocked-users') : undefined}
                />
                <SettingsRow
                  caption={t('How NOXA handles your data')}
                  icon="shield-checkmark-outline"
                  label={t('Privacy Policy')}
                  onPress={() => router.push('/privacy-policy')}
                />
                <SettingsRow
                  caption={t('Rules for using NOXA')}
                  icon="document-text-outline"
                  isLast
                  label={t('Terms of Service')}
                  onPress={() => router.push('/terms-of-service')}
                />
              </SettingsGroup>

              <SettingsGroup label={t('APP & SUPPORT')} description={t('Help, introduction and app information')}>
                <SettingsRow
                  caption={t('Review the NOXA introduction')}
                  icon="play-circle-outline"
                  label={t('Replay Onboarding')}
                  onPress={() => router.push('/onboarding?replay=1' as Href)}
                />
                <SettingsRow
                  caption={SUPPORT_EMAIL}
                  icon="mail-outline"
                  label={t('Contact NOXA')}
                  onPress={() => void contactSupport()}
                />
                <SettingsRow
                  caption="UK DfT / DVLA · US DOE / EPA"
                  icon="information-circle-outline"
                  label={t('Vehicle data sources')}
                  onPress={() => Alert.alert(
                    t('Vehicle data sources'),
                    t('Vehicle model and year data includes UK DfT / DVLA and US DOE / EPA records.') + '\n\n' +
                    'Contains public sector information licensed under the Open Government Licence v3.0.',
                    [
                      { text: 'UK DfT', onPress: () => void Linking.openURL('https://www.gov.uk/government/statistical-data-sets/vehicle-licensing-statistics-data-files').catch(() => undefined) },
                      { text: 'US DOE / EPA', onPress: () => void Linking.openURL('https://www.fueleconomy.gov/feg/download.shtml').catch(() => undefined) },
                      { text: t('Close'), style: 'cancel' },
                    ],
                  )}
                />
                <SettingsRow
                  icon="information-circle-outline"
                  isLast
                  label={t('App Version')}
                  value={appVersion}
                />
              </SettingsGroup>

              {profile ? (
                <SettingsGroup label={t('SESSION')}>
                  <SettingsRow
                    disabled={isSigningOut}
                    icon="log-out-outline"
                    isLast
                    label={isSigningOut ? t('Signing Out…') : t('Sign Out')}
                    onPress={confirmSignOut}
                  />
                </SettingsGroup>
              ) : (
                <NoxaButton fullWidth onPress={() => router.push('/sign-in')} title={t('SIGN IN TO NOXA')} />
              )}

              {profile ? (
                <View style={styles.dangerZone}>
                  <Text style={styles.dangerLabel}>{t('ACCOUNT DELETION')}</Text>
                  <Text style={styles.dangerDescription}>
                    {t('Permanently remove your NOXA account and associated data. Identity verification is required before deletion.')}
                  </Text>
                  <NoxaMotionPressable
                    accessibilityRole="button"
                    onPress={() => router.push('/delete-account')}
                    style={styles.deleteAccountButton}>
                    <Ionicons name="trash-outline" size={17} color={colors.primaryHover} />
                    <Text style={styles.deleteAccountText}>{t('DELETE ACCOUNT')}</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.primaryHover} />
                  </NoxaMotionPressable>
                </View>
              ) : null}

              <View accessible accessibilityLabel="NOXA, crafted by KARAKETIDIS" style={styles.signature}>
                <Text style={styles.signatureBrand}>NOXA</Text>
                <Text style={styles.signatureCredit}>CRAFTED BY KARAKETIDIS</Text>
              </View>
            </NoxaDetailReveal>
          )}
        </ScrollView>
      </View>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    backgroundColor: colors.background,
  },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.xl },
  sections: { gap: spacing.xl },
  profileRow: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  avatarRing: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  avatarImage: { width: 56, height: 56, borderRadius: radius.pill },
  profileCopy: { flex: 1, minWidth: 0 },
  profileName: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: '900',
    lineHeight: typography.lineHeight.title,
  },
  profileMeta: { marginTop: 4, color: colors.textMuted, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  errorRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  errorText: { flex: 1, color: colors.textMuted, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  group: { gap: spacing.sm },
  groupHeading: { gap: 2 },
  groupLabel: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  groupDescription: { color: colors.textQuiet, fontSize: 13, lineHeight: 18, fontWeight: '400' },
  groupList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.divider,
  },
  dangerZone: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderAccent,
  },
  dangerLabel: {
    color: colors.textAccent,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  dangerDescription: { color: colors.textMuted, fontSize: 14, fontWeight: '400', lineHeight: 20 },
  deleteAccountButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderAccent,
  },
  deleteAccountText: { flex: 1, color: colors.textAccent, fontSize: 14, lineHeight: 20, fontWeight: '700', letterSpacing: 0.3 },
  signature: { alignItems: 'center', gap: 3, paddingTop: spacing.xs },
  signatureBrand: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.display,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2.4,
  },
  signatureCredit: {
    color: colors.textQuiet,
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1.2,
    opacity: 0.66,
  },
});