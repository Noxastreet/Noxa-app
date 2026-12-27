import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { NoxaAvatar, NoxaButton, NoxaHeader, NoxaInput, NoxaScreen } from "@/src/components/ui";
import { isValidCountryCode } from "@/src/data/countryCatalog";
import { CityArrival } from "@/src/features/onboarding/CityArrival";
import { CityField } from "@/src/features/city-picker";
import { CountryField } from "@/src/features/country-picker";
import { isMissingColumnError, normalizeProfileCountryCode } from "@/src/features/profile/profileIdentityPersistence";
import { supabase } from "@/src/lib/supabase";
import { geometry, colors, radius, spacing, typography } from "@/src/theme";

type ProfileForm = {
  displayName: string;
  username: string;
  city: string;
  bio: string;
  countryCode: string | null;
};

type ProfileErrors = Partial<Record<keyof ProfileForm | "avatar" | "form", string>>;

type SelectedAvatar = {
  uri: string;
  mimeType: string;
  fileName?: string;
  fileSize?: number;
};

const avatarBucket = "avatars";
const maxAvatarBytes = 5 * 1024 * 1024;
const supportedAvatarMimeTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;

const initialForm: ProfileForm = {
  displayName: "",
  username: "",
  city: "",
  bio: "",
  countryCode: null,
};

function normalizeUsername(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

function validateForm(form: ProfileForm) {
  const errors: ProfileErrors = {};
  const displayName = form.displayName.trim();
  const username = normalizeUsername(form.username);
  const city = form.city.trim();
  const bio = form.bio.trim();
  const countryCode = normalizeProfileCountryCode(form.countryCode);

  if (!displayName) {
    errors.displayName = "Display name is required.";
  } else if (displayName.length < 2 || displayName.length > 40) {
    errors.displayName = "Display name must be 2–40 characters.";
  }

  if (city.length > 60) {
    errors.city = "City must be 60 characters or less.";
  }

  if (bio.length > 300) {
    errors.bio = "Bio must be 300 characters or less.";
  }

  if (countryCode && !isValidCountryCode(countryCode)) {
    errors.countryCode = "Choose a country from the list.";
  }

  return { errors, values: { displayName, username, city, bio, countryCode } };
}

function getInitials(displayName: string) {
  return (
    displayName
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2) || "NX"
  );
}

function normalizeMimeType(mimeType?: string | null) {
  if (!mimeType) return null;
  const normalized = mimeType.toLowerCase();
  return normalized === "image/jpg" ? "image/jpeg" : normalized;
}

function getAvatarExtension(mimeType: string, fileName?: string) {
  const fileExtension = fileName?.split(".").pop()?.toLowerCase();

  if (fileExtension && ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(fileExtension)) {
    return fileExtension === "jpg" ? "jpg" : fileExtension;
  }

  switch (mimeType) {
    case "image/png": return "png";
    case "image/webp": return "webp";
    case "image/heic": return "heic";
    case "image/heif": return "heif";
    default: return "jpg";
  }
}

function getOwnedAvatarPath(avatarUrl: string | null, userId: string) {
  if (!avatarUrl || !avatarUrl.startsWith("https://")) return null;

  const marker = `/object/public/${avatarBucket}/`;
  const markerIndex = avatarUrl.indexOf(marker);
  if (markerIndex === -1) return null;

  const path = decodeURIComponent(avatarUrl.slice(markerIndex + marker.length).split("?")[0]);
  return path.startsWith(`${userId}/`) ? path : null;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "";
}

function mapSaveError(error: { code?: string; message?: string } | unknown) {
  const code = typeof error === "object" && error && "code" in error ? error.code : undefined;
  const errorMessage = typeof error === "object" && error && "message" in error ? String(error.message) : getErrorMessage(error);

  if (code === "23505") return "This username is already taken.";

  const message = errorMessage.toLowerCase();
  if (message.includes("network") || message.includes("fetch") || message.includes("connection")) {
    return "Unable to connect. Check your internet connection.";
  }

  return "Unable to save profile. Please try again.";
}

