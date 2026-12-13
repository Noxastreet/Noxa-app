import { VehicleLighting } from '@/src/features/garage/VehicleLighting';
import { useLanguage } from '@/src/i18n/language';
import { createLatestReadGate } from '@/src/lib/latestReadGate';
import { equalScalarRows, retainEqualSnapshot } from '@/src/features/mapbox/stableSnapshot';
import { ImageBackground, type ImageStyle } from 'expo-image';
import { remoteImageCachePolicy } from '@/src/components/ui/remoteImageCachePolicy';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  NoxaBadge,
  NoxaButton,
  NoxaDetailReveal,
  NoxaRootHeader,
  NoxaScreen,
  NoxaSurface,
} from '@/src/components/ui';
import { useResponsive } from '@/src/hooks/useResponsive';
import { getCurrentSessionUser, supabase } from '@/src/lib/supabase';
import { resolveVehicleCoverUrls } from '@/src/features/garage/vehicleImages';
import { animations, colors, radius, spacing, typography } from '@/src/theme';

const GARAGE_REORDER = LinearTransition.duration(animations.step).reduceMotion(ReduceMotion.System);

type GarageVehicle = {
  id: string;
  owner_id: string;
  vehicle_type: 'car' | 'motorcycle';
  brand: string;
  model: string | null;
  year: number | null;
  horsepower: number | null;
  color: string;
  transmission: string | null;
  drivetrain: string | null;
  tuning_stage: string | null;
  zero_to_hundred: number | null;
  description: string | null;
  cover_image_url: string | null;
  is_public: boolean;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
};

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
  is_public,
  is_primary,
  created_at,
  updated_at
