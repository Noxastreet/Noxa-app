import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { NoxaPhotoViewer, type ViewerPhoto } from '@/src/components/ui/NoxaPhotoViewer';
import { remoteImageCachePolicy } from '@/src/components/ui/remoteImageCachePolicy';
import { Image } from 'expo-image';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ImageBackground, ScrollView, StyleSheet, Text, View, type ImageStyle } from 'react-native';

import { NoxaAvatar, NoxaBadge, NoxaButton, NoxaDetailReveal, NoxaIconButton, NoxaScreen, NoxaSurface } from '@/src/components/ui';
import { EntityActionSheet, type EntityAction } from '@/src/features/crews-events/EntityActionSheet';
import { supabase } from '@/src/lib/supabase';
import { colors, radius, spacing, typography } from '@/src/theme';

type VehicleInfoRow = {
  label: string;
  value?: string | number | null;
};

type VehicleDetails = {
  id: string;
  owner_id: string;
  vehicle_type: 'car' | 'motorcycle';
  brand: string | null;
  model: string | null;
  year: number | null;
  horsepower: number | null;
  color: string | null;
  transmission: string | null;
  drivetrain: string | null;
  tuning_stage: string | null;
  zero_to_hundred: number | null;
  description: string | null;
  cover_image_url: string | null;
  is_public: boolean | null;
};

type VehicleOwner = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  city: string | null;
};

const vehicleImagesBucket = 'vehicle-images';
const vehicleSelect = `
  id,
  owner_id,
  vehicle_type,
  brand,
  model,
  year,
  horsepower,
  color,
  transmission,
  drivetrain,
  tuning_stage,
  zero_to_hundred,
  description,
  cover_image_url,
  is_public
`;

const ownerSelect = `
  id,
  display_name,
  username,
  avatar_url,
  city
`;

function isPresent(value?: string | number | null) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getParamId(id: string | string[] | undefined) {
  return Array.isArray(id) ? id[0] : id;
}

function getOwnedVehicleImagePath(publicUrl: string | null, userId: string) {
  if (!publicUrl) return null;

  try {
    const url = new URL(publicUrl);
    const marker = `/storage/v1/object/public/${vehicleImagesBucket}/`;
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex === -1) return null;

    const path = decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
    return path.split('/')[0] === userId ? path : null;
  } catch {
    return null;
  }
}

function formatOwnerInitials(owner: VehicleOwner) {
  const displayName = owner.display_name || owner.username || 'NX';
  return displayName.slice(0, 2);
}

function HeaderAction({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress?: () => void }) {
  return (
    <NoxaIconButton
      accessibilityLabel={label}
      icon={icon}
      iconSize={22}
      onPress={onPress}
      size={44}
      variant="overlay"
    />
  );
}

function Header({ onMenu, showMenu }: { onMenu: () => void; showMenu: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={styles.header}>
      <HeaderAction icon="chevron-back" label={t("Go back")} onPress={() => router.back()} />
      {showMenu ? <HeaderAction icon="ellipsis-horizontal" label={t("Vehicle actions")} onPress={onMenu} /> : <View style={styles.headerSpacer} />}
    </View>
  );
}

function VehicleFallback({ vehicleType }: { vehicleType: VehicleDetails['vehicle_type'] }) {
  if (vehicleType === 'motorcycle') {
    return <FontAwesome5 name="motorcycle" size={78} color={colors.primaryMuted} />;
  }

  return <Ionicons name="car-sport" size={96} color={colors.primaryMuted} />;
}

