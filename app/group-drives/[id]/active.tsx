import { rememberPlan } from '@/src/features/social/storyShape';
import { observeDriveMotion } from '@/src/features/social/driveMetrics';
import { useIsFocused } from '@react-navigation/native';
import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  GroupDriveParticipantStack,
  acceptGroupDriveLocationDisclosure,
  buildParticipantStackPresentation,
  deriveGroupDriveParticipantProgress,
  emptyGroupDriveProgressState,
  emptyParticipantStackOrderState,
  getGroupDriveLocationSession,
  getPendingGroupDriveServerAction,
  groupDriveLocations,
  loadActiveDriveRealtimeSnapshot,
  loadGroupDriveDetails,
  prepareDriveRoute,
  reduceParticipantStackOrder,
  requestRequiredGroupDriveLocationPermissions,
  startGroupDriveLocationSession,
  stopGroupDriveLocationSession,
  subscribeToActiveDriveRealtime,
  type ActiveDriveRealtimeConnection,
  type ActiveDriveRealtimeSnapshot,
  type GroupDriveDetails,
  type GroupDriveProgressState,
  type ParticipantStackOrderState,
} from '@/src/features/group-drive';
import {
  readLocalNavigationLocation,
  watchLocalNavigationLocation,
  type LocalNavigationLocation,
} from '@/src/features/group-drive/runtime/localNavigationLocation';
import {
  buildGroupDriveLiveActivityState,
  endGroupDriveLiveActivity,
  syncGroupDriveLiveActivity,
} from '@/src/features/group-drive/liveActivity';
import { MapboxLiveMapCompat } from '@/src/features/mapbox/MapboxLiveMapCompat';
import type { LiveMapHandle, MapRegion, MapboxDriver, MapboxRoute } from '@/src/features/mapbox/types';
import { geometry, colors, radius, spacing, typography } from '@/src/theme';

function routeForMap(details: GroupDriveDetails | null): MapboxRoute | null {
  const coordinates = details?.routeGeometry?.coordinates;
  if (!coordinates?.length) return null;
  return {
    coordinates: coordinates.map(([longitude, latitude]) => ({ latitude, longitude })),
  };
}

function initialRegion(
  details: GroupDriveDetails | null,
  snapshot: ActiveDriveRealtimeSnapshot | null,
): MapRegion {
  const ownOpaqueId = details && snapshot
    ? snapshot.locations.opaqueIdByUserId[details.currentUserId]
    : null;
  const ownLocation = ownOpaqueId ? snapshot?.locations.byOpaqueId[ownOpaqueId] : null;
  const start = details?.stops.find((stop) => stop.kind === 'start');
  const firstRoute = details?.routeGeometry?.coordinates[0];
  const latitude = ownLocation?.latitude ?? start?.latitude ?? firstRoute?.[1] ?? 37.9838;
  const longitude = ownLocation?.longitude ?? start?.longitude ?? firstRoute?.[0] ?? 23.7275;
  return {
    latitude,
    longitude,
    latitudeDelta: 0.03,
    longitudeDelta: 0.03,
  };
}

function connectionLabel(connection: ActiveDriveRealtimeConnection) {
  if (connection === 'subscribed') return 'LIVE';
  if (connection === 'reconnecting') return 'RECONNECTING';
  if (connection === 'closed') return 'OFFLINE';
  return 'CONNECTING';
}

