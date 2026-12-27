import * as Haptics from 'expo-haptics';
import { vehicleSpecifications } from '@/src/features/garage/specifications';
import { VehicleStudio } from '@/src/features/garage/VehicleStudio';
import { VehicleLighting, type VehicleLight } from '@/src/features/garage/VehicleLighting';
import { useLanguage } from '@/src/i18n/language';
import { createLatestReadGate } from '@/src/lib/latestReadGate';
import { equalScalarRows, retainEqualSnapshot } from '@/src/features/mapbox/stableSnapshot';
import { ImageBackground } from 'expo-image';
import { remoteImageCachePolicy } from '@/src/components/ui/remoteImageCachePolicy';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Animated, { LinearTransition, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import {
  ActivityIndicator,
  PanResponder,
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
  NoxaSegmentedControl,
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

function VehicleFallbackIcon({ vehicleType }: { vehicleType: GarageVehicle['vehicle_type'] }) {
  if (vehicleType === 'motorcycle') {
    return <FontAwesome5 name="motorcycle" size={72} color={colors.textQuiet} />;
  }

  return <Ionicons name="car-sport" size={86} color={colors.textQuiet} />;
}

function VehicleArtwork({ vehicle, mode, height = 308 }: {
  vehicle: GarageVehicle;
  mode: VehicleLight;
  height: number;
}) {
  const { t } = useLanguage();
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const title = [vehicle.model, vehicle.year].filter(Boolean).join(' · ');
  const hasCover = Boolean(vehicle.cover_image_url && vehicle.cover_image_url !== failedCoverUrl);
  const longBrand = vehicle.brand.length > 10;
  const content = (
    <>
      <VehicleLighting paint={vehicle.color} featured mode={mode} />
      <View style={styles.vehicleBadges}>
        {vehicle.is_primary ? <NoxaBadge label={t("PRIMARY")} /> : null}
        <NoxaBadge label={vehicle.is_public ? t("PUBLIC") : t("PRIVATE")} variant="default" />
      </View>
      {!hasCover ? (
        <View pointerEvents="none" style={styles.vehiclePlaceholder}>
          <VehicleFallbackIcon vehicleType={vehicle.vehicle_type} />
        </View>
      ) : null}
      <View style={[styles.heroContent, hasCover && styles.photoCaption]}>
        <View style={styles.identityCopy}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55} style={[styles.brand, longBrand && styles.longBrand]}>{vehicle.brand}</Text>
          <Text numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.model}>
            {title || t(vehicle.vehicle_type === 'motorcycle' ? 'Motorcycle' : 'Car')}
          </Text>
        </View>
        <Ionicons name="arrow-forward" size={22} color={colors.text} />
      </View>
    </>
  );
  const frame = [styles.heroImage, { minHeight: height }];
  if (hasCover && vehicle.cover_image_url) {
    return (
      <ImageBackground
        onError={() => setFailedCoverUrl(vehicle.cover_image_url)}
        source={{ uri: vehicle.cover_image_url }}
        cachePolicy={remoteImageCachePolicy(vehicle.cover_image_url)}
        recyclingKey={vehicle.cover_image_url}
        allowDownscaling
        contentFit="cover"
        style={frame}>
        {content}
      </ImageBackground>
    );
  }
  return <View style={frame}>{content}</View>;
}

function VehicleSpecifications({ vehicle }: { vehicle: GarageVehicle }) {
  const { t, locale } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? vehicleSpecifications(vehicle, t, locale) : [];
  return (
    <View>
      <NoxaMotionPressable
        accessibilityRole="button"
        accessibilityLabel={t("Specifications")}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(value => !value)}
        style={styles.disclosure}>
        <Ionicons name="options-outline" size={18} color={colors.textQuiet} />
        <Text style={styles.disclosureLabel}>{t("Specifications")}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
      </NoxaMotionPressable>
      {expanded ? (
        <NoxaDetailReveal style={styles.specs}>
          {rows.length ? rows.map(row => (
            <View key={row.label} style={styles.specRow}>
              <Text style={styles.specLabel}>{t(row.label)}</Text>
              <Text selectable style={styles.specValue}>{row.value}</Text>
            </View>
          )) : <Text style={styles.stateText}>{t("No specifications added yet")}</Text>}
          <NoxaButton
            title={t("Edit vehicle")}
            leadingIcon={<Ionicons name="create-outline" size={17} color={colors.text} />}
            onPress={() => router.push({ pathname: '/vehicle-editor', params: { id: vehicle.id } })}
            variant="secondary"
            size="sm"
          />
        </NoxaDetailReveal>
      ) : null}
    </View>
  );
}

