import { DriveStory } from '@/src/features/social/DriveStory';
import { useLanguage } from '@/src/i18n/language';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DriveLight } from '@/src/features/group-drive/components/DriveMoments';
import { Screen } from '@/src/components/layout/Screen';
import { NoxaButton, NoxaDetailReveal, NoxaEmptyState, NoxaLoadingState } from '@/src/components/ui';
import {
  DriveStatus,
  GroupDriveHeader,
  loadGroupDriveSummary,
  type GroupDriveSummary,
} from '@/src/features/group-drive';
import { colors, radius, spacing, typography } from '@/src/theme';

function completionLabel(summary: GroupDriveSummary) {
  if (summary.endReason === 'host_completed') return 'Completed by host';
  if (summary.endReason === 'host_cancelled') return 'Cancelled by host';
  if (summary.endReason === 'expired') return 'Ended after the active window expired';
  return summary.sessionStatus === 'completed' ? 'Completed' : 'Cancelled';
}

function completionTime(value: string | null, locale: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function GroupDriveSummaryScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const driveSessionId = typeof params.id === 'string' ? params.id : '';
  return <DriveSummary key={driveSessionId} driveSessionId={driveSessionId} />;
}

function DriveSummary({ driveSessionId }: { driveSessionId: string }) {
  const { t, locale } = useLanguage();
  const [summary, setSummary] = useState<GroupDriveSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!driveSessionId) {
      setError('This Group Drive link is invalid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setSummary(await loadGroupDriveSummary(driveSessionId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Drive summary could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [driveSessionId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) {
    return (
      <Screen constrained={false} contentStyle={styles.content}>
        <GroupDriveHeader title={t("DRIVE SUMMARY")} />
        <NoxaLoadingState label={t("Loading drive summary…")} />
      </Screen>
    );
  }

  if (!summary) {
    return (
      <Screen constrained={false} contentStyle={styles.content}>
        <GroupDriveHeader title={t("DRIVE SUMMARY")} />
        <NoxaEmptyState
          icon="alert-circle-outline"
          title={t("Summary unavailable")}
          body={t(error ?? 'This completed Group Drive is unavailable.')}
        />
        <NoxaButton fullWidth onPress={() => void load()} title={t("Retry")} variant="secondary" />
        <NoxaButton fullWidth onPress={() => router.replace('/group-drives')} title={t("Back to Group Drives")} variant="ghost" />
      </Screen>
    );
  }

  const meters = summary.routeDistanceMeters;
  const seconds = summary.routeDurationSeconds;
  const distance = meters === null || !Number.isFinite(meters) || meters < 0 ? '—'
    : meters < 1000 ? t('{value} m', { value: Math.round(meters).toLocaleString(locale) })
      : t('{value} km', { value: (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }) });
  const minutes = seconds !== null && Number.isFinite(seconds) && seconds > 0
    ? Math.max(1, Math.round(seconds / 60)) : null;
  const duration = minutes === null ? '—' : [
    minutes >= 60 && t('{value} h', { value: String(Math.floor(minutes / 60)) }),
    minutes % 60 !== 0 && t('{value} min', { value: String(minutes % 60) }),
  ].filter(Boolean).join(' ');
  const completed = summary.sessionStatus === 'completed' && summary.endReason !== 'expired';
  const labels = {
    accepted: t('Invitation accepted'), active: t('In drive'), left: t('Left the drive'), removed: t('Removed from drive'),
  };

  return (
    <Screen scroll constrained={false} contentStyle={styles.content}>
      <GroupDriveHeader title={t("DRIVE SUMMARY")} subtitle={t("Recorded Group Drive outcome")} />

      <NoxaDetailReveal style={styles.hero}>
        {completed ? <DriveLight finish /> : null}
        <DriveStatus status={summary.sessionStatus} />
        <Text style={styles.title}>{summary.title}</Text>
        <View style={styles.outcomeRow}>
          <Ionicons
            name={completed ? 'flag' : 'close-circle-outline'}
            size={18}
            color={completed ? colors.success : colors.textMuted}
          />
          <Text style={styles.outcome}>{t(completionLabel(summary))}</Text>
        </View>
        <Text style={styles.completedAt}>{completionTime(summary.completedAt, locale)}</Text>
      </NoxaDetailReveal>

      <View style={styles.metrics}>
        <View style={styles.metricBlock}>
          <Text style={styles.metric}>{distance}</Text>
          <Text style={styles.metricLabel}>{t("PLANNED ROUTE")}</Text>
        </View>
        <View style={styles.metricBlock}>
          <Text style={styles.metric}>{duration}</Text>
          <Text style={styles.metricLabel}>{t("PLANNED TIME")}</Text>
        </View>
      </View>
      <Text style={styles.truthNote}>
        {t("NOXA does not infer distance driven, speed, rank or arrival history from this summary. These values describe the route that was planned for the Group Drive.")}</Text>

      {completed ? (
        <DriveStory key={summary.driveSessionId} id={summary.driveSessionId} completedAt={summary.completedAt}
          planMeters={meters} planSeconds={seconds}
          participants={summary.participants.filter(p => p.status === 'active' || p.status === 'accepted').length} />
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t("PARTICIPANTS")}</Text>
          <Text style={styles.sectionCount}>{summary.participants.length}</Text>
        </View>
        {summary.participants.length ? summary.participants.map((participant) => (
          <View key={participant.userId} style={styles.participantRow}>
            <View style={styles.participantIcon}>
              <Ionicons
                name={participant.role === 'host' ? 'key-outline' : 'person-outline'}
                size={18}
                color={colors.textMuted}
              />
            </View>
            <View style={styles.participantCopy}>
              <Text numberOfLines={1} style={styles.participantName}>{participant.displayName}</Text>
              <Text style={styles.participantMeta}>
                {participant.role === 'host' ? t('Host') : t('Participant')} · {labels[participant.status]}
              </Text>
            </View>
          </View>
        )) : (
          <Text style={styles.emptyParticipants}>{t("No participant records are available.")}</Text>
        )}
      </View>

      <NoxaButton fullWidth onPress={() => router.replace('/group-drives')} title={t("Back to Group Drives")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  hero: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  title: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    ...typography.v2.value,
    fontWeight: '900',
  },
  outcomeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  outcome: { flex: 1, color: colors.textMuted, fontSize: 13, fontWeight: '800' },
  completedAt: { color: colors.textQuiet, fontSize: 12, fontWeight: '600' },
  metrics: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.lg,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.divider,
  },
  metricBlock: { flex: 1, gap: spacing.xxs },
  metric: { color: colors.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  metricLabel: { color: colors.textQuiet, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  truthNote: {
    marginTop: -spacing.md,
    color: colors.textQuiet,
    fontSize: 11,
    lineHeight: 17,
  },
  section: { gap: spacing.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: colors.textQuiet, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  sectionCount: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
  participantRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  participantIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  participantCopy: { flex: 1, minWidth: 0 },
  participantName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  participantMeta: { marginTop: 2, color: colors.textMuted, fontSize: 11, textTransform: 'capitalize' },
  emptyParticipants: { color: colors.textMuted, fontSize: 13, lineHeight: 19, paddingVertical: spacing.md },
});
