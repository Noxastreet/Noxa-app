import {
  Easing,
  FadeIn,
  FadeInRight,
  FadeInLeft,
  FadeOut,
  LinearTransition,
  ReduceMotion,
} from 'react-native-reanimated';

import { animations } from '@/src/theme';

const easeOut = Easing.out(Easing.cubic);

export const pickerMotion = {
  pressInMs: 90,
  pressOutDamping: 20,
  pressOutStiffness: 260,
  stageEnter: FadeInRight.duration(animations.sheet).easing(easeOut).reduceMotion(ReduceMotion.System),
  stageBackEnter: FadeInLeft.duration(animations.sheet).easing(easeOut).reduceMotion(ReduceMotion.System),
  // Old stage exits by opacity only; it must not slide in the wrong direction on Back.
  stageExit: FadeOut.duration(animations.rootTab).reduceMotion(ReduceMotion.System),
  cardEnter: FadeIn.duration(220).easing(easeOut).reduceMotion(ReduceMotion.System),
  contentEnter: FadeIn.duration(240).easing(easeOut).reduceMotion(ReduceMotion.System),
  contentExit: FadeOut.duration(140).reduceMotion(ReduceMotion.System),
  layout: LinearTransition.duration(220).easing(easeOut).reduceMotion(ReduceMotion.System),
} as const;
