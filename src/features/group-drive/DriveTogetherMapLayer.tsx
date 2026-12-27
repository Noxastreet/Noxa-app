import { DriveOutcomeNotice, LobbyLineup, lobbyDrivers } from './components/DriveMoments';
import { useDriveMoments, type DriveOutcome } from './useDriveMoments';
import { invalidateChangedDestination, rememberPlan } from '@/src/features/social/storyShape';
import { observeDriveMotion, type MotionSample } from '@/src/features/social/driveMetrics';
import { InviteShare } from '@/src/features/social/ShareTools';
import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useReducedMotion,
} from 'react-native-reanimated';

import {
  acceptGroupDriveLocationDisclosure,
  calculateDriveRoute,
  cancelDrive,
  clearPendingGroupDriveServerAction,
  createQuickDriveRoom,
  DriveTogetherParticipantRail,
  DriveTogetherSheet,
  endGroupDrive,
  findMyActiveQuickDriveId,
  findMyHostedQuickDriveId,
  findMyJoinedQuickDriveLobbyId,
  startQuickDriveLobby,
  formatDriveDistance,
  formatDriveDuration,
  formatQuickRemainingDistance,
  geodesicDistanceMeters,
  QUICK_DRIVE_ARRIVAL_METERS,
  getGroupDriveLocationSession,
  getPendingGroupDriveServerAction,
  getPendingQuickDriveInvitation,
  getQuickDriveInvitation,
  groupDriveLocations,
  inviteQuickDriveUser,
  leaveGroupDriveAndStopLocation,
  listDriveTogetherFriends,
  loadActiveDriveRealtimeSnapshot,
  loadGroupDriveDetails,
  proposeQuickDriveDestination,
  requestRequiredGroupDriveLocationPermissions,
  retryGroupDriveLocationCleanup,
  respondToDriveInvitation,
  respondToQuickDriveDestinationProposal,
  startGroupDriveLocationSession,
  stopGroupDriveLocationSession,
  stopGroupDriveLocationSharing,
  subscribeToActiveDriveRealtime,
  subscribeToQuickDriveRoomState,
  useQuickDriveNavigation,
  type ActiveDriveRealtimeConnection,
  type ActiveDriveRealtimeSnapshot,
  type DriveDestination,
  type DriveProfile,
  type GroupDriveDetails,
  type PendingQuickDriveInvitation,
  type QuickDriveRoomState,
  type DriveTogetherSheetSnap,
} from '@/src/features/group-drive';
import { hasPeerMarkerMotion, reconcilePeerMarkers, samplePeerMarkers, PEER_MARKER_TICK_MS, type PeerMarkerMotion } from '@/src/features/group-drive/runtime/peerMarkerMotion';
import { QUICK_DRIVE_REROUTE_METERS } from '@/src/features/group-drive/runtime/quickNavigation';
import { getCurrentSessionUser } from '@/src/lib/supabase';
import { canStartQuickDriveAutoShare, type QuickDriveAutoShareIntent } from '@/src/features/group-drive/runtime/quickDriveAutoShare';
import { driveTogetherRouteChangedMessage } from '@/src/features/group-drive/driveTogetherCopy';
import {
  searchMapboxPlaces,
  type MapboxPlaceResult,
} from '@/src/features/mapbox/placeSearch';
import type {
  LatLng,
  MapboxDriver,
  MapboxRoute,
} from '@/src/features/mapbox/types';
import { NoxaConfirmationSheet } from '@/src/components/ui';
import {
  geometry,
  animations,
  colors,
  radius,
  shadows,
  spacing,
  typography,
} from '@/src/theme';

type ComposerMode =
  | 'room'
  | 'create-destination'
  | 'create-friends'
  | 'change-destination'
  | 'invite-drivers';

type StageTransitionDirection = 'forward' | 'back';

export type DriveTogetherNavigationOverlay = {
  driveSessionId: string;
  onLocalMotion?: (sample: MotionSample) => void;
  voiceSessionKey: string;
  voiceManeuverKey: string | null;
  voiceAvailable: boolean;
  destinationTitle: string;
  route: MapboxRoute | null;
  destination: LatLng | null;
  remainingDistanceMeters: number | null;
  remainingDurationSeconds: number | null;
  progress: number | null;
  participantCount: number;
  departing: boolean;
  nextInstruction: string | null;
  nextManeuverModifier: string | null;
  distanceToNextManeuverMeters: number | null;
  status: string;
};

export type DriveTogetherDestinationSeed = {
  id?: string | null;
  latitude: number;
  longitude: number;
  label: string;
  subtitle?: string | null;
};

type Props = {
  mapFocused: boolean;
  open: boolean;
  initialFriendId?: string | null;
  initialDestination?: DriveTogetherDestinationSeed | null;
  eventDestinations?: DriveTogetherDestinationSeed[];
  invitationId?: string | null;
  bottomOffset: number;
  bottomInset: number;
  topOffset: number;
  currentLocation: LatLng | null;
  following: boolean;
  onFollowingChange: (following: boolean) => void;
  onOpenChange: (open: boolean) => void;
  onInitialDestinationConsumed?: () => void;
  onDriversChange: (drivers: MapboxDriver[]) => void;
  onNavigationChange: (navigation: DriveTogetherNavigationOverlay | null) => void;
  onPanelVisibilityChange: (visible: boolean) => void;
  onBeginMapPick: (handler: (point: LatLng) => void) => void;
  onEndMapPick: () => void;
};

const ROOM_DETAILS_RECONCILE_MS = 5_000;
const LOCATION_STALE_MS = 45_000;
const DRIVE_STAGE_CURVE = Easing.bezier(0.22, 1, 0.36, 1);
const DRIVE_STAGE_FORWARD_ENTER = SlideInRight
  .duration(animations.sheet)
  .easing(DRIVE_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const DRIVE_STAGE_FORWARD_EXIT = SlideOutLeft
  .duration(animations.base)
  .easing(DRIVE_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const DRIVE_STAGE_BACK_ENTER = SlideInLeft
  .duration(animations.sheet)
  .easing(DRIVE_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);
const DRIVE_STAGE_BACK_EXIT = SlideOutRight
  .duration(animations.base)
  .easing(DRIVE_STAGE_CURVE)
  .reduceMotion(ReduceMotion.System);

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('') || 'NX'
  );
}

function connectionLabel(connection: ActiveDriveRealtimeConnection) {
  if (connection === 'subscribed') return 'LIVE';
  if (connection === 'reconnecting') return 'RECONNECTING';
  if (connection === 'closed') return 'OFFLINE';
  return 'CONNECTING';
}

