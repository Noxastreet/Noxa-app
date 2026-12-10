import fs from 'node:fs';

function read(path) {
  return fs.readFileSync(path, 'utf8');
}

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
}

const animations = read('src/theme/animations.ts');
const surface = read('src/components/ui/NoxaPressableSurface.tsx');
const button = read('src/components/ui/NoxaButton.tsx');
const iconButton = read('src/components/ui/NoxaIconButton.tsx');
const segmented = read('src/components/ui/NoxaSegmentedControl.tsx');
const tabs = read('components/noxa-bottom-tab-bar.tsx');
const layout = read('app/(tabs)/_layout.tsx');
const map = read('app/(tabs)/index.tsx');
const driverCard = read('src/features/map/MapDriverCard.tsx');
const driveSheet = read('src/features/group-drive/components/DriveTogetherSheet.tsx');
const emptyState = read('src/components/ui/NoxaEmptyState.tsx');
const search = read('app/search.tsx');

assert(
  /rootTab:\s*160/.test(animations)
    && /spring:\s*\{/.test(animations)
    && /press:\s*\{/.test(animations)
    && /tab:\s*\{/.test(animations),
  'Canonical motion tokens must define root tab timing and shared press/tab springs.',
);

assert(
  /useSharedValue/.test(surface)
    && /useAnimatedStyle/.test(surface)
    && /withSpring/.test(surface)
    && /useReducedMotion/.test(surface)
    && /animations\.spring\.press/.test(surface),
  'NoxaPressableSurface must use shared spring press physics with Reduce Motion support.',
);

assert(
  /useSharedValue/.test(button)
    && /useAnimatedStyle/.test(button)
    && /withSpring/.test(button)
    && /useReducedMotion/.test(button)
    && /animations\.spring\.press/.test(button),
  'NoxaButton must use shared spring press physics with Reduce Motion support.',
);

assert(
  /useSharedValue/.test(iconButton)
    && /animations\.spring\.press/.test(iconButton)
    && /useReducedMotion/.test(iconButton),
  'NoxaIconButton must use the canonical press spring with Reduce Motion support.',
);

assert(
  /function SegmentItem/.test(segmented)
    && /selectedProgress/.test(segmented)
    && /animations\.spring\.surface/.test(segmented)
    && /useReducedMotion/.test(segmented),
  'NoxaSegmentedControl must animate selection through shared motion tokens.',
);

assert(
  /function MotionTabItem/.test(tabs)
    && /Haptics\.selectionAsync/.test(tabs)
    && /animations\.spring\.tab/.test(tabs)
    && /useReducedMotion/.test(tabs)
    && /scaleX/.test(tabs),
  'Bottom navigation must animate selection with shared motion tokens and restrained haptics.',
);

assert(
  /animation: reduceMotion \|\| route\.name === 'index' \? 'none' : 'fade'/.test(layout)
    && /transitionSpec:\s*\{/.test(layout)
    && /duration: reduceMotion \|\| route\.name === 'index' \? 0 : animations\.rootTab/.test(layout)
    && /sceneStyle: \{ backgroundColor: colors\.background \}/.test(layout),
  'Content tabs use a short opacity transition; native map and Reduce Motion remain immediate.',
);

assert(
  /MAP_CONTEXT_ENTER/.test(map)
    && /FadeInDown/.test(map)
    && /FadeOutDown/.test(map)
    && /ReduceMotion\.System/.test(map)
    && /styles\.contextualSheetPosition/.test(map),
  'Map event and route contextual surfaces must use restrained system-aware motion.',
);

assert(
  /DRIVER_CARD_ENTER/.test(driverCard)
    && /FadeInDown/.test(driverCard)
    && /FadeOutDown/.test(driverCard)
    && /ReduceMotion\.System/.test(driverCard)
    && /styles\.cardPosition/.test(driverCard),
  'Map driver card must use the same restrained system-aware contextual motion.',
);

assert(
  /sheet:\s*\{/.test(animations)
    && /animations\.spring\.sheet/.test(driveSheet)
    && /useReducedMotion/.test(driveSheet)
    && /reduceMotion && visible \? 0 : hiddenTravel/.test(driveSheet) && /height\.value = reduceMotion \? heights\[target\] : withSpring/.test(driveSheet)
    && /translateY\.stopAnimation/.test(driveSheet)
    && /Haptics\.selectionAsync/.test(driveSheet)
    && /settleTo\(closest\)/.test(driveSheet),
  'Drive Together sheet must use canonical interruptible snap physics, Reduce Motion and restrained detent haptics.',
);

assert(
  /const EMPTY_STATE_ENTER = FadeIn[\s\S]{0,220}translateY:\s*8[\s\S]{0,180}ReduceMotion\.System/.test(emptyState)
    && /<Animated\.View entering=\{EMPTY_STATE_ENTER\}/.test(emptyState),
  'Canonical empty states must use one restrained Reduce Motion aware entrance.',
);

assert(
  /const SEARCH_STATE_ENTER = FadeIn[\s\S]{0,220}translateY:\s*6[\s\S]{0,180}ReduceMotion\.System/.test(search)
    && /const resultStageKey =/.test(search)
    && /entering=\{SEARCH_STATE_ENTER\}[\s\S]{0,120}exiting=\{SEARCH_STATE_EXIT\}[\s\S]{0,120}key=\{resultStageKey\}/.test(search),
  'Explore must animate semantic result-state changes without animating every result row.',
);

assert(
  !/watchPositionAsync|startLocationUpdatesAsync|Mapbox\.MapView|<MapView/.test(
    [surface, button, iconButton, segmented, tabs, layout, driverCard, emptyState, search].join('\n'),
  ),
  'Motion foundation must not introduce Mapbox or GPS runtime primitives.',
);

console.log('PASS: NOXA motion foundation contract');

for (const path of ['app/(tabs)/garage.tsx', 'app/(tabs)/profile.tsx']) {
  const source = read(path);
  assert(/NoxaDetailReveal/.test(source) && !/new Animated.Value|useEntryAnimation/.test(source), 'Root identity/garage content must use the shared Reduce Motion reveal.');
}
assert(/PanResponder.create/.test(driverCard) && /cancelAnimation/.test(driverCard) && /useFocusEffect/.test(driverCard) && /navigationPending.current/.test(driverCard), 'Driver card gestures and navigation must recover safely across interruption/focus.');
const motionPressable = read('src/components/ui/NoxaMotionPressable.tsx');
assert(
  /Animated\.createAnimatedComponent\(Pressable\)/.test(motionPressable)
    && /withSpring\(0\.985, animations\.spring\.press\)/.test(motionPressable)
    && /useReducedMotion/.test(motionPressable)
    && /cancelAnimation\(scale\)/.test(motionPressable)
    && /baseOpacity \* opacity\.value/.test(motionPressable)
    && /onPressIn\?\.\(event\)/.test(motionPressable)
    && /onPressOut\?\.\(event\)/.test(motionPressable)
    && !/setTimeout|requestAnimationFrame/.test(motionPressable),
  'Plain motion controls must use shared spring feedback without layout wrappers or delaying user actions.',
);
for (const path of [
  'app/(tabs)/garage.tsx', 'app/(tabs)/profile.tsx', 'app/settings.tsx',
  'src/components/auth/NoxaAuthScreen.tsx', 'src/components/auth/NoxaAuthField.tsx',
  'src/features/crews-events/CanonicalCrewsScreen.tsx',
  'src/features/crews-events/CanonicalCrewDetailScreen.tsx',
  'src/features/crews-events/CanonicalEventDetailScreen.tsx',
  'src/features/onboarding/NoxaFirstJourney.tsx',
  'src/features/group-drive/DriveTogetherMapLayer.tsx',
]) {
  const source = read(path);
  assert(/<NoxaMotionPressable\b/.test(source) && !/<Pressable\b|<TouchableOpacity\b/.test(source),
    path + ' must use shared motion for its ordinary controls.');
}
assert(/<NoxaDetailReveal key=\{activeTab\}/.test(read('src/features/crews-events/CanonicalCrewDetailScreen.tsx')), 'Crew subsections must reveal on selection rather than flash.');
for (const path of ['src/features/crews-events/CanonicalCrewsScreen.tsx', 'src/features/crews-events/CanonicalEventsScreen.tsx']) {
  assert(/<NoxaDetailReveal key=/.test(read(path)), path + ' must reveal semantic feed states rather than animate each refresh.');
}
for (const path of [
  'app/edit-profile.tsx', 'app/event-editor.tsx', 'app/post-editor.tsx',
  'app/search.tsx', 'app/notifications.tsx', 'app/social-list.tsx',
  'app/blocked-users.tsx', 'app/delete-account.tsx', 'app/quick-connect.tsx',
  'app/vehicle-details.tsx', 'src/features/garage/vehicle-picker/VehiclePicker.tsx',
  'src/features/garage/vehicle-picker/VehicleFinalizeFlow.tsx',
  'src/features/garage/vehicle-picker/components/VehiclePickerStage.tsx',
  'src/features/garage/vehicle-picker/components/VehiclePhotoCard.tsx',
]) {
  const source = read(path);
  assert(/<NoxaMotionPressable\b/.test(source) && !/<Pressable\b|<TouchableOpacity\b/.test(source),
    path + ' must use shared tactile feedback for ordinary actions.');
}
const pickerMotion = read('src/features/garage/vehicle-picker/motion.ts');
const pickerStage = read('src/features/garage/vehicle-picker/components/VehiclePickerStage.tsx');
assert(
  /stageBackEnter: FadeInLeft\.duration\(animations\.sheet\)/.test(pickerMotion)
    && /stageEnter: FadeInRight\.duration\(animations\.sheet\)/.test(pickerMotion)
    && /stageExit: FadeOut\.duration\(animations\.rootTab\)/.test(pickerMotion)
    && /direction === 'back' \? pickerMotion\.stageBackEnter : pickerMotion\.stageEnter/.test(pickerStage)
    && /ReduceMotion\.System/.test(pickerMotion),
  'Vehicle selection must reveal the correct forward/back direction with neutral exit and reduced motion.',
);
for (const path of ['src/features/garage/vehicle-picker/VehiclePicker.tsx', 'src/features/garage/vehicle-picker/VehicleFinalizeFlow.tsx']) {
  const source = read(path);
  assert(/setDirection\('back'\)/.test(source) && /setDirection\('forward'\)/.test(source)
    && /direction=\{direction\}/.test(source), path + ' must send actual navigation intent to its stage.');
}
for (const path of [
  'app/vehicle-editor.tsx', 'app/post-details.tsx', 'app/driver-profile/[id].tsx',
  'app/crew-manage.tsx', 'app/crew-chat.tsx', 'app/event-chat.tsx',
  'app/crew-gallery.tsx', 'app/event-gallery.tsx', 'app/crew-calendar.tsx',
  'app/crew-polls.tsx', 'app/crew-garage.tsx', 'app/convoy-setup.tsx', 'app/index.tsx',
  'src/features/city-picker/CityField.tsx', 'src/features/city-picker/CityPicker.tsx',
  'src/features/country-picker/CountryField.tsx', 'src/features/country-picker/CountryPicker.tsx',
  'src/features/onboarding/OnboardingCitySetup.tsx', 'src/features/onboarding/OnboardingIdentitySetup.tsx',
  'src/components/crew/CrewModuleChrome.tsx',
  'src/features/mapbox/MapboxEventLocationPickerCompat.tsx', 'src/features/mapbox/MapboxEventLocationPicker.tsx',
  'src/features/garage/vehicle-picker/components/ColorCard.tsx',
]) {
  const source = read(path);
  assert(/<NoxaMotionPressable\b/.test(source) && !/<Pressable\b|<TouchableOpacity\b/.test(source),
    path + ' must use shared tactile feedback for ordinary actions.');
}
for (const path of ['src/features/city-picker/CityPicker.tsx', 'src/features/country-picker/CountryPicker.tsx', 'src/components/moderation/ReportModal.tsx']) {
  const source = read(path);
  assert(/useReducedMotion\(\)/.test(source) && /animationType=\{reduceMotion \? "none" : "slide"\}/.test(source),
    path + ' must respect the system Reduce Motion setting.');
}
for (const path of [
  'app/group-drives/index.tsx', 'app/group-drives/[id].tsx',
  'app/group-drives/[id]/active.tsx', 'app/group-drives/[id]/participants.tsx',
  'app/group-drives/participants.tsx', 'app/group-drives/route.tsx',
  'app/group-drives/schedule.tsx',
  'src/features/group-drive/components/GroupDriveParticipantStack.tsx',
  'src/features/garage/vehicle-picker/components/PickerCardFrame.tsx',
]) {
  const source = read(path);
  assert(/<NoxaMotionPressable\b/.test(source) && !/<Pressable\b|<TouchableOpacity\b/.test(source),
    path + ' must use shared tactile feedback for ordinary actions.');
}
for (const path of [
  'app/crew-gallery.tsx', 'app/event-gallery.tsx', 'app/event-editor.tsx',
  'app/group-drives/route.tsx', 'app/group-drives/schedule.tsx',
  'src/features/crews-events/CanonicalCrewsScreen.tsx',
]) {
  const source = read(path);
  assert(/useReducedMotion\(\)/.test(source) &&
    /animationType=\{reduceMotion \? "none" : "(slide|fade)"\}/.test(source) &&
    !/animationType="(slide|fade)"/.test(source),
    path + ' must respect Reduce Motion on native modal transitions.');
}
const startupSplash = read('src/screens/NoxaSplashScreen.tsx');
assert(
  /useReducedMotion\(\)/.test(startupSplash)
    && /if \(reduceMotion\) \{\s*finishOnce\(\)/.test(startupSplash)
    && /duration: animations\.entrance/.test(startupSplash)
    && /duration: animations\.rootTab/.test(startupSplash)
    && /SPLASH_FALLBACK_MS = 1000/.test(startupSplash)
    && !/Animated\.delay|progressScaleX|progressOpacity|duration: 2200/.test(startupSplash),
  'Branded launch must remain brief, system-motion aware and avoid simulated loading progress.',
);
await import('./test-sheet-motion-interruption.mjs');

const viewer = read('src/components/ui/NoxaPhotoViewer.tsx');
assert(
  /Gesture\.Pinch\(\)/.test(viewer)
    && /Gesture\.Pan\(\)/.test(viewer)
    && /numberOfTaps\(2\)/.test(viewer)
    && /Math\.min\(4,/.test(viewer)
    && /key=\{photo\.id \+ ':' \+ photo\.uri\}/.test(viewer)
    && /animationType=\{reduced \? 'none' : 'fade'\}/.test(viewer)
    && /onRequestClose=\{onClose\}/.test(viewer),
  'Shared photo viewer must support bounded zoom, reset between images, native dismissal and reduced motion.',
);
for (const path of ['app/(tabs)/profile.tsx', 'app/driver-profile/[id].tsx', 'app/vehicle-details.tsx', 'app/post-details.tsx']) {
  assert(/<NoxaPhotoViewer\b/.test(read(path)), path + ' must use the shared photo viewer.');
}
const garage = read('app/(tabs)/garage.tsx');
assert(
  /LinearTransition\.duration\(animations\.step\)\.reduceMotion\(ReduceMotion\.System\)/.test(garage)
    && /key=\{vehicle\.id\} layout=\{GARAGE_REORDER\}/.test(garage)
    && /primaryPendingRef\.current/.test(garage),
  'Garage primary vehicle reorder must use stable keys, shared motion and a single mutation.',
);
const vehicleDetails = read('app/vehicle-details.tsx');
assert(
  /eq\('vehicle_id', galleryVehicleId\)\.eq\('author_id', galleryOwnerId\)/.test(vehicleDetails)
    && /if \(currentUserId !== galleryOwnerId\) query = query\.eq\('is_public', true\)/.test(vehicleDetails)
    && /gallery\?\.viewerId === currentUserId/.test(vehicleDetails),
  'Vehicle galleries must be scoped to the current vehicle and authorized owner/public posts.',
);
console.log('PASS: shared photo viewer, privacy and garage motion contract');