function VehicleHero({ vehicle, onOpenPhoto }: { vehicle: VehicleDetails; onOpenPhoto?: () => void }) {
  const { t } = useLanguage();
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const content = (
    <>
      <View style={styles.heroContent}>
        {typeof vehicle.is_public === 'boolean' ? <NoxaBadge label={vehicle.is_public ? t("PUBLIC") : t("PRIVATE")} variant="primary" /> : <View />}
        <View>
          <Text numberOfLines={1} style={styles.heroTitle}>{vehicle.brand || t("VEHICLE")}</Text>
          <Text numberOfLines={1} style={styles.heroSubtitle}>
            {[vehicle.model, vehicle.year].filter(isPresent).join(' · ') || t("NOXA garage")}
          </Text>
        </View>
      </View>
    </>
  );

  return (
    <NoxaSurface maskChildren style={styles.heroCard}>
      {vehicle.cover_image_url && vehicle.cover_image_url !== failedCoverUrl ? (
        <NoxaMotionPressable accessibilityRole="button" accessibilityLabel={t('Open photo')}
          onPress={onOpenPhoto} feedback="opacity" style={styles.heroImage}>
          <ImageBackground
            onError={() => setFailedCoverUrl(vehicle.cover_image_url)} source={{ uri: vehicle.cover_image_url }} resizeMode="cover" style={styles.heroImage} imageStyle={styles.heroImageRadius as ImageStyle}>
            {content}
            <View pointerEvents="none" style={styles.photoExpand}><Ionicons name="expand-outline" size={20} color={colors.text} /></View>
          </ImageBackground>
        </NoxaMotionPressable>
      ) : (
        <View style={[styles.heroImage, styles.vehiclePlaceholder]}>
          <VehicleFallback vehicleType={vehicle.vehicle_type} />
          {content}
        </View>
      )}
    </NoxaSurface>
  );
}

function OwnerCard({ owner }: { owner: VehicleOwner }) {
  const { t } = useLanguage();
  const ownerName = owner.display_name || owner.username;
  const ownerHandle = owner.username ? (owner.username.startsWith('@') ? owner.username : `@${owner.username}`) : null;
  const ownerMeta = [ownerHandle, owner.city].filter(isPresent).join(' • ');

  if (!ownerName && !ownerMeta) {
    return null;
  }

  return (
    <NoxaMotionPressable
      accessibilityRole="button"
      accessibilityLabel={t("View owner profile")}
      onPress={() => router.push({ pathname: '/driver-profile/[id]', params: { id: owner.id } })}
      style={[styles.ownerCard]}>
      <NoxaAvatar imageUrl={owner.avatar_url} initials={formatOwnerInitials(owner)} size={48} />
      <View style={styles.ownerCopy}>
        <Text style={styles.eyebrow}>{t("OWNER")}</Text>
        {ownerName ? <Text style={styles.ownerName}>{ownerName}</Text> : null}
        {ownerMeta ? <Text style={styles.ownerMeta}>{ownerMeta}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.textQuiet} />
    </NoxaMotionPressable>
  );
}

