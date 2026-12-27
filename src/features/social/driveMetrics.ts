// Device-only measurements. No coordinates, route history, other drivers or network writes.
export type MotionSample = { timestamp: number; accuracy: number; metersPerSecond: number };
type RecordState = {
  user: string; drive: string; startedAt: string | null;
  previous: MotionSample; peak: number | null; meters: number; seconds: number;
};

let record: RecordState | null = null;
const lifetime = 12 * 60 * 60 * 1000;

export function clearDriveMotion() { record = null; }

// Only attach to a focused, verified active drive. Never bridge gaps in sensor coverage.
export function observeDriveMotion(user: string, drive: string, startedAt: string | null,
  sample: MotionSample, now = Date.now()) {
  const { timestamp, accuracy, metersPerSecond } = sample;
  if (!user || !drive || !Number.isFinite(timestamp) || timestamp <= 0
    || timestamp < now - 10_000 || timestamp > now + 2_000
    || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 30
    || !Number.isFinite(metersPerSecond) || metersPerSecond < 0 || metersPerSecond > 120) return;
  if (startedAt && timestamp < Date.parse(startedAt)) return;
  const current = { timestamp, accuracy, metersPerSecond };
  if (!record || record.user !== user || record.drive !== drive || now - record.previous.timestamp >= lifetime) {
    record = { user, drive, startedAt, previous: current, peak: null, meters: 0, seconds: 0 };
    return;
  }
  const last = record.previous;
  const seconds = (timestamp - last.timestamp) / 1000;
  if (seconds < 0.25) return;
  record.previous = current;
  record.startedAt ??= startedAt;
  // Reject isolated jumps. A peak needs two consistent GPS readings.
  if (seconds > 10 || Math.abs(metersPerSecond - last.metersPerSecond) > Math.min(12, 3 + 6 * seconds)) return;
  const from = last.metersPerSecond < 0.8 ? 0 : last.metersPerSecond;
  const to = metersPerSecond < 0.8 ? 0 : metersPerSecond;
  record.peak = Math.max(record.peak ?? 0, from, to);
  record.meters += (from + to) / 2 * seconds;
  record.seconds += seconds;
}

export function driveMotion(user: string, drive: string, now = Date.now()) {
  if (record && now - record.previous.timestamp >= lifetime) clearDriveMotion();
  if (!record || record.user !== user || record.drive !== drive) return null;
  return {
    startedAt: record.startedAt,
    peakKmh: record.peak === null ? null : Math.round(record.peak * 3.6),
    recordedMeters: record.meters > 0 && record.seconds >= 5 ? Math.round(record.meters) : null,
    averageKmh: record.seconds >= 5 ? Math.round(record.meters / record.seconds * 3.6) : null,
  };
}

export function elapsedSeconds(startedAt: string | null, completedAt: string | null) {
  if (!startedAt || !completedAt) return null;
  const ms = Date.parse(completedAt) - Date.parse(startedAt);
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.round(ms / 1000)) : null;
}

export function clockLabel(seconds: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const rounded = Math.round(seconds);
  return [Math.floor(rounded / 3600), Math.floor(rounded / 60) % 60, rounded % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function storyMetrics(input: {
  motion: ReturnType<typeof driveMotion>;
  startedAt: string | null; completedAt: string | null;
  planMeters: number | null; planSeconds: number | null;
}, locale: string) {
  const { motion, startedAt, completedAt, planMeters, planSeconds } = input;
  const elapsed = elapsedSeconds(startedAt, completedAt);
  const completed = completedAt ? new Date(completedAt) : null;
  const date = completed && Number.isFinite(completed.getTime())
    ? completed.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const meters = motion?.recordedMeters ?? planMeters;
  return {
    date,
    distance: meters != null && Number.isFinite(meters) && meters > 0
      ? (meters < 100 ? '<' + (0.1).toLocaleString(locale) :
        (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1, useGrouping: false })) : '—',
    recorded: motion?.recordedMeters != null,
    duration: clockLabel(elapsed ?? planSeconds), plannedTime: elapsed === null && planSeconds != null && planSeconds > 0,
    peak: motion?.peakKmh ?? null, average: motion?.averageKmh ?? null,
  };
}