`;

function vehicleMeta(vehicle: GarageVehicle, t: (key: string) => string) {
  const items = [
    vehicle.color?.trim() ? t(vehicle.color.trim()) : null,
    vehicle.horsepower === null ? null : `${vehicle.horsepower} HP`,
    vehicle.tuning_stage?.trim() ? t(vehicle.tuning_stage.trim()) : null,
    vehicle.zero_to_hundred === null ? null : `${vehicle.zero_to_hundred}s 0–100`,
  ].filter((value): value is string => Boolean(value));

  return items.slice(0, 3);
}

function VehicleFallbackIcon({ vehicleType }: { vehicleType: GarageVehicle['vehicle_type'] }) {
  if (vehicleType === 'motorcycle') {
    return <FontAwesome5 name="motorcycle" size={72} color={colors.primaryMuted} />;
  }

  return <Ionicons name="car-sport" size={86} color={colors.primaryMuted} />;
}

function VehicleArtwork({ vehicle }: { vehicle: GarageVehicle }) {
  const { t } = useLanguage();
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const content = (
    <>
      <VehicleLighting paint={vehicle.color} featured={vehicle.is_primary} />
      <View style={styles.vehicleBadges}>
        {vehicle.is_primary ? <NoxaBadge label={t("PRIMARY")} variant="primary" /> : null}
        <NoxaBadge label={vehicle.is_public ? t("PUBLIC") : t("PRIVATE")} variant="default" />
      </View>
      <View style={styles.heroContent}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.62} style={styles.brand}>{vehicle.brand}</Text>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.model}>
          {[vehicle.model, vehicle.year].filter(Boolean).join(' · ') || t("Vehicle")}
        </Text>
      </View>
    </>
  );

  if (vehicle.cover_image_url && vehicle.cover_image_url !== failedCoverUrl) {
    return (
      <ImageBackground
        onError={() => setFailedCoverUrl(vehicle.cover_image_url)}
        source={{ uri: vehicle.cover_image_url }}
        cachePolicy={remoteImageCachePolicy(vehicle.cover_image_url)}
        recyclingKey={vehicle.cover_image_url}
        allowDownscaling
        contentFit="cover"
        style={[styles.heroImage, vehicle.is_primary && styles.primaryImage]}
        imageStyle={styles.heroImageRadius as ImageStyle}>
        {content}
      </ImageBackground>
    );
  }

  return (
    <View style={[styles.heroImage, vehicle.is_primary && styles.primaryImage, styles.vehiclePlaceholder]}>
      <VehicleFallbackIcon vehicleType={vehicle.vehicle_type} />
      {content}
    </View>
  );
}

function VehicleCard({
  vehicle,
  busy,
  primaryPending,
  onMakePrimary,
}: {
  vehicle: GarageVehicle;
  busy: boolean;
  primaryPending: boolean;
  onMakePrimary: (vehicle: GarageVehicle) => void;
}) {
  const { t } = useLanguage();
  const meta = vehicleMeta(vehicle, t);
  const modelName = [vehicle.brand, vehicle.model].filter(Boolean).join(' ');


  return (
    <NoxaDetailReveal>
      <NoxaSurface
        level="content"
        maskChildren
        outsideFill={colors.background}
        style={styles.vehicleCard}>
        <NoxaMotionPressable
          accessibilityLabel={`${t("Open vehicle")} · ${modelName}`}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/vehicle-details', params: { id: vehicle.id } })}
          feedback="subtle">
          <VehicleArtwork vehicle={vehicle} />
          <View style={styles.identityFooter}>
            <View style={styles.identityCopy}>
              <Text style={styles.vehicleType}>{vehicle.vehicle_type === 'motorcycle' ? t("MOTORCYCLE") : t("CAR")}</Text>
              <Text numberOfLines={1} style={styles.metaText}>
                {meta.length > 0 ? meta.join('  ·  ') : t("Add build details anytime")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textQuiet} />
          </View>
        </NoxaMotionPressable>
        {!vehicle.is_primary ? (
          <NoxaButton
            accessibilityLabel={`${t("Make primary")} · ${modelName}`}
            leadingIcon={<Ionicons name="star-outline" size={16} color={colors.text} />}
            loading={busy}
            disabled={primaryPending && !busy}
            onPress={() => onMakePrimary(vehicle)}
            size="sm"
            style={styles.primaryAction}
            title={t("Make primary")}
            variant="secondary"
          />
        ) : (
          <View style={styles.primaryLockedRow}>
            <Ionicons name="star" size={15} color={colors.primaryHover} />
            <Text style={styles.primaryLockedText}>{t("PRIMARY VEHICLE")}</Text>
          </View>
        )}
      </NoxaSurface>
    </NoxaDetailReveal>
  );
}

function GarageState({ error, isLoading, onRetry }: { error: boolean; isLoading: boolean; onRetry: () => void }) {
  const { t } = useLanguage();
  if (isLoading) {
    return (
      <NoxaSurface style={styles.collectionState}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.stateText}>{t("Loading your garage…")}</Text>
      </NoxaSurface>
    );
  }

  if (error) {
    return (
      <NoxaSurface style={styles.collectionState}>
        <View style={styles.stateIcon}><Ionicons name="cloud-offline-outline" size={28} color={colors.primary} /></View>
        <Text style={styles.stateTitle}>{t("Garage unavailable")}</Text>
        <Text style={styles.stateText}>{t("Your vehicles could not be loaded.")}</Text>
        <NoxaButton onPress={onRetry} size="md" title={t("TRY AGAIN")} />
      </NoxaSurface>
    );
  }

  return (
    <NoxaSurface style={styles.collectionState}>
      <View style={styles.stateIcon}><Ionicons name="car-sport-outline" size={30} color={colors.primary} /></View>
      <Text style={styles.stateTitle}>{t("Your garage is empty")}</Text>
      <Text style={styles.stateText}>{t("Add a car or motorcycle and start building your NOXA identity.")}</Text>
      <NoxaButton onPress={() => router.push('/vehicle-picker')} size="md" title={t("ADD FIRST VEHICLE")} />
    </NoxaSurface>
  );
}

export default function GarageScreen() {
  const { t } = useLanguage();
  const { gutter } = useResponsive();
  const [vehicles, setVehicles] = useState<GarageVehicle[]>([]);
  const [isLoadingVehicles, setIsLoadingVehicles] = useState(true);
  const [hasVehicleError, setHasVehicleError] = useState(false);
  const [primaryBusyId, setPrimaryBusyId] = useState<string | null>(null);
  const primaryPendingRef = useRef(false);
  const hasLoadedVehiclesRef = useRef(false);
  const focusedRef = useRef(false);
  const loadedUserIdRef = useRef<string | null>(null);
  const [readGate] = useState(createLatestReadGate);

  const loadVehicles = useCallback(async () => {
    if (!focusedRef.current) return;
    const request = readGate.start();
    try {
      setIsLoadingVehicles(!hasLoadedVehiclesRef.current);
      setHasVehicleError(false);

      const user = await getCurrentSessionUser();
      if (!readGate.isCurrent(request)) return;
      if (loadedUserIdRef.current !== (user?.id ?? null)) {
        loadedUserIdRef.current = user?.id ?? null;
        hasLoadedVehiclesRef.current = false;
        setVehicles([]);
        setIsLoadingVehicles(true);
      }

      if (!user) {
        setVehicles([]);
        setHasVehicleError(true);
        hasLoadedVehiclesRef.current = true;
        setIsLoadingVehicles(false);
        return;
      }

      const { data, error } = await supabase
        .from('vehicles')
        .select(vehicleSelect)
        .eq('owner_id', user.id)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: false })
        .abortSignal(request.signal);

      if (!readGate.isCurrent(request)) return;

      if (error) {
        setHasVehicleError(true);
      } else {
        const resolvedVehicles = await resolveVehicleCoverUrls((data ?? []) as GarageVehicle[]);
        if (!readGate.isCurrent(request)) return;
        setVehicles(previous => retainEqualSnapshot(previous, resolvedVehicles, equalScalarRows));
      }

    } catch {
      if (readGate.isCurrent(request)) setHasVehicleError(true);
    } finally {
      if (readGate.isCurrent(request)) {
        hasLoadedVehiclesRef.current = true;
        setIsLoadingVehicles(false);
        readGate.finish(request);
      }
    }
  }, [readGate]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void loadVehicles();
      return () => {
        focusedRef.current = false;
        readGate.cancel();
      };
    }, [loadVehicles, readGate]),
  );

  const makePrimary = useCallback(async (vehicle: GarageVehicle) => {
    if (primaryPendingRef.current || vehicle.is_primary || !focusedRef.current) return;
    primaryPendingRef.current = true;
    setPrimaryBusyId(vehicle.id);
    setHasVehicleError(false);
    try {
      const { data, error } = await supabase.rpc('noxa_set_primary_vehicle', {
        target_vehicle_id: vehicle.id,
      });
      if (error || data !== true) throw new Error('Primary vehicle update failed.');
      await loadVehicles();
    } catch {
      if (focusedRef.current) setHasVehicleError(true);
    } finally {
      primaryPendingRef.current = false;
      setPrimaryBusyId(null);
    }
  }, [loadVehicles]);

  return (
    <NoxaScreen padded={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
        <NoxaRootHeader
          actions={
            <NoxaButton
              accessibilityLabel={t("Add Vehicle")}
              leadingIcon={<Ionicons name="add" size={16} color={colors.text} />}
              onPress={() => router.push('/vehicle-picker')}
              size="sm"
              title={t("ADD")}
              variant="secondary"
            />
          }
          subtitle={
            isLoadingVehicles
              ? t("Loading vehicles…")
              : t("{count} vehicles", { count: String(vehicles.length) })
          }
          title={t("GARAGE")}
        />

        {isLoadingVehicles || vehicles.length === 0 ? (
          <NoxaDetailReveal key={isLoadingVehicles ? "loading" : hasVehicleError ? "error" : "empty"}>
            <GarageState error={hasVehicleError} isLoading={isLoadingVehicles} onRetry={loadVehicles} />
          </NoxaDetailReveal>
        ) : (
          <View style={styles.vehicleList}>
            {hasVehicleError ? <NoxaButton variant="secondary" size="sm" title={t("Retry")} onPress={loadVehicles} /> : null}
            {vehicles.map((vehicle) => (
              <Animated.View key={vehicle.id} layout={GARAGE_REORDER}>
                <VehicleCard
                  vehicle={vehicle}
                  busy={primaryBusyId === vehicle.id}
                  primaryPending={primaryBusyId !== null}
                  onMakePrimary={makePrimary}
                />
              </Animated.View>
            ))}
          </View>
        )}

        <NoxaButton
          fullWidth
          leadingIcon={<Ionicons name="time-outline" size={18} color={colors.text} />}
          onPress={() => router.push({ pathname: '/group-drives', params: { view: 'history' } })}
          title={t("Group drive history")}
          variant="secondary"
        />

        {!isLoadingVehicles && !hasVehicleError && vehicles.length > 0 ? (
          <NoxaButton
            accessibilityLabel={t("Add another vehicle")}
            fullWidth
            leadingIcon={<Ionicons name="add" size={16} color={colors.textMuted} />}
            onPress={() => router.push('/vehicle-picker')}
            size="md"
            title={t("Add another vehicle")}
            variant="secondary"
          />
        ) : null}
      </ScrollView>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 0,
    paddingTop: spacing.xl,
    paddingBottom: 144,
    gap: spacing.lg,
  },
  topBar: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headingBlock: { flex: 1 },
  pageTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.hero,
    fontWeight: '900',
    letterSpacing: 0.6,
    lineHeight: typography.lineHeight.hero,
  },
  pageSubtitle: {
    marginTop: -spacing.xs,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '700',
  },
  addButton: {
    minHeight: 38,
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  addText: { color: colors.text, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  disabled: { opacity: 0.52 },
  vehicleList: { gap: spacing.md },
  vehicleCard: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  heroImage: { height: 228, justifyContent: 'flex-end', backgroundColor: colors.surfaceSoft },
  heroImageRadius: {},
  vehiclePlaceholder: { alignItems: 'center', justifyContent: 'center' },
  primaryImage: { height: 308 },
  vehicleBadges: { position: 'absolute', flexWrap: 'wrap', right: spacing.sm, top: spacing.sm, left: spacing.sm, flexDirection: 'row', gap: spacing.xs },
  heroContent: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md },
  brand: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: 0.5,
    lineHeight: 38,
    textTransform: 'uppercase',
  },
  model: {
    marginTop: spacing.xxs,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.subtitle,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  identityFooter: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  identityCopy: { flex: 1, minWidth: 0 },
  vehicleType: {
    color: colors.textQuiet,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  metaText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '700',
  },
  primaryAction: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surfaceSoft,
  },
  primaryActionText: { color: colors.textAccent, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  primaryLockedRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  primaryLockedText: { color: colors.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  collectionState: {
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: 'transparent',
  },
  stateIcon: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySubtle,
  },
  stateTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: '900',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  stateText: { maxWidth: 260, color: colors.textMuted, fontSize: typography.caption, fontWeight: '700', lineHeight: 18, textAlign: 'center' },
  retryButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  retryText: { color: colors.text, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  addSlot: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  addSlotText: { color: colors.textMuted, fontSize: typography.caption, fontWeight: '700' },
});