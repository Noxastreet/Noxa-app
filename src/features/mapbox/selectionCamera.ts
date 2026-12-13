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

export type CityFrame = {
  centerCoordinate: [number, number];
  zoomLevel: number;
  pitch: number;
  heading: number;
};

// Keep one in-memory camera pose for the current preview, never a stream of positions.
export function cityFrame(properties: {
  center: number[]; zoom: number; pitch: number; heading: number;
}): CityFrame | null {
  const { center, zoom, pitch, heading } = properties;
  if (!center || ![center[0], center[1], zoom, pitch, heading].every(Number.isFinite)
      || Math.abs(center[0]) > 180 || Math.abs(center[1]) > 90) return null;
  return { centerCoordinate: [center[0], center[1]], zoomLevel: zoom, pitch, heading };
}

// A single asymmetric inset puts the pin at (header bottom + card top) / 2.
// Always leave room for the marker when text scaling makes the card very tall.
export function previewPadding(bottomExcess: number, height: number) {
  const offset = Number.isFinite(bottomExcess) && height > 0
    ? Math.max(0, Math.min(bottomExcess, height - 112)) : 0;
  return { paddingTop: 0, paddingRight: 0, paddingLeft: 0, paddingBottom: Math.round(offset) };
}
