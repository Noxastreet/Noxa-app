import fs from 'node:fs';

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exitCode = 1;
  }
}

const map = fs.readFileSync('app/(tabs)/index.tsx', 'utf8');
const liveDrive = fs.readFileSync('src/lib/liveDrive.ts', 'utf8');
const push = fs.readFileSync('src/lib/pushNotifications.ts', 'utf8');
const editor = fs.readFileSync('app/event-editor.tsx', 'utf8');
const detail = fs.readFileSync('src/features/crews-events/CanonicalEventDetailScreen.tsx', 'utf8');
const eventExperience = fs.readFileSync('src/lib/eventExperience.ts', 'utf8');
const onboarding = fs.readFileSync('app/onboarding.tsx', 'utf8');
const onboardingPermissions = fs.readFileSync('src/features/onboarding/OnboardingPermissionSetup.tsx', 'utf8');
const migration = fs.readFileSync(
  'supabase/migrations/20261002125126_expand_event_categories.sql',
  'utf8',
);
const eventChatPushMigration = fs.readFileSync(
  'supabase/migrations/20261003084115_add_event_chat_push_notifications.sql',
  'utf8',
);
const pushBridge = fs.readFileSync(
  'src/features/notifications/PushNotificationBridge.tsx',
  'utf8',
);

