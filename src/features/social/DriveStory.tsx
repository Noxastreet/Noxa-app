import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PixelRatio, StyleSheet, Switch, Text, View } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';

import { NoxaButton, NoxaMotionPressable, NoxaSegmentedControl, NoxaSurface } from '@/src/components/ui';
import { useLanguage } from '@/src/i18n/language';
import { supabase } from '@/src/lib/supabase';
import { colors, radius, spacing, typography } from '@/src/theme';
import { DriveHud, storySize, type StoryBackground } from './DriveHud';
import { driveMotion, storyMetrics } from './driveMetrics';
import { useImageShare } from './ShareTools';
import { storyLabels } from './storyLabels';
import { localPlan, redactPlan, sectionCount, storyPath, type Crop, type Shape } from './storyShape';
import { useSocialWords } from './words';

type Story = {
  shape: Shape | null; meters: number | null; seconds: number | null;
  motion: ReturnType<typeof driveMotion>; startedAt: string | null;
};
type Props = {
  id: string; participants: number; completedAt: string | null;
  planMeters: number | null; planSeconds: number | null;
};
type Photo = { uri: string; wide: boolean; key: number };
type Position = 'start' | 'center' | 'end';

async function loadStory(id: string, onLocal: (story: Story) => void): Promise<Story | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const draft = localPlan(session.user.id, id);
  const motion = driveMotion(session.user.id, id);
  const startedAt = motion?.startedAt ?? null;
  onLocal({ motion, startedAt, shape: draft?.shape ?? null, meters: draft?.meters ?? null, seconds: draft?.seconds ?? null });
  if (draft && startedAt) return { ...draft, motion, startedAt };
  const query = supabase.from('drive_sessions');
  if (draft) {
    const { data } = await query.select('started_at').eq('id', id).eq('status', 'completed').maybeSingle();
    return { ...draft, motion, startedAt: data?.started_at ?? null };
  }
  const { data } = await query.select('started_at,route_geometry,route_distance_meters,route_duration_seconds')
    .eq('id', id).eq('status', 'completed').maybeSingle();
  return { motion, startedAt: data?.started_at ?? startedAt, shape: redactPlan(data?.route_geometry),
    meters: data?.route_distance_meters == null ? null : Number(data.route_distance_meters),
    seconds: data?.route_duration_seconds == null ? null : Number(data.route_duration_seconds) };
}

// Render this behind, never inside, the captured View.
function TransparencyGrid() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="checker" width={24} height={24} patternUnits="userSpaceOnUse">
            <Rect width={12} height={12} fill={colors.neutralSoft} />
            <Rect x={12} y={12} width={12} height={12} fill={colors.neutralSoft} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#checker)" />
      </Svg>
    </View>
  );
}

