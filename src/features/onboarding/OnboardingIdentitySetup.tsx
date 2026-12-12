import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { NoxaAvatar, NoxaButton, NoxaInput } from '@/src/components/ui';
import {
  isMissingColumnError,
  isSupportedProfileAvatarMimeType,
  maxProfileAvatarBytes,
  normalizeProfileAvatarMimeType,
  normalizeProfileUsername,
  saveProfileIdentity,
  type ProfileIdentityErrors,
  type ProfileIdentityValues,
} from '@/src/features/profile/profileIdentityPersistence';
import { useResponsive } from '@/src/hooks/useResponsive';
import { supabase } from '@/src/lib/supabase';
import { colors, radius, spacing, typography } from '@/src/theme';

type OnboardingIdentitySetupProps = {
  onContinue: () => void;
};

const initialValues: ProfileIdentityValues = {
  displayName: '',
  username: '',
  city: '',
  countryCode: null,
};

function initials(value: string) {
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

export function OnboardingIdentitySetup({ onContinue }: OnboardingIdentitySetupProps) {
  const { t } = useLanguage();
  const { gutter, contentMaxWidth } = useResponsive();
  const [userId, setUserId] = useState<string | null>(null);
  const [values, setValues] = useState<ProfileIdentityValues>(initialValues);
  const [persistedUsername, setPersistedUsername] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarAsset, setAvatarAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [errors, setErrors] = useState<ProfileIdentityErrors>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showDisplayName, setShowDisplayName] = useState(false);

  const loadIdentity = useCallback(async () => {
    setIsLoading(true);
    setErrors({});

    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData.user;

    if (authError || !user) {
      setErrors({ form: 'Sign in to continue onboarding.' });
      setIsLoading(false);
      return;
    }

    setUserId(user.id);
    let { data, error } = await supabase
      .from('profiles')
      .select('display_name,username,city,avatar_url,country_code')
      .eq('id', user.id)
      .maybeSingle();

    if (error && isMissingColumnError(error)) {
      ({ data, error } = await supabase
        .from('profiles')
        .select('display_name,username,city,avatar_url')
        .eq('id', user.id)
        .maybeSingle());
    }

    if (error) {
      setErrors({ form: 'Profile could not be loaded. Please try again.' });
      setIsLoading(false);
      return;
    }

    const username = normalizeProfileUsername(data?.username ?? '');
    setPersistedUsername(username || null);
    const candidateName = (data?.display_name || String(user.user_metadata?.display_name ?? '')).trim();
    // Never derive a public display name or locked username from an email address.
    const safeName = candidateName !== 'Driver' && !candidateName.includes('@') && candidateName.length >= 2 && candidateName.length <= 40 ? candidateName : '';
    setValues({
      displayName: safeName,
      username,
      city: data?.city ?? '',
      countryCode: (data as { country_code?: string | null } | null)?.country_code ?? null,
    });
    setAvatarUrl(data?.avatar_url ?? null);
    setAvatarAsset(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  const setDisplayName = (displayName: string) => {
    setValues((current) => ({ ...current, displayName }));
    setErrors((current) => ({ ...current, displayName: undefined, form: undefined }));
  };

  const setUsername = (username: string) => {
    if (persistedUsername) return;
    setValues((current) => ({ ...current, username }));
    setErrors((current) => ({ ...current, username: undefined, form: undefined }));
  };

  const chooseAvatar = async () => {
    if (isSaving || isLoading) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrors((current) => ({ ...current, avatar: 'Allow photo access to choose an avatar.' }));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      exif: false,
      allowsMultipleSelection: false,
    });

    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    const mimeType = normalizeProfileAvatarMimeType(asset.mimeType);
    if (!isSupportedProfileAvatarMimeType(mimeType)) {
      setErrors((current) => ({ ...current, avatar: 'Choose a JPEG, PNG, WebP, HEIC, or HEIF image.' }));
      return;
    }

    if (asset.fileSize && asset.fileSize > maxProfileAvatarBytes) {
      setErrors((current) => ({ ...current, avatar: 'Avatar must be 5 MB or less.' }));
      return;
    }

    setAvatarAsset(asset);
    setErrors((current) => ({ ...current, avatar: undefined, form: undefined }));
  };

  const saveAndContinue = async () => {
    if (!userId || isSaving) return;

    const normalizedUsername = normalizeProfileUsername(values.username);
    if (!normalizedUsername) {
      setErrors((current) => ({ ...current, username: 'Choose a unique username to continue.' }));
      return;
    }

    setIsSaving(true);
    setErrors({});
    const result = await saveProfileIdentity({
      avatarAsset,
      currentAvatarUrl: avatarUrl,
      userId,
      values: { ...values, displayName: values.displayName.trim() || normalizedUsername, username: normalizedUsername },
    });
    setIsSaving(false);

    if (Object.keys(result.errors).length > 0) {
      setErrors(result.errors.form === 'This username is already taken.' ? { username: 'Username already taken. Try another one.' } : result.errors);
      return;
    }

    setPersistedUsername(normalizedUsername);
    setAvatarUrl(result.avatarUrl);
    setAvatarAsset(null);
    onContinue();
  };

  const previewUri = avatarAsset?.uri ?? avatarUrl;
  const normalizedUsername = normalizeProfileUsername(values.username);
  const usernameValid = normalizedUsername.length >= 3
    && normalizedUsername.length <= 20
    && /^[a-z0-9_]+$/.test(normalizedUsername);
  const canContinue = usernameValid && (!values.displayName.trim() || values.displayName.trim().length >= 2);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: gutter, maxWidth: contentMaxWidth },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
        </View>

        <View style={styles.questionBlock}>
          <Text style={styles.eyebrow}>{t("01 · IDENTITY")}</Text>
          <Text maxFontSizeMultiplier={1.35} style={styles.title}>
            {t("Choose a username.")}</Text>
          <Text style={styles.identityNote}>
            {t("Your username is unique and cannot be changed after setup. You can personalize your profile later.")}</Text>
        </View>

        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <>
            <View style={styles.fields}>

              <NoxaInput
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSaving && !persistedUsername}
                hint={persistedUsername ? 'Username locked to this account' : '3–20 characters · letters, numbers, underscore'}
                label={t("Username")}
                maxLength={20}
                onBlur={() => setUsername(normalizeProfileUsername(values.username))}
                onChangeText={setUsername}
                placeholder="noxa_driver"
                value={values.username}
              />
              {errors.username ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{errors.username}</Text> : null}
              <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ expanded: showDisplayName }} disabled={isSaving} onPress={() => setShowDisplayName(value => !value)} style={styles.optionalRow}>
                <Text style={styles.photoLabel}>{showDisplayName ? "Hide display name" : values.displayName ? "Edit display name" : "Add a display name (optional)"}</Text>
              </NoxaMotionPressable>
              {showDisplayName && <>
              <NoxaInput
                autoCapitalize="words"
                editable={!isSaving}
                label={t("Display name (optional)")}
                maxLength={40}
                onChangeText={setDisplayName}
                placeholder={normalizedUsername || 'Your name or nickname'}
                value={values.displayName}
              />
              {errors.displayName ? <Text style={styles.errorText}>{errors.displayName}</Text> : null}
              </>}

              <NoxaMotionPressable
                accessibilityLabel={t("Choose profile photo")}
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => void chooseAvatar()}
                style={[styles.photoRow]}>
                <View style={styles.avatarRing}>
                  {previewUri ? (
                    <Image source={{ uri: previewUri }} style={styles.avatarImage} />
                  ) : (
                    <NoxaAvatar initials={initials(values.displayName || normalizedUsername)} size={54} />
                  )}
                </View>
                <View style={styles.photoCopy}>
                  <Text style={styles.photoLabel}>{t("Profile photo")}</Text>
                  <Text style={styles.photoMeta}>{t("Optional · add it anytime")}</Text>
                </View>
                <Text style={styles.photoAction}>{previewUri ? 'Change' : 'Add photo'}</Text>
              </NoxaMotionPressable>
              {errors.avatar ? <Text style={styles.errorText}>{errors.avatar}</Text> : null}
            </View>

            {errors.form ? <Text style={styles.formError}>{errors.form}</Text> : null}

            <View style={styles.footer}>
              <NoxaButton
                disabled={!userId || isSaving || !canContinue}
                fullWidth
                loading={isSaving}
                onPress={() => void saveAndContinue()}
                style={styles.primaryButton}
                title={t("Continue")}
              />
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: {
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
    paddingTop: spacing.lg,
    paddingBottom: 44,
  },
  progressTrack: {
    height: 2,
    backgroundColor: colors.divider,
  },
  progressFill: {
    width: '33.33%',
    height: 2,
    backgroundColor: colors.primary,
  },
  questionBlock: {
    marginTop: spacing.xl,
    gap: 14,
  },
  eyebrow: {
    color: colors.textQuiet,
    fontFamily: typography.fontFamily.body,
    fontWeight: '600',
    ...typography.v2.label,
  },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontWeight: '700',
    ...typography.v2.hero,
  },
  identityNote: {
    maxWidth: 460,
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    ...typography.v2.body,
  },
  loadingState: {
    flex: 1,
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fields: {
    marginTop: spacing.xxl,
    gap: spacing.md,
  },
  optionalRow: { minHeight: 44, justifyContent: 'center' },
  photoRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  avatarRing: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
  },
  avatarImage: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
  },
  photoCopy: {
    flex: 1,
    gap: 3,
  },
  photoLabel: {
    color: colors.text,
    fontFamily: typography.fontFamily.body,
    ...typography.v2.row,
  },
  photoMeta: {
    color: colors.textMuted,
    fontFamily: typography.fontFamily.body,
    ...typography.v2.body,
  },
  photoAction: {
    color: colors.text,
    fontFamily: typography.fontFamily.body,
    ...typography.v2.body,
  },
  errorText: {
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
  },
  formError: {
    marginTop: spacing.md,
    color: colors.textAccent,
    fontFamily: typography.fontFamily.body,
    ...typography.v2.body,
  },
  footer: {
    marginTop: 'auto',
    paddingTop: spacing.xxl,
  },
  primaryButton: {
    minHeight: 56,
  },
  pressed: { opacity: 0.72 },
});
