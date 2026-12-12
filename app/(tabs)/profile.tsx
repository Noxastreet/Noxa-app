import { useLanguage } from '@/src/i18n/language';
import { createLatestReadGate } from '@/src/lib/latestReadGate';
import { equalScalarRows, retainEqualSnapshot } from '@/src/features/mapbox/stableSnapshot';
import { Image, ImageBackground, type ImageStyle } from 'expo-image';
import { remoteImageCachePolicy } from '@/src/components/ui/remoteImageCachePolicy';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { NoxaPhotoViewer } from '@/src/components/ui/NoxaPhotoViewer';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  NoxaAvatar,
  NoxaButton,
  NoxaDetailReveal,
  NoxaIconButton,
  NoxaListRow,
  NoxaPressableSurface,
  NoxaRootHeader,
  NoxaScreen,
} from '@/src/components/ui';
import { useResponsive } from '@/src/hooks/useResponsive';
import { clearGroupDriveLocationBeforeSignOut } from '@/src/features/group-drive/runtime/nativeLocation';
import { VehicleTypeIcon } from '@/src/features/garage/vehicle-picker/components/VehicleTypeIcon';
import { formatProfileLocation } from '@/src/features/profile/formatProfileLocation';
import { stopLiveDriveSession } from '@/src/lib/liveDrive';
import { getCurrentSessionUser, supabase } from '@/src/lib/supabase';
import { resolveVehicleCoverUrl } from '@/src/features/garage/vehicleImages';
import { resetToSignedOutHome } from '@/src/navigation/authNavigation';
import { colors, radius, spacing, typography } from '@/src/theme';

type CurrentUserProfile = {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  country_code: string | null;
};

type ProfileVehicle = {
  id: string;
  vehicle_type: 'car' | 'motorcycle';
  brand: string;
  model: string | null;
  year: number | null;
  horsepower: number | null;
  color: string | null;
  cover_image_url: string | null;
  is_primary: boolean;
};

type ProfilePost = {
  id: string;
  image_url: string;
  created_at: string;
};

function getProfileInitials(displayName: string) {
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2);

  return initials || 'NX';
}

function formatUsername(username: string | null) {
  if (!username) return 'Add username';
  return username.startsWith('@') ? username : `@${username}`;
}

function TopBar() {
  const { t } = useLanguage();
  return (
    <NoxaRootHeader
      actions={
        <>
          <NoxaIconButton
            accessibilityHint={t("Show or scan a one-time code to add a driver")}
            accessibilityLabel={t("Quick Connect")}
            icon="qr-code-outline"
            onPress={() =>
              router.push({
                pathname: '/quick-connect',
                params: { mode: 'share' },
              })
            }
            size={44}
            variant="surface"
          />
          <NoxaIconButton
            accessibilityLabel={t("Profile settings")}
            icon="settings-outline"
            onPress={() => router.push('/settings')}
            size={44}
            variant="surface"
          />
        </>
      }
      title={t("PROFILE")}
    />
  );
}