assert(
  /nextState === "inactive" \|\| nextState === "background"[\s\S]*startLiveDriveBackgroundUpdates\(\)/.test(map)
    && /nextState === "active"[\s\S]*stopLiveDriveBackgroundUpdates\(\)/.test(map),
  'Personal map presence must continue through the dedicated background task while the app is minimized.',
);
assert(
  /startLiveDriveBackgroundUpdates\(\)\.catch[\s\S]{0,520}hasLiveDriveRuntimeAccess\(\)[\s\S]{0,360}visibility setting is preserved/.test(map)
    && /setTimeout\(\(\) => \{[\s\S]{0,900}startLiveDriveBackgroundUpdates\(\)[\s\S]{0,260}setSharingError\(null\)/.test(map)
    && /accessStillValid[\s\S]{0,1200}await stopSharing\(true\)/.test(map),
  'A transient Android background-start failure must preserve Live Drive when permissions remain valid.',
);
assert(
  /LIVE_DRIVE_GPS_FIX_TIMEOUT_MS = 6_000/.test(liveDrive)
    && /Promise\.race\([\s\S]*Location\.getCurrentPositionAsync\(\{ accuracy \}\)[\s\S]*LIVE_DRIVE_GPS_FIX_TIMEOUT_MS/.test(liveDrive)
    && /requestBackgroundPermissionsAsync\(\)[\s\S]*getPreciseLocationSample\(\)/.test(liveDrive),
  'Live Drive startup must bound GPS acquisition and request background permission before waiting on a fresh fix.',
);

assert(
  /id: "global"[\s\S]*label: "Public"/.test(map),
  'The public visibility choice must be presented as Public.',
);
assert(
  /Ghost mode · Location sharing off/.test(map)
    && /setShowGhostToast\(false\)/.test(map),
  'Ghost state must use a temporary compact notice without enabling Public automatically.',
);

const reminderStart = push.indexOf('export async function syncUpcomingEventReminders');
const reminderEnd = push.indexOf('async function registerExpoToken', reminderStart);
const reminderSection = reminderStart >= 0 && reminderEnd > reminderStart
  ? push.slice(reminderStart, reminderEnd)
  : '';

assert(
  reminderSection.includes(".from('saved_events')"),
  'Event reminders must source explicit saved events.',
);
assert(
  reminderSection.includes(".eq('creator_id', userId)"),
  'Event reminders must include events organized by the current user.',
);
assert(
  !reminderSection.includes(".from('event_attendees')"),
  'RSVP/attendance alone must never schedule an event reminder.',
);
assert(
  /registerCurrentPushDevice\(\)[\s\S]*Notifications\.getPermissionsAsync\(\)/.test(push),
  'Main-tab push registration must check permission without automatically prompting.',
);
assert(
  /requestAndRegisterCurrentPushDevice/.test(detail)
    && /syncUpcomingEventReminders\(currentUserId\)/.test(detail),
  'Saving/removing an event must resync reminder scheduling.',
);
assert(
  /requestAndRegisterCurrentPushDevice/.test(editor),
  'Event organizers must register/sync reminders after saving an event.',
);

assert(
  /'event_chat_message'/.test(eventChatPushMigration)
    && /from public\.event_attendees/.test(eventChatPushMigration)
    && /event_attendees\.user_id <> new\.sender_id/.test(eventChatPushMigration)
    && /'messages'/.test(eventChatPushMigration),
  'Event Chat push must fan out only to other event participants through message preferences.',
);
assert(
  /'event_chat_id', new\.event_id/.test(eventChatPushMigration)
    && /'event_id', new\.event_id/.test(eventChatPushMigration)
    && /message_excerpt/.test(eventChatPushMigration),
  'Event Chat push payload must carry the exact chat target and a short message preview.',
);
assert(
  /const eventChatId = firstDataString\(data, 'event_chat_id', 'eventChatId'\)/.test(pushBridge)
    && /pathname: '\/event-chat'/.test(pushBridge),
  'Event Chat push taps must deep link into the exact Event Chat before generic event routing.',
);

assert(
  /onContinue=\{openPermissionSetup\} onSkip=\{openPermissionSetup\}/.test(onboarding)
    && /<OnboardingPermissionSetup onBack=.*?onContinue=\{openVehicleSetup\}/.test(onboarding),
  'New-account onboarding must include permission education before vehicle setup.',
);
assert(
  /if \(isReplay\)[\s\S]*?<NoxaFirstJourney mode="replay"/.test(onboarding)
    && /router\.replace\('\/visibility-setup'\)/.test(onboarding),
  'Replay must remain read-only and sharing consent must remain separate.',
);
assert(
  /async function requestCurrentPermission\(\)/.test(onboardingPermissions)
    && /onPress=\{step\.request && !result \? \(\) => void requestCurrentPermission\(\) : next\}/.test(onboardingPermissions)
    && /title=\{t\("Not now"\)\}/.test(onboardingPermissions)
    && /Location\.requestForegroundPermissionsAsync\(\)/.test(onboardingPermissions)
    && /Notifications\.requestPermissionsAsync\(\)/.test(onboardingPermissions),
  'Foreground GPS and notifications must be requested one at a time by a user action, with a skip option.',
);
assert(
  /key: 'background'[\s\S]{0,800}?request: false/.test(onboardingPermissions)
    && /key: 'media'[\s\S]{0,800}?request: false/.test(onboardingPermissions)
    && !/requestBackgroundPermissionsAsync|requestCameraPermissionsAsync|requestMediaLibraryPermissionsAsync|startLiveDrive/.test(onboardingPermissions),
  'Background and media education must not preempt feature-specific consent or start sharing.',
);
assert(
  /void registerCurrentPushDevice\(\)/.test(pushBridge)
    && !/requestAndRegisterCurrentPushDevice/.test(pushBridge),
  'Entering the main app must not immediately re-request skipped notifications.',
);

for (const category of ['drift', 'drag', 'rally', 'offroad', 'show']) {
  assert(
    eventExperience.includes(`"${category}"`),
    `Shared event taxonomy must include ${category}.`,
  );
  assert(
    editor.includes(`value: "${category}"`),
    `Event editor must offer ${category}.`,
  );
  assert(
    migration.includes(`'${category}'`),
    `Database constraint must allow ${category}.`,
  );
}

if (!process.exitCode) {
  console.log('Release privacy, reminder and event taxonomy contract passed.');
}
