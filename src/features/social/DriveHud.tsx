import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop, Text as Label } from 'react-native-svg';

import { colors } from '@/src/theme';
import type { StoryLabels } from './storyLabels';

export const storySize = { width: 1080, height: 1920 } as const;
export type StoryBackground = 'transparent' | 'photo' | 'graphite';
export type HudData = {
  path: string; date: string; distance: string; recorded: boolean; duration: string; plannedTime: boolean;
  peak: number | null; average: number | null; participants: number; includeSpeed: boolean;
};

const white = colors.white;
const red = colors.routeActive;
const muted = colors.text;
const ink = colors.background;
const brand = 'M1 12L4.5 2.5H6L8.5 8.5 10 5H12L9.5 12H7.5L5 6.5 3.5 10H1Z';

function Graphite() {
  return (
    <G>
      <Defs>
        <LinearGradient id="carbon" x1="0%" y1="0%" x2="95%" y2="100%">
          <Stop offset="0" stopColor={colors.surfaceRaised} />
          <Stop offset=".54" stopColor={colors.surfaceBase} />
          <Stop offset="1" stopColor={ink} />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={640} fill="url(#carbon)" />
      <G stroke={white} strokeWidth={0.65} opacity={0.065}>
        {Array.from({ length: 60 }, (_, i) =>
          <Path key={i} d={'M' + (i * 13 - 140) + ' 0l-260 640'} />)}
      </G>
      <Path d={brand} transform="translate(48 85) scale(20)" fill={colors.primary} />
      <Path d="M56 334H83L79 343H52Z" fill={white} />
    </G>
  );
}

function RouteTrace({ path, title }: { path: string; title: string }) {
  // The trace is already redacted. Only draw markers at the displayed ends.
  const strokes = path.match(/M\d+ \d+(?:L\d+ \d+)+/g);
  if (!strokes?.length) return null;
  const [x0, y0] = strokes[0].slice(1).split('L')[0].split(' ').map(Number);
  const end = strokes[strokes.length - 1];
  const [x1, y1] = end.slice(end.lastIndexOf('L') + 1).split(' ').map(Number);
  return (
    <G>
      <Path d="M202 395v-6h6M318 389h6v6M202 466v6h6M318 472h6v-6"
        stroke={white} strokeOpacity={0.42} strokeWidth={0.9} fill="none" />
      {Array.from({ length: 9 }, (_, i) => <Path key={i} d={'M' + (207 + i * 14) + ' 397v58'}
        stroke={white} strokeOpacity={0.09} strokeWidth={0.6} />)}
      {Array.from({ length: 6 }, (_, i) => <Path key={i} d={'M205 ' + (397 + i * 11.5) + 'h116'}
        stroke={white} strokeOpacity={0.09} strokeWidth={0.6} />)}
      <G transform="translate(216.2 349) scale(0.26)" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d={path} stroke={ink} strokeWidth={19} />
        <Path d={path} stroke={red} strokeWidth={10} />
        <Circle cx={x0} cy={y0} r={10} fill={ink} stroke={white} strokeWidth={5} />
        <Circle cx={x1} cy={y1} r={12} fill={red} stroke={white} strokeWidth={5} />
      </G>
      <Label x={263} y={468} fill={muted} textAnchor="middle" fontSize={8.5} fontWeight="500" letterSpacing={0.45}>{title}</Label>
    </G>
  );
}

const icons = {
  time: 'M6 2a5 5 0 1 1-.01 0M6 4v3l2 1M4.5.5h3',
  max: 'M1 10a5.6 5.6 0 1 1 10 0M6 8l3-4M2 7h1M5.5 3v1',
  people: 'M4.5 1a2.1 2.1 0 1 1-.01 0M.6 11v-.7a3.9 3.9 0 0 1 7.8 0v.7M8 1.5a2 2 0 0 1 0 3.6M9 7q2.7.5 2.7 4',
};
function Metric({ x, icon, title, value }: { x: number; icon: keyof typeof icons; title: string; value: string }) {
  return (
    <G transform={'translate(' + x + ' 503)'}>
      <Path d={icons[icon]} fill="none" stroke={colors.textAccent} strokeWidth={1.2} strokeLinecap="round" />
      <Label x={17} y={10} fill={muted} fontSize={9.8} fontWeight="600">{title}</Label>
      <Label x={-0.5} y={36} fill={white} fontSize={value.length > 6 ? 19 : 23} fontWeight="700"
        letterSpacing={-0.5}>{value}</Label>
    </G>
  );
}