function Identity({
  profile,
  isLoading,
  errorMessage,
  onRetry,
}: {
  profile: CurrentUserProfile | null;
  isLoading: boolean;
  errorMessage: string | null;
  onRetry: () => void;
}) {
  const { t } = useLanguage();
  const displayName = profile?.display_name ?? t("NOXA Driver");
  const username = profile?.username ? formatUsername(profile.username) : t("Add username");
  const bio = profile?.bio?.trim() || t("Tell the community about yourself.");
  const location = formatProfileLocation(profile?.country_code, profile?.city);

  return (
    <NoxaDetailReveal style={styles.identity}>
      <View style={styles.identityTop}>
        <View style={styles.avatarRing}>
          <NoxaAvatar imageUrl={profile?.avatar_url} initials={getProfileInitials(displayName)} size={82} />
        </View>
        <View style={styles.identityNames}>
          <Text numberOfLines={1} style={styles.name}>{displayName}</Text>
          <Text numberOfLines={1} style={styles.username}>{isLoading ? t("Loading profile…") : username}</Text>
          {location ? (
            <View style={styles.locationRow}>
              {location.flag ? (
                <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.locationFlag}>
                  {location.flag}
                </Text>
              ) : (
                <Ionicons name="location-outline" size={14} color={colors.textMuted} />
              )}
              <Text numberOfLines={1} style={styles.location}>{location.text}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Text style={styles.bio}>{bio}</Text>

      <NoxaButton
        accessibilityLabel={t("Edit Profile")}
        fullWidth
        onPress={() => router.push('/edit-profile')}
        size="md"
        title={t("EDIT PROFILE")}
        variant="secondary"
      />

      {errorMessage ? (
        <View style={styles.inlineErrorRow}>
          <Text style={styles.inlineError}>{t(errorMessage)}</Text>
          <NoxaButton
            onPress={onRetry}
            size="sm"
            title={t("RETRY")}
            variant="secondary"
          />
        </View>
      ) : null}
    </NoxaDetailReveal>
  );
}

function GarageFeature({ vehicle, vehiclesCount }: { vehicle: ProfileVehicle | null; vehiclesCount: number }) {
  const { t } = useLanguage();
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);

  if (!vehicle) {
    return (
      <NoxaDetailReveal style={styles.section}>
        <Text style={styles.sectionEyebrow}>{t("YOUR GARAGE")}</Text>
        <NoxaMotionPressable
          accessibilityRole="button"
          onPress={() => router.push('/vehicle-picker')}
          style={styles.emptyGarage}>
          <View style={styles.emptyGarageIcon}>
            <Ionicons name="add" size={21} color={colors.primaryHover} />
          </View>
          <View style={styles.emptyGarageCopy}>
            <Text style={styles.emptyGarageTitle}>{t("Add your first vehicle")}</Text>
            <Text style={styles.emptyGarageText}>{t("Make your automotive identity visible in NOXA.")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textQuiet} />
        </NoxaMotionPressable>
      </NoxaDetailReveal>
    );
  }

  const details = [
    vehicle.year ? String(vehicle.year) : null,
    vehicle.horsepower === null ? null : `${vehicle.horsepower} HP`,
    vehicle.color ? t(vehicle.color) : null,
  ].filter(Boolean).join(' · ');

  const content = (
    <>
      <View style={styles.vehicleShade} />
      <View style={styles.vehicleTopRow}>
        <View style={styles.vehicleTypeBadge}>
          <VehicleTypeIcon vehicleType={vehicle.vehicle_type} size={14} color={colors.primaryHover} />
          <Text style={styles.vehicleTypeText}>{vehicle.vehicle_type === 'motorcycle' ? t("MOTORCYCLE") : t("CAR")}</Text>
        </View>
        <Text style={styles.vehicleCount}>{vehicle.is_primary ? t("PRIMARY") : vehiclesCount === 1 ? t("1 VEHICLE") : t("{count} VEHICLES", { count: String(vehiclesCount) })}</Text>
      </View>
      <View style={styles.vehicleCopy}>
        <Text numberOfLines={1} style={styles.vehicleTitle}>{vehicle.brand}</Text>
        <Text numberOfLines={1} style={styles.vehicleModel}>{vehicle.model || t("Vehicle")}</Text>
        {details ? <Text numberOfLines={1} style={styles.vehicleMeta}>{details}</Text> : null}
      </View>
    </>
  );

  return (
    <NoxaDetailReveal style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionEyebrow}>{t("YOUR GARAGE")}</Text>
        <NoxaMotionPressable accessibilityRole="button" onPress={() => router.push('/(tabs)/garage')}>
          <Text style={styles.sectionLink}>{t("VIEW ALL")}</Text>
        </NoxaMotionPressable>
      </View>
      <NoxaPressableSurface
        accessibilityLabel={`Open ${vehicle.brand} ${vehicle.model || ''}`.trim()}
        accessibilityRole="button"
        contentStyle={[
          styles.vehicleCard,
          !vehicle.cover_image_url && styles.vehicleCardNoImage,
        ]}
        maskChildren
        onPress={() => router.push({ pathname: '/vehicle-details', params: { id: vehicle.id } })}
        outsideFill={colors.background}>
        {vehicle.cover_image_url && vehicle.cover_image_url !== failedCoverUrl ? (
          <ImageBackground
            onError={() => setFailedCoverUrl(vehicle.cover_image_url)}
            source={{ uri: vehicle.cover_image_url }}
            cachePolicy={remoteImageCachePolicy(vehicle.cover_image_url)}
            recyclingKey={vehicle.cover_image_url}
            allowDownscaling
            contentFit="cover"
            style={styles.vehicleArtwork}
            imageStyle={styles.vehicleArtworkRadius as ImageStyle}>
            {content}
          </ImageBackground>
        ) : (
          <View style={[styles.vehicleArtwork, styles.vehicleFallback]}>
            <View style={styles.vehicleFallbackVisual}>
              <VehicleTypeIcon vehicleType={vehicle.vehicle_type} size={34} color={colors.textMuted} />
              <Text style={styles.vehicleFallbackLabel}>{t("NO PHOTO")}</Text>
            </View>
            {content}
          </View>
        )}
      </NoxaPressableSurface>
    </NoxaDetailReveal>
  );
}