export default function ActiveDriveScreen() {
  const { t } = useLanguage();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ id?: string }>();
  const driveSessionId = typeof params.id === 'string' ? params.id : '';
  const insets = useSafeAreaInsets();
  const mapRef = useRef<LiveMapHandle | null>(null);
  const progressRef = useRef<GroupDriveProgressState>(emptyGroupDriveProgressState(driveSessionId));
  const orderRef = useRef<ParticipantStackOrderState>(emptyParticipantStackOrderState());
  const detailsRef = useRef<GroupDriveDetails | null>(null);
  const locationPromptedRef = useRef(false);

  const [details, setDetails] = useState<GroupDriveDetails | null>(null);
  const [snapshot, setSnapshot] = useState<ActiveDriveRealtimeSnapshot | null>(null);
  const [progress, setProgress] = useState<GroupDriveProgressState>(
    emptyGroupDriveProgressState(driveSessionId),
  );
  const [order, setOrder] = useState<ParticipantStackOrderState>(emptyParticipantStackOrderState());
  const [connection, setConnection] = useState<ActiveDriveRealtimeConnection>('connecting');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [followUser, setFollowUser] = useState(true);
  const [localNavigationLocation, setLocalNavigationLocation] = useState<LocalNavigationLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const mapRoute = useMemo(() => routeForMap(details), [details]);

  const applySnapshot = useCallback((nextSnapshot: ActiveDriveRealtimeSnapshot) => {
    const currentDetails = detailsRef.current;
    if (!currentDetails) {
      setSnapshot(nextSnapshot);
      return;
    }
    const nextProgress = deriveGroupDriveParticipantProgress(
      driveSessionId,
      prepareDriveRoute(currentDetails.routeGeometry, currentDetails.routeDistanceMeters),
      nextSnapshot.participants
        .filter((participant) => participant.status === 'active')
        .map((participant) => participant.userId),
      groupDriveLocations(nextSnapshot.locations),
      progressRef.current,
      new Date(),
    );
    const nextOrder = reduceParticipantStackOrder(
      orderRef.current,
      Object.values(nextProgress.byUserId),
    );
    progressRef.current = nextProgress;
    orderRef.current = nextOrder;
    setProgress(nextProgress);
    setOrder(nextOrder);
    setSnapshot(nextSnapshot);
  }, [driveSessionId]);

  const offerLocationSharing = useCallback(() => {
    if (!driveSessionId || locationPromptedRef.current) return;
    const session = getGroupDriveLocationSession();
    if (session?.driveSessionId === driveSessionId) return;

    locationPromptedRef.current = true;
    Alert.alert(
      'Share live location?',
      'Only participants in this active Group Drive can see your precise location. Sharing stops when the drive ends. You can stay in the drive without sharing.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Share location',
          onPress: () => {
            void (async () => {
              try {
                const consent = acceptGroupDriveLocationDisclosure(driveSessionId);
                await requestRequiredGroupDriveLocationPermissions();
                await startGroupDriveLocationSession(consent);
                setError(null);
              } catch (shareError) {
                setError(shareError instanceof Error
                  ? shareError.message
                  : 'Location sharing could not be started.');
              }
            })();
          },
        },
      ],
    );
  }, [driveSessionId]);

  useEffect(() => {
    let disposed = false;
    let stopWatching: (() => void) | null = null;

    void (async () => {
      try {
        const current = await readLocalNavigationLocation(false);
        if (!disposed && current) setLocalNavigationLocation(current);
        stopWatching = await watchLocalNavigationLocation((location) => {
          if (!disposed) setLocalNavigationLocation(location);
        });
        if (disposed) stopWatching();
      } catch {
        // Local navigation is optional and separate from Group Drive publication.
        // Permission can be requested later only when the user taps Recenter.
      }
    })();

    return () => {
      disposed = true;
      stopWatching?.();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let teardown: (() => Promise<void>) | null = null;

    if (!driveSessionId) {
      setError('This Active Drive link is invalid.');
      setLoading(false);
      return () => undefined;
    }

    void Promise.all([
      loadGroupDriveDetails(driveSessionId),
      loadActiveDriveRealtimeSnapshot(driveSessionId),
    ]).then(([nextDetails, nextSnapshot]) => {
      if (disposed) return;
      if (nextDetails.status === 'active' && nextDetails.routeGeometry) {
        rememberPlan(nextDetails.currentUserId, driveSessionId, nextDetails.routeVersion,
          nextDetails.routeGeometry, nextDetails.routeDistanceMeters, nextDetails.routeDurationSeconds);
      }
      detailsRef.current = nextDetails;
      setDetails(nextDetails);
      applySnapshot(nextSnapshot);
      setLoading(false);
      setError(null);
      offerLocationSharing();

      void subscribeToActiveDriveRealtime(driveSessionId, {
        onSnapshot: (liveSnapshot) => {
          if (!disposed) applySnapshot(liveSnapshot);
        },
        onConnectionChange: (state) => {
          if (!disposed) setConnection(state);
        },
        onAccessRevoked: () => {
          if (disposed) return;
          setConnection('closed');
          setError('Your access to this Active Drive ended.');
          void endGroupDriveLiveActivity(driveSessionId);
          void stopGroupDriveLocationSession().finally(() => {
            if (!disposed) router.replace('/group-drives');
          });
        },
        onError: (syncError) => {
          if (!disposed) setError(syncError.message);
        },
      }).then((nextTeardown) => {
        if (disposed) void nextTeardown();
        else teardown = nextTeardown;
      });
    }).catch((loadError) => {
      if (disposed) return;
      setLoading(false);
      setError(loadError instanceof Error ? loadError.message : 'Active Drive could not be opened.');
      void endGroupDriveLiveActivity(driveSessionId);
    });

    return () => {
      disposed = true;
      if (teardown) void teardown();
    };
  }, [applySnapshot, driveSessionId, offerLocationSharing]);

  const identities = useMemo(
    () => (details?.participants ?? [])
      .filter((participant) => participant.status === 'active')
      .map((participant) => ({
        userId: participant.userId,
        displayName: participant.profile?.displayName ?? 'NOXA driver',
        avatarUrl: participant.profile?.avatarUrl ?? null,
      })),
    [details?.participants],
  );

  const presentation = useMemo(
    () => buildParticipantStackPresentation(
      identities,
      progress.byUserId,
      order.order,
      details?.currentUserId ?? '',
    ),
    [details?.currentUserId, identities, order.order, progress.byUserId],
  );

  const ownProgress = details
    ? progress.byUserId[details.currentUserId] ?? null
    : null;
  const activeParticipantCount = snapshot?.participants.filter(
    (participant) => participant.status === 'active',
  ).length;
  const liveActivityState = useMemo(
    () => details
      ? buildGroupDriveLiveActivityState(details, ownProgress, activeParticipantCount)
      : null,
    [activeParticipantCount, details, ownProgress],
  );

  useEffect(() => {
    if (!details || !liveActivityState || details.status !== 'active') return;
    const pending = getPendingGroupDriveServerAction(details.currentUserId, driveSessionId);
    if (pending) {
      void endGroupDriveLiveActivity(driveSessionId);
      return;
    }

    let disposed = false;
    const retryDelays = [1_500, 5_000];
    const retryTimers: ReturnType<typeof setTimeout>[] = [];

    const syncLiveActivity = async (retryIndex = 0) => {
      const synced = await syncGroupDriveLiveActivity(liveActivityState);
      if (!synced && !disposed && retryIndex < retryDelays.length) {
        retryTimers.push(setTimeout(() => {
          void syncLiveActivity(retryIndex + 1);
        }, retryDelays[retryIndex]));
      }
    };

    void syncLiveActivity();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !disposed) void syncLiveActivity();
    });

    return () => {
      disposed = true;
      appStateSubscription.remove();
      retryTimers.forEach(clearTimeout);
    };
  }, [details, driveSessionId, liveActivityState]);

  const locations = useMemo(
    () => snapshot ? groupDriveLocations(snapshot.locations) : [],
    [snapshot],
  );
  const locationByUserId = useMemo(
    () => new Map(locations.map((location) => [location.userId, location])),
    [locations],
  );
  const profileByUserId = useMemo(
    () => new Map((details?.participants ?? []).map((participant) => [participant.userId, participant.profile])),
    [details?.participants],
  );
  const ownPublishedLocation = details ? locationByUserId.get(details.currentUserId) ?? null : null;
  const cameraLocation = localNavigationLocation ?? ownPublishedLocation;

  const activeDrivers = useMemo<MapboxDriver[]>(
    () => locations
      .filter((location) => location.userId !== details?.currentUserId)
      .map((location) => {
        const profile = profileByUserId.get(location.userId);
        return {
          user_id: location.userId,
          latitude: location.latitude,
          longitude: location.longitude,
          label: profile?.displayName ?? 'Group Drive participant',
          avatar_url: profile?.avatarUrl ?? null,
          is_relevant: selectedUserId === location.userId,
          is_dimmed: progress.byUserId[location.userId]?.status === 'stale',
        };
      }),
    [details?.currentUserId, locations, profileByUserId, progress.byUserId, selectedUserId],
  );

  const focusParticipant = useCallback((userId: string) => {
    const location = locationByUserId.get(userId);
    if (!location) {
      Alert.alert(t('Location unavailable'), t('This participant does not have a current location to focus.'));
      return;
    }
    setSelectedUserId(userId);
    setFollowUser(false);
    mapRef.current?.animateToRegion({
      latitude: location.latitude,
      longitude: location.longitude,
      latitudeDelta: 0.012,
      longitudeDelta: 0.012,
    }, 450);
  }, [locationByUserId, t]);

  const recenter = useCallback(async () => {
    let location = cameraLocation;
    if (!location) {
      try {
        location = await readLocalNavigationLocation(true);
        if (location) setLocalNavigationLocation(location);
      } catch {
        location = null;
      }
    }
    if (!location) {
      Alert.alert(
        t('Location unavailable'),
        t('Allow location while using NOXA to recenter the map. This does not share your position with the Group Drive.'),
      );
      return;
    }
    setSelectedUserId(null);
    setFollowUser(true);
    mapRef.current?.animateToRegion({
      latitude: location.latitude,
      longitude: location.longitude,
      latitudeDelta: 0.012,
      longitudeDelta: 0.012,
    }, 350);
  }, [cameraLocation, t]);

  if (loading) {
    return (
      <View style={styles.stateView}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.stateText}>{t("Opening Active Drive…")}</Text>
      </View>
    );
  }

  if (!details || !snapshot) {
    return (
      <View style={styles.stateView}>
        <Ionicons name="alert-circle-outline" size={28} color={colors.primaryHover} />
        <Text style={styles.stateTitle}>{t("Active Drive unavailable")}</Text>
        <Text style={styles.stateText}>{t(error ?? 'You no longer have access to this Group Drive.')}</Text>
        <NoxaMotionPressable
          accessibilityRole="button"
          onPress={() => router.replace('/group-drives')}
          style={styles.stateButton}
        >
          <Text style={styles.stateButtonText}>{t("Back to Group Drives")}</Text>
        </NoxaMotionPressable>
      </View>
    );
  }

  const canMeasure = focused && !error && details.id === driveSessionId && details.status === 'active'
    && snapshot.locations.driveSessionId === driveSessionId && snapshot.sessionStatus === 'active'
    && snapshot.participants.some(person => person.userId === details.currentUserId && person.status === 'active');
  return (
    <View style={styles.root}>
      <MapboxLiveMapCompat
        ref={mapRef}
        initialRegion={initialRegion(details, snapshot)}
        driverLocation={cameraLocation}
        onLocalMotion={canMeasure
          ? sample => observeDriveMotion(details.currentUserId, driveSessionId, details.startedAt, sample)
          : undefined}
        activeDrivers={activeDrivers}
        events={[]}
        route={mapRoute}
        selectedEventId={null}
        selectedDriverId={selectedUserId}
        mapFilter="drivers"
        isRouteMode
        followUserLocation={followUser}
        onFollowUserLocationChange={setFollowUser}
        onUserPan={() => {
          setFollowUser(false);
          setSelectedUserId(null);
        }}
        onDriverPress={focusParticipant}
        onEventPress={() => undefined}
      />

      <View pointerEvents="box-none" style={StyleSheet.absoluteFillObject}>
        <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
          <NoxaMotionPressable
            accessibilityLabel={t("Back to Group Drive")}
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: '/group-drives/[id]', params: { id: driveSessionId } })}
            style={styles.iconButton}
          >
            <Ionicons name="chevron-back" size={21} color={colors.text} />
          </NoxaMotionPressable>
          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={styles.eyebrow}>{t("ACTIVE DRIVE")}</Text>
            <Text numberOfLines={1} style={styles.title}>{details.title}</Text>
          </View>
          <View style={styles.topActions}>
            <View style={styles.connectionPill}>
              <View style={[styles.connectionDot, connection !== 'subscribed' && styles.connectionDotMuted]} />
              <Text style={styles.connectionText}>{t(connectionLabel(connection))}</Text>
            </View>
            <NoxaMotionPressable
              accessibilityLabel={t("View participants")}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/group-drives/[id]/participants', params: { id: driveSessionId } })}
              style={styles.moreButton}
            >
              <Ionicons name="people-outline" size={18} color={colors.text} />
            </NoxaMotionPressable>
            <NoxaMotionPressable
              accessibilityLabel={t("Drive controls")}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/group-drives/[id]/controls', params: { id: driveSessionId } })}
              style={styles.moreButton}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.text} />
            </NoxaMotionPressable>
          </View>
        </View>

        <GroupDriveParticipantStack
          presentation={presentation}
          selectedUserId={selectedUserId}
          onSelectParticipant={focusParticipant}
          onUnavailableParticipant={() => {
            Alert.alert(t('Location unavailable'), t('This participant’s current location cannot be focused.'));
          }}
          onOpenParticipants={() => {
            router.push({ pathname: '/group-drives/[id]/participants', params: { id: driveSessionId } });
          }}
          style={[styles.participantStack, { top: insets.top + 88 }]}
        />

        <View style={[styles.bottomControls, { bottom: insets.bottom + spacing.lg }]}>
          <NoxaMotionPressable
            accessibilityLabel={t("Recenter on me")}
            accessibilityRole="button"
            onPress={() => void recenter()}
            style={[
              styles.recenterButton,
              !cameraLocation && styles.recenterButtonNeedsPermission,
            ]}
          >
            <Ionicons name="navigate" size={21} color={colors.text} />
          </NoxaMotionPressable>
        </View>
      </View>

      {error ? (
        <View style={[styles.errorBanner, { bottom: insets.bottom + 86 }]}>
          <Text numberOfLines={2} style={styles.errorText}>{t(error)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  stateView: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.background,
  },
  stateTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.title,
    fontWeight: '800',
  },
  stateText: {
    color: colors.textMuted,
    fontSize: typography.body,
    lineHeight: typography.lineHeight.body,
    textAlign: 'center',
  },
  stateButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  stateButtonText: {
    color: colors.text,
    fontSize: typography.body,
    fontWeight: '700',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(6,6,10,0.82)',
  },
  iconButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: typography.caption,
    fontWeight: '800',
    letterSpacing: typography.letterSpacing.label,
  },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: typography.subtitle,
    fontWeight: '800',
    lineHeight: typography.lineHeight.subtitle,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  connectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 30,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceBase,
  },
  connectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  connectionDotMuted: {
    backgroundColor: colors.warning,
  },
  connectionText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  moreButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceBase,
    borderWidth: 1,
    borderColor: colors.border,
  },
  participantStack: {
    position: 'absolute',
    left: spacing.sm,
  },
  bottomControls: {
    position: 'absolute',
    right: spacing.md,
  },
  recenterButton: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  recenterButtonNeedsPermission: {
    opacity: 0.72,
  },
  pressedButton: {
    opacity: 0.78,
  },
  errorBanner: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  errorText: {
    color: colors.textMuted,
    fontSize: typography.caption,
    lineHeight: typography.lineHeight.caption,
  },
});