function FieldError({ children, message }: { children: ReactNode; message?: string }) {
  const { t } = useLanguage();
  return (
    <View style={styles.fieldWrap}>
      {children}
      {message ? <Text style={styles.errorText}>{t(message)}</Text> : null}
    </View>
  );
}

function Section({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{eyebrow}</Text>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );
}

export default function EditProfileScreen() {
  const { t } = useLanguage();
  const navigation = useNavigation();
  const submittingRef = useRef(false);
  const allowNavigationRef = useRef(false);
  const [previewCity, setPreviewCity] = useState("");
  const [form, setForm] = useState<ProfileForm>(initialForm);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [selectedAvatar, setSelectedAvatar] = useState<SelectedAvatar | null>(null);
  const [shouldRemoveAvatar, setShouldRemoveAvatar] = useState(false);

  useEffect(
    () =>
      navigation.addListener("beforeRemove", (event) => {
        if (!submittingRef.current || allowNavigationRef.current) return;
        event.preventDefault();
      }),
    [navigation],
  );

  const setField = (field: keyof Omit<ProfileForm, "countryCode">, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  };

  const setCountryCode = (countryCode: string | null) => {
    setForm((current) => (current.countryCode === countryCode ? current : { ...current, countryCode, city: "" }));
    setErrors((current) => ({ ...current, countryCode: undefined, city: undefined, form: undefined }));
  };

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    setErrors({});

    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;

    if (!user) {
      setErrors({ form: "Sign in to edit your profile." });
      setIsLoading(false);
      return;
    }

    let { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, username, city, bio, avatar_url, country_code")
      .eq("id", user.id)
      .single();

    if (error && isMissingColumnError(error)) {
      ({ data, error } = await supabase
        .from("profiles")
        .select("id, display_name, username, city, bio, avatar_url")
        .eq("id", user.id)
        .single());
    }

    if (error || !data) {
      setErrors({ form: "Unable to load profile. Please try again." });
      setIsLoading(false);
      return;
    }

    setForm({
      displayName: data.display_name ?? "",
      username: data.username ?? "",
      city: data.city ?? "",
      bio: data.bio ?? "",
      countryCode: (data as { country_code?: string | null }).country_code ?? null,
    });
    setAvatarUrl(data.avatar_url ?? null);
    setSelectedAvatar(null);
    setShouldRemoveAvatar(false);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const chooseAvatar = async () => {
    if (isLoading || isSubmitting) return;

    setErrors((current) => ({ ...current, avatar: undefined, form: undefined }));
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setErrors((current) => ({ ...current, avatar: "Allow photo access to choose an avatar." }));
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

    if (result.canceled) return;

    const asset = result.assets[0];
    const mimeType = normalizeMimeType(asset.mimeType);

    if (!mimeType || !supportedAvatarMimeTypes.includes(mimeType as (typeof supportedAvatarMimeTypes)[number])) {
      setErrors((current) => ({ ...current, avatar: "Choose a JPEG, PNG, WebP, HEIC, or HEIF image." }));
      return;
    }

    if (asset.fileSize && asset.fileSize > maxAvatarBytes) {
      setErrors((current) => ({ ...current, avatar: "Avatar must be 5 MB or less." }));
      return;
    }

    setSelectedAvatar({
      uri: asset.uri,
      mimeType,
      fileName: asset.fileName ?? undefined,
      fileSize: asset.fileSize ?? undefined,
    });
    setShouldRemoveAvatar(false);
  };

  const removeAvatar = () => {
    if (isLoading || isSubmitting) return;
    setSelectedAvatar(null);
    setShouldRemoveAvatar(true);
    setErrors((current) => ({ ...current, avatar: undefined, form: undefined }));
  };

  const uploadAvatar = async (userId: string, avatar: SelectedAvatar) => {
    const arrayBuffer = await fetch(avatar.uri).then((response) => response.arrayBuffer());
    if (arrayBuffer.byteLength > maxAvatarBytes) throw new Error("Avatar must be 5 MB or less.");

    const extension = getAvatarExtension(avatar.mimeType, avatar.fileName);
    const random = Math.random().toString(36).slice(2, 10);
    const path = `${userId}/${Date.now()}-${random}.${extension}`;
    const { error } = await supabase.storage.from(avatarBucket).upload(path, arrayBuffer, {
      contentType: avatar.mimeType,
      upsert: false,
    });

    if (error) throw error;

    const { data } = supabase.storage.from(avatarBucket).getPublicUrl(path);
    if (!data.publicUrl.startsWith("https://")) {
      await supabase.storage.from(avatarBucket).remove([path]);
      throw new Error("Unable to create a secure avatar URL.");
    }

    return { path, publicUrl: data.publicUrl };
  };

  const saveProfile = async () => {
    if (isSubmitting) return;

    const validation = validateForm(form);
    if (Object.keys(validation.errors).length > 0) {
      setErrors(validation.errors);
      return;
    }

    submittingRef.current = true;
    allowNavigationRef.current = false;
    setIsSubmitting(true);
    setErrors({});

    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setErrors({ form: "Sign in to save your profile." });
        submittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      let nextAvatarUrl = avatarUrl;
      let uploadedPath: string | null = null;

      if (selectedAvatar) {
        const uploadedAvatar = await uploadAvatar(user.id, selectedAvatar);
        uploadedPath = uploadedAvatar.path;
        nextAvatarUrl = uploadedAvatar.publicUrl;
      } else if (shouldRemoveAvatar) {
        nextAvatarUrl = null;
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: validation.values.displayName,
          city: validation.values.city || null,
          bio: validation.values.bio || null,
          country_code: validation.values.countryCode,
          avatar_url: nextAvatarUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id)
        .select("id, display_name, username, avatar_url, bio, city, country_code")
        .single();

      if (error) {
        if (uploadedPath) await supabase.storage.from(avatarBucket).remove([uploadedPath]);
        setErrors({ form: error instanceof Error && error.message.includes("5 MB") ? error.message : mapSaveError(error) });
        submittingRef.current = false;
        setIsSubmitting(false);
        return;
      }

      const previousAvatarPath = getOwnedAvatarPath(avatarUrl, user.id);
      if ((selectedAvatar || shouldRemoveAvatar) && previousAvatarPath) {
        await supabase.storage.from(avatarBucket).remove([previousAvatarPath]);
      }

      allowNavigationRef.current = true;
      submittingRef.current = false;
      setIsSubmitting(false);
      router.back();
    } catch (error) {
      submittingRef.current = false;
      setIsSubmitting(false);
      setErrors({ form: error instanceof Error && error.message.includes("5 MB") ? error.message : mapSaveError(error) });
    }
  };

  const previewUri = selectedAvatar?.uri ?? (avatarUrl && !shouldRemoveAvatar ? avatarUrl : null);

  return (
    <NoxaScreen padded={false}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.keyboardAvoiding}>
        <View style={styles.shell}>
          <NoxaHeader
            title={t("EDIT PROFILE")}
            subtitle={t("Identity only · privacy stays in Settings")}
            left={
              <NoxaMotionPressable
                accessibilityLabel={t("Back to profile")}
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => router.back()}
                style={[styles.iconButton, isSubmitting && styles.disabledAction]}>
                <Ionicons name="chevron-back" size={22} color={colors.text} />
              </NoxaMotionPressable>
            }
          />

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {errors.form ? <Text style={styles.formError}>{t(errors.form)}</Text> : null}

            {isLoading ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.helperText}>{t("Loading your profile…")}</Text>
              </View>
            ) : null}

            <Section eyebrow={t("01 / PHOTO")} title={t("Profile photo")}>
              <View style={styles.photoRow}>
                <View style={styles.avatarPreview}>
                  {previewUri ? (
                    <Image source={{ uri: previewUri }} style={styles.avatarImage} />
                  ) : (
                    <NoxaAvatar initials={getInitials(form.displayName)} size={74} />
                  )}
                </View>
                <View style={styles.photoCopy}>
                  <Text numberOfLines={1} style={styles.previewName}>{form.displayName || t("NOXA Driver")}</Text>
                  <Text numberOfLines={1} style={styles.previewMeta}>
                    {form.username ? `@${normalizeUsername(form.username)}` : t("Add a username")}
                    {form.city.trim() ? ` · ${form.city.trim()}` : ""}
                  </Text>
                  <Text style={styles.photoHint}>{t("Square image · up to 5 MB")}</Text>
                </View>
              </View>
              <View style={styles.avatarActions}>
                <NoxaMotionPressable
                  accessibilityRole="button"
                  disabled={isLoading || isSubmitting}
                  onPress={chooseAvatar}
                  style={[styles.avatarActionButton, (isLoading || isSubmitting) && styles.disabledAction]}>
                  <Ionicons name="camera-outline" size={16} color={colors.text} />
                  <Text style={styles.avatarActionText}>{previewUri ? t("Change Photo") : t("Choose Photo")}</Text>
                </NoxaMotionPressable>
                {previewUri ? (
                  <NoxaMotionPressable
                    accessibilityRole="button"
                    disabled={isLoading || isSubmitting}
                    onPress={removeAvatar}
                    style={[styles.avatarActionButton, styles.removeButton, (isLoading || isSubmitting) && styles.disabledAction]}>
                    <Ionicons name="trash-outline" size={16} color={colors.primaryHover} />
                    <Text style={styles.removeText}>{t("Remove")}</Text>
                  </NoxaMotionPressable>
                ) : null}
              </View>
              {errors.avatar ? <Text style={styles.errorText}>{errors.avatar}</Text> : null}
            </Section>

            <Section eyebrow={t("02 / IDENTITY")} title={t("How drivers know you")}>
              <FieldError message={errors.displayName}>
                <NoxaInput autoCapitalize="words" editable={!isLoading && !isSubmitting} label={t("Display name")} maxLength={40} onChangeText={(value) => setField("displayName", value)} placeholder={t("Your display name")} value={form.displayName} />
                <Text style={styles.counter}>{form.displayName.length}/40</Text>
              </FieldError>

              <View style={styles.lockedUsernameRow}>
                <View style={styles.lockedUsernameIcon}>
                  <Ionicons name="lock-closed-outline" size={17} color={colors.textMuted} />
                </View>
                <View style={styles.lockedUsernameCopy}>
                  <Text style={styles.lockedUsernameLabel}>{t("USERNAME")}</Text>
                  <Text numberOfLines={1} style={styles.lockedUsernameValue}>
                    {form.username ? `@${normalizeUsername(form.username)}` : t("Set during onboarding")}
                  </Text>
                  <Text style={styles.lockedUsernameHint}>{t("Locked after initial account setup.")}</Text>
                </View>
              </View>

              <FieldError message={errors.countryCode}>
                <CountryField disabled={isLoading || isSubmitting} label={t("Country")} onChange={setCountryCode} value={form.countryCode} />
              </FieldError>

              <FieldError message={errors.city}>
                <CityField
                  countryCode={form.countryCode}
                  disabled={isLoading || isSubmitting}
                  label={t("City")}
                  onChange={(value) => { setPreviewCity(value); setField("city", value); }}
                  value={form.city}
                />
                <Text style={styles.counter}>{form.city.length}/60</Text>
                {form.countryCode && form.city && form.city === previewCity ? (
                  <CityArrival city={form.city} country={form.countryCode} />
                ) : null}
              </FieldError>
            </Section>

            <Section eyebrow={t("03 / ABOUT")} title={t("Short introduction")}>
              <FieldError message={errors.bio}>
                <NoxaInput
                  editable={!isLoading && !isSubmitting}
                  label={t("Bio")}
                  maxLength={300}
                  multiline
                  onChangeText={(value) => setField("bio", value)}
                  placeholder={t("Tell drivers about you, your garage or your automotive life.")}
                  style={styles.bioInput}
                  textAlignVertical="top"
                  value={form.bio}
                />
                <Text style={styles.counter}>{form.bio.length}/300</Text>
              </FieldError>
            </Section>

            <Section eyebrow={t("PRIVACY")} title={t("Visibility & account settings")}>
              <NoxaMotionPressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={() => router.push('/settings')}
                style={[styles.settingsRow, isSubmitting && styles.disabledAction]}>
                <View style={styles.settingsIcon}><Ionicons name="shield-checkmark-outline" size={20} color={colors.text} /></View>
                <View style={styles.settingsCopy}>
                  <Text style={styles.settingsTitle}>{t("Open Settings")}</Text>
                  <Text style={styles.settingsText}>{t("Manage visibility, privacy and account controls separately.")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={colors.textQuiet} />
              </NoxaMotionPressable>
            </Section>
          </ScrollView>

          <View style={styles.saveBar}>
            <NoxaButton disabled={isLoading || isSubmitting} fullWidth loading={isSubmitting} onPress={saveProfile} title={t("Save Changes")} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  keyboardAvoiding: { flex: 1 },
  shell: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, backgroundColor: colors.background },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  iconButton: { width: geometry.controlHeight.compact, height: geometry.controlHeight.compact, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  pressed: { opacity: 0.78, transform: [{ translateY: 1 }, { scale: 0.985 }] },
  fieldWrap: { gap: spacing.xs },
  section: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  sectionLabel: { color: colors.textAccent, fontSize: 9, fontWeight: "900", letterSpacing: 1.2 },
  sectionTitle: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: typography.title, fontWeight: "900" },
  sectionContent: { marginTop: spacing.xs, gap: spacing.md },
  loadingRow: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  photoRow: { minHeight: 88, flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatarPreview: { width: 76, height: 76, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceSoft },
  avatarImage: { width: "100%", height: "100%" },
  avatarInitials: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: 27, fontWeight: "900" },
  photoCopy: { flex: 1, minWidth: 0 },
  previewName: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: typography.title, fontWeight: "900" },
  previewMeta: { marginTop: 2, color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  photoHint: { marginTop: spacing.sm, color: colors.textQuiet, fontSize: 9, fontWeight: "700" },
  avatarActions: { flexDirection: "row", gap: spacing.sm },
  avatarActionButton: { minHeight: geometry.controlHeight.compact, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.button, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceSoft },
  avatarActionText: { color: colors.text, fontSize: 10, fontWeight: "900" },
  removeButton: { backgroundColor: colors.primarySubtle, borderColor: colors.borderAccent },
  removeText: { color: colors.textAccent, fontSize: 10, fontWeight: "900" },
  disabledAction: { opacity: 0.5 },
  bioInput: { minHeight: 118, paddingTop: spacing.md },
  counter: { alignSelf: "flex-end", color: colors.textQuiet, fontSize: 10, fontWeight: "800" },
  helperText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: "800" },
  lockedUsernameRow: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  lockedUsernameIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.border },
  lockedUsernameCopy: { flex: 1, minWidth: 0 },
  lockedUsernameLabel: { color: colors.textQuiet, fontSize: 9, fontWeight: "900", letterSpacing: 1.1 },
  lockedUsernameValue: { marginTop: 2, color: colors.text, fontSize: 14, fontWeight: "800" },
  lockedUsernameHint: { marginTop: 2, color: colors.textMuted, fontSize: 10, lineHeight: 15 },
  errorText: { color: colors.primary, fontSize: typography.caption, fontWeight: "800" },
  formError: { padding: spacing.md, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.primarySubtle, borderWidth: 1, borderColor: colors.borderAccent, color: colors.text, fontSize: typography.caption, fontWeight: "800" },
  settingsRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  settingsIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radius.md, backgroundColor: colors.surfaceSoft },
  settingsCopy: { flex: 1 },
  settingsTitle: { color: colors.text, fontSize: typography.body, fontWeight: "800" },
  settingsText: { marginTop: 2, color: colors.textMuted, fontSize: 10, fontWeight: "700", lineHeight: 15 },
  saveBar: { paddingTop: spacing.md, paddingBottom: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, backgroundColor: colors.background },
});
