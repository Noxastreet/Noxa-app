import { useLanguage } from '@/src/i18n/language';
import { useReducedMotion } from 'react-native-reanimated';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { NoxaButton, NoxaScreen } from "@/src/components/ui";
import { initials, uuidPattern } from "@/src/lib/eventExperience";
import { supabase } from "@/src/lib/supabase";
import { geometry, colors, radius, spacing, typography } from "@/src/theme";

const crewGalleryBucket = "crew-gallery";
const maxImageBytes = 10 * 1024 * 1024;
const supportedMimeTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

type CrewRow = { id: string; name: string; owner_id: string };
type MembershipRow = { role: "owner" | "admin" | "member" };
type ProfileRow = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};
type GalleryItemRow = {
  id: string;
  crew_id: string;
  uploader_id: string;
  object_path: string;
  caption: string | null;
  created_at: string;
};
type GalleryItem = GalleryItemRow & {
  signedUrl: string;
  uploader: ProfileRow | undefined;
};

function profileName(profile?: ProfileRow) {
  return profile?.display_name || profile?.username || "NOXA driver";
}

function normalizeMimeType(mimeType?: string | null) {
  return mimeType?.toLowerCase() === "image/jpg"
    ? "image/jpeg"
    : mimeType?.toLowerCase();
}

function safeExtension(asset: ImagePicker.ImagePickerAsset, contentType: string) {
  const fileExtension = asset.fileName?.split(".").pop()?.toLowerCase();
  const uriExtension = asset.uri.split("?")[0]?.split(".").pop()?.toLowerCase();
  const candidate = fileExtension || uriExtension;
  if (candidate && ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(candidate)) {
    return candidate === "jpg" ? "jpeg" : candidate;
  }
  return contentType.split("/")[1] ?? "jpeg";
}