function SocialContext({
  profileId,
  followersCount,
  followingCount,
}: {
  profileId: string | null;
  followersCount: number;
  followingCount: number;
}) {
  const { t } = useLanguage();
  return (
    <NoxaDetailReveal style={styles.section}>
      <Text style={styles.sectionEyebrow}>{t("COMMUNITY")}</Text>
      <View style={styles.socialRow}>
        <NoxaMotionPressable
          accessibilityRole="button"
          disabled={!profileId}
          onPress={profileId ? () => router.push({ pathname: '/social-list', params: { userId: profileId, mode: 'followers' } }) : undefined}
          style={styles.socialMetric}>
          <Text style={styles.socialValue}>{followersCount}</Text>
          <Text style={styles.socialLabel}>{t("Followers")}</Text>
        </NoxaMotionPressable>
        <View style={styles.socialDivider} />
        <NoxaMotionPressable
          accessibilityRole="button"
          disabled={!profileId}
          onPress={profileId ? () => router.push({ pathname: '/social-list', params: { userId: profileId, mode: 'following' } }) : undefined}
          style={styles.socialMetric}>
          <Text style={styles.socialValue}>{followingCount}</Text>
          <Text style={styles.socialLabel}>{t("Following")}</Text>
        </NoxaMotionPressable>
      </View>
    </NoxaDetailReveal>
  );
}

function ProfilePosts({ posts, isLoading }: { posts: ProfilePost[]; isLoading: boolean }) {
  const { t } = useLanguage();
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const photos = posts.filter(post => Boolean(post.image_url)).map(post => ({ id: post.id, uri: post.image_url, postId: post.id }));
  return (
    <NoxaDetailReveal style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <View>
          <Text style={styles.sectionEyebrow}>{t("MOMENTS")}</Text>
          <Text style={styles.sectionCaption}>{t("{count} shared moments", { count: String(posts.length) })}</Text>
        </View>
        <NoxaMotionPressable accessibilityLabel={t("Create post")} accessibilityRole="button" onPress={() => router.push('/post-editor')}>
          <Ionicons name="add" size={20} color={colors.textMuted} />
        </NoxaMotionPressable>
      </View>

      {isLoading ? (
        <Text style={styles.mutedText}>{t("Loading moments…")}</Text>
      ) : posts.length ? (
        <View style={styles.postGrid}>
          {posts.slice(0, 6).map((post) => (
            <NoxaMotionPressable
              key={post.id}
              accessibilityLabel={t("Open photo")}
              accessibilityRole="button"
              onPress={() => setSelectedPhotoId(post.id)}
              style={styles.postTile}>
              <Image source={{ uri: post.image_url }} cachePolicy={remoteImageCachePolicy(post.image_url)} recyclingKey={post.image_url} allowDownscaling contentFit="cover" style={styles.postImage} />
            </NoxaMotionPressable>
          ))}
        </View>
      ) : (
        <NoxaMotionPressable accessibilityRole="button" onPress={() => router.push('/post-editor')} style={styles.momentEmpty}>
          <Ionicons name="camera-outline" size={20} color={colors.textMuted} />
          <Text style={styles.mutedText}>{t("Share a photo when you want to.")}</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textQuiet} />
        </NoxaMotionPressable>
      )}
      <NoxaPhotoViewer photos={isLoading ? [] : photos} selectedId={selectedPhotoId}
        onSelect={setSelectedPhotoId} onClose={() => setSelectedPhotoId(null)}
        onOpenPost={(id) => {
          setSelectedPhotoId(null);
          router.push({ pathname: '/post-details', params: { id } });
        }} />
    </NoxaDetailReveal>
  );
}

function AccountActions({ isSigningOut, onSignOut }: { isSigningOut: boolean; onSignOut: () => void }) {
  const { t } = useLanguage();
  return (
    <NoxaDetailReveal style={styles.section}>
      <Text style={styles.sectionEyebrow}>{t("ACCOUNT")}</Text>
      <View style={styles.contextList}>
        <NoxaListRow icon="settings-outline" label={t("Settings")} onPress={() => router.push('/settings')} />
        <NoxaListRow icon="notifications-outline" label={t("Notifications")} onPress={() => router.push('/notifications')} />
        <NoxaListRow
          destructive
          disabled={isSigningOut}
          icon="log-out-outline"
          isLast
          label={isSigningOut ? t("Logging out…") : t("Log Out")}
          onPress={onSignOut}
        />
      </View>
    </NoxaDetailReveal>
  );
}