function GarageShowroom({ vehicles, busyId, onMakePrimary }: {
  vehicles: GarageVehicle[];
  busyId: string | null;
  onMakePrimary: (vehicle: GarageVehicle) => void;
}) {
  const { t } = useLanguage();
  const { height, width, fontScale, isTablet } = useResponsive();
  const reduced = useReducedMotion();
  const rail = useRef<ScrollView>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [light, setLight] = useState<VehicleLight>('studio');
  const index = Math.max(0, vehicles.findIndex(item => item.id === selectedId));
  const current = vehicles[index];
  const itemWidth = Math.round(Math.min(214, Math.max(164, width * 0.42, fontScale * 104)));
  const heroHeight = Math.round(Math.min(isTablet ? 440 : 388, Math.max(250, height * 0.41)));
  const lightOptions = [
    { label: t("Natural"), value: 'natural' },
    { label: t("Studio"), value: 'studio' },
    { label: t("Night"), value: 'night' },
  ] as const;
  const choose = useCallback((next: number) => {
    const target = vehicles[next];
    if (!target || target.id === current?.id) return;
    setSelectedId(target.id);
    void Haptics.selectionAsync().catch(() => undefined);
  }, [vehicles, current?.id]);

  useEffect(() => {
    if (selectedId && current?.id !== selectedId) setSelectedId(null);
    rail.current?.scrollTo({ x: Math.max(0, index * (itemWidth + spacing.xs) - spacing.md), animated: !reduced });
  }, [current?.id, index, itemWidth, reduced, selectedId]);

  // Claim only deliberate horizontal drags, leaving vertical reading and taps alone.
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      vehicles.length > 1 && gesture.numberActiveTouches === 1
      && Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.6,
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) >= 44 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
        choose(index + (gesture.dx < 0 ? 1 : -1));
      }
    },
  }), [choose, index, vehicles.length]);

  if (!current) return null;
  const name = [current.brand, current.model, current.year].filter(Boolean).join(' ');
  return (
    <View style={styles.showroom}>
      <NoxaSurface level="content" maskChildren outsideFill={colors.background} style={styles.vehicleCard}>
        <View {...swipe.panHandlers}>
          <NoxaDetailReveal key={current.id}>
            <NoxaMotionPressable
              accessibilityRole="button"
              accessibilityLabel={[t("Open vehicle"), name, current.is_primary && t("PRIMARY"),
                current.is_public ? t("PUBLIC") : t("PRIVATE")].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/vehicle-details', params: { id: current.id } })}
              feedback="opacity">
              <VehicleArtwork vehicle={current} mode={light} height={heroHeight} />
            </NoxaMotionPressable>
          </NoxaDetailReveal>
        </View>
        {vehicles.length > 1 ? (
          <ScrollView
            ref={rail}
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityLabel={t("Choose a vehicle")}
            contentContainerStyle={styles.rail}>
            {vehicles.map((vehicle, position) => {
              const selected = current.id === vehicle.id;
              const subtitle = [vehicle.model, vehicle.year].filter(Boolean).join(' · ');
              return (
                <Animated.View key={vehicle.id} layout={GARAGE_REORDER}>
                  <NoxaMotionPressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={[vehicle.brand, subtitle, vehicle.is_primary && t("PRIMARY")].filter(Boolean).join(' · ')}
                    onPress={() => choose(position)}
                    style={[styles.choice, { width: itemWidth }, selected && styles.selectedChoice]}>
                    <View style={styles.choiceTitle}>
                      <Ionicons name={vehicle.is_primary ? 'star' : selected ? 'checkmark-circle' : 'ellipse-outline'} size={13}
                        color={vehicle.is_primary ? colors.textAccent : colors.textQuiet} />
                      <Text numberOfLines={1} style={[styles.choiceBrand, selected && styles.activeText]}>{vehicle.brand}</Text>
                    </View>
                    <Text numberOfLines={1} style={styles.choiceModel}>
                      {subtitle || t(vehicle.vehicle_type === 'motorcycle' ? 'Motorcycle' : 'Car')}
                    </Text>
                  </NoxaMotionPressable>
                </Animated.View>
              );
            })}
          </ScrollView>
        ) : null}
        <View style={styles.lighting}>
          <Text style={styles.eyebrow}>{t("Lighting")}</Text>
          <NoxaSegmentedControl<VehicleLight>
            accessibilityLabel={t("Lighting")}
            options={lightOptions}
            value={light}
            onChange={setLight}
          />
          {current.cover_image_url ? (
            <VehicleStudio vehicles={vehicles} id={current.id} name={name} light={light} setLight={setLight}
              onSelect={id => choose(vehicles.findIndex(v => v.id === id))} />
          ) : null}
        </View>
        <VehicleSpecifications key={current.id} vehicle={current} />
      </NoxaSurface>
      {!current.is_primary ? (
        <NoxaButton
          accessibilityLabel={t("Make primary") + ' · ' + name}
          leadingIcon={<Ionicons name="star-outline" size={16} color={colors.text} />}
          loading={busyId === current.id}
          disabled={busyId !== null && busyId !== current.id}
          onPress={() => onMakePrimary(current)}
          title={t("Make primary")}
          variant="secondary"
        />
      ) : null}
    </View>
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
          addAction={{
            accessibilityLabel: t("Add Vehicle"),
            title: t("ADD"),
            onPress: () => router.push('/vehicle-picker'),
          }}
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
          <View style={styles.showroom}>
            {hasVehicleError ? <NoxaButton variant="secondary" size="sm" title={t("Retry")} onPress={loadVehicles} /> : null}
            <GarageShowroom
              key={vehicles[0].owner_id}
              vehicles={vehicles}
              busyId={primaryBusyId}
              onMakePrimary={makePrimary}
            />
          </View>
        )}

        <NoxaButton
          fullWidth
          leadingIcon={<Ionicons name="time-outline" size={18} color={colors.text} />}
          onPress={() => router.push({ pathname: '/group-drives', params: { view: 'history' } })}
          title={t("Group drive history")}
          variant="secondary"
        />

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
  showroom: { gap: spacing.sm },
  vehicleCard: { overflow: 'hidden', backgroundColor: 'transparent' },
  heroImage: { justifyContent: 'space-between', backgroundColor: colors.surfaceSoft },
  vehiclePlaceholder: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: spacing.sm },
  vehicleBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, padding: spacing.md },
  heroContent: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingBottom: spacing.md,
  },
  photoCaption: { paddingTop: spacing.xxxl },
  identityCopy: { flex: 1, minWidth: 0 },
  brand: {
    ...typography.v2.hero, fontFamily: typography.fontFamily.display, color: colors.text,
    fontWeight: '900', textTransform: 'uppercase',
    textShadowColor: colors.black, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 },
  },
  longBrand: { ...typography.v2.section, fontFamily: typography.fontFamily.body, letterSpacing: typography.letterSpacing.tight },
  model: {
    ...typography.v2.row, marginTop: spacing.xxs, fontWeight: '600', color: colors.text,
    textShadowColor: colors.black, textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 },
  },
  rail: { gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  choice: {
    minHeight: 60, justifyContent: 'center', gap: spacing.xxs,
    paddingVertical: spacing.xs, paddingHorizontal: spacing.sm,
    borderBottomWidth: 2, borderBottomColor: colors.borderStrong,
  },
  selectedChoice: { borderBottomColor: colors.routeActive, backgroundColor: colors.surfaceRaised, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  choiceTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  choiceBrand: { flex: 1, color: colors.textQuiet, fontSize: typography.body, fontWeight: '700' },
  activeText: { color: colors.text, fontWeight: '900' },
  choiceModel: { color: colors.textQuiet, fontSize: typography.caption },
  lighting: { padding: spacing.md, gap: spacing.xs },
  eyebrow: { ...typography.v2.label, color: colors.textQuiet, fontWeight: '700' },
  disclosure: {
    minHeight: 56, flexDirection: 'row', gap: spacing.sm, alignItems: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong,
  },
  disclosureLabel: { flex: 1, ...typography.v2.row, fontWeight: '600', color: colors.text },
  specs: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.xs },
  specRow: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, gap: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderStrong,
  },
  specLabel: { flex: 1, color: colors.textQuiet, fontSize: typography.body },
  specValue: { flex: 1, color: colors.text, fontSize: typography.body, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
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
});
