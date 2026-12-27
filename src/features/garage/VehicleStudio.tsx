import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NoxaButton, NoxaSegmentedControl } from '@/src/components/ui';
import { NoxaPhotoViewer } from '@/src/components/ui/NoxaPhotoViewer';
import { useLanguage } from '@/src/i18n/language';
import { useSocialWords } from '@/src/features/social/words';
import { colors, radius, spacing, typography } from '@/src/theme';
import { VehicleLighting, type VehicleLight } from './VehicleLighting';

type Car = { id: string; cover_image_url: string | null; color: string | null };

export function VehicleStudio({ vehicles, id, name, onSelect, light, setLight }: {
  vehicles: Car[]; id: string; name: string; onSelect: (id: string) => void;
  light: VehicleLight; setLight: (mode: VehicleLight) => void;
}) {
  const { t } = useLanguage();
  const words = useSocialWords();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(70);
  const width = useRef(0);
  const update = (x: number) => {
    if (width.current > 0) setFocus(Math.max(0, Math.min(100, Math.round(100 * x / width.current))));
  };
  const photos = vehicles.flatMap(v => v.cover_image_url ? [{ id: v.id, uri: v.cover_image_url }] : []);
  const vehicle = vehicles.find(v => v.id === id);
  if (!vehicle?.cover_image_url) return null;
  return (
    <>
      <NoxaButton title={words.studio} onPress={() => setOpen(true)} variant="secondary" size="md"
        leadingIcon={<Ionicons name="expand-outline" size={18} color={colors.text} />} />
      {open ? (
        <NoxaPhotoViewer photos={photos} title={name} onClose={() => setOpen(false)} selectedId={id} onSelect={onSelect}
          overlay={<VehicleLighting featured paint={vehicle.color} focus={focus} mode={light} />}
          tools={(
            <View style={styles.tools}>
              {light === 'natural' ? null : (
                <View style={styles.row}>
                  <Text style={styles.label}>{t('Lighting')}</Text>
                  <View accessible accessibilityRole="adjustable" accessibilityLabel={t('Lighting')}
                    accessibilityValue={{ min: 0, max: 100, now: focus }}
                    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                    onAccessibilityAction={e => setFocus(prev => Math.max(0, Math.min(100,
                      prev + (e.nativeEvent.actionName === 'increment' ? 10 : -10))))}
                    style={styles.slider} onLayout={e => { width.current = e.nativeEvent.layout.width; }}
                    onStartShouldSetResponder={() => true} onResponderGrant={e => update(e.nativeEvent.locationX)}
                    onResponderMove={e => update(e.nativeEvent.locationX)}>
                    <View pointerEvents="none" style={styles.track}>
                      <View style={[styles.thumb, { left: (focus + '%') as `${number}%` }]} />
                    </View>
                  </View>
                </View>
              )}
              <NoxaSegmentedControl<VehicleLight> accessibilityLabel={t('Lighting')} value={light} onChange={setLight}
                options={[{ label: t('Natural'), value: 'natural' }, { label: t('Studio'), value: 'studio' },
                  { label: t('Night'), value: 'night' }]} />
            </View>
          )} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  tools: { paddingHorizontal: spacing.md, gap: spacing.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingHorizontal: spacing.sm },
  label: { fontSize: typography.caption, color: colors.textQuiet, fontWeight: '700' },
  slider: { flex: 1, minHeight: 44, justifyContent: 'center' },
  track: { height: 4, backgroundColor: colors.surfaceRaised, borderRadius: radius.pill },
  thumb: { position: 'absolute', top: -9, width: 22, height: 22, marginLeft: -11,
    backgroundColor: colors.text, borderWidth: 3, borderColor: colors.primary, borderRadius: radius.pill },
});