export default function ProfileScreen() {
  const { t } = useLanguage();
  const { gutter } = useResponsive();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [profileData, setProfileData] = useState<CurrentUserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [vehiclesCount, setVehiclesCount] = useState(0);
  const [featuredVehicle, setFeaturedVehicle] = useState<ProfileVehicle | null>(null);
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const hasLoadedProfileRef = useRef(false);
  const focusedRef = useRef(false);
  const loadedUserIdRef = useRef<string | null>(null);
  const [readGate] = useState(createLatestReadGate);

  const loadProfile = useCallback(async () => {
    if (!focusedRef.current) return;
    const request = readGate.start();
    try {
      if (!hasLoadedProfileRef.current) setIsProfileLoading(true);
      setProfileError(null);

      const user = await getCurrentSessionUser();
      if (!readGate.isCurrent(request)) return;
      if (loadedUserIdRef.current !== (user?.id ?? null)) {
        loadedUserIdRef.current = user?.id ?? null;
        hasLoadedProfileRef.current = false;
        setProfileData(null);
        setFollowersCount(0);
        setFollowingCount(0);
        setVehiclesCount(0);
        setFeaturedVehicle(null);
        setPosts([]);
        setIsProfileLoading(true);
      }

      if (!user) {
        setProfileData(null);
        setProfileError('Sign in to load profile.');
        setFollowersCount(0);
        setFollowingCount(0);
        setVehiclesCount(0);
        setFeaturedVehicle(null);
        setPosts([]);
        hasLoadedProfileRef.current = true;
        setIsProfileLoading(false);
        return;
      }

      const [profileResult, followersResult, followingResult, vehiclesResult, postsResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url, bio, city, country_code')
          .eq('id', user.id)
          .abortSignal(request.signal)
          .single(),
        supabase
          .from('follows')
          .select('follower_id', { count: 'exact', head: true })
          .eq('following_id', user.id)
          .abortSignal(request.signal),
        supabase
          .from('follows')
          .select('following_id', { count: 'exact', head: true })
          .eq('follower_id', user.id)
          .abortSignal(request.signal),
        supabase
          .from('vehicles')
          .select('id, vehicle_type, brand, model, year, horsepower, color, cover_image_url, is_primary', { count: 'exact' })
          .eq('owner_id', user.id)
          .order('is_primary', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .abortSignal(request.signal)
          .maybeSingle(),
        supabase
          .from('posts')
          .select('id,image_url,created_at')
          .eq('author_id', user.id)
          .order('created_at', { ascending: false })
          .limit(12)
          .abortSignal(request.signal),
      ]);
      if (!readGate.isCurrent(request)) return;

      if (profileResult.error || followersResult.error || followingResult.error || vehiclesResult.error) {
        setProfileError('Unable to load profile.');
        hasLoadedProfileRef.current = true;
        setIsProfileLoading(false);
        return;
      }

      const nextProfile = profileResult.data as CurrentUserProfile;
      setProfileData(previous => previous && equalScalarRows(previous, nextProfile) ? previous : nextProfile);
      setFollowersCount(followersResult.count ?? 0);
      setFollowingCount(followingResult.count ?? 0);
      setVehiclesCount(vehiclesResult.count ?? 0);
      const rawNextVehicle = (vehiclesResult.data as ProfileVehicle | null) ?? null;
      const nextVehicle = rawNextVehicle
        ? { ...rawNextVehicle, cover_image_url: await resolveVehicleCoverUrl(rawNextVehicle.cover_image_url) }
        : null;
      if (!readGate.isCurrent(request)) return;
      setFeaturedVehicle(previous => previous && nextVehicle && equalScalarRows(previous, nextVehicle) ? previous : nextVehicle);
      setPosts(previous => retainEqualSnapshot(previous, postsResult.error ? [] : (postsResult.data ?? []) as ProfilePost[], equalScalarRows));
      if (postsResult.error) setProfileError('Profile loaded, but moments are unavailable.');
    } catch {
      if (readGate.isCurrent(request)) setProfileError('Unable to load profile.');
    } finally {
      if (readGate.isCurrent(request)) {
        hasLoadedProfileRef.current = true;
        setIsProfileLoading(false);
        readGate.finish(request);
      }
    }
  }, [readGate]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void loadProfile();
      return () => {
        focusedRef.current = false;
        readGate.cancel();
      };
    }, [loadProfile, readGate]),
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
        t("Logout paused"),
        t("NOXA could not clear your current Group Drive location. Check your connection and try again."),
      );
      return;
    }

    const { error } = await supabase.auth.signOut({ scope: 'local' });
    setIsSigningOut(false);

    if (error) {
      Alert.alert(t("Logout failed"), t("We couldn't log you out. Please try again."));
      return;
    }

    resetToSignedOutHome();
  };

  const confirmSignOut = () => {
    if (isSigningOut) return;

    Alert.alert(t("Log out of NOXA?"), t("You will need to sign in again on this device."), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Log Out"), style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <NoxaScreen padded={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
        <TopBar />
        <Identity profile={profileData} isLoading={isProfileLoading} errorMessage={profileError} onRetry={loadProfile} />
        <GarageFeature vehicle={featuredVehicle} vehiclesCount={vehiclesCount} />
        <SocialContext profileId={profileData?.id ?? null} followersCount={followersCount} followingCount={followingCount} />
        <ProfilePosts posts={posts} isLoading={isProfileLoading} />
        <AccountActions isSigningOut={isSigningOut} onSignOut={confirmSignOut} />
      </ScrollView>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 0,
    paddingTop: spacing.lg,
    paddingBottom: 144,
    gap: spacing.xl,
  },
  disabled: { opacity: 0.45 },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  pageTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.h2,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  identity: { gap: spacing.md },
  identityTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatarRing: {
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  avatarImage: { width: 82, height: 82, borderRadius: radius.pill },
  identityNames: { flex: 1, minWidth: 0 },
  name: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.h2,
    fontWeight: '900',
    lineHeight: typography.lineHeight.h2,
  },
  username: { marginTop: 2, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  locationRow: { marginTop: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  locationFlag: { fontSize: 14, lineHeight: 16 },
  location: { flexShrink: 1, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  bio: { color: colors.text, fontSize: 13, fontWeight: '600', lineHeight: 20 },
  editButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  editButtonText: { color: colors.text, fontSize: 10, fontWeight: '900', letterSpacing: 0.75 },
  inlineErrorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inlineError: { flex: 1, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  retryButton: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.button, backgroundColor: colors.primarySubtle },
  retryText: { color: colors.textAccent, fontSize: 9, fontWeight: '900' },
  section: { gap: spacing.sm },
  sectionEyebrow: { color: colors.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  sectionLink: { color: colors.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  sectionCaption: { marginTop: 2, color: colors.textQuiet, fontSize: 9, fontWeight: '700' },
  vehicleCard: {
    height: 224,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  vehicleCardNoImage: {
    height: 166,
    shadowOpacity: 0,
    elevation: 0,
  },
  vehicleArtwork: { flex: 1, justifyContent: 'flex-end' },
  vehicleArtworkRadius: {},
  vehicleFallback: { backgroundColor: colors.surfaceSoft },
  vehicleFallbackVisual: {
    position: 'absolute',
    top: 48,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    opacity: 0.55,
  },
  vehicleFallbackLabel: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  vehicleShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(6,6,10,0.35)' },
  vehicleTopRow: { position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  vehicleTypeBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, minHeight: 30, borderRadius: radius.pill, backgroundColor: 'rgba(6,6,10,0.70)' },
  vehicleTypeText: { color: colors.textAccent, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  vehicleCount: { color: colors.text, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  vehicleCopy: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md },
  vehicleTitle: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: 32, fontWeight: '900', textTransform: 'uppercase' },
  vehicleModel: { marginTop: 2, color: colors.text, fontSize: typography.subtitle, fontWeight: '800' },
  vehicleMeta: { marginTop: spacing.xs, color: 'rgba(240,240,244,0.70)', fontSize: typography.caption, fontWeight: '700' },
  emptyGarage: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  emptyGarageIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.primarySubtle },
  emptyGarageCopy: { flex: 1 },
  emptyGarageTitle: { color: colors.text, fontSize: typography.body, fontWeight: '900' },
  emptyGarageText: { marginTop: 2, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  contextList: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  contextRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  contextIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceSoft },
  contextCopy: { flex: 1, minWidth: 0 },
  contextLabel: { color: colors.text, fontSize: typography.body, fontWeight: '800' },
  contextCaption: { marginTop: 2, color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  flexLabel: { flex: 1 },
  socialRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  socialMetric: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: spacing.xs },
  socialDivider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: colors.divider },
  socialValue: { color: colors.text, fontFamily: typography.fontFamily.display, fontSize: typography.subtitle, fontWeight: '900' },
  socialLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  postGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  postTile: { width: '31.6%', aspectRatio: 1, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: colors.surfaceSoft },
  postImage: { width: '100%', height: '100%' },
  momentEmpty: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  mutedText: { flex: 1, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
  logoutIcon: { backgroundColor: colors.primarySubtle },
  logoutText: { flex: 1, color: colors.textAccent, fontSize: typography.body, fontWeight: '800' },
});