export function DriveStory({ id, participants, completedAt, planMeters, planSeconds }: Props) {
  const words = useSocialWords();
  const { locale, language } = useLanguage();
  const l = storyLabels[language];
  const [story, setStory] = useState<Story | null | undefined>(undefined);
  const [mode, setMode] = useState<Crop>('trim');
  const [hidden, setHidden] = useState<number[]>([]);
  const [includeSpeed, setIncludeSpeed] = useState(true);
  const [background, setBackground] = useState<StoryBackground>('transparent');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [displayed, setDisplayed] = useState<number | null>(null);
  const [position, setPosition] = useState<Position>('center');
  const [previewWidth, setPreviewWidth] = useState(0);
  const [picking, setPicking] = useState(false);
  const picker = useRef(false);
  const serial = useRef(0);
  const mounted = useRef(false);
  const { canvas, busy, shareImage } = useImageShare();

  useEffect(() => {
    let current = true;
    mounted.current = true;
    let local: Story | null = null;
    const finish = (result: Story | null) => {
      if (!current) return;
      current = false;
      clearTimeout(timer);
      setStory(result);
    };
    const timer = setTimeout(() => finish(local), 6000);
    void loadStory(id, value => { local = value; }).then(finish).catch(() => finish(local));
    return () => { current = false; clearTimeout(timer); mounted.current = false; };
  }, [id]);

  async function pickPhoto() {
    if (busy || picker.current) return;
    picker.current = true;
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: false, allowsEditing: false, exif: false, quality: 1,
      });
      if (!mounted.current || result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.uri || !/^(file|content|ph):\/\//i.test(asset.uri)) throw new Error();
      setDisplayed(null);
      setPosition('center');
      setPhoto({ uri: asset.uri, wide: asset.width * 16 >= asset.height * 9, key: ++serial.current });
      setBackground('photo');
    } catch {
      if (mounted.current) Alert.alert('NOXA', l.pickError);
    } finally {
      picker.current = false;
      if (mounted.current) setPicking(false);
    }
  }

  const path = useMemo(() => storyPath(story?.shape ?? null, mode, hidden), [story, mode, hidden]);
  const data = { path, participants, includeSpeed, ...storyMetrics({
    motion: story?.motion ?? null, startedAt: story?.startedAt ?? null, completedAt,
    planMeters: story?.meters ?? planMeters, planSeconds: story?.seconds ?? planSeconds,
  }, locale) };
  const photoMode = background === 'photo';
  const canShare = story !== undefined && previewWidth > 0 && !picking && !busy
    && (!photoMode || (photo !== null && displayed === photo.key));
  const size = { width: storySize.width / PixelRatio.get(), height: storySize.height / PixelRatio.get() };
  const start = photo?.wide ? 'left' : 'top';
  const end = photo?.wide ? 'right' : 'bottom';
  const contentPosition = position === 'center' ? 'center' : position === 'start' ? start : end;

  const changeBackground = (value: StoryBackground) => {
    if (busy || picking) return;
    if (value === 'photo' && !photo) { void pickPhoto(); return; }
    if (value !== 'photo') setDisplayed(null);
    setBackground(value);
  };

  return (
    <NoxaSurface style={styles.editor}>
      <Text style={styles.title}>{words.story}</Text>
      <View pointerEvents={busy || picking ? 'none' : 'auto'}>
        <NoxaSegmentedControl<StoryBackground> value={background} accessibilityLabel={l.background}
          onChange={changeBackground} options={[
            { value: 'transparent', label: l.layer }, { value: 'photo', label: l.photo }, { value: 'graphite', label: l.dark },
          ]} />
      </View>
      <View style={styles.preview} onLayout={e => setPreviewWidth(e.nativeEvent.layout.width)}>
        {background === 'transparent' ? <TransparencyGrid /> : null}
        {previewWidth > 0 ? (
          <View collapsable={false} style={[size, { transform: [{ scale: previewWidth / size.width }] }]}>
            <View ref={canvas} collapsable={false} style={[size, styles.canvas]} accessible
              accessibilityLabel={[words.story, data.date, data.recorded ? l.recorded : l.planned, data.distance,
                l.km, data.plannedTime ? l.eta : l.time, data.duration, l.people, participants,
                includeSpeed && data.peak !== null ? l.max + ' ' + data.peak + ' ' + l.kph : ''].join(' ')}>
              {photoMode && photo ? (
                <Image key={photo.key} source={{ uri: photo.uri }} cachePolicy="none" contentFit="cover"
                  contentPosition={contentPosition} transition={0} style={StyleSheet.absoluteFill}
                  onDisplay={() => { if (mounted.current && serial.current === photo.key) setDisplayed(photo.key); }}
                  onError={() => {
                    if (!mounted.current || photo.key !== serial.current) return;
                    serial.current++;
                    setPhoto(null);
                    setDisplayed(null);
                    setBackground('transparent');
                    Alert.alert('NOXA', l.pickError);
                  }} />
              ) : null}
              <DriveHud data={data} labels={l} background={background} />
            </View>
          </View>
        ) : null}
      </View>
      <View pointerEvents={busy || picking ? 'none' : 'auto'} style={styles.controls}>
        {background === 'transparent' ? <Text style={styles.meta}>{l.alpha}</Text> : null}
        {photoMode ? (
          <>
            <NoxaButton variant="secondary" fullWidth title={l.replace} onPress={() => void pickPhoto()} loading={picking} />
            <NoxaSegmentedControl<Position> accessibilityLabel={l.focus} value={position} onChange={setPosition}
              options={[{ value: 'start', label: l[start] }, { value: 'center', label: l.center }, { value: 'end', label: l[end] }]} />
            <Text style={styles.meta}>{l.photoHint}</Text>
          </>
        ) : null}
        {data.peak !== null ? (
          <View style={styles.speed}>
            <Text style={styles.speedLabel}>{l.speed}</Text>
            <Switch value={includeSpeed} accessibilityLabel={l.speed} onValueChange={setIncludeSpeed}
              disabled={busy || picking} trackColor={{ true: colors.primary }} />
          </View>
        ) : story !== undefined && includeSpeed ? <Text style={styles.meta}>{l.missing}</Text> : null}
        {story?.shape ? (
          <NoxaSegmentedControl<Crop> value={mode} accessibilityLabel={l.route} onChange={setMode}
            options={[{ value: 'trim', label: words.crop }, { value: 'middle', label: words.more }, { value: 'hidden', label: words.hidden }]} />
        ) : null}
        {story?.shape && mode !== 'hidden' ? (
          <>
            <Text style={styles.meta}>{words.hide}</Text>
            <View style={styles.sections}>
              {Array.from({ length: sectionCount }, (_, index) => {
                if (mode === 'middle' && (index === 0 || index === sectionCount - 1)) return null;
                const off = hidden.includes(index);
                return (
                  <NoxaMotionPressable key={index} accessibilityRole="button" accessibilityState={{ selected: !off }}
                    accessibilityLabel={(off ? words.restore : words.hide) + ' ' + (index + 1)}
                    style={[styles.zone, off && styles.off]} onPress={() => setHidden(prev =>
                      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index])}>
                    <Text style={off ? styles.muted : styles.digit}>{index + 1}</Text>
                  </NoxaMotionPressable>
                );
              })}
            </View>
          </>
        ) : null}
        {story !== undefined ? <Text style={styles.meta}>{path ? l.privacy : words.noPath}</Text> : null}
        {data.peak !== null ? <Text style={styles.meta}>{l.note}</Text> : null}
      </View>
      <NoxaButton fullWidth loading={busy || story === undefined} disabled={!canShare} title={l.export}
        onPress={() => { if (canShare) void shareImage(words.story, storySize.width, storySize.height); }} />
    </NoxaSurface>
  );
}

const styles = StyleSheet.create({
  editor: { padding: spacing.md, gap: spacing.md },
  title: { ...typography.v2.section, color: colors.text, fontWeight: '700' },
  preview: { width: '100%', maxWidth: 305, aspectRatio: 9 / 16, alignSelf: 'center', justifyContent: 'center',
    alignItems: 'center', overflow: 'hidden', backgroundColor: colors.surfaceRaised, borderRadius: radius.md },
  canvas: { backgroundColor: 'transparent', overflow: 'hidden' },
  controls: { gap: spacing.xs },
  meta: { ...typography.v2.body, color: colors.textQuiet, fontSize: 14, lineHeight: 20 },
  speed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, gap: spacing.sm },
  speedLabel: { ...typography.v2.body, color: colors.text, flex: 1 },
  sections: { flexDirection: 'row', gap: spacing.xxs },
  zone: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryMuted, borderRadius: radius.md },
  off: { backgroundColor: colors.surfaceRaised },
  digit: { color: colors.textAccent, fontWeight: '700' },
  muted: { color: colors.textQuiet, textDecorationLine: 'line-through' },
});