// Only the optional graphite layer paints the canvas. Never bake the preview backing into a clear PNG.
export function DriveHud({ data, labels: l, background }: { data: HudData; labels: StoryLabels; background: StoryBackground }) {
  const { distance, date, path, peak, average, duration, participants, includeSpeed } = data;
  const dash = '—';
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 640">
      {background === 'graphite' ? <Graphite /> : null}
      <G transform="translate(16 54)">
        <Path d="M0 5Q0 0 5 0H107L96 33H5Q0 33 0 28Z" fill={ink} fillOpacity={0.82} />
        <Rect x={6} y={5} width={23} height={23} rx={6} fill={colors.primary} />
        <Path d={brand} transform="translate(10 8) scale(1.2)" fill={white} />
        <Label x={35} y={23} fill={white} fontSize={18} letterSpacing={0.1} fontWeight="900">NOXA</Label>
        <Path d="M110 0h3l-11 33h-3Z" fill={red} />
        <Path d="M203 0H323Q328 0 328 5V28Q328 33 323 33H192Z" fill={ink} fillOpacity={0.78} />
        <Label x={316} y={date ? 13 : 20} textAnchor="end" fill={white} fontWeight="700" fontSize={9}
          letterSpacing={1}>DRIVE TOGETHER</Label>
        <Label x={316} y={25} textAnchor="end" fill={muted} fontSize={9.5} letterSpacing={1.1}>{date}</Label>
      </G>
      <Path d="M16 388L30 374H333Q344 374 344 385V546L330 560H27Q16 560 16 549Z"
        fill={ink} fillOpacity={0.81} stroke={white} strokeOpacity={0.24} strokeWidth={0.7} />
      <Path d="M17 402V388L30 375H84" stroke={red} strokeWidth={2.2} fill="none" />
      <Path d="M296 559H330L343 546V535" stroke={white} strokeOpacity={0.52} fill="none" />
      <Label x={33} y={402} fill={muted} fontSize={10} fontWeight="600" letterSpacing={0.7}>
        {(data.recorded ? l.recorded : l.planned) + ' · ' + l.km}
      </Label>
      <Label x={31} y={450} fontSize={distance.length > 6 ? 31 : distance.length > 5 ? 39 : 48}
        letterSpacing={-1.6} fill={white} fontWeight="800">{distance}</Label>
      {includeSpeed && average !== null ? (
        <Label x={33} y={470} fill={muted} fontSize={11} fontWeight="500">{l.avg + '  ' + average + ' ' + l.kph}</Label>
      ) : <Path d="M33 463h19l-2 5H31ZM56 463h5l-2 5h-5Z" fill={red} />}
      {path ? <RouteTrace path={path} title={l.plan} /> : <Path d={brand} transform="translate(212 376) scale(7.5)" fill={white} opacity={0.18} />}
      <Path d="M32 489H328" stroke={white} strokeOpacity={0.35} strokeWidth={0.7} />
      {Array.from({ length: 41 }, (_, i) =>
        <Path key={i} d={'M' + (32 + i * 7.4) + ' 489v-' + (i % 5 ? 2 : 5)}
          stroke={white} strokeOpacity={i % 5 ? 0.3 : 0.65} strokeWidth={0.7} />)}
      <Metric x={33} icon="time" title={data.plannedTime ? l.eta : l.time} value={duration} />
      {includeSpeed ? <Metric x={143} icon="max" title={l.max + ' ' + l.kph} value={peak === null ? dash : String(peak)} /> : null}
      <Metric x={includeSpeed ? 247 : 208} icon="people" title={l.people} value={String(participants).padStart(2, '0')} />
      <Path d={includeSpeed ? 'M130 503v36M234 503v36' : 'M180 503v36'} stroke={white} strokeOpacity={0.18} />
      <Path d="M107 560h146l-6 15H113Z" fill={ink} fillOpacity={0.84} />
      <Label x={180} y={570} fontSize={7.8} letterSpacing={1.6} fill={white} textAnchor="middle" fontWeight="600">NOXASTREETAPP.COM</Label>
    </Svg>
  );
}
