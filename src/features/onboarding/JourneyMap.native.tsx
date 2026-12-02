import Mapbox, { Camera, MapView, StyleImport, ShapeSource, CircleLayer } from '@rnmapbox/maps';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { MAPBOX_ACCESS_TOKEN, NOXA_MAPBOX_LIVE_STYLE_URL, NOXA_FALLBACK_COORDINATE } from '@/src/features/mapbox/config';
import { colors, spacing } from '@/src/theme';

// Fixed public city center from the existing map configuration, not device coordinates.
// This component intentionally has no location puck, location callbacks, permissions,
// database clients, user markers or route requests.
if (MAPBOX_ACCESS_TOKEN) Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);

const center = [NOXA_FALLBACK_COORDINATE.longitude, NOXA_FALLBACK_COORDINATE.latitude];
const destination = [22.9485, 40.6359];
const exampleDestination = { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: destination } };

export function JourneyMap({ driving, selected }: { driving: boolean; selected: boolean }) {
  const reduceMotion = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!MAPBOX_ACCESS_TOKEN || failed) return (
    <View style={styles.fallback}><Text style={styles.message}>Map preview unavailable</Text><Text style={styles.detail}>You can continue setup without the map.</Text></View>
  );
  return (
    <View style={styles.map}>
      <MapView
        style={StyleSheet.absoluteFillObject}
        styleURL={NOXA_MAPBOX_LIVE_STYLE_URL}
        attributionEnabled
        attributionPosition={{ bottom: 8, left: 8 }}
        logoEnabled
        logoPosition={{ bottom: 8, right: 8 }}
        compassEnabled={false}
        scaleBarEnabled={false}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        onDidFinishLoadingStyle={() => setLoaded(true)}
        onDidFinishLoadingMap={() => setLoaded(true)}
        onMapLoadingError={() => { if (!loaded) setFailed(true); }}>
        <StyleImport id="basemap" existing={true} config={{ lightPreset: 'night', show3dObjects: true, show3dBuildings: true, show3dFacades: true, show3dLandmarks: true, show3dTrees: true }} />
        <Camera
          animationMode="easeTo"
          animationDuration={reduceMotion ? 0 : 1100}
          centerCoordinate={driving && selected ? destination : center}
          zoomLevel={driving ? (selected ? 15.6 : 14.6) : 13.2}
          pitch={driving ? 48 : 16}
          heading={driving ? 24 : 0}
          followUserLocation={false}
        />
        {driving && selected ? (
          <ShapeSource id="journey-example-destination" shape={exampleDestination}>
            <CircleLayer id="journey-destination-halo" style={{ circleRadius: 19, circleColor: colors.primary, circleOpacity: 0.22 }} />
            <CircleLayer id="journey-destination-pin" style={{ circleRadius: 7, circleColor: colors.primary, circleStrokeColor: colors.white, circleStrokeWidth: 2 }} />
          </ShapeSource>
        ) : null}
      </MapView>
      {!loaded && <View pointerEvents="none" style={styles.loading}><ActivityIndicator color={colors.textMuted} /><Text style={styles.detail}>Loading map…</Text></View>}
    </View>
  );
}
const styles = StyleSheet.create({
  map: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.surfaceBase },
  fallback: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceBase, padding: spacing.lg },
  message: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  detail: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  loading: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceBase },
});
