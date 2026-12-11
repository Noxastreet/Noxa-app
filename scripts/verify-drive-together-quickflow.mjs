#!/usr/bin/env node

import fs from 'node:fs';

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exitCode = 1;
  }
}

const quickMigration = fs.readFileSync(
  'supabase/migrations/20260927120358_drive_together_quickflow.sql',
  'utf8',
);
const destinationMigration = fs.readFileSync(
  'supabase/migrations/20260928154656_drive_together_shared_destination.sql',
  'utf8',
);
const arrivalGuardMigration = fs.readFileSync(
  'supabase/migrations/20261001090038_guard_quick_drive_arrival.sql',
  'utf8',
);
const invitationRejoinMigration = fs.readFileSync('supabase/migrations/20261211001414_pre_release_audit_fixes.sql', 'utf8');
const api = fs.readFileSync('src/features/group-drive/api.ts', 'utf8');
const layer = fs.readFileSync(
  'src/features/group-drive/DriveTogetherMapLayer.tsx',
  'utf8',
);
const navigation = fs.readFileSync(
  'src/features/group-drive/runtime/useQuickDriveNavigation.ts',
  'utf8',
);
const quickRoomRealtime = fs.readFileSync(
  'src/features/group-drive/runtime/quickRoomRealtime.ts',
  'utf8',
);
const sheet = fs.readFileSync(
  'src/features/group-drive/components/DriveTogetherSheet.tsx',
  'utf8',
);
const participantRail = fs.readFileSync(
  'src/features/group-drive/components/DriveTogetherParticipantRail.tsx',
  'utf8',
);
const mapRuntime = fs.readFileSync(
  'src/features/mapbox/MapboxLiveMap.tsx',
  'utf8',
);
const map = fs.readFileSync('app/(tabs)/index.tsx', 'utf8');
const bridge = fs.readFileSync(
  'src/features/notifications/PushNotificationBridge.tsx',
  'utf8',
);
const notifications = fs.readFileSync('app/notifications.tsx', 'utf8');

assert(
  /add column if not exists drive_mode text not null default 'planned'/.test(quickMigration)
    && /drive_mode in \('planned', 'quick'\)/.test(quickMigration),
  'Quick Drive must remain additive to the existing drive_sessions table.',
);
assert(
  !/^as \$$/m.test(destinationMigration) && !/^\$;$/m.test(destinationMigration),
  'Shared-destination PL/pgSQL dollar quotes must remain balanced.',
);
assert(
  /destination_latitude/.test(destinationMigration)
    && /destination_longitude/.test(destinationMigration)
    && /destination_version/.test(destinationMigration)
    && /proposed_destination_by/.test(destinationMigration),
  'Quick rooms must persist one canonical shared destination and one pending proposal.',
);
assert(
  /function public\.noxa_create_quick_drive_with_destination/.test(destinationMigration)
    && /target_count < 1 or target_count > 7/.test(destinationMigration)
    && /Drive Together supports 2 to 8 drivers/.test(destinationMigration)
    && /Drive Together requires mutual friends/.test(destinationMigration),
  'Destination-first room creation must enforce mutual friends and the 2-8 driver limit.',
);
assert(
  /function public\.noxa_invite_quick_drive_user/.test(destinationMigration)
    && /current_session\.status not in \('draft', 'active'\)/.test(destinationMigration),
  'Quick rooms must support host late-invite while waiting or active.',
);
assert(
  /function public\.noxa_respond_to_drive_invitation/.test(destinationMigration)
    && /current_session\.drive_mode = 'quick'/.test(destinationMigration)
    && /current_session\.status not in \('draft', 'active'\)/.test(destinationMigration)
    && /case when current_session\.status = 'active' then 'active' else 'accepted' end/.test(destinationMigration),
  'Quick invitation acceptance must support first join and late join without a Start step.',
);
assert(
  /function public\.noxa_propose_quick_drive_destination/.test(destinationMigration)
    && /function public\.noxa_respond_quick_drive_destination_proposal/.test(destinationMigration)
    && /Only the Drive Together host can approve a destination/.test(destinationMigration),
  'Any active participant may request a destination and the host must own approval.',
);
assert(
  /remaining_distance_meters/.test(destinationMigration)
    && /route_destination_version/.test(destinationMigration)
    && /function public\.noxa_upsert_quick_drive_navigation_progress/.test(destinationMigration),
  'Each participant must publish only their own remaining distance for the current destination version.',
);
assert(
  /on conflict \(drive_session_id, user_id\) do update/.test(invitationRejoinMigration)
    && /status in \('left', 'removed'\)/.test(invitationRejoinMigration)
    && /is_authorized_rejoin/.test(invitationRejoinMigration)
    && /invitation\.status = 'invited'/.test(invitationRejoinMigration)
    && /joined_at = now\(\)/.test(invitationRejoinMigration),
  'A departed driver may rejoin only after a new pending invitation from the room host, reusing the existing participant row.',
);
assert(
  /roomIdRef\.current = nextRoomId/.test(layer)
    && /detailsRequestIdRef\.current \+= 1/.test(layer)
    && /requestId === detailsRequestIdRef\.current && roomIdRef\.current === id/.test(layer)
    && /if \(!isCurrentRoomRequest\(\)\) return null/.test(layer),
  'A late details response from a previous Drive Together room must never overwrite or clear the current room.',
);
assert(
  /if \(roomIdRef\.current !== id\) return null/.test(layer)
    && /if \(roomIdRef\.current === nextRoomId\) return/.test(layer)
    && /isCurrentRoomSubscription = \(\) => !disposed && roomIdRef\.current === roomId/.test(layer)
    && /if \(isCurrentRoomSubscription\(\)\) setRoomState\(state\)/.test(layer)
    && /if \(isCurrentRoomSubscription\(\)\) clearRoom\(\)/.test(layer),
  'An obsolete room subscription or request must not affect a newer room; same-room focus must not invalidate an in-flight request.',
);

