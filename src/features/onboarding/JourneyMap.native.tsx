import { useLanguage } from '@/src/i18n/language';
import Mapbox, { Camera, MarkerView, MapView, StyleImport, ShapeSource, CircleLayer, LineLayer } from '@rnmapbox/maps';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';
import { MAPBOX_ACCESS_TOKEN, NOXA_MAPBOX_LIVE_STYLE_URL, NOXA_FALLBACK_COORDINATE } from '@/src/features/mapbox/config';
import { colors, spacing } from '@/src/theme';
import { loadJourneyRoute } from './loadJourneyRoute';
import { convoyPositions, type JourneyRoute } from './journeyRouteGeometry';

// Fixed public city center from the existing map configuration, not device coordinates.
// This component intentionally has no location puck, location callbacks, permissions,
// database clients or live user markers. The optional fixed demo uses Mapbox driving directions.
if (MAPBOX_ACCESS_TOKEN) Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);

const center = [NOXA_FALLBACK_COORDINATE.longitude, NOXA_FALLBACK_COORDINATE.latitude];

export function JourneyMap({ driving, selected }: { driving: boolean; selected: boolean }) {
  const { t, language } = useLanguage();
  const copy = {
    ru: { you: 'Вы', ready: 'Демо · 3 водителя', loading: 'Строим маршрут…', error: 'Маршрут недоступен', done: 'Демо завершено' },
    el: { you: 'Εσύ', ready: 'Επίδειξη · 3 οδηγοί', loading: 'Αναζήτηση διαδρομής…', error: 'Μη διαθέσιμη διαδρομή', done: 'Τέλος επίδειξης' },
    en: { you: 'You', ready: 'Demo · 3 drivers', loading: 'Finding a route…', error: 'Route unavailable', done: 'Demo complete' },
  }[language];
  const reduceMotion = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [route, setRoute] = useState<JourneyRoute | null>(null);
  const [routeState, setRouteState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const active = driving && selected && !failed && !!MAPBOX_ACCESS_TOKEN;

  useEffect(() => {
    setRoute(null);
    setProgress(0);
    if (!active) { setRouteState('idle'); return; }
    const controller = new AbortController();
    let mounted = true;
    setRouteState('loading');
    const timeout = setTimeout(() => { controller.abort(); if (mounted) setRouteState('error'); }, 10000);
    void loadJourneyRoute(controller.signal).then(result => {
      if (mounted && !controller.signal.aborted) { setRoute(result); setRouteState('ready'); }
    }).catch(() => { if (mounted) setRouteState('error'); }).finally(() => clearTimeout(timeout));
    return () => { mounted = false; clearTimeout(timeout); controller.abort(); };
  }, [active]);

  useEffect(() => {
    if (!active || !route || !loaded) return;
    if (reduceMotion) { setProgress(0.5); return; }
    // A single short accelerated demonstration. Stop at the end; never teleport or loop.
    const start = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 18000);
      setProgress(t);
      if (t >= 1) clearInterval(timer);
    }, 40);
    return () => clearInterval(timer);
  }, [active, route, loaded, reduceMotion]);

  const routeShape = useMemo<GeoJSON.Feature<GeoJSON.LineString> | null>(() =>
    active && route ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coordinates } } : null,
    [active, route]);
  const convoy = active && route ? convoyPositions(route, progress) : [];
  const end = useMemo<GeoJSON.Feature<GeoJSON.Point> | null>(() => active && route ? {
    type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: route.coordinates[route.coordinates.length - 1] },
  } : null, [active, route]);
  const camera = useMemo(() => active && route
    ? { bounds: route.bounds, padding: { paddingTop: 82, paddingBottom: 84, paddingLeft: 35, paddingRight: 35 }, pitch: 0, heading: 0 }
    : { centerCoordinate: center, zoomLevel: driving ? 14.6 : 13.2, pitch: driving ? 35 : 16, heading: 0, padding: { paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 } },
    [active, driving, route]);

  if (!MAPBOX_ACCESS_TOKEN || failed) return (
    <View style={styles.fallback}><Text style={styles.message}>{t("Map preview unavailable")}</Text><Text style={styles.detail}>{t("You can continue setup without the map.")}</Text></View>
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
        <StyleImport id="basemap" existing={true} config={{ lightPreset: 'night', showPointOfInterestLabels: !active, showTransitLabels: !active, show3dObjects: true, show3dBuildings: true, show3dFacades: true, show3dLandmarks: true, show3dTrees: true }} />
        <Camera
          animationMode="easeTo"
          animationDuration={reduceMotion ? 0 : 1100}
          {...camera}
          followUserLocation={false}
        />
        {routeShape && <ShapeSource id="journey-road-route" shape={routeShape}>
          <LineLayer id="journey-road-casing" style={{ lineColor: 'rgba(6,6,10,0.94)', lineCap: 'round', lineJoin: 'round', lineWidth: 9 }} />
          <LineLayer id="journey-road-line" style={{ lineEmissiveStrength: 1, lineColor: colors.routeActive, lineCap: 'round', lineJoin: 'round', lineWidth: 5 }} />
        </ShapeSource>}
        {end && <ShapeSource id="journey-road-end" shape={end}>
          <CircleLayer id="journey-end-pin" style={{ circleEmissiveStrength: 1, circleRadius: 6, circleColor: colors.white, circleStrokeColor: colors.primary, circleStrokeWidth: 3 }} />
        </ShapeSource>}
        {convoy.map(({ coordinate, heading }, index) => {
          const self = index === 1;
          const size = self ? 28 : 20;
          return (
            <MarkerView key={index} coordinate={coordinate} allowOverlap isSelected={self}>
              <View pointerEvents="none" style={styles.marker}>
                {self && <Text style={styles.you} maxFontSizeMultiplier={1.2}>{copy.you}</Text>}
                <View style={{ transform: [{ rotate: heading + 'deg' }] }}>
                  <Svg width={size} height={size} viewBox="0 0 32 32">
                    <Path d="M16 3 L28 28 L16 22 L4 28 Z" strokeLinejoin="round"
                      stroke={self ? colors.white : colors.background} strokeWidth={2.2}
                      fill={self ? colors.routeActive : colors.white} />
                  </Svg>
                </View>
              </View>
            </MarkerView>
          );
        })}
      </MapView>
      {active && loaded && <View pointerEvents="none" style={styles.routeStatus}>
        <Text style={styles.statusText}>{routeState === 'error' ? copy.error
          : routeState !== 'ready' ? copy.loading : progress === 1 ? copy.done : copy.ready}</Text>
        {routeState === 'ready' && !reduceMotion && <View style={styles.track}>
          <View style={{ height: 3, width: `${progress * 100}%`, backgroundColor: colors.routeActive }} />
        </View>}
      </View>}
      {!loaded && <View pointerEvents="none" style={styles.loading}><ActivityIndicator color={colors.textMuted} /><Text style={styles.detail}>{t("Loading map…")}</Text></View>}
    </View>
  );
}
const styles = StyleSheet.create({
  map: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.surfaceBase },
  fallback: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceBase, padding: spacing.lg },
  message: { color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  detail: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  marker: { width: 58, height: 80, alignItems: 'center', justifyContent: 'center' },
  you: { position: 'absolute', bottom: 56, color: colors.white, backgroundColor: colors.primary,
    fontSize: 11, lineHeight: 15, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2,
    overflow: 'hidden', borderRadius: 9 },
  track: { height: 3, backgroundColor: '#ffffff35', marginTop: 6, overflow: 'hidden', borderRadius: 2 },
  routeStatus: { maxWidth: '65%', minWidth: 132, position: 'absolute', left: 12, bottom: 34, borderRadius: 12, padding: 9, backgroundColor: colors.glass },
  statusText: { color: colors.text, fontSize: 11, fontWeight: '600' },
  loading: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceBase },
});
