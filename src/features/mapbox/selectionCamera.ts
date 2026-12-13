import { animations } from '../../theme/animations';

type Subject = 'friend' | 'event' | 'driver';

// A selection is a single camera move. Never zoom out from a user's close-up
// or magnify an unknown driver's location beyond the normal city frame.
export function selectionFrame(subject: Subject, currentZoom: number, reduced: boolean) {
  const zoom = Number.isFinite(currentZoom) ? currentZoom : 13;
  const target = subject === 'event' ? 16 : subject === 'friend' ? 15.6 : 13;
  const zoomLevel = subject === 'driver' ? target : Math.max(zoom, target);
  const delta = Math.abs(zoomLevel - zoom);
  const duration = Math.min(animations.cameraFocusMax, animations.step + Math.round(delta * 100));
  return {
    zoomLevel,
    pitch: reduced || subject === 'driver' ? 28 : subject === 'friend' ? 40 : 45,
    animationDuration: reduced ? 0 : duration,
    animationMode: reduced ? 'none' as const : 'easeTo' as const,
  };
}
