import fs from 'node:fs';

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exitCode = 1;
  }
}

const source = fs.readFileSync('app/notifications.tsx', 'utf8');

assert(
  /useCallback, useMemo, useRef, useState/.test(source),
  'Notifications must keep a request sequence ref.',
);
assert(
  /const requestIdRef = useRef\(0\)/.test(source),
  'Notifications must track the newest load request.',
);
assert(
  /const requestId = \+\+requestIdRef\.current/.test(source),
  'Each notifications load must receive a monotonic request id.',
);
assert(
  /Promise\.all\([\s\S]*listMyGroupDrives\(\)[\s\S]*\]\)/.test(source),
  'Group Drive inbox loading must run with the primary activity requests.',
);
assert(
  !/listMyGroupDrives\(\)\.catch\(\(\) => \[\]\)/.test(source),
  'Group Drive loading failures must not be translated into an empty inbox.',
);
assert(
  /if \(requestId !== requestIdRef\.current\) return;[\s\S]*setActivities\(/.test(source),
  'Only the newest request may publish activity state.',
);
assert(
  /catch \{[\s\S]*if \(requestId !== requestIdRef\.current\) return;[\s\S]*setErrorMessage/.test(source),
  'A stale failed request must not overwrite newer state with an error.',
);
assert(
  /finally \{[\s\S]*if \(requestId === requestIdRef\.current\)[\s\S]*setIsLoading\(false\)[\s\S]*setIsRefreshing\(false\)/.test(source),
  'Only the newest request may clear loading indicators.',
);

const pushBridge = fs.readFileSync('src/features/notifications/PushNotificationBridge.tsx', 'utf8');
const pushNotifications = fs.readFileSync('src/lib/pushNotifications.ts', 'utf8');
const eventChatPushMigration = fs.readFileSync(
  'supabase/migrations/20261003084115_add_event_chat_push_notifications.sql',
  'utf8',
);

assert(
  /addPushTokenListener\(\(devicePushToken\) => \{[\s\S]*refreshCurrentPushDevice\(devicePushToken\)/.test(pushBridge),
  'Push-token listener must reuse the emitted device token instead of fetching it again.',
);
assert(
  /getExpoPushTokenAsync\(\{[\s\S]*devicePushToken/.test(pushNotifications),
  'Push-token refresh must pass the emitted device token to Expo token lookup to avoid recursive listener events.',
);
assert(
  /pendingRegistration[\s\S]*pendingRegisteredExpoPushToken[\s\S]*pendingRegisteredAccessToken/.test(pushNotifications),
  'Push-device registration must deduplicate an identical in-flight registration.',
);

assert(
  /event_chat_id[\s\S]*pathname: '\/event-chat'/.test(pushBridge),
  'Event Chat push taps must open the exact Event Chat before generic event routing.',
);
assert(
  /'event_chat_message'/.test(eventChatPushMigration)
    && /after insert on public\.event_messages/.test(eventChatPushMigration)
    && /event_attendees\.user_id <> new\.sender_id/.test(eventChatPushMigration)
    && /'messages'/.test(eventChatPushMigration)
    && /'event_chat_id', new\.event_id/.test(eventChatPushMigration),
  'Event Chat messages must enqueue message-category pushes for other event participants only.',
);


assert(
  pushBridge.indexOf('const driveInvitationId =') < pushBridge.indexOf('const actorId ='),
  'Drive invitations must take precedence over a generic actor link.',
);
assert(
  pushBridge.indexOf("=== 'crew_invite'") < pushBridge.indexOf('const crewId =')
    && /=== 'crew_invite'\) \{\s*router.push\('\/notifications'\)/.test(pushBridge),
  'Crew invitations must open the actionable inbox rather than generic crew details.',
);
assert(
  /AppState\.addEventListener\('change'[\s\S]*refreshCurrentPushDevice\(\)/.test(pushBridge),
  'Foreground resume must retry push registration after permission or network changes.',
);
const registerStart = pushNotifications.indexOf('export async function registerCurrentPushDevice()');
const registerEnd = pushNotifications.indexOf('export async function refreshCurrentPushDevice(', registerStart);
const registerBody = pushNotifications.slice(registerStart, registerEnd);
assert(
  registerBody.indexOf('await registerExpoToken(') >= 0
    && registerBody.indexOf('await registerExpoToken(') < registerBody.indexOf('await syncUpcomingEventReminders(')
    && /syncUpcomingEventReminders\(session.user.id\)\.catch/.test(registerBody),
  'Remote registration must not depend on local event reminder success.',
);
const settingsScreen = fs.readFileSync('app/notification-settings.tsx', 'utf8');
const settings = fs.readFileSync('app/settings.tsx', 'utf8');
const layout = fs.readFileSync('app/_layout.tsx', 'utf8');
assert(
  /requestAndRegisterCurrentPushDevice\(\)/.test(settingsScreen) && /Linking.openSettings\(\)/.test(settingsScreen),
  'Dedicated settings must expose explicit push permission recovery.',
);


const bell = fs.readFileSync('src/features/notifications/NotificationBell.tsx', 'utf8');
const history = fs.readFileSync('src/features/notifications/NotificationHistory.tsx', 'utf8');
const preferences = fs.readFileSync('src/features/notifications/NotificationPreferencesPanel.tsx', 'utf8');
const map = fs.readFileSync('app/(tabs)/index.tsx', 'utf8');
assert(/<NotificationBell>[\s\S]*?router.push\("\/notifications"\)[\s\S]*?<\/NotificationBell>/.test(map), 'Unread bell must wrap the existing map notification entry.');
assert(/count: 'exact', head: true/.test(bell) && /\.eq\('user_id', session.user.id\)\.is\('read_at', null\)/.test(bell), 'Unread count must be server-owned and account-scoped.');
assert(/clearInterval\(timer\)/.test(bell) && /auth.subscription.unsubscribe\(\)/.test(bell) && /AppState.currentState === 'active'/.test(bell), 'Count polling must stop off-screen or in background.');
assert(/\.eq\('user_id', userId\)\.in\('id', ids\)\.is\('read_at', null\)/.test(history), 'Read updates must be restricted to the displayed notification IDs and current account.');
assert(/nullsFirst: true/.test(history) && /openNotificationData\(/.test(history), 'Unread history must remain reachable and use the same safe notification route selection.');
assert(/\.upsert\(\{ user_id: target.userId, \[key\]: enabled \}/.test(preferences) && /scope.current !== target/.test(preferences), 'Category writes must be scoped to the current account and change only the selected flag.');
assert(/<NotificationPreferencesPanel \/>/.test(settingsScreen) && /<NotificationHistory \/>/.test(source), 'Separate settings and inbox must keep both panels reachable.');
assert(!/NotificationPreferencesPanel|requestAndRegisterCurrentPushDevice/.test(source), 'Inbox must not contain configuration controls.');
assert(/router.push\('\/notification-settings' as Href\)/.test(settings), 'Settings must link to the dedicated notification screen.');
assert(/<Stack.Screen name="notification-settings"/.test(layout), 'Dedicated notification route must be registered.');


const deviceEdge = fs.readFileSync('supabase/functions/push-device/index.ts', 'utf8');
const notificationEdge = fs.readFileSync('supabase/functions/push-notification/index.ts', 'utf8');
assert(/\.upsert\(\{ user_id: userData.user.id \}, \{ onConflict: "user_id", ignoreDuplicates: true \}\)/.test(deviceEdge) && !/\.update\(\{ push_enabled: true \}\)/.test(deviceEdge), 'Registration must never reset explicit push preferences.');
assert(/save\('push_enabled', enabled\)/.test(preferences) && /disabled=\{busy \|\| !values.push_enabled\}/.test(preferences), 'Master remote push switch must persist and disable category controls without clearing them.');
assert(/preferences\?\.push_enabled === false/.test(notificationEdge), 'Remote push delivery must respect master account preference.');
assert(notificationEdge.indexOf('Webhook authentication required.') < notificationEdge.indexOf('body.action === "check_receipts"') && notificationEdge.indexOf('body.action === "check_receipts"') < notificationEdge.indexOf('const { data: claimedRows'), 'Receipt diagnostics must require webhook auth and must not claim or resend a notification.');
assert(/accepted_by_provider/.test(notificationEdge) && /unavailable/.test(notificationEdge), 'Receipt diagnostics must distinguish provider acceptance, rejection and missing receipts.');
assert(/priority: notification.kind === "drive_invite" \? "high" : "default"/.test(notificationEdge), 'Only time-sensitive drive invites are assigned high transport priority.');


assert(/\.eq\('user_id', userId\)\.eq\('id', notificationId\)\.maybeSingle\(\)/.test(pushBridge), 'Native push must resolve a server-owned notification before routing.');
assert(/\.eq\('user_id', userId\)\.eq\('id', row.id\)\.is\('read_at', null\)/.test(pushBridge), 'Native push tap must mark only the owned notification read.');
assert(/if \(!isCurrent\(\)\) return;\s*openNotificationData\(\{ \.\.\.row.data/.test(pushBridge), 'Late or superseded notification responses must not navigate.');
assert(/if \(handledResponses.has\(identifier\)\) return;\s*const current = \+\+responseGeneration/.test(pushBridge), 'Duplicate launch/listener responses must not invalidate an active tap.');
assert(/Notifications.clearLastNotificationResponseAsync\(\)/.test(pushBridge), 'Consumed launch responses should not replay on the next launch.');

if (!process.exitCode) {
  console.log('Notifications reliability contract passed.');
}