assert(
  /all_arrived/.test(destinationMigration)
    && /delete from public\.drive_sessions/.test(destinationMigration)
    && /drive_mode = 'quick'/.test(destinationMigration),
  'Quick rooms must auto-end ephemerally with no retained trip history.',
);
assert(
  /create or replace function private\.noxa_prepare_drive_location_state\(\)/.test(arrivalGuardMigration)
    && /direct_destination_meters > 75/.test(arrivalGuardMigration)
    && /new\.status := 'moving'/.test(arrivalGuardMigration)
    && /new\.remaining_distance_meters := greatest/.test(arrivalGuardMigration),
  'Server state must reject impossible arrived rows that are geographically far from the shared destination.',
);
assert(
  /function public\.noxa_start_drive/.test(
    fs.readFileSync('supabase/migrations/20260819201500_group_drive_phase_1_lobby_safety.sql', 'utf8'),
  ),
  'The existing planned Group Drive start contract must remain present.',
);
assert(
  /export async function createQuickDriveRoom/.test(api)
    && /export async function inviteQuickDriveUser/.test(api)
    && /export async function proposeQuickDriveDestination/.test(api)
    && /export async function publishQuickDriveNavigationProgress/.test(api)
    && /export async function findMyHostedQuickDriveId/.test(api),
  'Shared-destination Drive Together client APIs are incomplete.',
);
assert(
  /subscribeToQuickDriveRoomState/.test(layer)
    && /subscribeToActiveDriveRealtime/.test(layer)
    && /startGroupDriveLocationSession/.test(layer)
    && /groupDriveLocations/.test(layer)
    && /useQuickDriveNavigation/.test(layer),
  'Home/Map must reuse the existing Group Drive room, realtime, and location runtimes.',
);
assert(
  /DriveTogetherSheet/.test(layer)
    && /DriveTogetherParticipantRail/.test(layer)
    && /createQuickDriveRoom/.test(layer)
    && /composerMode === 'create-destination'/.test(layer),
  'Drive Together must be destination-first and controlled from one map bottom sheet.',
);
assert(
  /sheetSnap === 'collapsed'/.test(layer)
    && /sheetSnap === 'expanded'/.test(layer)
    && /return <View style=\{styles\.roomShell\}>\{header\}<\/View>/.test(layer),
  'Collapsed, medium, and expanded Drive Together states must render intentionally instead of clipping one oversized tree.',
);
assert(
  /Cancel Drive Together\?/.test(layer)
    && /cancelDrive\(roomId\)[\s\S]*then\(\(cancelled\)/.test(layer)
    && /if \(!cancelled\)/.test(layer),
  'Cancel room must confirm, validate the backend result, and fail visibly instead of clearing UI optimistically.',
);
assert(
  /onPanelVisibilityChange\(sheetPresented\)/.test(layer)
    && /!exclusiveDriveChrome && selectedEvent/.test(map),
  'Drive Together must suppress competing event/route cards while its panel is visible.',
);
assert(
  /const \[panelOpen, setPanelOpen\] = useState\(false\)/.test(layer)
    && /const sheetVisible = panelOpen/.test(layer)
    && !/Boolean\(roomId\)[\s\S]{0,80}sheetVisible/.test(layer),
  'Recovering an existing Drive Together room must not auto-open the bottom sheet.',
);
assert(
  /setPanelOpen\(true\)[\s\S]{0,500}if \(roomId \|\| invite\)/.test(layer)
    && /setPanelOpen\(false\)/.test(layer)
    && /Hide Drive Together panel/.test(layer),
  'Drive Together panel visibility must be an explicit user-controlled state.',
);
assert(
  /useNavigation/.test(map)
    && /const exclusiveDriveChrome =[\s\S]{0,180}driveTogetherPanelVisible[\s\S]{0,120}Boolean\(driveTogetherNavigation\)[\s\S]{0,120}isRouteFocusMode/.test(map)
    && /tabBarStyle: hideRootTabs \? \{ display: "none" \} : undefined/.test(map),
  'Root navigation must hide while Drive Together or focused navigation owns the bottom chrome.',
);
assert(
  /PanResponder/.test(sheet)
    && /'collapsed' \| 'medium' \| 'expanded'/.test(sheet),
  'Drive Together sheet must expose collapsed, medium, and expanded interactive states.',
);
assert(
  /topOffset: number/.test(sheet)
    && /bottomInset: number/.test(sheet)
    && /windowHeight - topOffset - floatingBottom/.test(sheet)
    && /COLLAPSED_HEIGHT = 108/.test(sheet)
    && /left: Math\.max\(insets\.left, geometry\.sheet\.floatingInset\)/.test(sheet)
    && /right: Math\.max\(insets\.right, geometry\.sheet\.floatingInset\)/.test(sheet),
  'Drive Together must use a compact floating map sheet that respects safe-area chrome.',
);
assert(
  /distanceLabel/.test(participantRail)
    && !/behind|ahead/i.test(participantRail),
  'Participant rail must show destination distance, never inter-driver distance.',
);
assert(
  /calculateDriveRoute/.test(navigation)
    && /projectQuickNavigation/.test(navigation)
    && /updateQuickRerouteState/.test(navigation)
    && /nextManeuver/.test(
      fs.readFileSync('src/features/group-drive/runtime/quickNavigation.ts', 'utf8'),
    ),
  'Each device must calculate its own route, maneuver progress, and reroute state.',
);
assert(
  /distanceToPreparedRouteEndMeters/.test(
    fs.readFileSync('src/features/group-drive/runtime/quickNavigation.ts', 'utf8'),
  )
    && /Math\.max\([\s\S]*projection\.remainingMeters[\s\S]*directDestinationMeters/.test(
      fs.readFileSync('src/features/group-drive/runtime/quickNavigation.ts', 'utf8'),
    )
    && /arrived:\s*isConfirmedNavigationArrival\(route, projection, location, target, QUICK_DRIVE_ARRIVAL_METERS\)/.test(
      fs.readFileSync('src/features/group-drive/runtime/quickNavigation.ts', 'utf8'),
    ),
  'Drive Together arrival must be gated by physical distance to the destination, not route projection alone.',
);

const quickNavigationRuntime = fs.readFileSync('src/features/group-drive/runtime/quickNavigation.ts', 'utf8');
assert(
  /if \(maneuver\.type === 'depart'\) continue;/.test(quickNavigationRuntime)
    && /progress === null \|\| progress < progressFraction/.test(quickNavigationRuntime),
  'Departure and passed maneuvers must not freeze the next-turn instruction.',
);
assert(
  !/return 'ARRIVED'/.test(quickNavigationRuntime.slice(quickNavigationRuntime.indexOf('export function formatQuickRemainingDistance')))
    && /navigation\.projection\?\.arrived \? t\("ARRIVED"\) : formatQuickRemainingDistance\(myDistance\)/.test(layer),
  'Only confirmed arrival may display ARRIVED; turn distance is always numeric.',
);
assert(
  /const ownNavigationLocation = useMemo\(\(\) => currentLocation[\s\S]{0,420}accuracy: currentLocation\.accuracy,[\s\S]{0,120}timestamp: currentLocation\.timestamp,[\s\S]{0,100}: null, \[currentLocation\]\)/.test(layer),
  'Local Drive Together navigation must never depend on delayed shared server positions.',
);

assert(
  /const routeTarget = useMemo<RouteTarget \| null>/.test(navigation)
    && /\[destinationVersion, destinationLatitude, destinationLongitude\]/.test(navigation)
    && /destinationRef\.current = routeTarget;\s*resetRoute\(\)/.test(navigation)
    && /const publishProgressRef = useRef\(publishProgress\)/.test(navigation),
  'Equivalent shared destinations and publishing-consent changes must not restart local navigation.',
);
assert(
  /routeGenerationRef\.current \+= 1;[\s\S]{0,200}routingPromiseRef\.current = null;/.test(navigation)
    && /generation !== routeGenerationRef\.current/.test(navigation)
    && /if \(routingPromiseRef\.current\) return;/.test(navigation)
    && /if \(!location\) \{[\s\S]{0,320}setProjection\(null\);[\s\S]{0,80}setStatus\('locating'\)/.test(navigation),
  'Obsolete routes must not overwrite current state; GPS loss must suppress old progress.',
);
assert(
  /lastRouteAttemptAtRef\.current = Date\.now\(\)/.test(navigation)
    && /Date\.now\(\) - lastRouteAttemptAtRef\.current >= QUICK_DRIVE_REROUTE_COOLDOWN_MS/.test(navigation),
  'Automatic route retries must have a bounded request cadence.',
);

assert(
  !/watchLocalNavigationLocation|readLocalNavigationLocation|watchPositionAsync|startLocationUpdatesAsync/.test(navigation),
  'Quick navigation must not create a second GPS watcher or background location task.',
);
assert(
  /postgres_changes/.test(quickRoomRealtime)
    && /table: 'drive_sessions'/.test(quickRoomRealtime)
    && /ROOM_RECONCILE_MS = 5_000/.test(quickRoomRealtime),
  'Room destination/state sync must use Realtime with a reconciliation fallback.',
);
assert(
  !/MapboxLiveMapCompat/.test(layer)
    && !/Location\.startLocationUpdatesAsync/.test(layer)
    && !/TaskManager\.defineTask/.test(layer),
  'Drive Together layer must not create a second MapView or GPS/background task.',
);
assert(
  /routeDestination/.test(mapRuntime)
    && /isDestinationPicking/.test(mapRuntime)
    && /onMapPress/.test(mapRuntime),
  'The existing Mapbox MapView must own destination rendering and map picking.',
);
assert(
  /lineColor:\s*colors\.routeActive/.test(mapRuntime)
    && /lineWidth:\s*8\.5/.test(mapRuntime)
    && /id="noxa-route-casing"[\s\S]{0,160}slot="top"[\s\S]{0,160}lineEmissiveStrength:\s*1/.test(mapRuntime)
    && /id="noxa-route-line"[\s\S]{0,160}slot="top"[\s\S]{0,160}lineEmissiveStrength:\s*1/.test(mapRuntime)
    && /routeActive:\s*'#FF1744'/.test(
      fs.readFileSync('src/theme/colors.ts', 'utf8'),
    ),
  'Active navigation routes must use the high-visibility bright-red route treatment.',
);
assert(
  /driveTogetherFollowSessionRef/.test(map)
    && /driveTogetherOwnsNavigation = Boolean\(driveTogetherNavigation\)/.test(map)
    && /effectiveRouteMode = driveTogetherOwnsNavigation \|\| isRouteMode/.test(map)
    && /enteringDrive[\s\S]*setIsDriveTogetherFollowing\(true\)/.test(map),
  'Drive Together must enter user-follow camera mode without fitting distant participants.',
);
assert(
  /function DriveTogetherNavigationChrome/.test(map)
    && /Recenter Drive Together navigation/.test(map)
    && /setIsDriveTogetherFollowing\(true\)/.test(map)
    && /!driveTogetherPanelVisible && !driveTogetherNavigation/.test(map),
  'Drive Together must expose navigation chrome and restore follow mode after a manual map pan.',
);
assert(
  /followPadding=\{\{[\s\S]{0,180}paddingTop: isRouteMode \? 220 : 100[\s\S]{0,180}paddingBottom: isRouteMode \? 110 : 100/.test(mapRuntime)
    && /followUserMode=\{isRouteMode && useCourseBearing \? UserTrackingMode\.FollowWithCourse : UserTrackingMode\.Follow\}/.test(mapRuntime)
    && /followUserLocation=\{followUserLocation && Boolean\(driverLocation\) && !nativeFollowSuspended\}/.test(mapRuntime)
    && /COURSE_BEARING_ENTER_SPEED_MPS = 1\.5/.test(mapRuntime)
    && /COURSE_BEARING_EXIT_SPEED_MPS = 0\.8/.test(mapRuntime),
  'Driving camera must position the puck lower with forward screen space, follow course at driving speed, and avoid unstable course at rest.',
);

assert(
  /DriveTogetherMapLayer/.test(map)
    && /accessibilityLabel=(?:"Drive Together"|\{t\(["']Drive Together["']\)\})/.test(map)
    && /setDriveTogetherOpen\(true\)/.test(map)
    && /for \(const driver of driveTogetherDrivers\) merged\.set\(driver\.user_id, driver\)/.test(map)
    && /routeDestination=\{driveTogetherNavigation\?\.destination/.test(map),
  'Home/Map must own the Drive Together entry, participant markers, route, and destination pin.',
);
assert(
  !/accessibilityLabel=(?:"Group Drives"|\{t\(["']Group Drives["']\)\})[\s\S]{0,300}router\.push\("\/group-drives"\)/.test(map),
  'Home/Map must not send the primary Drive Together action into the legacy wizard.',
);
assert(
  /pathname: '\/\(tabs\)'[\s\S]*driveInvitationId/.test(bridge),
  'Native drive-invitation pushes must reopen Home/Map.',
);
assert(
  /item\.kind === 'drive'[\s\S]*pathname: '\/\(tabs\)'[\s\S]*driveInvitationId/.test(notifications),
  'In-app drive invitations must reopen Home/Map.',
);
assert(
  /item\.kind === 'crew' \|\| item\.kind === 'drive'/.test(notifications)
    && /respondToDriveInvitation\(item\.sourceId, accept\)/.test(notifications)
    && /getDriveInvitationPreview\(item\.sourceId\)/.test(notifications),
  'Drive Together invitations in Activity must perform a real backend Accept/Decline.',
);
assert(
  /useFocusEffect/.test(layer)
    && /findMyActiveQuickDriveId\(\)/.test(layer)
    && /findMyHostedQuickDriveId\(\)/.test(layer)
    && /getPendingQuickDriveInvitation\(\)/.test(layer),
  'Home/Map must recover active, hosted-waiting, and invited quick rooms on focus.',
);
assert(
  fs.existsSync('app/group-drives/details.tsx')
    && fs.existsSync('app/group-drives/route.tsx')
    && fs.existsSync('app/group-drives/[id].tsx'),
  'Legacy planned Group Drive flow must remain available as a reversible fallback.',
);

assert(
  /inviteBusyRef\.current = true;[\s\S]*createQuickDriveRoom/.test(layer),
  "Room creation must reject duplicate in-flight submissions.",
);

assert(
  /await inviteQuickDriveUser\(roomId, userId\);[\s\S]{0,350}next\.delete\(userId\)/.test(layer),
  "Successful invitations must be removed from retry selection.",
);

assert(
  /catch \(inviteError\) \{[\s\S]{0,250}await refreshDetails\(roomId\)/.test(layer),
  "Invitation failure must reconcile server state before retry.",
);

assert(
  /const selectedCount = source\.filter[\s\S]*disabled=\{selectedCount < 1 \|\| selectedCount > maxSelectableFriends/.test(layer),
  "Invitation action must count only visible eligible friends and respect capacity.",
);

assert(
  /\{error \? <Text accessibilityRole="alert" style=\{styles\.error\}>\{t\(error\)\}<\/Text> : null\}\s*\{composerMode === 'create-friends'/.test(layer),
  "Invitation composer must display request failures.",
);

assert(
  /if \(!isHost \|\| !roomId \|\| occupiedSlots >= 8 \|\| working\) return;/.test(layer),
  "Only the host may open invitations when capacity is available.",
);

assert(
  /const exclusiveDriveChrome =\s*driveTogetherPanelVisible \|\| driveTogetherOpen \|\| Boolean\(driveTogetherNavigation\) \|\| isRouteFocusMode;/.test(map) && /const hideRootTabs = exclusiveDriveChrome \|\| contextualPanelVisible \|\| contextualPanelRetained;/.test(map),
  "Root tabs must yield immediately to a requested Drive Together panel.",
);

assert(
  /useLayoutEffect\(\(\) => \{\s*navigation\.setOptions\(\{\s*tabBarStyle: hideRootTabs[\s\S]{0,130}\}, \[hideRootTabs, navigation\]\);/.test(map),
  "Root tab options must update during layout without cleanup on every visibility change.",
);

assert(
  /\{selectedDriverId && selectedDriver && !exclusiveDriveChrome \? \(/.test(map),
  "Driver card must not overlap exclusive bottom chrome.",
);

assert(
  /useLayoutEffect\(\(\) => \{\s*onPanelVisibilityChange\(sheetPresented\);/.test(layer),
  "Retained sheet must own bottom chrome until exit completes.",
);

assert(
  /const available = Math\.max\(0, windowHeight - topOffset - floatingBottom\);[\s\S]{0,380}const medium = Math\.min\(expanded,/.test(sheet),
  "All sheet snap heights must fit the current viewport.",
);

assert(
  /accessibilityActions=\{\[\{ name: 'increment' \}, \{ name: 'decrement' \}\]\}/.test(sheet),
  "Sheet handle must expose accessible snap adjustments.",
);

if (!process.exitCode) {
  console.log('Drive Together shared-destination static contract passed.');
}

// New builds opt into the manual lobby. Historical migration assertions above
// intentionally preserve legacy clients' first-join behavior.
assert(
  /noxa_create_quick_lobby_with_destination/.test(api)
    && /noxa_start_quick_lobby/.test(api)
    && /findMyJoinedQuickDriveLobbyId\(\)/.test(layer),
  'Manual lobby creation, host start and waiting guest recovery must be wired.',
);
assert(
  /const lobbyReady = Boolean\(!roomActive && isHost && destination && joinedDrivers >= 2\)/.test(layer)
    && /title=\{t\("Start Drive Together"\)\}[\s\S]{0,150}onPress=\{\(\) => void startLobby\(\)\}/.test(layer)
    && /if \(!roomId \|\| !lobbyReady \|\| working \|\| inviteBusyRef\.current\) return/.test(layer),
  'Only a ready host can issue a single explicit Start action.',
);
assert(
  /if \(roomActive \|\| !isHost\) finishActive\(\)/.test(layer)
    && /if \(working \|\| \(!roomActive && !isHost\)\) return/.test(layer),
  'Waiting guests must be able to leave and cannot change the destination before start.',
);
assert(
  /active: Boolean\(roomId && roomActive && destination\)/.test(layer)
    && /verifiedActive/.test(layer),
  'Navigation and location sharing must remain gated on active room state.',
);
console.log('Explicit lobby UI contract passed.');
