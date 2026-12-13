export const animations = {
  press: 85,
  micro: 200,
  sheet: 280,
  fast: 120,
  base: 220,
  slow: 380,
  entrance: 380,
  entranceDistance: 12,
  pressedScale: 0.975,
  iconPressedScale: 0.96,
  rootTab: 160,
  pressOpacity: 0.9,
  // Shared spring presets keep NOXA interactions physically consistent.
  // Interactive motion stays short, restrained and overshoot-free.
  spring: {
    press: {
      damping: 22,
      stiffness: 380,
      mass: 0.58,
      overshootClamping: true,
    },
    tab: {
      damping: 24,
      stiffness: 330,
      mass: 0.68,
      overshootClamping: true,
    },
    surface: {
      damping: 24,
      stiffness: 320,
      mass: 0.72,
      overshootClamping: true,
    },
    sheet: {
      damping: 28,
      stiffness: 300,
      mass: 0.82,
      overshootClamping: true,
    },
  },
  // Visual Architecture V2 semantic durations, in milliseconds
  // (docs/VISUAL_ARCHITECTURE_V2.md §7). Additive: the timings above keep their
  // current values and every existing call site is untouched. `sheetRise` is
  // distinct from `sheet` (280) rather than a replacement for it.
  step: 240,
  cameraFocusMax: 620,
  lightReveal: 540,
  sheetRise: 320,
  minimise: 260,
  participantInterpolation: 1200,
} as const;
