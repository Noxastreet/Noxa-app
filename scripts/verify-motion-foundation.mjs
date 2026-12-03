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
    && /reduceMotion \? translateForSnap\(snap\) : heights\.expanded/.test(driveSheet)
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
await import('./test-sheet-motion-interruption.mjs');