function Information({ rows }: { rows: VehicleInfoRow[] }) {
  const { t } = useLanguage();
  if (rows.length === 0) {
    return null;
  }

  return (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionEyebrow}>{t("DETAILS")}</Text>
      <View style={styles.infoList}>
        {rows.map((row, index) => (
          <View key={row.label} style={[styles.infoRow, index < rows.length - 1 && styles.infoRowBorder]}>
            <Text style={styles.infoLabel}>{t(row.label)}</Text>
            <Text style={styles.infoValue}>{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function About({ description }: { description: string | null }) {
  const { t } = useLanguage();
  if (!isPresent(description)) {
    return null;
  }

  return (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionEyebrow}>{t("ABOUT THIS BUILD")}</Text>
      <Text style={styles.bodyText}>{description}</Text>
    </View>
  );
}

function StateCard({ title, message, onRetry, loading }: { title: string; message?: string; onRetry?: () => void; loading?: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={styles.stateCard}>
      {loading ? <ActivityIndicator color={colors.primary} /> : <View style={styles.stateIcon}><Ionicons name="car-sport-outline" size={28} color={colors.primary} /></View>}
      <Text style={styles.stateTitle}>{title}</Text>
      {message ? <Text style={styles.stateText}>{message}</Text> : null}
      {onRetry ? (
        <NoxaButton title={t("Retry")} variant="secondary" size="md" onPress={onRetry} />
      ) : null}
    </View>
  );
}

export default function VehicleDetailsScreen() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const vehicleId = getParamId(id);
  const [vehicle, setVehicle] = useState<VehicleDetails | null>(null);
  const [owner, setOwner] = useState<VehicleOwner | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionsVisible, setActionsVisible] = useState(false);
  const [gallery, setGallery] = useState<{ vehicleId: string; viewerId: string | null; photos: ViewerPhoto[]; error: boolean } | null>(null);
  const [galleryAttempt, setGalleryAttempt] = useState(0);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, string>>({});

  const galleryVehicleId = vehicle?.id;
  const galleryOwnerId = vehicle?.owner_id;
  useEffect(() => {
    setSelectedPhotoId(null);
    setFailedPhotos({});
    setGallery(null);
    if (!galleryVehicleId || galleryVehicleId !== vehicleId || !galleryOwnerId) return;
    let cancelled = false;
    const loadGallery = async () => {
      try {
        // Use existing vehicle-linked posts only, respecting RLS and the
        // owner's chosen visibility. Do not query or expose storage objects.
        let query = supabase.from('posts').select('id,image_url')
          .eq('vehicle_id', galleryVehicleId).eq('author_id', galleryOwnerId);
        if (currentUserId !== galleryOwnerId) query = query.eq('is_public', true);
        const { data, error: galleryError } = await query.order('created_at', { ascending: false }).limit(24);
        if (cancelled) return;
        setGallery({
          vehicleId: galleryVehicleId, viewerId: currentUserId, error: Boolean(galleryError),
          photos: galleryError ? [] : (data ?? []).filter(post => Boolean(post.image_url))
            .map(post => ({ id: post.id, uri: post.image_url, postId: post.id })),
        });
      } catch {
        if (!cancelled) setGallery({ vehicleId: galleryVehicleId, viewerId: currentUserId, photos: [], error: true });
      }
    };
    void loadGallery();
    return () => { cancelled = true; };
  }, [galleryVehicleId, galleryOwnerId, vehicleId, currentUserId, galleryAttempt]);

  const galleryMatches = gallery?.vehicleId === vehicleId && gallery?.viewerId === currentUserId;
  const photos = useMemo<ViewerPhoto[]>(() => {
    if (!vehicle || vehicle.id !== vehicleId) return [];
    const cover = vehicle.cover_image_url ? [{ id: 'cover:' + vehicle.id, uri: vehicle.cover_image_url }] : [];
    const linked = galleryMatches ? gallery?.photos ?? [] : [];
    const seen = new Set(cover.map(photo => photo.uri));
    return [...cover, ...linked.filter(photo => {
      if (seen.has(photo.uri)) return false;
      seen.add(photo.uri);
      return true;
    })];
  }, [vehicle, vehicleId, galleryMatches, gallery]);

  const informationRows = useMemo<VehicleInfoRow[]>(() => {
    if (!vehicle) {
      return [];
    }

    return [
      { label: 'Type', value: vehicle.vehicle_type === 'motorcycle' ? t('Motorcycle') : t('Car') },
      { label: 'Year', value: vehicle.year },
      { label: 'Power', value: vehicle.horsepower === null ? null : `${vehicle.horsepower} HP` },
      { label: '0–100 km/h', value: vehicle.zero_to_hundred === null ? null : `${vehicle.zero_to_hundred} s` },
      { label: 'Color', value: vehicle.color ? t(vehicle.color) : null },
      { label: 'Transmission', value: vehicle.transmission ? t(vehicle.transmission) : null },
      { label: 'Drivetrain', value: vehicle.drivetrain ? t(vehicle.drivetrain) : null },
      { label: 'Tuning', value: vehicle.tuning_stage ? t(vehicle.tuning_stage) : null },
      { label: 'Visibility', value: typeof vehicle.is_public === 'boolean' ? (vehicle.is_public ? t('Public') : t('Private')) : null },
    ].filter((row) => isPresent(row.value));
  }, [vehicle, t]);

  const loadVehicle = useCallback(async () => {
    if (!vehicleId || !isUuid(vehicleId)) {
      setVehicle(null);
      setOwner(null);
      setError('Invalid vehicle id.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    const { data: userData } = await supabase.auth.getUser();
    setCurrentUserId(userData.user?.id ?? null);

    const { data: vehicleData, error: vehicleError } = await supabase.from('vehicles').select(vehicleSelect).eq('id', vehicleId).maybeSingle();

    if (vehicleError || !vehicleData) {
      setVehicle(null);
      setOwner(null);
      setError('Unable to load vehicle.');
      setIsLoading(false);
      return;
    }

    const loadedVehicle = vehicleData as VehicleDetails;
    setVehicle(loadedVehicle);

    const { data: ownerData, error: ownerError } = await supabase.from('profiles').select(ownerSelect).eq('id', loadedVehicle.owner_id).maybeSingle();

    if (ownerError) {
      setOwner(null);
      setError('Vehicle loaded, but owner details are unavailable.');
    } else {
      setOwner((ownerData as VehicleOwner | null) ?? null);
    }

    setIsLoading(false);
  }, [vehicleId]);

  useEffect(() => {
    void loadVehicle();
  }, [loadVehicle]);

  const deleteVehicle = useCallback(async () => {
    if (isDeleting || !vehicle) {
      return;
    }

    setIsDeleting(true);

    const { data: authData, error: authError } = await supabase.auth.getUser();
    const currentUser = authData.user;

    if (authError || !currentUser) {
      setIsDeleting(false);
      Alert.alert(t("Unable to delete vehicle"), t("You must be signed in to delete this vehicle."));
      return;
    }

    if (currentUser.id !== vehicle.owner_id) {
      setIsDeleting(false);
      Alert.alert(t("Unable to delete vehicle"), t("You can only delete vehicles you own."));
      return;
    }

    const { data, error: deleteError } = await supabase
      .from('vehicles')
      .delete()
      .eq('id', vehicle.id)
      .eq('owner_id', currentUser.id)
      .select('id');

    if (deleteError) {
      setIsDeleting(false);
      Alert.alert(t("Unable to delete vehicle"), deleteError.message);
      return;
    }

    if (!data || data.length === 0) {
      setIsDeleting(false);
      Alert.alert(t("Unable to delete vehicle"), t("No vehicle was deleted. Please try again."));
      return;
    }

    const imagePath = getOwnedVehicleImagePath(vehicle.cover_image_url, currentUser.id);
    if (imagePath) {
      const { error: storageError } = await supabase.storage.from(vehicleImagesBucket).remove([imagePath]);
      if (storageError) {
        console.warn('Vehicle deleted, but its cover image could not be cleaned up.', storageError.message);
      }
    }

    setIsDeleting(false);
    router.replace('/(tabs)/garage');
  }, [isDeleting, vehicle]);

  const confirmDeleteVehicle = useCallback(() => {
    if (isDeleting) {
      return;
    }

    Alert.alert(t("Delete vehicle?"), t("This vehicle will be permanently removed from your garage."), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: () => void deleteVehicle() },
    ]);
  }, [deleteVehicle, isDeleting]);

  const ownsVehicle = Boolean(vehicle && currentUserId && currentUserId === vehicle.owner_id);
  const vehicleTitle = [vehicle?.brand, vehicle?.model].filter(Boolean).join(' ') || 'Vehicle';
  const ownerActions = useMemo<EntityAction[]>(() => {
    if (!vehicle || !ownsVehicle) {
      return [];
    }

    return [
      {
        key: 'edit',
        label: t('Edit vehicle'),
        icon: 'create-outline',
        onPress: () => router.push({ pathname: '/vehicle-editor', params: { id: vehicle.id } }),
      },
      {
        key: 'delete',
        label: isDeleting ? t('Deleting…') : t('Delete vehicle'),
        icon: 'trash-outline',
        destructive: true,
        disabled: isDeleting,
        onPress: confirmDeleteVehicle,
      },
    ];
  }, [confirmDeleteVehicle, isDeleting, ownsVehicle, vehicle]);

  return (
    <NoxaScreen padded={false}>
      <Header onMenu={() => setActionsVisible(true)} showMenu={ownsVehicle} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {isLoading ? <StateCard loading title={t("Loading vehicle...")} /> : null}
        {!isLoading && error ? <StateCard title={t(error)} onRetry={loadVehicle} /> : null}
        {!isLoading && !error && vehicle ? (
          <NoxaDetailReveal style={styles.loadedContent}>
            <VehicleHero vehicle={vehicle} onOpenPhoto={() => setSelectedPhotoId('cover:' + vehicle.id)} />
            {owner ? <OwnerCard owner={owner} /> : null}
            {photos.length > 0 || (galleryMatches && gallery?.error) ? (
               <View style={styles.gallerySection}>
                 <Text style={styles.galleryTitle}>{t('Photos')}</Text>
                 {photos.length ? (
                   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryList}>
                     {photos.map(photo => (
                       <NoxaMotionPressable key={photo.id} accessibilityRole="button" accessibilityLabel={t('Open photo')}
                         onPress={() => setSelectedPhotoId(photo.id)} style={styles.galleryTile}>
                         {failedPhotos[photo.id] !== photo.uri ? (
                           <Image source={{ uri: photo.uri }} contentFit="cover" style={styles.galleryImage}
                             cachePolicy={remoteImageCachePolicy(photo.uri)} recyclingKey={photo.uri}
                             onError={() => setFailedPhotos(previous => ({ ...previous, [photo.id]: photo.uri }))} />
                         ) : <Ionicons name="image-outline" size={25} color={colors.textMuted} />}
                       </NoxaMotionPressable>
                     ))}
                   </ScrollView>
                 ) : null}
                 {galleryMatches && gallery?.error ? (
                   <NoxaButton size="sm" variant="secondary" title={t('Retry loading photos')}
                     onPress={() => setGalleryAttempt(value => value + 1)} />
                 ) : null}
               </View>
             ) : null}
             <Information rows={informationRows} />
            <About description={vehicle.description} />
          </NoxaDetailReveal>
        ) : null}
      </ScrollView>
      <NoxaPhotoViewer photos={!isLoading && !error ? photos : []} selectedId={selectedPhotoId}
        onSelect={setSelectedPhotoId} onClose={() => setSelectedPhotoId(null)}
        onOpenPost={(id) => {
          setSelectedPhotoId(null);
          router.push({ pathname: '/post-details', params: { id } });
        }} />
      <EntityActionSheet
        actions={ownerActions}
        onClose={() => setActionsVisible(false)}
        title={vehicleTitle}
        visible={actionsVisible && ownsVehicle}
      />
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 72, gap: spacing.lg },
  loadedContent: { gap: spacing.lg },
  header: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(6,6,10,0.72)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  headerSpacer: { width: 40, height: 40 },
  pressed: { opacity: 0.82, transform: [{ translateY: 1 }, { scale: 0.98 }] },
  heroCard: { height: 330, overflow: 'hidden', backgroundColor: 'transparent' },
  heroImage: { flex: 1 },
  photoExpand: { position: 'absolute', right: spacing.lg, bottom: spacing.lg, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.64)' },
  gallerySection: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  galleryTitle: { color: colors.text, fontSize: typography.body, fontWeight: '800' },
  galleryList: { gap: spacing.sm },
  galleryTile: { width: 92, height: 92, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceSoft, alignItems: 'center', justifyContent: 'center' },
  galleryImage: { width: '100%', height: '100%' },
  heroImageRadius: { borderRadius: 0 },
  vehiclePlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft },
  heroContent: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: 68, paddingBottom: spacing.lg },
  heroTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 46,
    fontWeight: '900',
    letterSpacing: 0.4,
    lineHeight: 48,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0,0,0,0.88)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  heroSubtitle: {
    marginTop: spacing.xxs,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  ownerCard: {
    marginHorizontal: spacing.lg,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  ownerAvatar: { width: 48, height: 48, borderRadius: radius.pill },
  ownerCopy: { flex: 1 },
  eyebrow: { color: colors.textQuiet, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  ownerName: { marginTop: spacing.xxs, color: colors.text, fontSize: typography.body, fontWeight: '900' },
  ownerMeta: { marginTop: spacing.xxs, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  sectionBlock: { marginHorizontal: spacing.lg, gap: spacing.sm },
  sectionEyebrow: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: typography.letterSpacing.label },
  infoList: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  infoRow: { minHeight: 50, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.lg },
  infoRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  infoLabel: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  infoValue: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  bodyText: { color: colors.text, fontSize: 14, fontWeight: '600', lineHeight: 23 },
  stateCard: {
    minHeight: 320,
    marginHorizontal: spacing.lg,
    marginTop: 82,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.hero,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  stateIcon: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.primarySubtle },
  stateTitle: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: typography.title, fontWeight: '900', textAlign: 'center', textTransform: 'uppercase' },
  stateText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '700', textAlign: 'center' },
  retryButton: { marginTop: spacing.xs, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.button, backgroundColor: colors.primary },
  retryText: { color: colors.text, fontSize: typography.caption, fontWeight: '900' },
});
