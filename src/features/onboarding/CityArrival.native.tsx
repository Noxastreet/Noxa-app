import Mapbox, { Camera, MapView, StyleImport } from '@rnmapbox/maps';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { NoxaButton } from '@/src/components/ui';
import { getCitiesForCountry, isExactCityMatch } from '@/src/data/cityCatalog';
import { MAPBOX_ACCESS_TOKEN, NOXA_MAPBOX_LIVE_STYLE_URL } from '@/src/features/mapbox/config';
import { searchMapboxPlaces } from '@/src/features/mapbox/placeSearch';
import { useSocialWords } from '@/src/features/social/words';
import { colors, radius, spacing, typography } from '@/src/theme';

if (MAPBOX_ACCESS_TOKEN) Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);

export function CityArrival({ city, country }: { city: string; country: string }) {
  const words = useSocialWords();
  // Only a city in our offline catalog can be sent. Never geocode free-form profile text.
  const entry = getCitiesForCountry(country).find(row => isExactCityMatch(row, city));
  if (!entry || !MAPBOX_ACCESS_TOKEN) return null;
  return <FlyIn key={country + entry.name} city={entry.asciiName || entry.name} country={country} title={words.preview} />;
}

function FlyIn({ city, country, title }: { city: string; country: string; title: string }) {
  const words = useSocialWords();
  const reduce = useReducedMotion();
  const [center, setCenter] = useState<number[] | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); setFailed(true); }, 7000);
    void searchMapboxPlaces(city, null, { signal: controller.signal, cityCountry: country }).then(items => {
      if (controller.signal.aborted) return;
      if (items.length !== 1) { setFailed(true); return; }
      const { longitude, latitude } = items[0].coordinate;
      setCenter([longitude, latitude]);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); }).finally(() => clearTimeout(timeout));
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [city, country, attempt]);

  if (failed) return (
    <View style={styles.retry}>
      <Text style={styles.meta}>{words.missing}</Text>
      <NoxaButton variant="ghost" size="sm" title={title} onPress={() => {
        setCenter(null); setReady(false); setFailed(false); setAttempt(n => n + 1);
      }} />
    </View>
  );
  const close = ready || reduce;
  return (
    <View style={styles.canvas} accessibilityLabel={city}>
      {center ? (
        <MapView style={StyleSheet.absoluteFill} styleURL={NOXA_MAPBOX_LIVE_STYLE_URL}
          onDidFinishLoadingMap={() => setReady(true)} onMapLoadingError={() => { if (!ready) setFailed(true); }}
          scrollEnabled={false} rotateEnabled={false} pitchEnabled={false} zoomEnabled={false}
          attributionEnabled logoEnabled compassEnabled={false} scaleBarEnabled={false}>
          <StyleImport id="basemap" existing config={{ lightPreset: 'night', showPointOfInterestLabels: false,
            showTransitLabels: false, show3dBuildings: true, show3dLandmarks: true }} />
          <Camera centerCoordinate={center} zoomLevel={close ? 14.4 : 9.3} pitch={close ? 52 : 0}
            heading={close ? 12 : 0} animationMode="flyTo" animationDuration={reduce || !ready ? 0 : 2100}
            followUserLocation={false} />
        </MapView>
      ) : <ActivityIndicator color={colors.primary} />}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { marginTop: spacing.xs, height: 184, overflow: 'hidden', borderRadius: radius.hero,
    justifyContent: 'center', backgroundColor: colors.surface },
  retry: { gap: spacing.xxs },
  meta: { color: colors.textQuiet, fontSize: typography.caption },
});