function coordinateLabel(point: LatLng) {
  return `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}

async function resolveDestinationLabel(point: LatLng) {
  try {
    const address = (await Location.reverseGeocodeAsync(point))[0];
    if (!address) return coordinateLabel(point);
    const street = [address.name, address.street].filter(Boolean).join(' ').trim();
    const parts = Array.from(
      new Set([street, address.city, address.district, address.region].filter(Boolean)),
    );
    return parts.length ? parts.join(', ') : coordinateLabel(point);
  } catch {
    return coordinateLabel(point);
  }
}

function profileName(profile: DriveProfile | null | undefined) {
  return profile?.displayName?.trim() || profile?.username?.trim() || 'NOXA driver';
}

function PrimaryAction({
  title,
  disabled,
  working,
  icon,
  grow = false,
  onPress,
}: {
  title: string;
  disabled?: boolean;
  working?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  grow?: boolean;
  onPress: () => void;
}) {
  return (
    <NoxaMotionPressable
      accessibilityRole="button"
      disabled={disabled || working}
      onPress={onPress}
      style={[
        styles.primaryAction,
        grow && styles.actionGrow,
        (disabled || working) && styles.actionDisabled,
      ]}>
      {working ? (
        <ActivityIndicator color={colors.text} size="small" />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={16} color={colors.text} /> : null}
          <Text style={styles.primaryActionText}>{title}</Text>
        </>
      )}
    </NoxaMotionPressable>
  );
}

function SecondaryAction({
  title,
  icon,
  destructive,
  disabled,
  grow = false,
  onPress,
}: {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  disabled?: boolean;
  grow?: boolean;
  onPress: () => void;
}) {
  return (
    <NoxaMotionPressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.secondaryAction,
        grow && styles.actionGrow,
        destructive && styles.destructiveAction,
        disabled && styles.actionDisabled,
      ]}>
      {icon ? (
        <Ionicons
          name={icon}
          size={16}
          color={destructive ? colors.primaryHover : colors.text}
        />
      ) : null}
      <Text style={[styles.secondaryActionText, destructive && styles.destructiveText]}>
        {title}
      </Text>
    </NoxaMotionPressable>
  );
}

function FriendAvatar({ friend }: { friend: DriveProfile }) {
  return (
    <View style={styles.friendAvatar}>
      {friend.avatarUrl ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="cover"
          source={{ uri: friend.avatarUrl }}
          style={styles.friendAvatarImage}
        />
      ) : (
        <Text style={styles.friendAvatarText}>{initials(friend.displayName)}</Text>
      )}
    </View>
  );
}

export function DriveTogetherMapLayer({
  mapFocused,
  open,
  initialFriendId,
  initialDestination = null,
  eventDestinations = [],
  invitationId,
  bottomOffset,
  bottomInset,
  topOffset,
  currentLocation,
  following,
  onFollowingChange,
  onOpenChange,
  onDriversChange,
  onNavigationChange,
  onPanelVisibilityChange,
  onInitialDestinationConsumed,
  onBeginMapPick,
  onEndMapPick,
}: Props) {
  const { t, language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const peerMotionRef = useRef<{ roomId: string | null; motions: Map<string, PeerMarkerMotion> }>({ roomId: null, motions: new Map() });
  const searchLocationRef = useRef(currentLocation);
  useEffect(() => { searchLocationRef.current = currentLocation; }, [currentLocation]);
  const [friends, setFriends] = useState<DriveProfile[]>([]);
  const [friendsLoaded, setFriendsLoaded] = useState(false);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDestructiveAction, setPendingDestructiveAction] = useState<
    'cancel-room' | 'finish-active' | null
  >(null);

  const [roomId, setRoomId] = useState<string | null>(null);
  const roomIdRef = useRef<string | null>(null);
  const detailsRequestIdRef = useRef(0);
  const setRoomIdWithGeneration = useCallback((nextRoomId: string | null) => {
    if (roomIdRef.current === nextRoomId) return;
    roomIdRef.current = nextRoomId;
    detailsRequestIdRef.current += 1;
    setRoomId(nextRoomId);
  }, []);
  const [roomState, setRoomState] = useState<QuickDriveRoomState | null>(null);
  const [details, setDetails] = useState<GroupDriveDetails | null>(null);
  const [snapshot, setSnapshot] = useState<ActiveDriveRealtimeSnapshot | null>(null);
  const [connection, setConnection] = useState<ActiveDriveRealtimeConnection>('closed');
  const [invite, setInvite] = useState<PendingQuickDriveInvitation | null>(null);
  const [driveStateResolved, setDriveStateResolved] = useState(false);
  const [pendingExternalDestination, setPendingExternalDestination] =
    useState<DriveTogetherDestinationSeed | null>(null);

  const [panelOpen, setPanelOpen] = useState(false);
  const [sheetRetained, setSheetRetained] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<DriveTogetherSheetSnap>('medium');
  const [composerMode, setComposerMode] = useState<ComposerMode>('room');
  const [stageTransitionDirection, setStageTransitionDirection] =
    useState<StageTransitionDirection>('forward');
  const [draftDestination, setDraftDestination] = useState<DriveDestination | null>(null);
  const [draftRoutePreview, setDraftRoutePreview] = useState<{
    destination: DriveDestination;
    status: 'loading' | 'ready' | 'error';
    distanceMeters?: number;
    durationSeconds?: number;
  } | null>(null);
  const previewLocationRef = useRef(currentLocation);
  const canPreviewRoute = Boolean(currentLocation);
  useEffect(() => {
    previewLocationRef.current = currentLocation;
  }, [currentLocation]);
  useEffect(() => {
    // One preview per selected destination, not one request per GPS update.
    // Preview failure never blocks an invitation.
    if (composerMode !== 'create-friends' || !draftDestination || !canPreviewRoute) {
      setDraftRoutePreview(null);
      return;
    }
    const origin = previewLocationRef.current;
    if (!origin) return;
    let cancelled = false;
    setDraftRoutePreview({ destination: draftDestination, status: 'loading' });
    void calculateDriveRoute([
      { latitude: origin.latitude, longitude: origin.longitude },
      { latitude: draftDestination.latitude, longitude: draftDestination.longitude },
    ]).then((route) => {
      if (!cancelled) setDraftRoutePreview({
        destination: draftDestination,
        status: 'ready',
        distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds,
      });
    }).catch(() => {
      if (!cancelled) setDraftRoutePreview({ destination: draftDestination, status: 'error' });
    });
    return () => { cancelled = true; };
  }, [composerMode, draftDestination, canPreviewRoute]);
  const [selectedFriendIds, setSelectedFriendIds] = useState<Set<string>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MapboxPlaceResult[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [mapPicking, setMapPicking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [sharingLocation, setSharingLocation] = useState(false);
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [cleanupPending, setCleanupPending] = useState(false);
  const [autoShareChoice, setAutoShareChoice] = useState<string | null>(null);
  const autoShareIntentRef = useRef<QuickDriveAutoShareIntent | null>(null);
  const shareOperationRef = useRef(0);
  const shareBusyRef = useRef(false);
  const inviteBusyRef = useRef(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => { subscription.remove(); };
  }, []);
  useEffect(() => () => { autoShareIntentRef.current = null; shareOperationRef.current += 1; }, []);

  const explicitInvitationRef = useRef<string | null>(null);
  const previousDestinationVersionRef = useRef<number | null>(null);
  const autoFollowDestinationVersionRef = useRef<number | null>(null);
  const compactActiveRoomRef = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageTransitionFrameRef = useRef<number | null>(null);

  const currentUserId = details?.currentUserId ?? null;
  const roomActive =
    roomState?.status === 'active' || details?.status === 'active';
  const sharingContext = useRef<{ roomId: string | null; userId: string | null; active: boolean }>({ roomId: null, userId: null, active: false });
  const verifiedActive = Boolean(roomId && details?.id === roomId
    && snapshot?.locations.driveSessionId === roomId && snapshot.sessionStatus === 'active'
    && snapshot.participants.some(participant => participant.userId === details.currentUserId && participant.status === 'active'));
  sharingContext.current = { roomId, userId: details?.id === roomId ? details?.currentUserId ?? null : null, active: roomActive && verifiedActive };
  const destination = roomState?.destination ?? details?.destination ?? null;
  const destinationProposal =
    roomState?.proposal ?? details?.destinationProposal ?? null;
  const isHost = Boolean(
    roomId && details?.id === roomId && details.hostId === details.currentUserId,
  );
  const lineup = useMemo(() => details?.id === roomId ? lobbyDrivers(details.participants) : [], [details, roomId]);
  const joinedDrivers = lineup.length;
  const waitingForStart = !roomActive && details?.id === roomId
    && (details.status === 'draft' || details.status === 'scheduled')
    && lineup.some(driver => driver.userId === details.currentUserId);
  const { departing, outcome, completedId, finish, refineOutcome } = useDriveMoments(
    roomId, mapFocused && foreground, waitingForStart, roomActive && verifiedActive,
  );
  const lobbyReady = Boolean(!roomActive && isHost && destination && joinedDrivers >= 2);

  const transitionComposerMode = useCallback((
    nextMode: ComposerMode,
    direction: StageTransitionDirection,
  ) => {
    if (stageTransitionFrameRef.current !== null) {
      cancelAnimationFrame(stageTransitionFrameRef.current);
      stageTransitionFrameRef.current = null;
    }

    setStageTransitionDirection(direction);
    stageTransitionFrameRef.current = requestAnimationFrame(() => {
      stageTransitionFrameRef.current = null;
      setComposerMode(nextMode);
    });
  }, []);

  const loadFriends = useCallback(async () => {
    if (friendsLoading) return;
    setFriendsLoading(true);
    setError(null);
    try {
      setFriends(await listDriveTogetherFriends());
      setFriendsLoaded(true);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : t("Friends could not be loaded."),
      );
    } finally {
      setFriendsLoading(false);
    }
  }, [friendsLoading, t]);

  const clearRoom = useCallback(() => {
    if (roomIdRef.current) finish(roomIdRef.current, 'closed');
    setPendingDestructiveAction(null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast(null);
    autoShareIntentRef.current = null;
    shareOperationRef.current += 1;
    setAutoShareChoice(null);
    setSharingLocation(false);
    peerMotionRef.current = { roomId: null, motions: new Map() };
    previousDestinationVersionRef.current = null;
    autoFollowDestinationVersionRef.current = null;
    compactActiveRoomRef.current = null;
    setPanelOpen(false);
    setRoomIdWithGeneration(null);
    setRoomState(null);
    setDetails(null);
    setSnapshot(null);
    setInvite(null);
    setPendingExternalDestination(null);
    setConnection('closed');
    setIsSharingLocation(false);
    setCleanupPending(false);
    setComposerMode('room');
    setSelectedFriendIds(new Set());
    onDriversChange([]);
    onNavigationChange(null);
    onFollowingChange(false);
    void stopGroupDriveLocationSession().catch(() => undefined);
  }, [
    finish,
    onDriversChange,
    onFollowingChange,
    onNavigationChange,
    setRoomIdWithGeneration,
  ]);

  const confirmExit = useCallback((id: string, reason: Exclude<DriveOutcome, 'closed'>) => {
    if (roomIdRef.current === id) {
      clearRoom();
      finish(id, reason);
    } else if (roomIdRef.current === null) {
      // Realtime can close the room just before the RPC resolves.
      refineOutcome(id, reason);
    }
  }, [clearRoom, finish, refineOutcome]);

  const refreshDetails = useCallback(async (id: string) => {
    if (roomIdRef.current !== id) return null;
    const requestId = ++detailsRequestIdRef.current;
    const isCurrentRoomRequest = () =>
      requestId === detailsRequestIdRef.current && roomIdRef.current === id;

    try {
      const next = await loadGroupDriveDetails(id);
      if (!isCurrentRoomRequest()) return null;
      setDetails(next);
      return next;
    } catch (loadError) {
      if (!isCurrentRoomRequest()) return null;
      const message =
        loadError instanceof Error ? loadError.message : t("Drive Together could not be loaded.");
      if (/unavailable/i.test(message)) {
        clearRoom();
        return null;
      }
      setError(message);
      return null;
    }
  }, [clearRoom, t]);

  useFocusEffect(
    useCallback(() => {
      let disposed = false;
      setDriveStateResolved(false);
      void (async () => {
        try {
          const active = await findMyActiveQuickDriveId();
          if (disposed) return;
          if (active) {
            setRoomIdWithGeneration(active);
            setInvite(null);
            return;
          }

          const hosted = await findMyHostedQuickDriveId();
          if (disposed) return;
          if (hosted) {
            setRoomIdWithGeneration(hosted);
            setInvite(null);
            return;
          }

          const joinedLobby = await findMyJoinedQuickDriveLobbyId();
          if (disposed) return;
          if (joinedLobby) {
            setRoomIdWithGeneration(joinedLobby);
            setInvite(null);
            return;
          }

          const pending = await getPendingQuickDriveInvitation();
          if (disposed) return;
          setRoomIdWithGeneration(null);
          setRoomState(null);
          setDetails(null);
          setSnapshot(null);
          setInvite(pending);
        } catch (stateError) {
          if (!disposed) {
            setError(
              stateError instanceof Error
                ? stateError.message
                : t("Drive Together state could not be refreshed."),
            );
          }
        } finally {
          if (!disposed) setDriveStateResolved(true);
        }
      })();

      return () => {
        disposed = true;
      };
    }, [setRoomIdWithGeneration, t]),
  );

  useFocusEffect(
    useCallback(() => {
      if (
        !panelOpen
        || (composerMode !== 'create-friends' && composerMode !== 'invite-drivers')
      ) {
        return undefined;
      }

      let disposed = false;
      setFriendsLoading(true);
      void listDriveTogetherFriends()
        .then((nextFriends) => {
          if (disposed) return;
          setFriends(nextFriends);
          setFriendsLoaded(true);
        })
        .catch((loadError) => {
          if (!disposed) {
            setError(
              loadError instanceof Error
                ? loadError.message
                : t("Friends could not be refreshed."),
            );
          }
        })
        .finally(() => {
          if (!disposed) setFriendsLoading(false);
        });

      return () => {
        disposed = true;
      };
    }, [composerMode, panelOpen, t]),
  );

  useEffect(() => {
    if (!driveStateResolved || !initialDestination) return;

    const nextDestination: DriveDestination = {
      latitude: initialDestination.latitude,
      longitude: initialDestination.longitude,
      label: initialDestination.label,
      version: 1,
      updatedByUserId: null,
      updatedAt: null,
    };

    setPanelOpen(true);
    setError(null);

    if (roomId) {
      setPendingExternalDestination(initialDestination);
      setSheetSnap('medium');
      onInitialDestinationConsumed?.();
      return;
    }

    if (invite) {
      setError(t("Finish the current Drive Together invitation before starting another room."));
      onInitialDestinationConsumed?.();
      return;
    }

    setAutoShareChoice(null);
    setDraftDestination(nextDestination);
    setComposerMode('create-friends');
    setSelectedFriendIds(
      initialFriendId
        ? new Set([initialFriendId])
        : new Set(),
    );
    setSearchQuery('');
    setSearchResults([]);
    setSheetSnap('expanded');
    if (!friendsLoaded) void loadFriends();
    onInitialDestinationConsumed?.();
  }, [
    driveStateResolved,
    friendsLoaded,
    initialDestination,
    initialFriendId,
    invite,
    loadFriends,
    onInitialDestinationConsumed,
    open,
    t,
    roomId,
  ]);

  useEffect(() => {
    const id = invitationId?.trim() || null;
    if (!id || explicitInvitationRef.current === id) return;
    explicitInvitationRef.current = id;
    let disposed = false;

    void getQuickDriveInvitation(id)
      .then((preview) => {
        if (disposed) return;
        if (!preview) {
          router.push({
            pathname: '/group-drives/invitation/[id]',
            params: { id },
          });
          return;
        }
        setInvite(preview);
        setPanelOpen(true);
        setSheetSnap('medium');
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
    };
  }, [invitationId]);

  useEffect(() => {
    if (!roomId) {
      setRoomState(null);
      setDetails(null);
      return undefined;
    }

    let disposed = false;
    let teardown: (() => Promise<void>) | null = null;
    let connecting = false;
    const isCurrentRoomSubscription = () => !disposed && roomIdRef.current === roomId;
    const connect = () => {
      if (!isCurrentRoomSubscription() || connecting || teardown) return;
      connecting = true;
      // Room subscription performs its own initial read and reconciliation.
      // A failed details request must not prevent receiving room updates.
      void subscribeToQuickDriveRoomState(roomId, {
          onState: (state) => {
            if (isCurrentRoomSubscription()) setRoomState(state);
          },
          onEnded: () => {
            if (isCurrentRoomSubscription()) clearRoom();
          },
          onError: (syncError) => {
            if (isCurrentRoomSubscription()) setError(syncError.message);
          },
        })
        .then((nextTeardown) => {
          if (!isCurrentRoomSubscription()) void nextTeardown();
          else teardown = nextTeardown;
        })
        .catch((loadError) => {
          if (isCurrentRoomSubscription()) setError(loadError instanceof Error ? loadError.message : t("Drive Together room could not be opened."));
        })
        .finally(() => { connecting = false; });
    };
    connect();
    let refreshing = false;
    const reconcileDetails = () => {
      if (!isCurrentRoomSubscription() || refreshing) return;
      refreshing = true;
      void refreshDetails(roomId).finally(() => { refreshing = false; });
    };
    reconcileDetails();
    const reconcile = setInterval(() => {
      connect();
      reconcileDetails();
    }, ROOM_DETAILS_RECONCILE_MS);

    return () => {
      disposed = true;
      clearInterval(reconcile);
      if (teardown) void teardown();
    };
  }, [clearRoom, refreshDetails, roomId, t]);

  useEffect(() => {
    if (!roomId || !roomActive) {
      setSnapshot(null);
      setConnection('closed');
      setIsSharingLocation(false);
      onDriversChange([]);
      return undefined;
    }

    let disposed = false;
    let teardown: (() => Promise<void>) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1000;
    setConnection('connecting');

    const connect = () => {
      if (disposed) return;
      void loadActiveDriveRealtimeSnapshot(roomId)
      .then((initial) => {
        if (disposed) return;
        setSnapshot(initial);
        const localSession = getGroupDriveLocationSession();
        const sharingNow = localSession?.driveSessionId === roomId;
        if (!shareBusyRef.current) setIsSharingLocation(sharingNow);
        if (!shareBusyRef.current) setCleanupPending(
          !sharingNow
          && currentUserId !== null
          && getPendingGroupDriveServerAction(currentUserId, roomId)?.kind === 'clear_location',
        );
        return subscribeToActiveDriveRealtime(roomId, {
          onSnapshot: (next) => {
            if (!disposed) setSnapshot(next);
          },
          onConnectionChange: (next) => {
            if (!disposed) setConnection(next);
          },
          onAccessRevoked: () => {
            if (!disposed && roomIdRef.current === roomId) clearRoom();
          },
          onError: (syncError) => {
            if (!disposed) setError(syncError.message);
          },
        });
      })
      .then((nextTeardown) => {
        if (!nextTeardown) return;
        if (disposed) void nextTeardown();
        else teardown = nextTeardown;
      })
      .catch((loadError) => {
        if (disposed) return;
        const message = loadError instanceof Error ? loadError.message : t("Drive Together realtime could not be opened.");
        if (/access is no longer available/i.test(message)) {
          if (roomIdRef.current === roomId) clearRoom();
          return;
        }
        setConnection('reconnecting');
        setError(message);
        // Retry transient startup failures without requiring a new tap.
        retryTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15000);
      });
    };
    connect();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (teardown) void teardown();
    };
  }, [clearRoom, currentUserId, onDriversChange, roomActive, roomId, t]);

  const driveDrivers = useMemo<MapboxDriver[]>(() => {
    if (!roomId || !roomActive || !details || !snapshot) return [];
    const profiles = new Map(
      details.participants.map((participant) => [
        participant.userId,
        participant.profile,
      ]),
    );
    return groupDriveLocations(snapshot.locations)
      .filter((location) => location.driveSessionId === roomId && location.userId !== details.currentUserId && snapshot.participants.some(participant => participant.userId === location.userId && participant.status === 'active'))
      .map((location) => {
        const profile = profiles.get(location.userId);
        return {
          user_id: location.userId,
          latitude: location.latitude,
          longitude: location.longitude,
          label: profileName(profile),
          avatar_url: profile?.avatarUrl ?? null,
          is_relevant: true,
          is_dimmed:
            location.status === 'stale'
            || Date.now() - Date.parse(location.updatedAt) > LOCATION_STALE_MS,
        };
      });
  }, [details, snapshot, roomId, roomActive]);

  useEffect(() => {
    const now = Date.now();
    // Keep membership and selection accurate while hidden, but skip all
    // interpolation. Resume from the latest fix without replaying old motion.
    if (!mapFocused || !foreground) {
      peerMotionRef.current = { roomId: null, motions: new Map() };
      onDriversChange(driveDrivers);
      return;
    }
    const previous = peerMotionRef.current;
    const motions = reconcilePeerMarkers(previous.roomId === roomId ? previous.motions : new Map(), driveDrivers, now, reduceMotion);
    peerMotionRef.current = { roomId, motions };
    onDriversChange(samplePeerMarkers(motions, now));
    if (!hasPeerMarkerMotion(motions, now)) return;
    let disposed = false;
    const timer = setInterval(() => {
      if (disposed || peerMotionRef.current.motions !== motions) { clearInterval(timer); return; }
      const frameTime = Date.now();
      onDriversChange(samplePeerMarkers(motions, frameTime));
      if (!hasPeerMarkerMotion(motions, frameTime)) clearInterval(timer);
    }, PEER_MARKER_TICK_MS);
    return () => { disposed = true; clearInterval(timer); };
  }, [driveDrivers, roomId, reduceMotion, onDriversChange, mapFocused, foreground]);

  // Navigation stays local even in Ghost mode. Never steer from delayed
  // published participant coordinates or use them as a substitute for GPS.
  const ownNavigationLocation = useMemo(() => currentLocation
    ? {
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
        heading: null,
        accuracy: currentLocation.accuracy,
        timestamp: currentLocation.timestamp,
      }
    : null, [currentLocation]);

  const liveParticipantCount = verifiedActive
    ? snapshot?.participants.filter(participant => participant.status === 'active').length
    : undefined;

  const confirmRouteEnd = useCallback(() => {
    if (roomId) confirmExit(roomId, 'ended');
  }, [confirmExit, roomId]);

  useEffect(() => {
    if (verifiedActive && roomId && currentUserId && destination) {
      invalidateChangedDestination(currentUserId, roomId, destination.version);
    }
  }, [verifiedActive, roomId, currentUserId, destination]);

  const navigation = useQuickDriveNavigation({
    driveSessionId: roomActive ? roomId : null,
    destination,
    active: Boolean(roomId && roomActive && destination),
    publishProgressEnabled: isSharingLocation,
    location: ownNavigationLocation,
    onRoomEnded: confirmRouteEnd,
    onPlan: (id, version, plan) => {
      if (verifiedActive && currentUserId && id === roomId && version === destination?.version) {
        rememberPlan(currentUserId, id, version, plan.geometry, plan.distanceMeters, plan.durationSeconds);
      }
    },
  });

  useEffect(() => {
    if (!roomActive || !destination || !roomId) {
      onNavigationChange(null);
      return;
    }

    const activeParticipantCount = Math.max(1,
      liveParticipantCount ?? details?.participants.filter(participant => participant.status === 'active').length ?? 1,
    );
    const remainingDurationSeconds = navigation.route && navigation.projection
      && navigation.projection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS
      ? Math.max(
          0,
          navigation.route.durationSeconds * (1 - navigation.projection.progressFraction),
        )
      : null;

    const voiceManeuver = navigation.projection?.nextManeuver;
    onNavigationChange({
      driveSessionId: roomId,
      onLocalMotion: verifiedActive && currentUserId && foreground && mapFocused
        ? sample => observeDriveMotion(currentUserId, roomId, details?.startedAt ?? null, sample)
        : undefined,
      voiceSessionKey: `${roomId}:${destination.version}`,
      voiceManeuverKey: voiceManeuver ? `${voiceManeuver.latitude}:${voiceManeuver.longitude}:${voiceManeuver.type}:${voiceManeuver.instruction}` : null,
      voiceAvailable: Boolean(navigation.projection && navigation.projection.distanceFromRouteMeters <= QUICK_DRIVE_REROUTE_METERS && (navigation.status === 'navigating' || navigation.status === 'arrived')),
      destinationTitle: destination.label,
      route: navigation.route
        ? { coordinates: navigation.route.coordinates }
        : null,
      destination: {
        latitude: destination.latitude,
        longitude: destination.longitude,
      },
      remainingDistanceMeters:
        navigation.projection?.remainingDistanceMeters ?? null,
      remainingDurationSeconds,
      progress: navigation.projection?.progressFraction ?? null,
      participantCount: activeParticipantCount,
      departing,
      nextInstruction:
        navigation.projection?.nextManeuver?.instruction ?? null,
      nextManeuverModifier: navigation.projection?.nextManeuver?.modifier ?? null,
      distanceToNextManeuverMeters:
        navigation.projection?.distanceToNextManeuverMeters ?? null,
      status: navigation.status,
    });
  }, [
    destination,
    departing,
    liveParticipantCount,
    currentUserId,
    verifiedActive,
    foreground,
    mapFocused,
    details?.startedAt,
    details?.participants,
    navigation.projection,
    navigation.route,
    navigation.status,
    onNavigationChange,
    roomActive,
    roomId,
  ]);

  useEffect(() => {
    if (!roomActive || !destination || !navigation.route) return;
    if (autoFollowDestinationVersionRef.current === destination.version) return;
    autoFollowDestinationVersionRef.current = destination.version;
    onFollowingChange(true);
  }, [
    destination,
    navigation.route,
    onFollowingChange,
    roomActive,
  ]);

  useEffect(() => {
    const nextVersion = destination?.version ?? null;
    const previousVersion = previousDestinationVersionRef.current;
    if (
      previousVersion !== null
      && nextVersion !== null
      && nextVersion !== previousVersion
    ) {
      const updater = details?.participants.find(
        (participant) => participant.userId === destination?.updatedByUserId,
      );
      const message = driveTogetherRouteChangedMessage(
        profileName(updater?.profile),
      );
      setToast(message);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3_000);
    }
    previousDestinationVersionRef.current = nextVersion;
  }, [
    destination?.updatedByUserId,
    destination?.version,
    details?.participants,
  ]);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (stageTransitionFrameRef.current !== null) {
        cancelAnimationFrame(stageTransitionFrameRef.current);
        stageTransitionFrameRef.current = null;
      }
      onEndMapPick();
    },
    [onEndMapPick],
  );

  useEffect(() => {
    if (!open) return;

    setPanelOpen(true);
    setError(null);

    if (roomId || invite) {
      setSheetSnap('medium');
      setComposerMode('room');
      onOpenChange(false);
      return;
    }

    if (initialDestination) {
      // A route/event already supplied the destination. Consume only the open
      // trigger here; the dedicated destination effect moves directly to
      // driver selection and must not be overwritten by the generic composer.
      onOpenChange(false);
      return;
    }

    setAutoShareChoice(null);
    setComposerMode('create-destination');
    setDraftDestination(null);
    setSelectedFriendIds(initialFriendId ? new Set([initialFriendId]) : new Set());
    setSheetSnap('medium');
    setSearchQuery('');
    setSearchResults([]);
    onOpenChange(false);
  }, [
    initialDestination,
    initialFriendId,
    invite,
    onOpenChange,
    open,
    roomId,
  ]);

  useEffect(() => {
    const destinationComposer =
      composerMode === 'create-destination'
      || composerMode === 'change-destination';
    const query = searchQuery.trim();
    if (!destinationComposer || query.length < 2) {
      setSearchResults([]);
      setSearchingPlaces(false);
      return undefined;
    }

    let disposed = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchingPlaces(true);
      void searchMapboxPlaces(query, searchLocationRef.current, { signal: controller.signal, language })
        .then((results) => {
          if (!disposed) setSearchResults(results);
        })
        .catch((searchError) => {
          if (!disposed) {
            setError(
              searchError instanceof Error
                ? searchError.message
                : t("Place search is unavailable."),
            );
          }
        })
        .finally(() => {
          if (!disposed) setSearchingPlaces(false);
        });
    }, 280);

    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [composerMode, language, searchQuery, t]);

  const participantMetrics = useMemo(() => {
    if (!details || !roomActive || !destination) return [];
    const locations = snapshot
      ? groupDriveLocations(snapshot.locations)
      : [];
    const locationByUserId = new Map(
      locations.map((location) => [location.userId, location]),
    );

    return details.participants
      .filter((participant) => participant.status === 'active')
      .slice(0, 8)
      .map((participant) => {
        const self = participant.userId === details.currentUserId;
        const server = locationByUserId.get(participant.userId);
        const serverMatchesDestination =
          server?.routeDestinationVersion === destination.version;
        const serverDistance =
          serverMatchesDestination && server?.remainingDistanceMeters !== null
            ? server?.remainingDistanceMeters ?? null
            : null;
        const ownDistance =
          self
            ? navigation.projection?.remainingDistanceMeters ?? null
            : serverDistance;
        const directDestinationDistance =
          !self && serverMatchesDestination && server
            ? geodesicDistanceMeters(
                server.latitude,
                server.longitude,
                destination.latitude,
                destination.longitude,
              )
            : null;
        const serverArrivalIsPlausible =
          server?.status === 'arrived'
          && directDestinationDistance !== null
          && directDestinationDistance <= QUICK_DRIVE_ARRIVAL_METERS;
        const arrived =
          self
            ? Boolean(navigation.projection?.arrived)
            : serverArrivalIsPlausible;
        const displayDistance =
          !arrived
          && ownDistance !== null
          && ownDistance <= QUICK_DRIVE_ARRIVAL_METERS
          && directDestinationDistance !== null
          && directDestinationDistance > QUICK_DRIVE_ARRIVAL_METERS
            ? directDestinationDistance
            : ownDistance;
        const stale =
          !self
          && (
            !server
            || !serverMatchesDestination
            || Date.now() - Date.parse(server.updatedAt) > LOCATION_STALE_MS
          );

        return {
          userId: participant.userId,
          displayName: profileName(participant.profile),
          avatarUrl: participant.profile?.avatarUrl ?? null,
          distanceLabel: stale ? t('No signal') : arrived
            ? t('ARRIVED')
            : formatQuickRemainingDistance(displayDistance),
          stale,
          self,
        };
      });
  }, [
    destination,
    details,
    navigation.projection,
    roomActive,
    snapshot,
    t,
  ]);

  const availableInviteFriends = useMemo(() => {
    if (!details) return friends;
    const unavailable = new Set<string>([
      ...details.participants
        .filter((participant) =>
          participant.status === 'accepted' || participant.status === 'active')
        .map((participant) => participant.userId),
      ...details.invitations
        .filter((invitation) => invitation.status === 'invited')
        .map((invitation) => invitation.invitedUserId),
    ]);
    return friends.filter((friend) => !unavailable.has(friend.id));
  }, [details, friends]);

  const occupiedSlots = useMemo(() => {
    if (!details) return 0;
    const participants = details.participants.filter(
      (participant) =>
        participant.status === 'accepted' || participant.status === 'active',
    ).length;
    const pending = details.invitations.filter(
      (invitation) => invitation.status === 'invited',
    ).length;
    return participants + pending;
  }, [details]);

  const maxSelectableFriends =
    composerMode === 'invite-drivers'
      ? Math.max(0, 8 - occupiedSlots)
      : 7;

  const toggleFriend = useCallback((friendId: string) => {
    setSelectedFriendIds((current) => {
      const next = new Set(current);
      if (next.has(friendId)) {
        next.delete(friendId);
        return next;
      }
      if (next.size >= maxSelectableFriends) return current;
      next.add(friendId);
      return next;
    });
  }, [maxSelectableFriends]);

  const selectDestination = useCallback(async (
    point: LatLng,
    label: string,
  ) => {
    const next: DriveDestination = {
      latitude: point.latitude,
      longitude: point.longitude,
      label,
      version: 1,
      updatedByUserId: null,
      updatedAt: null,
    };

    if (composerMode === 'create-destination') {
      setAutoShareChoice(null);
      setDraftDestination(next);
      transitionComposerMode('create-friends', 'forward');
      setSelectedFriendIds((current) =>
        current.size > 0
          ? current
          : initialFriendId
            ? new Set([initialFriendId])
            : new Set(),
      );
      setSheetSnap('expanded');
      if (!friendsLoaded) void loadFriends();
      return;
    }

    if (composerMode === 'change-destination' && roomId) {
      setWorking(true);
      setError(null);
      try {
        await proposeQuickDriveDestination(roomId, next);
        transitionComposerMode('room', 'back');
        setSheetSnap('medium');
      } catch (changeError) {
        setError(
          changeError instanceof Error
            ? changeError.message
            : t("Destination could not be updated."),
        );
      } finally {
        setWorking(false);
      }
    }
  }, [
    composerMode,
    friendsLoaded,
    initialFriendId,
    loadFriends,
    roomId,
    transitionComposerMode,
    t,
  ]);

  const choosePlace = useCallback((place: MapboxPlaceResult) => {
    void selectDestination(place.coordinate, place.label);
  }, [selectDestination]);

  const beginMapPick = useCallback(() => {
    setMapPicking(true);
    setSheetSnap('collapsed');
    setError(null);
    onBeginMapPick((point) => {
      void (async () => {
        const label = await resolveDestinationLabel(point);
        setMapPicking(false);
        onEndMapPick();
        await selectDestination(point, label);
      })();
    });
  }, [
    onBeginMapPick,
    onEndMapPick,
    selectDestination,
  ]);

  const cancelMapPick = useCallback(() => {
    setMapPicking(false);
    onEndMapPick();
    setSheetSnap('medium');
  }, [onEndMapPick]);

  const createRoom = useCallback(async () => {
    if (
      !draftDestination
      || selectedFriendIds.size < 1
      || working
      || inviteBusyRef.current
    ) {
      return;
    }

    inviteBusyRef.current = true;
    setWorking(true);
    setError(null);
    try {
      // Only the separate optional checkbox grants advance consent.
      const user = autoShareChoice === 'create' ? await getCurrentSessionUser() : null;
      const acceptedAt = new Date().toISOString();
      const eligible = friends.filter(friend => selectedFriendIds.has(friend.id)).map(friend => friend.id);
      if (!eligible.length || eligible.length > 7) throw new Error(t("Choose at least one driver."));
      const created = await createQuickDriveRoom(eligible, draftDestination);
      autoShareIntentRef.current = user ? { roomId: created.driveSessionId, userId: user.id, acceptedAt } : null;
      setAutoShareChoice(null);
      setRoomIdWithGeneration(created.driveSessionId);
      setInvite(null);
      setComposerMode('room');
      setSelectedFriendIds(new Set());
      // Show the waiting lobby immediately. Only the host starts a manual room.
      setSheetSnap('expanded');
      await refreshDetails(created.driveSessionId);
    } catch (createError) {
      // The create may have committed even if the response was lost. Recover
      // the existing hosted room rather than creating another. Never restore
      // location consent from an ambiguous result.
      const existing = await findMyHostedQuickDriveId().catch(() => null);
      if (existing) {
        autoShareIntentRef.current = null;
        setAutoShareChoice(null);
        setRoomIdWithGeneration(existing);
        setInvite(null);
        setComposerMode('room');
        setSelectedFriendIds(new Set());
        setSheetSnap('expanded');
        await refreshDetails(existing);
        return;
      }
      setError(
        createError instanceof Error
          ? createError.message
          : t("Drive Together could not be created."),
      );
    } finally {
      inviteBusyRef.current = false;
      setWorking(false);
    }
  }, [
    autoShareChoice,
    draftDestination,
    friends,
    refreshDetails,
    selectedFriendIds,
    setRoomIdWithGeneration,
    working,
    t,
  ]);

  const joinInvite = useCallback(async () => {
    if (!invite || working || inviteBusyRef.current) return;
    inviteBusyRef.current = true;
    setWorking(true);
    setError(null);
    try {
      // Joining without the optional checkbox never grants location consent.
      const user = autoShareChoice === invite.invitationId ? await getCurrentSessionUser() : null;
      const acceptedAt = new Date().toISOString();
      const changed = await respondToDriveInvitation(
        invite.invitationId,
        true,
      );
      if (!changed) {
        throw new Error(t("This invitation is no longer available."));
      }

      autoShareIntentRef.current = user ? { roomId: invite.driveSessionId, userId: user.id, acceptedAt } : null;
      setAutoShareChoice(null);
      setRoomIdWithGeneration(invite.driveSessionId);
      setInvite(null);
      setSheetSnap('expanded');
      // Only a verified active room can consume the separately accepted intent.
      await refreshDetails(invite.driveSessionId);
    } catch (joinError) {
      const confirmed = await loadGroupDriveDetails(invite.driveSessionId).catch(() => null);
      if (confirmed && confirmed.participants.some(p =>
        p.userId === confirmed.currentUserId && (p.status === 'accepted' || p.status === 'active'))) {
        autoShareIntentRef.current = null;
        setAutoShareChoice(null);
        setDetails(confirmed);
        setRoomIdWithGeneration(invite.driveSessionId);
        setInvite(null);
        setSheetSnap('expanded');
        return;
      }
      setError(
        joinError instanceof Error
          ? joinError.message
          : t("Drive Together could not be joined."),
      );
    } finally {
      inviteBusyRef.current = false;
      setWorking(false);
    }
  }, [autoShareChoice, invite, refreshDetails, setRoomIdWithGeneration, working, t]);

  const startLobby = useCallback(async () => {
    if (!roomId || !lobbyReady || working || inviteBusyRef.current) return;
    inviteBusyRef.current = true;
    setWorking(true);
    setError(null);
    try {
      const started = await startQuickDriveLobby(roomId);
      if (!started) throw new Error(t("Drive Together lobby could not be started."));
      if (roomIdRef.current === roomId && AppState.currentState === 'active') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      // No optimistic navigation or GPS activation: the server transition and
      // verified active snapshot remain authoritative for both devices.
      await refreshDetails(roomId);
    } catch (startError) {
      const latest = await refreshDetails(roomId);
      if (roomIdRef.current === roomId && latest?.status !== 'active') setError(startError instanceof Error ? startError.message : t("Drive Together lobby could not be started."));
    } finally {
      inviteBusyRef.current = false;
      setWorking(false);
    }
  }, [roomId, lobbyReady, working, refreshDetails, t]);

  const declineInvite = useCallback(async () => {
    if (!invite || working) return;
    setWorking(true);
    setError(null);
    try {
      const changed = await respondToDriveInvitation(
        invite.invitationId,
        false,
      );
      if (!changed) {
        throw new Error(t("This invitation is no longer available."));
      }
      setAutoShareChoice(null);
      setInvite(null);
      setPanelOpen(false);
      setSheetSnap('medium');
    } catch (declineError) {
      setError(
        declineError instanceof Error
          ? declineError.message
          : t("Invitation could not be declined."),
      );
    } finally {
      setWorking(false);
    }
  }, [invite, working, t]);

  // The native runtime may stop after revoked permissions or sign-out. Reconcile
  // the indicator on existing server heartbeats and foreground transitions.
  useEffect(() => {
    if (!roomId || !roomActive || !details?.currentUserId || shareBusyRef.current || sharingLocation) return;
    const local = getGroupDriveLocationSession();
    const sharingNow = local?.driveSessionId === roomId && local.userId === details.currentUserId;
    setIsSharingLocation(sharingNow);
    setCleanupPending(!sharingNow && getPendingGroupDriveServerAction(details.currentUserId, roomId)?.kind === 'clear_location');
  }, [roomId, roomActive, details?.currentUserId, snapshot, foreground, sharingLocation]);

  const enableSharing = useCallback(async (automatic?: QuickDriveAutoShareIntent) => {
    const userId = details?.currentUserId;
    if (!roomId || !userId || !verifiedActive || shareBusyRef.current || sharingLocation || isSharingLocation || cleanupPending) return;
    if (automatic && (automatic.roomId !== roomId || automatic.userId !== userId)) return;
    if (getPendingGroupDriveServerAction(userId, roomId)) return;
    autoShareIntentRef.current = null; // consume before any asynchronous work
    const operation = ++shareOperationRef.current;
    const isCurrent = () => {
      const current = sharingContext.current;
      return shareOperationRef.current === operation && current.roomId === roomId
        && current.userId === userId && current.active;
    };
    shareBusyRef.current = true;
    setSharingLocation(true);
    setError(null);
    try {
      const consent = acceptGroupDriveLocationDisclosure(roomId);
      if (automatic) consent.acceptedAt = automatic.acceptedAt;
      await requestRequiredGroupDriveLocationPermissions();
      if (!isCurrent()) return;
      await startGroupDriveLocationSession(consent, isCurrent, userId);
      if (!isCurrent()) return;
      clearPendingGroupDriveServerAction(userId, 'clear_location', roomId);
      setCleanupPending(false);
      setIsSharingLocation(true);
      setToast(t('Group participants can see your GPS location'));
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => { setToast(null); toastTimerRef.current = null; }, 4000);
    } catch (shareError) {
      if (isCurrent()) {
        setError(shareError instanceof Error ? shareError.message : t("Location sharing could not be started."));
        setCleanupPending(getPendingGroupDriveServerAction(userId, roomId)?.kind === 'clear_location');
        // No misleading success indicator. The user can retry in the room.
        setSheetSnap('medium');
      }
    } finally {
      shareBusyRef.current = false;
      setSharingLocation(false);
    }
  }, [details?.currentUserId, isSharingLocation, roomId, sharingLocation, verifiedActive, cleanupPending, t]);

  useEffect(() => {
    const intent = autoShareIntentRef.current;
    if (!intent || !roomId) return;
    if (intent.roomId !== roomId || (details?.id === roomId && details.currentUserId !== intent.userId)) {
      autoShareIntentRef.current = null;
      return;
    }
    const localSession = getGroupDriveLocationSession();
    const alreadySharing = isSharingLocation || localSession?.driveSessionId === roomId;
    const pendingCleanup = cleanupPending || getPendingGroupDriveServerAction(intent.userId, roomId)?.kind === 'clear_location';
    if (alreadySharing || pendingCleanup) { autoShareIntentRef.current = null; return; }
    if (!canStartQuickDriveAutoShare(intent, {
      roomId, userId: details?.id === roomId ? details.currentUserId : null,
      active: roomActive && verifiedActive, activeParticipant: verifiedActive,
      foreground, busy: shareBusyRef.current || sharingLocation || working,
      alreadySharing, cleanupPending: pendingCleanup,
    })) {
      if (Date.now() - Date.parse(intent.acceptedAt) > 10 * 60 * 1000) autoShareIntentRef.current = null;
      return;
    }
    autoShareIntentRef.current = null;
    void enableSharing(intent);
  }, [roomId, roomActive, verifiedActive, details?.id, details?.currentUserId, foreground,
      sharingLocation, isSharingLocation, cleanupPending, working, enableSharing]);

  const stopSharing = useCallback(async () => {
    if (!roomId || sharingLocation || shareBusyRef.current || !isSharingLocation) return;
    autoShareIntentRef.current = null;
    shareOperationRef.current += 1;
    shareBusyRef.current = true;
    setSharingLocation(true);
    setError(null);
    setIsSharingLocation(false);
    try {
      const result = await stopGroupDriveLocationSharing(roomId);
      setIsSharingLocation(false);
      setCleanupPending(!result.serverCleared);
      if (!result.serverCleared) {
        setError(t("Sharing stopped on this device. The last server position could remain visible until it expires. Retry cleanup when connected."));
      }
    } catch (stopError) {
      setIsSharingLocation(false);
      setCleanupPending(true);
      setError(
        stopError instanceof Error
          ? stopError.message
          : t("Location sharing stopped locally; server cleanup still needs confirmation."),
      );
    } finally {
      shareBusyRef.current = false;
      setSharingLocation(false);
    }
  }, [isSharingLocation, roomId, sharingLocation, t]);

  const retryCleanup = useCallback(async () => {
    if (!roomId || sharingLocation || shareBusyRef.current || !cleanupPending) return;
    shareBusyRef.current = true;
    setSharingLocation(true);
    setError(null);
    try {
      const result = await retryGroupDriveLocationCleanup(roomId);
      setCleanupPending(!result.serverCleared);
      if (!result.serverCleared) {
        setError(t("Server cleanup is still pending. Retry when connected."));
      }
    } catch (cleanupError) {
      setError(
        cleanupError instanceof Error
          ? cleanupError.message
          : t("Server cleanup could not be confirmed."),
      );
    } finally {
      shareBusyRef.current = false;
      setSharingLocation(false);
    }
  }, [cleanupPending, roomId, sharingLocation, t]);

  const openDestinationComposer = useCallback(() => {
    if (working || (!roomActive && !isHost)) return;
    transitionComposerMode('change-destination', 'forward');
    setSearchQuery('');
    setSearchResults([]);
    setSheetSnap('expanded');
    setError(null);
  }, [transitionComposerMode, working, roomActive, isHost]);

  const openInviteComposer = useCallback(() => {
    if (!isHost || !roomId || occupiedSlots >= 8 || working) return;
    transitionComposerMode('invite-drivers', 'forward');
    setSelectedFriendIds(new Set());
    setSheetSnap('expanded');
    setError(null);
    if (!friendsLoaded) void loadFriends();
  }, [friendsLoaded, isHost, loadFriends, occupiedSlots, roomId, transitionComposerMode, working]);

  const inviteSelectedDrivers = useCallback(async () => {
    if (!roomId || !isHost || working || inviteBusyRef.current) return;
    const availableIds = new Set(availableInviteFriends.map((friend) => friend.id));
    const targets = [...selectedFriendIds].filter((id) => availableIds.has(id));
    if (!targets.length || targets.length > Math.max(0, 8 - occupiedSlots)) return;
    inviteBusyRef.current = true;
    setWorking(true);
    setError(null);
    try {
      for (const userId of targets) {
        await inviteQuickDriveUser(roomId, userId);
        // Keep only unsent selections so a partial failure can be retried.
        setSelectedFriendIds((current) => {
          const next = new Set(current);
          next.delete(userId);
          return next;
        });
      }
      setSelectedFriendIds(new Set());
      transitionComposerMode('room', 'back');
      setSheetSnap('medium');
      await refreshDetails(roomId);
    } catch (inviteError) {
      // A response may be lost after the server accepted an invitation.
      // Reconcile before allowing the user to retry.
      const latest = await refreshDetails(roomId);
      if (latest) {
        const unavailable = new Set([
          ...latest.participants.filter((p) => p.status === 'accepted' || p.status === 'active').map((p) => p.userId),
          ...latest.invitations.filter((i) => i.status === 'invited').map((i) => i.invitedUserId),
        ]);
        setSelectedFriendIds((current) => new Set([...current].filter((id) => !unavailable.has(id))));
      }
      setError(
        inviteError instanceof Error
          ? inviteError.message
          : t("Drivers could not be invited."),
      );
    } finally {
      inviteBusyRef.current = false;
      setWorking(false);
    }
  }, [
    availableInviteFriends,
    isHost,
    occupiedSlots,
    refreshDetails,
    roomId,
    selectedFriendIds,
    transitionComposerMode,
    working,
    t,
  ]);

  const respondToProposal = useCallback(async (accept: boolean) => {
    if (!roomId || working) return;
    setWorking(true);
    setError(null);
    try {
      await respondToQuickDriveDestinationProposal(roomId, accept);
    } catch (proposalError) {
      setError(
        proposalError instanceof Error
          ? proposalError.message
          : t("Destination request could not be updated."),
      );
    } finally {
      setWorking(false);
    }
  }, [roomId, working, t]);

  const cancelWaitingRoom = useCallback(() => {
    if (!roomId || working) return;
    setPendingDestructiveAction('cancel-room');
  }, [roomId, working]);

  const finishActive = useCallback(() => {
    if (!details || !roomId || working) return;
    setPendingDestructiveAction('finish-active');
  }, [details, roomId, working]);

  const confirmDestructiveAction = useCallback(() => {
    if (!pendingDestructiveAction || !roomId || working) return;
    autoShareIntentRef.current = null;
    shareOperationRef.current += 1;

    if (pendingDestructiveAction === 'cancel-room') {
      setWorking(true);
      setError(null);
      void cancelDrive(roomId)
        .then((cancelled) => {
          if (!cancelled) {
            throw new Error(t("The room is no longer cancellable. Refreshing its state."));
          }
          confirmExit(roomId, 'cancelled');
        })
        .catch((cancelError) => {
          if (roomIdRef.current !== roomId) return;
          setPendingDestructiveAction(null);
          setError(
            cancelError instanceof Error
              ? cancelError.message
              : t("Drive Together could not be cancelled."),
          );
          void refreshDetails(roomId);
        })
        .finally(() => setWorking(false));
      return;
    }

    const host = Boolean(details && details.hostId === details.currentUserId);
    setWorking(true);
    setError(null);
    void (host
      ? endGroupDrive(roomId)
      : leaveGroupDriveAndStopLocation(roomId)
    )
      .then(() => {
        confirmExit(roomId, host ? 'ended' : 'left');
      })
      .catch((finishError) => {
        if (roomIdRef.current !== roomId) return;
        setPendingDestructiveAction(null);
        setError(
          finishError instanceof Error
            ? finishError.message
            : t("Drive Together could not be ended."),
        );
      })
      .finally(() => setWorking(false));
  }, [
    confirmExit,
    details,
    pendingDestructiveAction,
    refreshDetails,
    roomId,
    working,
    t,
  ]);

  const proposalAuthor = destinationProposal
    ? details?.participants.find(
        (participant) =>
          participant.userId === destinationProposal.proposedByUserId,
      )
    : null;

  const pendingInvitations =
    details?.invitations.filter(
      (invitation) => invitation.status === 'invited',
    ) ?? [];

  const activeParticipants =
    details?.participants.filter(
      (participant) => participant.status === 'active',
    ) ?? [];

  const closePanel = useCallback(() => {
    setPanelOpen(false);
    setComposerMode('room');
    setSheetSnap('medium');
    setMapPicking(false);
    setError(null);
    onEndMapPick();
    onOpenChange(false);
  }, [onEndMapPick, onOpenChange]);

  // A newly active shared drive returns to the existing full map once.
  // Reopening details later remains a deliberate user action.
  useEffect(() => {
    if (!roomActive || !roomId) {
      compactActiveRoomRef.current = null;
      return;
    }
    if (compactActiveRoomRef.current === roomId) return;
    compactActiveRoomRef.current = roomId;
    setPanelOpen(false);
    setSheetSnap('collapsed');
  }, [roomActive, roomId]);

  const sheetVisible = panelOpen;
  const sheetPresented = sheetVisible || sheetRetained;

  useLayoutEffect(() => {
    if (sheetVisible) setSheetRetained(true);
  }, [sheetVisible]);

  const handleSheetHidden = useCallback(() => setSheetRetained(false), []);

  useLayoutEffect(() => {
    onPanelVisibilityChange(sheetPresented);
  }, [onPanelVisibilityChange, sheetPresented]);

  useEffect(
    () => () => onPanelVisibilityChange(false),
    [onPanelVisibilityChange],
  );

  const renderDestinationComposer = () => (
    <View style={styles.composer}>
      {!mapPicking ? <View style={styles.sheetHeader}>
        <NoxaMotionPressable accessibilityRole="button"
          accessibilityLabel={t("Back")}
          onPress={() => {
            if (composerMode === 'change-destination') {
              transitionComposerMode('room', 'back');
              setSheetSnap('medium');
            } else {
              setDraftDestination(null);
              closePanel();
            }
          }}
          style={styles.iconButton}>
          <Ionicons name="chevron-back" size={19} color={colors.text} />
        </NoxaMotionPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>
            {composerMode === 'change-destination'
              ? isHost
                ? t("CHANGE DESTINATION")
                : t("REQUEST DESTINATION")
              : t("DRIVE TOGETHER")}
          </Text>
          <Text style={styles.sheetTitle}>
            {composerMode === 'change-destination'
              ? t("Where should the room go next?")
              : t("Choose the destination first.")}
          </Text>
        </View>
      </View> : null}

      {mapPicking ? (
        <View style={styles.mapPickNotice}>
          <Ionicons name="location-outline" size={20} color={colors.primaryHover} />
          <View style={styles.flexCopy}>
            <Text numberOfLines={2} style={styles.mapPickTitle}>{t("Tap anywhere on the map")}</Text>
          </View>
          <NoxaMotionPressable accessibilityRole="button" onPress={cancelMapPick} style={styles.smallGhostButton}>
            <Text style={styles.smallGhostText}>{t("Cancel")}</Text>
          </NoxaMotionPressable>
        </View>
      ) : (
        <>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              autoCapitalize="words"
              autoCorrect={false}
              onChangeText={setSearchQuery}
              placeholder={t("Address, place or destination")}
              placeholderTextColor={colors.textQuiet}
              returnKeyType="search"
              style={styles.searchInput}
              value={searchQuery}
            />
            {searchingPlaces ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : searchQuery ? (
              <NoxaMotionPressable accessibilityRole="button" style={styles.searchClear}
                accessibilityLabel={t("Clear destination search")}
                onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </NoxaMotionPressable>
            ) : null}
          </View>

          <SecondaryAction
            icon="map-outline"
            onPress={beginMapPick}
            title={t("Pick on map")}
          />

          <ScrollView
            contentContainerStyle={styles.searchResults}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.searchResultsViewport}>
            {!searchQuery.trim() && eventDestinations.length ? (
              <>
                <Text style={styles.destinationSectionLabel}>{t("EVENTS")}</Text>
                {eventDestinations.slice(0, 6).map((eventDestination) => (
                  <NoxaMotionPressable accessibilityRole="button"
                    key={eventDestination.id ?? eventDestination.label}
                    onPress={() =>
                      void selectDestination(
                        {
                          latitude: eventDestination.latitude,
                          longitude: eventDestination.longitude,
                        },
                        eventDestination.label,
                      )
                    }
                    style={[
                      styles.placeRow,
                    ]}>
                    <View style={styles.placeIcon}>
                      <Ionicons name="calendar-outline" size={16} color={colors.primaryHover} />
                    </View>
                    <View style={styles.flexCopy}>
                      <Text numberOfLines={2} style={styles.placeTitle}>
                        {eventDestination.label}
                      </Text>
                      {eventDestination.subtitle ? (
                        <Text numberOfLines={1} style={styles.placeSubtitle}>
                          {eventDestination.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textQuiet} />
                  </NoxaMotionPressable>
                ))}
              </>
            ) : null}
            {searchResults.map((place) => (
              <NoxaMotionPressable accessibilityRole="button"
                key={place.id}
                onPress={() => choosePlace(place)}
                style={[
                  styles.placeRow,
                ]}>
                <View style={styles.placeIcon}>
                  <Ionicons name="location" size={16} color={colors.primaryHover} />
                </View>
                <View style={styles.flexCopy}>
                  <Text numberOfLines={2} style={styles.placeTitle}>
                    {place.label}
                  </Text>
                  {place.subtitle ? (
                    <Text numberOfLines={1} style={styles.placeSubtitle}>
                      {place.subtitle}
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textQuiet} />
              </NoxaMotionPressable>
            ))}
            {searchQuery.trim().length >= 2
              && !searchingPlaces
              && searchResults.length === 0 ? (
              <Text style={styles.emptyText}>{t("No matching destination found.")}</Text>
            ) : null}
          </ScrollView>
        </>
      )}
    </View>
  );

  const renderFriendComposer = () => {
    const source =
      composerMode === 'invite-drivers'
        ? availableInviteFriends
        : friends;
    const selectedCount = source.filter((friend) => selectedFriendIds.has(friend.id)).length;
    const title =
      composerMode === 'invite-drivers'
        ? t("Add drivers")
        : t("Add drivers to your trip");

    return (
      <View style={styles.composer}>
        <View style={styles.sheetHeader}>
          <NoxaMotionPressable accessibilityRole="button"
            accessibilityLabel={t("Back")}
            onPress={() => {
              if (composerMode === 'invite-drivers') {
                transitionComposerMode('room', 'back');
                setSheetSnap('medium');
              } else {
                transitionComposerMode('create-destination', 'back');
                setSheetSnap('medium');
              }
            }}
            style={styles.iconButton}>
            <Ionicons name="chevron-back" size={19} color={colors.text} />
          </NoxaMotionPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>{t("DRIVE TOGETHER")}</Text>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Text style={styles.sheetSubtitle}>
              {composerMode === 'invite-drivers'
                ? t("{count}/8 places occupied", { count: String(occupiedSlots) })
                : draftDestination?.label ?? t("Shared destination")}
            </Text>
          </View>
        </View>

        {composerMode === 'create-friends' && draftDestination ? (
          <View style={styles.noticeCard}>
            <Ionicons name="map-outline" size={18} color={colors.textMuted} />
            <View style={styles.flexCopy}>
              <Text style={styles.noticeTitle}>{t("Estimated route")}</Text>
              <Text style={styles.noticeBody}>
                {draftRoutePreview?.destination === draftDestination && draftRoutePreview.status === 'ready'
                  ? `${formatDriveDistance(draftRoutePreview.distanceMeters ?? null)} · ${formatDriveDuration(draftRoutePreview.durationSeconds ?? null)}`
                  : !canPreviewRoute ? t("Waiting for GPS")
                    : draftRoutePreview?.status === 'error' ? t("Route preview unavailable")
                      : t("Calculating route…")}
              </Text>
            </View>
            {draftRoutePreview?.status === 'loading' ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
          </View>
        ) : null}

        <NoxaMotionPressable
          accessibilityLabel={t("Quick add a driver")}
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/quick-connect',
              params: {
                mode: 'connect',
                returnTo: 'drive-together',
              },
            })
          }
          style={[
            styles.quickConnectFriendAction,
          ]}>
          <View style={styles.quickConnectFriendIcon}>
            <Ionicons name="scan-outline" size={19} color={colors.text} />
          </View>
          <View style={styles.flexCopy}>
            <Text style={styles.quickConnectFriendTitle}>{t("Quick add someone nearby")}</Text>
            <Text style={styles.quickConnectFriendMeta}>
              {t("Scan their temporary NOXA code")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={colors.textQuiet} />
        </NoxaMotionPressable>

        {friendsLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>{t("Loading friends…")}</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.friendList}
            showsVerticalScrollIndicator={false}
            style={styles.friendListViewport}>
            {source.map((friend) => {
              const selected = selectedFriendIds.has(friend.id);
              return (
                <NoxaMotionPressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: working }} accessibilityLabel={friend.displayName}
                  key={friend.id}
                  disabled={working}
                  onPress={() => toggleFriend(friend.id)}
                  style={[
                    styles.friendRow,
                    selected && styles.friendRowSelected,
                  ]}>
                  <FriendAvatar friend={friend} />
                  <View style={styles.flexCopy}>
                    <Text numberOfLines={1} style={styles.friendName}>
                      {friend.displayName}
                    </Text>
                    <Text numberOfLines={1} style={styles.friendMeta}>
                      {friend.username
                        ? `@${friend.username}`
                        : t("Mutual friend")}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.checkCircle,
                      selected && styles.checkCircleSelected,
                    ]}>
                    {selected ? (
                      <Ionicons name="checkmark" size={15} color={colors.text} />
                    ) : null}
                  </View>
                </NoxaMotionPressable>
              );
            })}
            {!source.length ? (
              <Text style={styles.emptyText}>
                {t("No available mutual friends right now.")}
              </Text>
            ) : null}
          </ScrollView>
        )}

        <View style={styles.stickyActions}>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
          {composerMode === 'create-friends' ? renderAutoShareChoice('create') : null}
          <PrimaryAction
            disabled={selectedCount < 1 || selectedCount > maxSelectableFriends || (composerMode === 'invite-drivers' && !isHost)}
            icon="paper-plane-outline"
            onPress={() => {
              if (composerMode === 'invite-drivers') {
                void inviteSelectedDrivers();
              } else {
                void createRoom();
              }
            }}
            title={t("Invite drivers: {count}", { count: String(selectedCount) })}
            working={working}
          />
        </View>
      </View>
    );
  };

  const renderAutoShareChoice = (key: string) => (
    <NoxaMotionPressable accessibilityRole="checkbox" accessibilityState={{ checked: autoShareChoice === key, disabled: working }}
      disabled={working} onPress={() => setAutoShareChoice(current => current === key ? null : key)}
      style={styles.autoShareChoice}>
      <View style={[styles.checkCircle, autoShareChoice === key && styles.checkCircleSelected]}>
        {autoShareChoice === key ? <Ionicons name="checkmark" size={16} color={colors.text} /> : null}
      </View>
      <View style={styles.flexCopy}>
        <Text style={styles.noticeTitle}>{t('Automatically share GPS during this drive')}</Text>
        <Text style={styles.privacyNote}>{t('Only active participants can see your precise location, including in the background. Stop sharing at any time.')}</Text>
      </View>
    </NoxaMotionPressable>
  );

  const renderInvite = () => (
    <View style={styles.roomContent}>
      <View style={styles.roomHeadline}>
        <View style={styles.liveBadge}>
          <Ionicons name="navigate" size={15} color={colors.primaryHover} />
        </View>
        <View style={styles.flexCopy}>
          <Text style={styles.eyebrow}>{t("DRIVE TOGETHER INVITE")}</Text>
          <Text numberOfLines={1} style={styles.roomTitle}>
            {t("{name} invited you", { name: invite?.hostDisplayName ?? "NOXA" })}
          </Text>
          <Text numberOfLines={2} style={styles.destinationText}>
            {invite?.destination?.label ?? t("Shared destination")}
          </Text>
        </View>
      </View>

      {invite ? renderAutoShareChoice(invite.invitationId) : null}
      <View style={styles.actionRow}>
        <SecondaryAction
          disabled={working}
          grow
          onPress={() => void declineInvite()}
          title={t("Decline")}
        />
        <PrimaryAction
          disabled={working}
          grow
          icon="navigate"
          onPress={() => void joinInvite()}
          title={t("Join lobby")}
          working={working}
        />
      </View>

      {error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
      <Text style={styles.privacyNote}>
        {t("Each driver gets their own route from their current position to the same destination.")}
      </Text>
    </View>
  );

  const renderRoom = () => {
    if (!details && roomId) {
      return (
        <View style={styles.loadingRoom}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.muted}>{t("Opening Drive Together…")}</Text>
        </View>
      );
    }

    const collapsed = sheetSnap === 'collapsed';
    const expanded = sheetSnap === 'expanded';
    const myDistance = navigation.projection?.remainingDistanceMeters ?? null;
    const nextTurnDistance =
      navigation.projection?.distanceToNextManeuverMeters ?? null;
    const nextInstruction =
      navigation.projection?.nextManeuver?.instruction ?? null;

    const header = (
      <View style={styles.roomHeadline}>
        <NoxaMotionPressable
          accessibilityRole="button"
          onPress={() =>
            setSheetSnap((current) =>
              current === 'collapsed' ? 'medium' : current)
          }
          style={styles.roomHeadlineMain}>
          <View style={[styles.liveBadge, roomActive && styles.liveBadgeActive]}>
            <Ionicons
              name={roomActive ? 'navigate' : 'time-outline'}
              size={16}
              color={roomActive ? colors.success : colors.primaryHover}
            />
          </View>
          <View style={styles.flexCopy}>
            <View style={styles.roomKickerRow}>
              <Text style={styles.eyebrow}>
                {roomActive
                  ? `${t('DRIVE TOGETHER')} · ${t(connectionLabel(connection))}`
                  : t("Drive Together lobby")}
              </Text>
              {roomActive && isSharingLocation ? (
                <Ionicons name="location" size={14} color={colors.success} accessibilityLabel={t('Group participants can see your GPS location')} />
              ) : null}
              {roomActive && myDistance !== null ? (
                <Text style={styles.myDistance}>
                  {navigation.projection?.arrived ? t("ARRIVED") : formatQuickRemainingDistance(myDistance)}
                </Text>
              ) : null}
            </View>
            <Text numberOfLines={1} style={styles.roomTitle}>
              {destination?.label ?? t("Choose a destination")}
            </Text>
            {roomActive && nextInstruction ? (
              <Text numberOfLines={1} style={styles.nextTurn}>
                {nextTurnDistance !== null
                  ? `${formatQuickRemainingDistance(nextTurnDistance)} · `
                  : ''}
                {nextInstruction}
              </Text>
            ) : (
              <Text numberOfLines={1} style={styles.destinationText}>
                {roomActive
                  ? navigation.status === 'locating' ? t("Waiting for GPS")
                    : navigation.status === 'routing' ? t("Calculating route…")
                    : navigation.status === 'rerouting' ? t("Recalculating route…")
                    : navigation.status === 'error' ? t("Route unavailable")
                    : `${t("Drivers")}: ${activeParticipants.length}/8`
                  : (lobbyReady ? t("Ready to start") : !destination ? t("Choose a destination")
                    : joinedDrivers >= 2 ? t("Waiting for host to start") : t("Waiting for drivers to join"))
                    + (collapsed ? ` · ${joinedDrivers}/8` : '')}
              </Text>
            )}
          </View>
          {collapsed ? (
            <Ionicons name="chevron-up" size={18} color={colors.textMuted} />
          ) : null}
        </NoxaMotionPressable>

        <NoxaMotionPressable
          accessibilityLabel={t("Hide Drive Together panel")}
          accessibilityRole="button"
          onPress={closePanel}
          style={[
            styles.roomCloseButton,
          ]}>
          <Ionicons name="chevron-down" size={19} color={colors.textMuted} />
        </NoxaMotionPressable>
      </View>
    );

    if (collapsed) {
      return <View style={styles.roomShell}>{header}</View>;
    }

    const body = (
      <>
        {!roomActive && details?.id === roomId ? (
          <View style={styles.section}>
            <LobbyLineup drivers={lineup} message={!destination ? t("Choose a destination")
              : isHost ? (lobbyReady ? t("Your group is ready. Start when you want to leave.")
                : t("Wait for at least one driver to join."))
              : t("Waiting for host to start")} />
            {isHost ? <PrimaryAction title={t("Start Drive Together")} icon="navigate" disabled={!lobbyReady} working={working} onPress={() => void startLobby()} /> : null}
          </View>
        ) : null}

        {roomActive && isSharingLocation ? (
          <View style={styles.noticeCard}>
            <Ionicons name="navigate-circle-outline" size={18} color={colors.primaryHover} />
            <View style={styles.flexCopy}>
              <Text style={styles.noticeTitle}>{t("Your location is shared")}</Text>
              <Text style={styles.noticeBody}>
                {t("Active participants can see your precise position until you stop sharing or the drive ends.")}
              </Text>
            </View>
            <NoxaMotionPressable
              accessibilityRole="button"
              accessibilityState={{ disabled: sharingLocation, busy: sharingLocation }}
              accessibilityLabel={t("Stop sharing my Drive Together location")}
              disabled={sharingLocation}
              onPress={() => void stopSharing()}
              style={styles.inlineButton}>
              {sharingLocation ? (
                <ActivityIndicator color={colors.text} size="small" />
              ) : (
                <Text style={styles.inlineButtonText}>{t("Stop")}</Text>
              )}
            </NoxaMotionPressable>
          </View>
        ) : null}

        {roomActive && !isSharingLocation ? (
          <View style={styles.noticeCard}>
            <Ionicons name="location-outline" size={18} color={colors.primaryHover} />
            <View style={styles.flexCopy}>
              <Text style={styles.noticeTitle}>
                {cleanupPending ? t("Location cleanup pending") : t("Share your location (optional)")}
              </Text>
              <Text style={styles.noticeBody}>
                {cleanupPending
                  ? t("Location publishing has stopped. Your last server position may still be visible until it expires. Retry cleanup when online.")
                  : t("Your location is hidden. Share it with active participants only if you choose. Updates continue in the background until you stop sharing or the drive ends.")}
              </Text>
            </View>
            {cleanupPending ? (
              <NoxaMotionPressable
                accessibilityRole="button"
                accessibilityState={{ disabled: sharingLocation, busy: sharingLocation }}
                accessibilityLabel={t("Retry clearing my last Drive Together location")}
                disabled={sharingLocation}
                onPress={() => void retryCleanup()}
                style={styles.inlineButton}>
                {sharingLocation ? (
                  <ActivityIndicator color={colors.text} size="small" />
                ) : (
                  <Text style={styles.inlineButtonText}>{t("Retry")}</Text>
                )}
              </NoxaMotionPressable>
            ) : (
              <NoxaMotionPressable
                accessibilityRole="button"
                accessibilityState={{ disabled: sharingLocation, busy: sharingLocation }}
                accessibilityLabel={t("Share my location with Drive Together participants")}
                disabled={sharingLocation}
                onPress={() => void enableSharing()}
                style={styles.inlineButton}>
                {sharingLocation ? (
                  <ActivityIndicator color={colors.text} size="small" />
                ) : (
                  <Text style={styles.inlineButtonText}>{t("Share")}</Text>
                )}
              </NoxaMotionPressable>
            )}
          </View>
        ) : null}

        {navigation.status === 'error' && navigation.error ? (
          <View style={styles.noticeCard}>
            <Ionicons name="warning-outline" size={18} color={colors.primaryHover} />
            <View style={styles.flexCopy}>
              <Text style={styles.noticeTitle}>{t("Route unavailable")}</Text>
              <Text style={styles.noticeBody}>{t(navigation.error)}</Text>
            </View>
            <NoxaMotionPressable accessibilityRole="button" onPress={navigation.retry} style={styles.inlineButton}>
              <Text style={styles.inlineButtonText}>{t("Retry")}</Text>
            </NoxaMotionPressable>
          </View>
        ) : null}

        {roomActive ? (
          <View style={styles.quickActions}>
            <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ selected: following }} accessibilityLabel={following ? t("Stop following the route") : t("Follow the route")}
              onPress={() => onFollowingChange(!following)}
              style={styles.quickAction}>
              <Ionicons
                name={following ? 'navigate' : 'navigate-outline'}
                size={18}
                color={following ? colors.primaryHover : colors.text}
              />
              <Text style={styles.quickActionText}>
                {following ? t("Following") : t("Follow")}
              </Text>
            </NoxaMotionPressable>

            <NoxaMotionPressable accessibilityRole="button"
              onPress={openDestinationComposer}
              style={styles.quickAction}>
              <Ionicons name="flag-outline" size={18} color={colors.text} />
              <Text style={styles.quickActionText}>
                {isHost ? t("Destination") : t("Request")}
              </Text>
            </NoxaMotionPressable>

            <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(occupiedSlots >= 8 || !isHost) }}
              disabled={occupiedSlots >= 8 || !isHost}
              onPress={openInviteComposer}
              style={[
                styles.quickAction,
                (occupiedSlots >= 8 || !isHost) && styles.actionDisabled,
              ]}>
              <Ionicons name="person-add-outline" size={18} color={colors.text} />
              <Text style={styles.quickActionText}>{t("Driver")}</Text>
            </NoxaMotionPressable>
          </View>
        ) : (
          <View style={styles.quickActions}>
            <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: !isHost || occupiedSlots >= 8 || working }}
              disabled={!isHost || occupiedSlots >= 8 || working}
              onPress={openInviteComposer}
              style={[styles.quickAction, (!isHost || occupiedSlots >= 8 || working) && styles.actionDisabled]}>
              <Ionicons name="person-add-outline" size={18} color={colors.text} />
              <Text style={styles.quickActionText}>{t("Add driver")}</Text>
            </NoxaMotionPressable>
            <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: !isHost || working }}
              disabled={!isHost || working} onPress={openDestinationComposer}
              style={[styles.quickAction, (!isHost || working) && styles.actionDisabled]}>
              <Ionicons name="flag-outline" size={18} color={colors.text} />
              <Text style={styles.quickActionText}>{t("Destination")}</Text>
            </NoxaMotionPressable>
          </View>
        )}

        {destinationProposal ? (
          <View style={styles.proposalCard}>
            <View style={styles.proposalIcon}>
              <Ionicons name="swap-horizontal" size={17} color={colors.primaryHover} />
            </View>
            <View style={styles.flexCopy}>
              <Text style={styles.proposalLabel}>
                {isHost ? t("DESTINATION REQUEST") : t("ROUTE CHANGE REQUESTED")}
              </Text>
              <Text numberOfLines={2} style={styles.proposalTitle}>
                {destinationProposal.label}
              </Text>
              <Text style={styles.proposalMeta}>
                {profileName(proposalAuthor?.profile)}
              </Text>
            </View>
            {isHost ? (
              <View style={styles.proposalActions}>
                <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: working, busy: working }} accessibilityLabel={t("Decline destination request")}
                  disabled={working}
                  onPress={() => void respondToProposal(false)}
                  style={styles.proposalButton}>
                  <Ionicons name="close" size={17} color={colors.textMuted} />
                </NoxaMotionPressable>
                <NoxaMotionPressable accessibilityRole="button" accessibilityState={{ disabled: working, busy: working }} accessibilityLabel={t("Accept destination request")}
                  disabled={working}
                  onPress={() => void respondToProposal(true)}
                  style={[styles.proposalButton, styles.proposalButtonAccept]}>
                  <Ionicons name="checkmark" size={17} color={colors.text} />
                </NoxaMotionPressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {expanded ? (
          <>
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t("Drivers")}</Text>
                <Text style={styles.sectionMeta}>
                  {roomActive
                    ? `${activeParticipants.length}/8`
                    : `${joinedDrivers}/8`}
                </Text>
              </View>

              {lineup.map((participant) => {
                const metric = participantMetrics.find(
                  (entry) => entry.userId === participant.userId,
                );
                return (
                  <View key={participant.userId} style={styles.participantRow}>
                    <View style={styles.participantAvatar}>
                      {participant.profile?.avatarUrl ? (
                        <Image
                          cachePolicy="memory-disk"
                          contentFit="cover"
                          source={{ uri: participant.profile.avatarUrl }}
                          style={styles.participantAvatarImage}
                        />
                      ) : (
                        <Text style={styles.participantInitial}>
                          {initials(profileName(participant.profile))}
                        </Text>
                      )}
                    </View>
                    <View style={styles.flexCopy}>
                      <Text numberOfLines={1} style={styles.participantName}>
                        {profileName(participant.profile)}
                        {participant.role === 'host' ? ` · ${t('Host')}` : ''}
                      </Text>
                      <Text style={styles.participantMeta}>
                        {participant.status === 'active'
                          ? t("In drive")
                          : t("Joined lobby")}
                      </Text>
                    </View>
                    {metric ? (
                      <Text style={styles.participantDistance}>
                        {metric.distanceLabel}
                      </Text>
                    ) : null}
                  </View>
                );
              })}

              {details?.invitations.filter(i => i.status === 'declined').map(declined => (
                <View key={declined.id} style={styles.participantRow}>
                  <View style={[styles.participantAvatar, styles.pendingAvatar]}><Ionicons name="close-outline" size={16} color={colors.textMuted} /></View>
                  <View style={styles.flexCopy}><Text numberOfLines={1} style={styles.participantName}>{profileName(declined.profile)}</Text><Text style={styles.participantMeta}>{t('Declined')}</Text></View>
                </View>
              ))}
              {pendingInvitations.map((pending) => (
                <View key={pending.id} style={styles.participantRow}>
                  <View style={[styles.participantAvatar, styles.pendingAvatar]}>
                    <Ionicons name="time-outline" size={16} color={colors.textMuted} />
                  </View>
                  <View style={styles.flexCopy}>
                    <Text numberOfLines={1} style={styles.participantName}>
                      {profileName(pending.profile)}
                    </Text>
                    <Text style={styles.participantMeta}>{t("Invited")}</Text>
                  </View>
                  {isHost && !roomActive ? <InviteShare id={pending.id} /> : null}
                </View>
              ))}
            </View>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {t(error)}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <NoxaMotionPressable
              accessibilityRole="button"
              onPress={() => setSheetSnap('expanded')}
              style={styles.driversSummary}>
              <View style={styles.flexCopy}>
                <Text style={styles.sectionTitle}>{t("Drivers")}</Text>
                <Text style={styles.driversSummaryMeta}>
                  {roomActive
                    ? `${activeParticipants.length}/8 · ${t('In drive')}`
                    : `${joinedDrivers}/8 ${t("Drivers")} · ${pendingInvitations.length} ${t("Invited")}`}
                </Text>
              </View>
              <Ionicons name="chevron-up" size={17} color={colors.textMuted} />
            </NoxaMotionPressable>
            {error ? (
              <Text accessibilityRole="alert" numberOfLines={2} style={styles.error}>
                {t(error)}
              </Text>
            ) : null}
          </>
        )}
      </>
    );
    return (
      <View style={styles.roomShell}>
        {header}
        <ScrollView
          contentContainerStyle={styles.roomScrollContent}
          showsVerticalScrollIndicator={false}
          style={styles.roomScroll}>
          {body}
        </ScrollView>
        {expanded ? (
          <View style={styles.roomFooter}>
            <SecondaryAction
              destructive
              disabled={working}
              icon={roomActive ? 'exit-outline' : 'trash-outline'}
              onPress={() => {
                if (roomActive || !isHost) finishActive();
                else cancelWaitingRoom();
              }}
              title={
                roomActive
                  ? isHost
                    ? t("End Drive Together")
                    : t("Leave Drive Together")
                  : isHost ? t("Cancel room") : t("Leave Drive Together")
              }
            />
          </View>
        ) : null}
      </View>
    );
  };

  const stageEntering =
    stageTransitionDirection === 'back'
      ? DRIVE_STAGE_BACK_ENTER
      : DRIVE_STAGE_FORWARD_ENTER;
  const stageExiting =
    stageTransitionDirection === 'back'
      ? DRIVE_STAGE_BACK_EXIT
      : DRIVE_STAGE_FORWARD_EXIT;

  const stageKey =
    composerMode === 'create-destination'
      ? 'create-destination'
      : composerMode === 'change-destination'
        ? 'change-destination'
        : composerMode === 'create-friends'
          ? 'create-friends'
          : composerMode === 'invite-drivers'
            ? 'invite-drivers'
            : invite
              ? 'invite'
              : roomId
                ? roomActive
                  ? 'room-active'
                  : details
                    ? 'room-waiting'
                    : 'room-loading'
                : 'empty';

  return (
    <>
      {roomActive && !sheetPresented && participantMetrics.some((entry) => !entry.self) ? (
        <DriveTogetherParticipantRail
          entries={participantMetrics.filter((entry) => !entry.self).slice(0, 3)}
          top={topOffset}
        />
      ) : null}

      {outcome && !sheetPresented && !invite ? <DriveOutcomeNotice outcome={outcome} top={topOffset}
        onStory={completedId ? () => router.push({ pathname: '/group-drives/[id]/summary', params: { id: completedId } }) : undefined} /> : null}
      {toast ? (
        <View pointerEvents="none" style={[styles.toast, { top: topOffset }]}>
          <Ionicons name="git-compare-outline" size={15} color={colors.text} />
          <Text numberOfLines={1} style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      {sheetPresented ? (
        <DriveTogetherSheet
          visible={sheetVisible}
          onHidden={handleSheetHidden}
          bottomInset={bottomInset}
          bottomOffset={bottomOffset}
          onSnapChange={setSheetSnap}
          topOffset={topOffset}
          snap={
            mapPicking
              ? 'collapsed'
              : sheetSnap
          }>
          <Animated.View
            entering={stageEntering}
            exiting={stageExiting}
            key={stageKey}
            style={styles.stage}>
            {composerMode === 'create-destination'
              || composerMode === 'change-destination'
              ? renderDestinationComposer()
              : composerMode === 'create-friends'
                || composerMode === 'invite-drivers'
                ? renderFriendComposer()
                : invite
                  ? renderInvite()
                  : roomId
                    ? renderRoom()
                    : (
                      <View style={styles.emptyComposer}>
                        <Text style={styles.eyebrow}>{t("DRIVE TOGETHER")}</Text>
                        <Text style={styles.sheetTitle}>{t("Choose a destination.")}</Text>
                        <PrimaryAction
                          icon="flag-outline"
                          onPress={() =>
                            transitionComposerMode('create-destination', 'forward')
                          }
                          title={t("Set destination")}
                        />
                      </View>
                    )}
          </Animated.View>
        </DriveTogetherSheet>
      ) : null}

      <NoxaConfirmationSheet
        body={t("Set {destination} as the shared destination for the current Drive Together room?", { destination: pendingExternalDestination?.label ?? t("this event") })}
        confirmDisabled={!roomId || !pendingExternalDestination}
        confirmTitle={isHost ? t("Set destination") : t("Request destination")}
        eyebrow={t("EVENT DESTINATION")}
        footnote={t("Each driver keeps their own route from their current position to the same shared destination.")}
        icon="calendar-outline"
        onCancel={() => setPendingExternalDestination(null)}
        onConfirm={() => {
          if (!roomId || !pendingExternalDestination || working) return;
          const next = {
            latitude: pendingExternalDestination.latitude,
            longitude: pendingExternalDestination.longitude,
            label: pendingExternalDestination.label,
          };
          setWorking(true);
          setError(null);
          void proposeQuickDriveDestination(roomId, next)
            .then(() => {
              setPendingExternalDestination(null);
              transitionComposerMode('room', 'back');
              setSheetSnap('medium');
              return refreshDetails(roomId);
            })
            .catch((destinationError) => {
              setError(
                destinationError instanceof Error
                  ? destinationError.message
                  : t("Event destination could not be applied."),
              );
            })
            .finally(() => setWorking(false));
        }}
        title={t("Drive Together to this event?")}
        visible={Boolean(pendingExternalDestination && roomId)}
      />

      <NoxaConfirmationSheet
        body={
          pendingDestructiveAction === 'cancel-room'
            ? t("The room and all pending invitations will be removed. No trip history will be saved.")
            : Boolean(details && details.hostId === details.currentUserId)
              ? t("This ends the shared drive for everyone. No trip history will be saved.")
              : t("You will leave the room and stop sharing your Drive Together location.")
        }
        busy={working}
        cancelTitle={
          pendingDestructiveAction === 'cancel-room'
            ? t("Keep room")
            : t("Cancel")
        }
        confirmTitle={
          pendingDestructiveAction === 'cancel-room'
            ? t("Cancel room")
            : Boolean(details && details.hostId === details.currentUserId)
              ? t("End")
              : t("Leave")
        }
        confirmVariant="danger"
        eyebrow={t("DRIVE TOGETHER")}
        icon={
          pendingDestructiveAction === 'cancel-room'
            ? 'trash-outline'
            : 'exit-outline'
        }
        onCancel={() => setPendingDestructiveAction(null)}
        onConfirm={confirmDestructiveAction}
        title={
          pendingDestructiveAction === 'cancel-room'
            ? t("Cancel Drive Together?")
            : Boolean(details && details.hostId === details.currentUserId)
              ? t("End Drive Together?")
              : t("Leave Drive Together?")
        }
        visible={pendingDestructiveAction !== null}
      />
    </>
  );
}

const styles = StyleSheet.create({
  searchClear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  flexCopy: {
    flex: 1,
    minWidth: 0,
  },
  pressed: {
    opacity: 0.78,
  },
  actionDisabled: {
    opacity: 0.42,
  },
  actionGrow: {
    flex: 1,
  },
  stage: {
    flex: 1,
    minHeight: 0,
  },
  composer: {
    flex: 1,
    gap: spacing.md,
  },
  roomContent: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  roomShell: {
    flex: 1,
    minHeight: 0,
    gap: spacing.sm,
  },
  roomScroll: {
    flex: 1,
    minHeight: 0,
  },
  roomScrollContent: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  roomFooter: {
    paddingTop: 2,
  },
  driversSummary: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: 'rgba(255,255,255,0.035)',
  },
  driversSummaryMeta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10.5,
  },
  emptyComposer: {
    gap: spacing.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  iconButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  eyebrow: {
    color: colors.textAccent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  sheetTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '900',
  },
  sheetSubtitle: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  searchBox: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  searchResultsViewport: {
    flex: 1,
    minHeight: 0,
  },
  searchResults: {
    gap: 6,
    paddingBottom: spacing.md,
  },
  destinationSectionLabel: {
    marginTop: spacing.xs,
    marginBottom: 4,
    paddingHorizontal: spacing.sm,
    color: colors.textQuiet,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  placeRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  placeIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  placeTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  placeSubtitle: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  mapPickNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  mapPickTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  mapPickBody: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  smallGhostButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  smallGhostText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
  },
  primaryAction: {
    minHeight: 46,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
  primaryActionText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  secondaryAction: {
    minHeight: 46,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  secondaryActionText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  destructiveAction: {
    borderColor: 'rgba(200,16,46,0.40)',
    backgroundColor: 'rgba(200,16,46,0.10)',
  },
  destructiveText: {
    color: colors.textAccent,
  },
  quickConnectFriendAction: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: 'rgba(255,255,255,0.035)',
  },
  quickConnectFriendIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  quickConnectFriendTitle: {
    color: colors.text,
    fontSize: 12.5,
    fontWeight: '900',
  },
  quickConnectFriendMeta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10.5,
  },
  friendListViewport: {
    flex: 1,
    minHeight: 0,
  },
  friendList: {
    gap: 7,
    paddingBottom: spacing.sm,
  },
  friendRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  friendRowSelected: {
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: colors.surfaceSoft,
  },
  friendAvatar: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  friendAvatarImage: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
  },
  friendAvatarText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
  },
  friendName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  friendMeta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  checkCircle: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  checkCircleSelected: {
    borderColor: colors.primaryHover,
    backgroundColor: colors.primary,
  },
  stickyActions: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  autoShareChoice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingVertical: spacing.xs },
  privacyNote: {
    color: colors.textMuted,
    fontSize: 10.5,
    lineHeight: 15,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  loadingRow: {
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingRoom: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 12,
  },
  emptyText: {
    paddingVertical: spacing.lg,
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  roomHeadline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 68,
  },
  roomHeadlineMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  roomCloseButton: {
    width: geometry.controlHeight.compact,
    height: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  liveBadge: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(200,16,46,0.10)',
  },
  liveBadgeActive: {
    backgroundColor: 'rgba(34,197,94,0.10)',
  },
  roomKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  roomTitle: {
    marginTop: 3,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '900',
  },
  destinationText: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  nextTurn: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
  },
  myDistance: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  noticeTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  noticeBody: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10.5,
    lineHeight: 15,
  },
  inlineButton: {
    minWidth: 64,
    minHeight: geometry.controlHeight.compact,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  inlineButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
  },
  quickActions: {
    flexDirection: 'row',
    gap: 7,
  },
  quickAction: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
  },
  quickActionText: {
    color: colors.text,
    fontSize: 10.5,
    fontWeight: '800',
  },
  proposalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(200,16,46,0.34)',
    backgroundColor: 'rgba(200,16,46,0.08)',
  },
  proposalIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(200,16,46,0.12)',
  },
  proposalLabel: {
    color: colors.textAccent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  proposalTitle: {
    marginTop: 2,
    color: colors.text,
    fontSize: 12.5,
    fontWeight: '800',
  },
  proposalMeta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10.5,
  },
  proposalActions: {
    flexDirection: 'row',
    gap: 6,
  },
  proposalButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  proposalButtonAccept: {
    backgroundColor: colors.primary,
  },
  section: {
    gap: 4,
    paddingTop: spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingBottom: 4,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '900',
  },
  sectionMeta: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
  },
  participantRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 4,
  },
  participantAvatar: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },
  participantAvatarImage: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
  },
  participantInitial: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '900',
  },
  pendingAvatar: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  participantName: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  participantMeta: {
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 10,
    textTransform: 'capitalize',
  },
  participantDistance: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  error: {
    color: colors.textAccent,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '78%',
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(10,10,14,0.96)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    ...shadows.card,
  },
  toastText: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 11.5,
    fontWeight: '800',
  },
});