export default function CrewGalleryScreen() {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const params = useLocalSearchParams<{ id?: string }>();
  const crewId = typeof params.id === "string" ? params.id : "";
  const [crew, setCrew] = useState<CrewRow | null>(null);
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [membershipRole, setMembershipRole] = useState<MembershipRow["role"] | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [caption, setCaption] = useState("");
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canManage = useMemo(
    () =>
      membershipRole === "owner"
      || membershipRole === "admin"
      || Boolean(crew && currentUserId === crew.owner_id),
    [crew, currentUserId, membershipRole],
  );

  const loadItems = useCallback(async () => {
    if (!uuidPattern.test(crewId)) return;
    const { data, error: itemsError } = await supabase
      .from("crew_gallery_items")
      .select("id,crew_id,uploader_id,object_path,caption,created_at")
      .eq("crew_id", crewId)
      .order("created_at", { ascending: false })
      .limit(120);
    if (itemsError) {
      setError(itemsError.message);
      return;
    }
    const rows = (data ?? []) as GalleryItemRow[];
    const uploaderIds = Array.from(new Set(rows.map((item) => item.uploader_id)));
    const profileResult = uploaderIds.length
      ? await supabase
          .from("profiles")
          .select("id,display_name,username,avatar_url")
          .in("id", uploaderIds)
      : { data: [], error: null };
    if (profileResult.error) {
      setError(profileResult.error.message);
      return;
    }
    const profiles = new Map(
      ((profileResult.data ?? []) as ProfileRow[]).map((profile) => [profile.id, profile]),
    );
    const signed = await Promise.all(
      rows.map(async (item) => {
        const { data: signedData, error: signedError } = await supabase.storage
          .from(crewGalleryBucket)
          .createSignedUrl(item.object_path, 60 * 60);
        if (signedError || !signedData?.signedUrl) return null;
        return {
          ...item,
          signedUrl: signedData.signedUrl,
          uploader: profiles.get(item.uploader_id),
        } satisfies GalleryItem;
      }),
    );
    setItems(signed.filter((item): item is GalleryItem => Boolean(item)));
  }, [crewId]);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (!uuidPattern.test(crewId)) {
      setError("Invalid crew link.");
      setLoading(false);
      return;
    }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const userId = authData.user?.id ?? null;
    if (authError || !userId) {
      setError("Sign in to open the crew gallery.");
      setLoading(false);
      return;
    }
    setCurrentUserId(userId);
    const [crewResult, membershipResult] = await Promise.all([
      supabase
        .from("crews")
        .select("id,name,owner_id")
        .eq("id", crewId)
        .maybeSingle(),
      supabase
        .from("crew_members")
        .select("role")
        .eq("crew_id", crewId)
        .eq("user_id", userId)
        .maybeSingle(),
    ]);
    if (crewResult.error || !crewResult.data) {
      setError(crewResult.error?.message ?? "Crew not found.");
      setLoading(false);
      return;
    }
    setCrew(crewResult.data as CrewRow);
    const role = membershipResult.error
      ? null
      : ((membershipResult.data as MembershipRow | null)?.role ?? null);
    setMembershipRole(role);
    setCanUpload(Boolean(role));
    await loadItems();
    setLoading(false);
  }, [crewId, loadItems]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const chooseImage = useCallback(async () => {
    if (!canUpload || uploading) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photo access needed",
        "Allow photo library access to add a crew photo.",
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: false,
      allowsEditing: false,
      quality: 0.88,
      exif: false,
    });
    if (!result.canceled && result.assets[0]) {
      setPendingAsset(result.assets[0]);
      setCaption("");
      setError(null);
    }
  }, [canUpload, uploading]);

  const uploadImage = useCallback(async () => {
    if (!pendingAsset || !currentUserId || uploading) return;
    const cleanCaption = caption.trim();
    if (cleanCaption.length > 500) {
      setError("Caption must be 500 characters or less.");
      return;
    }
    setUploading(true);
    setError(null);
    let uploadedPath: string | null = null;
    try {
      const contentType = normalizeMimeType(pendingAsset.mimeType);
      if (
        !contentType
        || !supportedMimeTypes.includes(contentType as (typeof supportedMimeTypes)[number])
      ) {
        throw new Error("Choose a JPEG, PNG, WEBP, HEIC, or HEIF image.");
      }
      const arrayBuffer = await fetch(pendingAsset.uri).then((response) => response.arrayBuffer());
      if (arrayBuffer.byteLength > maxImageBytes) {
        throw new Error("Choose an image smaller than 10 MB.");
      }
      const extension = safeExtension(pendingAsset, contentType);
      const suffix = Math.random().toString(36).slice(2, 10);
      uploadedPath = `${currentUserId}/${crewId}/${Date.now()}-${suffix}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from(crewGalleryBucket)
        .upload(uploadedPath, arrayBuffer, {
          contentType,
          cacheControl: "3600",
          upsert: false,
        });
      if (uploadError) throw uploadError;
      const { error: rowError } = await supabase.from("crew_gallery_items").insert({
        crew_id: crewId,
        uploader_id: currentUserId,
        object_path: uploadedPath,
        caption: cleanCaption || null,
      });
      if (rowError) throw rowError;
      uploadedPath = null;
      setPendingAsset(null);
      setCaption("");
      await loadItems();
    } catch (uploadError) {
      if (uploadedPath) {
        await supabase.storage.from(crewGalleryBucket).remove([uploadedPath]);
      }
      setError(
        uploadError instanceof Error ? uploadError.message : "Photo could not be uploaded.",
      );
    } finally {
      setUploading(false);
    }
  }, [caption, currentUserId, crewId, loadItems, pendingAsset, uploading]);

  const confirmDelete = useCallback(() => {
    if (!selectedItem || deleting) return;
    Alert.alert("Remove photo?", "This removes the photo from the crew gallery.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const item = selectedItem;
          setDeleting(true);
          setError(null);

          const { data: deletedRows, error: rowError } = await supabase
            .from("crew_gallery_items")
            .delete()
            .eq("id", item.id)
            .select("id");
          if (rowError || !deletedRows?.length) {
            setError(rowError?.message ?? "Photo was not removed. Refresh and try again.");
            setDeleting(false);
            return;
          }

          setSelectedItem(null);
          setItems((current) => current.filter((entry) => entry.id !== item.id));

          const { error: storageError } = await supabase.storage
            .from(crewGalleryBucket)
            .remove([item.object_path]);
          if (storageError) {
            console.warn("Crew gallery storage cleanup failed after metadata deletion", storageError.message);
            setError("Photo was removed from the gallery, but its media file could not be cleaned up.");
          }
          setDeleting(false);
        },
      },
    ]);
  }, [deleting, selectedItem]);

  return (
    <NoxaScreen padded={false}>
      <View style={styles.header}>
        <NoxaMotionPressable
          accessibilityLabel={t("Go back")}
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.headerButton]}
        >
          <Ionicons name="chevron-back" size={21} color={colors.text} />
        </NoxaMotionPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{t("CREW GALLERY")}</Text>
          <Text numberOfLines={1} style={styles.headerSubtitle}>{crew?.name ?? t("NOXA crew")}</Text>
        </View>
        <Text style={styles.photoCount}>{items.length} {t("PHOTOS")}</Text>
        {canUpload ? (
          <NoxaMotionPressable
            accessibilityLabel={t("Add crew photo")}
            accessibilityRole="button"
            onPress={() => void chooseImage()}
            style={[styles.addButton]}
          >
            <Ionicons name="add" size={22} color={colors.text} />
          </NoxaMotionPressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.state}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.stateText}>{t("Loading crew photos…")}</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.latestBar}>
            <Text style={styles.latestActive}>{t("LATEST")}</Text>
            <Text style={styles.latestHint}>
              {canUpload ? "Crew member uploads" : "Join the crew to view and add photos"}
            </Text>
          </View>

          {pendingAsset ? (
            <View style={styles.uploadCard}>
              <Image source={{ uri: pendingAsset.uri }} style={styles.uploadPreview} />
              <View style={styles.uploadFields}>
                <Text style={styles.uploadTitle}>{t("NEW CREW PHOTO")}</Text>
                <TextInput
                  value={caption}
                  onChangeText={setCaption}
                  editable={!uploading}
                  maxLength={500}
                  placeholder={t("Add a caption…")}
                  placeholderTextColor={colors.textQuiet}
                  selectionColor={colors.primary}
                  style={styles.captionInput}
                />
                <View style={styles.uploadActions}>
                  <NoxaButton
                    title={t("CANCEL")}
                    size="sm"
                    variant="secondary"
                    disabled={uploading}
                    onPress={() => {
                      setPendingAsset(null);
                      setCaption("");
                    }}
                  />
                  <NoxaButton
                    title={t("UPLOAD")}
                    size="sm"
                    loading={uploading}
                    onPress={() => void uploadImage()}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {items.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="images-outline" size={32} color={colors.primaryHover} />
              </View>
              <Text style={styles.emptyTitle}>{t("NO CREW PHOTOS YET")}</Text>
              <Text style={styles.emptyText}>
                {canUpload
                  ? "Add the first real moment from this crew."
                  : "Crew member photos will appear here after you join."}
              </Text>
              {canUpload ? (
                <NoxaButton title={t("ADD A PHOTO")} onPress={() => void chooseImage()} />
              ) : null}
            </View>
          ) : (
            <View style={styles.grid}>
              {items.map((item, index) => {
                const wide = index % 5 === 0;
                return (
                  <NoxaMotionPressable
                    accessibilityLabel={item.caption || "Open crew photo"}
                    accessibilityRole="imagebutton"
                    key={item.id}
                    onPress={() => setSelectedItem(item)}
                    style={[
                      styles.tile,
                      wide && styles.tileWide,
                    ]}
                  >
                    <Image source={{ uri: item.signedUrl }} style={styles.tileImage} />
                    <View style={styles.tileShade} />
                    <View style={styles.tileMeta}>
                      <View style={styles.ownerRow}>
                        {item.uploader?.avatar_url ? (
                          <Image source={{ uri: item.uploader.avatar_url }} style={styles.miniAvatar} />
                        ) : (
                          <View style={[styles.miniAvatar, styles.avatarFallback]}>
                            <Text style={styles.miniInitials}>
                              {initials(profileName(item.uploader))}
                            </Text>
                          </View>
                        )}
                        <Text numberOfLines={1} style={styles.ownerName}>
                          {profileName(item.uploader).split(" ")[0]}
                        </Text>
                      </View>
                    </View>
                  </NoxaMotionPressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      <Modal
        animationType={reduceMotion ? "none" : "fade"}
        visible={selectedItem !== null}
        onRequestClose={() => setSelectedItem(null)}
      >
        <View style={styles.lightbox}>
          <View style={styles.lightboxHeader}>
            <NoxaMotionPressable accessibilityRole="button"
              accessibilityLabel={t("Close photo")}
              onPress={() => setSelectedItem(null)}
              style={styles.lightboxButton}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </NoxaMotionPressable>
            <Text style={styles.lightboxTitle}>{t("CREW PHOTO")}</Text>
            {selectedItem
            && (selectedItem.uploader_id === currentUserId || canManage) ? (
              <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(deleting) }}
                accessibilityLabel={t("Remove photo")}
                disabled={deleting}
                onPress={confirmDelete}
                style={styles.lightboxButton}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color={colors.primaryHover} />
                ) : (
                  <Ionicons name="trash-outline" size={20} color={colors.primaryHover} />
                )}
              </NoxaMotionPressable>
            ) : <View style={styles.lightboxButton} />}
          </View>
          {selectedItem ? (
            <>
              <View style={styles.lightboxImageWrap}>
                <Image
                  resizeMode="contain"
                  source={{ uri: selectedItem.signedUrl }}
                  style={styles.lightboxImage}
                />
              </View>
              <View style={styles.lightboxDetails}>
                {selectedItem.uploader?.avatar_url ? (
                  <Image source={{ uri: selectedItem.uploader.avatar_url }} style={styles.detailAvatar} />
                ) : (
                  <View style={[styles.detailAvatar, styles.avatarFallback]}>
                    <Text style={styles.detailInitials}>
                      {initials(profileName(selectedItem.uploader))}
                    </Text>
                  </View>
                )}
                <View style={styles.lightboxCopy}>
                  <Text style={styles.detailName}>{profileName(selectedItem.uploader)}</Text>
                  {selectedItem.caption ? (
                    <Text style={styles.detailCaption}>{selectedItem.caption}</Text>
                  ) : (
                    <Text style={styles.detailCaptionMuted}>{t("No caption")}</Text>
                  )}
                </View>
              </View>
            </>
          ) : null}
        </View>
      </Modal>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    backgroundColor: colors.surfaceBase,
  },
  headerButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
  },
  headerCopy: { flex: 1 },
  headerTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  headerSubtitle: { marginTop: 2, color: colors.textMuted, fontSize: 10, fontWeight: "700" },
  photoCount: { color: colors.textMuted, fontSize: 9, fontWeight: "900", letterSpacing: 0.6 },
  addButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  content: { padding: spacing.sm, paddingBottom: spacing.xxl },
  latestBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xxs,
  },
  latestActive: { color: colors.text, fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  latestHint: { color: colors.textQuiet, fontSize: 10, fontWeight: "700" },
  uploadCard: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
  },
  uploadPreview: { width: 96, height: 112, borderRadius: radius.md, backgroundColor: colors.surfaceSoft },
  uploadFields: { flex: 1, gap: spacing.xs },
  uploadTitle: { color: colors.textAccent, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  captionInput: {
    minHeight: 52,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    color: colors.text,
    fontSize: 12,
  },
  uploadActions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.xs },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  tile: {
    width: "49%",
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSoft,
  },
  tileWide: { width: "100%", aspectRatio: 16 / 7 },
  tileImage: { width: "100%", height: "100%" },
  tileShade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 62,
    backgroundColor: "rgba(0,0,0,0.42)",
  },
  tileMeta: { position: "absolute", left: spacing.xs, right: spacing.xs, bottom: spacing.xs },
  ownerRow: { flexDirection: "row", alignItems: "center", gap: spacing.xxs },
  miniAvatar: { width: 19, height: 19, borderRadius: radius.pill },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  miniInitials: { color: colors.text, fontSize: 6, fontWeight: "900" },
  ownerName: { maxWidth: "70%", color: "rgba(255,255,255,0.82)", fontSize: 10, fontWeight: "700" },
  state: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  stateText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  empty: { minHeight: 430, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xl },
  emptyIcon: {
    width: 66,
    height: 66,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.primaryMuted,
  },
  emptyTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: "900",
    textAlign: "center",
  },
  emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "center" },
  errorCard: {
    marginBottom: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.primarySubtle,
  },
  errorText: { color: colors.textAccent, fontSize: 11, fontWeight: "700" },
  lightbox: { flex: 1, backgroundColor: "#000" },
  lightboxHeader: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    backgroundColor: "#000",
  },
  lightboxButton: { width: geometry.controlHeight.compact, height: geometry.controlHeight.compact, alignItems: "center", justifyContent: "center" },
  lightboxTitle: { color: colors.textMuted, fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  lightboxImageWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.sm },
  lightboxImage: { width: "100%", height: "100%" },
  lightboxDetails: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  detailAvatar: { width: 38, height: 38, borderRadius: radius.pill },
  detailInitials: { color: colors.text, fontSize: 11, fontWeight: "900" },
  lightboxCopy: { flex: 1, gap: spacing.xxs },
  detailName: { color: colors.text, fontSize: 13, fontWeight: "900" },
  detailCaption: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  detailCaptionMuted: { color: colors.textQuiet, fontSize: 13 },
  pressed: { opacity: 0.86, transform: [{ translateY: 1 }, { scale: 0.985 }] },
});