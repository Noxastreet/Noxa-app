import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as Label } from 'react-native-svg';

import { NoxaButton, NoxaMotionPressable, NoxaSegmentedControl, NoxaSurface } from '@/src/components/ui';
import { useLanguage } from '@/src/i18n/language';
import { supabase } from '@/src/lib/supabase';
import { colors, radius, spacing, typography } from '@/src/theme';
import { useImageShare } from './ShareTools';
import { localPlan, redactPlan, sectionCount, storyPath, type Crop, type Shape } from './storyShape';
import { useSocialWords } from './words';

function Poster({ path, participants, distance }: { path: string; participants: number; distance: string }) {
  const words = useSocialWords();
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 640">
      <Defs>
        <RadialGradient id="night" cx="82%" cy="28%" rx="95%" ry="62%">
          <Stop offset="0" stopColor="#47212D" /><Stop offset="0.57" stopColor="#191922" />
          <Stop offset="1" stopColor="#08080D" />
        </RadialGradient>
        <LinearGradient id="lights" x1="0%" y1="0%" x2="95%" y2="100%">
          <Stop offset="0" stopColor="#FFF1E7" /><Stop offset="0.44" stopColor="#FF556B" />
          <Stop offset="1" stopColor={colors.routeActive} />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={640} fill="url(#night)" />
      <G opacity={0.095} stroke={colors.white} strokeWidth={0.7}>
        {Array.from({ length: 19 }, (_, i) => <Circle key={i} cx={314} cy={198} r={16 + i * 18} fill="none" />)}
      </G>
      <Path d="M25 86L36 58H43L54 75L60 60H68L57 88H50L39 71L33 86Z" fill={colors.routeActive} />
      <Label x={76} y={84} fill={colors.white} fontWeight="900" fontSize={27} letterSpacing={-1}>NOXA</Label>
      <Label x={334} y={81} textAnchor="end" fill={colors.text} fontSize={11} letterSpacing={1.4}>DRIVE TOGETHER</Label>
      <Path d="M26 109H334M26 532H334" stroke={colors.white} opacity={0.22} />
      {path ? (
        <G strokeLinejoin="round" strokeLinecap="round" fill="none">
          <Path d={path} stroke={colors.primary} strokeWidth={25} opacity={0.14} />
          <Path d={path} stroke={colors.routeActive} strokeWidth={11} opacity={0.27} />
          <Path d={path} stroke="url(#lights)" strokeWidth={4.6} />
        </G>
      ) : (
        <G opacity={0.95}>
          <Path d="M76 358L139 205H173L231 291L264 211H304L241 365H207L149 279L116 358Z" fill="url(#lights)" />
          <Path d="M59 373L65 358H76L70 373Z" fill={colors.white} />
        </G>
      )}
      <Label x={25} y={462} fontSize={13} fontWeight="600" fill="#CECBD2">{words.planned}</Label>
      <Label x={24} y={511} fontSize={distance.length > 10 ? 32 : 46} letterSpacing={-1} fontWeight="800" fill={colors.white}>{distance}</Label>
      <Label x={26} y={567} fontSize={15} fontWeight="600" fill={colors.text}>{words.crew}</Label>
      {Array.from({ length: Math.min(8, participants) }, (_, i) => (
        <Path key={i} d={'M' + (283 - 12 * i) + ' 550l-6 18h8l6-18Z'} fill={i ? colors.text : colors.routeActive} />
      ))}
      <Label x={334} y={569} textAnchor="end" fontSize={24} fontWeight="800" fill={colors.white}>{participants}</Label>
      <Label x={180} y={604} textAnchor="middle" fontSize={11} fill="#C3C2CB" letterSpacing={2.5}>NOXASTREETAPP.COM</Label>
    </Svg>
  );
}

type Plan = { shape: Shape | null; meters: number | null };
async function loadPlan(id: string): Promise<Plan | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const draft = localPlan(session.user.id, id);
  if (draft) return draft;
  const { data } = await supabase.from('drive_sessions')
    .select('route_geometry,route_distance_meters').eq('id', id).eq('status', 'completed').maybeSingle();
  return data ? { shape: redactPlan(data.route_geometry), meters: data.route_distance_meters } : null;
}

export function DriveStory({ id, participants, distance }: { id: string; participants: number; distance: string }) {
  const words = useSocialWords();
  const { locale, t } = useLanguage();
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [mode, setMode] = useState<Crop>('trim');
  const [hidden, setHidden] = useState<number[]>([]);
  const { canvas, busy, shareImage } = useImageShare();

  useEffect(() => {
    let current = true;
    // Never let a late route replace the image after the user chose to share it.
    const finish = (next: Plan | null) => {
      if (!current) return;
      current = false;
      clearTimeout(timer);
      setPlan(next);
    };
    const timer = setTimeout(() => finish(null), 6000);
    void loadPlan(id).then(finish).catch(() => finish(null));
    return () => { current = false; clearTimeout(timer); };
  }, [id]);

  const path = useMemo(() => storyPath(plan?.shape ?? null, mode, hidden), [plan, mode, hidden]);
  const meters = plan?.meters;
  const metric = distance === '—' && meters && Number.isFinite(meters) && meters > 0
    ? t('{value} km', { value: (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }) }) : distance;
  return (
    <NoxaSurface style={styles.editor}>
      <Text style={styles.title}>{words.story}</Text>
      <View ref={canvas} collapsable={false} style={styles.poster} accessible
        accessibilityLabel={[words.story, words.planned, metric, words.crew, participants].join(' ')}>
        <Poster path={path} participants={participants} distance={metric} />
      </View>
      <View pointerEvents={busy ? 'none' : 'auto'} style={styles.controls}>
        {plan?.shape ? (
          <NoxaSegmentedControl<Crop> value={mode} accessibilityLabel={words.story} onChange={setMode}
            options={[{ value: 'trim', label: words.crop }, { value: 'middle', label: words.more }, { value: 'hidden', label: words.hidden }]} />
        ) : null}
        {plan?.shape && mode !== 'hidden' ? (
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
        {plan !== undefined ? <Text style={styles.meta}>{path ? words.privacy : words.noPath}</Text> : null}
      </View>
      <NoxaButton fullWidth loading={busy || plan === undefined} title={words.storyAction} onPress={() => void shareImage(words.story, 1080, 1920)} />
    </NoxaSurface>
  );
}

const styles = StyleSheet.create({
  editor: { padding: spacing.md, gap: spacing.md },
  title: { ...typography.v2.section, color: colors.text, fontWeight: '700' },
  poster: { width: '100%', maxWidth: 290, aspectRatio: 9 / 16, alignSelf: 'center', backgroundColor: colors.background },
  controls: { gap: spacing.xs },
  meta: { ...typography.v2.body, color: colors.textQuiet, fontSize: 14, lineHeight: 20 },
  sections: { flexDirection: 'row', gap: spacing.xxs },
  zone: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryMuted, borderRadius: radius.md },
  off: { backgroundColor: colors.surfaceRaised },
  digit: { color: colors.textAccent, fontWeight: '700' },
  muted: { color: colors.textQuiet, textDecorationLine: 'line-through' },
});
