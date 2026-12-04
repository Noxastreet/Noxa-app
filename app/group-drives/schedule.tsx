import { useLanguage } from '@/src/i18n/language';
import { useReducedMotion } from 'react-native-reanimated';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/src/components/layout/Screen';
import { NoxaButton, NoxaLoadingState } from '@/src/components/ui';
import {
  GroupDriveHeader,
  GroupDriveStep,
  loadGroupDriveDetails,
  updateDriveDetails,
  type GroupDriveDetails,
} from '@/src/features/group-drive';
import { colors, radius, spacing, typography } from '@/src/theme';

type ScheduleMode = 'ready' | 'scheduled';
type PickerMode = 'date' | 'time';

function nextStart() {
  const value = new Date(Date.now() + 60 * 60 * 1000);
  value.setMinutes(Math.ceil(value.getMinutes() / 15) * 15, 0, 0);
  return value;
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

function ScheduleChoice({
  active,
  caption,
  icon,
  label,
  onPress,
}: {
  active: boolean;
  caption: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <NoxaMotionPressable
      accessibilityLabel={`${label}, ${active ? 'selected' : 'not selected'}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.choice, active && styles.choiceActive]}>
      <View style={[styles.choiceIcon, active && styles.choiceIconActive]}>
        <Ionicons name={icon} size={20} color={active ? colors.text : colors.textMuted} />
      </View>
      <View style={styles.choiceCopy}>
        <Text style={styles.choiceLabel}>{label}</Text>
        <Text style={styles.choiceCaption}>{caption}</Text>
      </View>
      <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={21} color={active ? colors.primaryHover : colors.textQuiet} />
    </NoxaMotionPressable>
  );
}

export default function GroupDriveScheduleScreen() {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const params = useLocalSearchParams<{ id?: string; mode?: string }>();
  const driveSessionId = typeof params.id === 'string' ? params.id : '';
  const editMode = params.mode === 'edit';
  const [drive, setDrive] = useState<GroupDriveDetails | null>(null);
  const [mode, setMode] = useState<ScheduleMode>('ready');
  const [scheduledAt, setScheduledAt] = useState(nextStart);
  const [pickerMode, setPickerMode] = useState<PickerMode | null>(null);
  const [draftDate, setDraftDate] = useState(nextStart);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!driveSessionId) {
      setError('This Group Drive link is invalid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const loaded = await loadGroupDriveDetails(driveSessionId);
      setDrive(loaded);
      if (loaded.scheduledStartAt) {
        const date = new Date(loaded.scheduledStartAt);
        if (!Number.isNaN(date.getTime())) setScheduledAt(date);
        setMode('scheduled');
      } else {
        setMode('ready');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Schedule could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [driveSessionId]);

  useEffect(() => { void load(); }, [load]);

  const openPicker = (nextMode: PickerMode) => {
    setDraftDate(scheduledAt);
    setPickerMode(nextMode);
  };

  const commitPicker = () => {
    setScheduledAt((current) =>
      pickerMode === 'date'
        ? new Date(draftDate.getFullYear(), draftDate.getMonth(), draftDate.getDate(), current.getHours(), current.getMinutes())
        : new Date(current.getFullYear(), current.getMonth(), current.getDate(), draftDate.getHours(), draftDate.getMinutes()),
    );
    setPickerMode(null);
  };

  const continueFlow = async () => {
    if (!drive) return;
    if (mode === 'scheduled' && scheduledAt.getTime() <= Date.now() + 60_000) {
      setError('Choose a future start time.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateDriveDetails(
        drive.id,
        drive.title,
        drive.description ?? '',
        mode === 'scheduled' ? scheduledAt.toISOString() : null,
        drive.crewId,
      );
      if (editMode) {
        router.replace({ pathname: '/group-drives/[id]', params: { id: drive.id } });
      } else {
        router.replace({ pathname: '/group-drives/review', params: { id: drive.id } });
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Schedule could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll constrained={false} contentStyle={styles.content}>
      <GroupDriveHeader title={editMode ? 'EDIT TIMING' : 'SCHEDULE'} subtitle={t("Invite-only · no visibility toggle")} />
      {!editMode ? <GroupDriveStep current={4} label={t("Timing")} /> : null}
      <View style={styles.intro}>
        <Text style={styles.title}>{editMode ? 'Update the timing.' : 'Choose when the group gets ready.'}</Text>
        <Text style={styles.body}>{t("A scheduled time never starts location sharing. The host starts the Active Drive explicitly later.")}</Text>
      </View>
      {loading ? <NoxaLoadingState label={t("Loading schedule…")} /> : (
        <View accessibilityRole="radiogroup" style={styles.choices}>
          <ScheduleChoice
            active={mode === 'ready'}
            caption={t("Keep the drive ready until the host starts it")}
            icon="flash-outline"
            label={t("When everyone is ready")}
            onPress={() => setMode('ready')}
          />
          <ScheduleChoice
            active={mode === 'scheduled'}
            caption={t("Show invited drivers a planned start time")}
            icon="calendar-outline"
            label={t("Schedule for later")}
            onPress={() => setMode('scheduled')}
          />
        </View>
      )}
      {mode === 'scheduled' && !loading ? (
        <View style={styles.pickers}>
          <NoxaMotionPressable accessibilityRole="button" onPress={() => openPicker('date')} style={[styles.picker]}>
            <Text style={styles.pickerLabel}>{t("DATE")}</Text>
            <Text style={styles.pickerValue}>{dateFormat.format(scheduledAt)}</Text>
          </NoxaMotionPressable>
          <NoxaMotionPressable accessibilityRole="button" onPress={() => openPicker('time')} style={[styles.picker]}>
            <Text style={styles.pickerLabel}>{t("TIME")}</Text>
            <Text style={styles.pickerValue}>{timeFormat.format(scheduledAt)}</Text>
          </NoxaMotionPressable>
        </View>
      ) : null}
      <View style={styles.privacyNote}>
        <Ionicons name="shield-checkmark-outline" size={20} color={colors.primaryHover} />
        <View style={styles.privacyCopy}>
          <Text style={styles.privacyTitle}>{t("Invite-only access")}</Text>
          <Text style={styles.privacyBody}>{t("There is no Public or Crew-wide visibility mode in the MVP.")}</Text>
        </View>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <NoxaButton
        disabled={loading || !drive}
        fullWidth
        loading={saving}
        onPress={() => void continueFlow()}
        title={editMode ? 'Save timing' : 'Review route'}
        trailingIcon={editMode ? undefined : <Ionicons name="arrow-forward" size={18} color={colors.text} />}
      />
      <Modal animationType={reduceMotion ? "none" : "fade"} transparent visible={pickerMode !== null} onRequestClose={() => setPickerMode(null)}>
        <View style={styles.backdrop}>
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <NoxaMotionPressable accessibilityRole="button" style={styles.pickerControl} onPress={() => setPickerMode(null)}><Text style={styles.pickerAction}>{t("Cancel")}</Text></NoxaMotionPressable>
              <Text style={styles.pickerTitle}>{t("Select")}{pickerMode}</Text>
              <NoxaMotionPressable accessibilityRole="button" style={styles.pickerControl} onPress={commitPicker}><Text style={styles.pickerDone}>{t("Done")}</Text></NoxaMotionPressable>
            </View>
            <DateTimePicker
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              minimumDate={new Date()}
              mode={pickerMode ?? 'date'}
              onChange={(_, selected) => { if (selected) setDraftDate(selected); }}
              textColor={colors.text}
              themeVariant="dark"
              value={draftDate}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pickerControl: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  intro: { gap: spacing.sm, paddingTop: spacing.sm },
  title: { color: colors.text, fontFamily: typography.fontFamily.display, ...typography.v2.section, fontWeight: '900' },
  body: { color: colors.textMuted, ...typography.v2.body },
  choices: { gap: spacing.sm },
  choice: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  choiceActive: { borderColor: colors.borderAccent, backgroundColor: colors.primarySubtle },
  choiceIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surfaceSoft },
  choiceIconActive: { backgroundColor: colors.primary },
  choiceCopy: { flex: 1, minWidth: 0 },
  choiceLabel: { color: colors.text, fontSize: 15, fontWeight: '800' },
  choiceCaption: { marginTop: 3, color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  pickers: { flexDirection: 'row', gap: spacing.sm },
  picker: { flex: 1, minHeight: 72, justifyContent: 'center', padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSoft },
  pickerLabel: { color: colors.textQuiet, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  pickerValue: { marginTop: spacing.xs, color: colors.text, fontSize: 15, fontWeight: '800' },
  privacyNote: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primarySubtle },
  privacyCopy: { flex: 1 },
  privacyTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  privacyBody: { marginTop: 3, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  pressed: { opacity: 0.8 },
  error: { color: colors.textAccent, fontSize: 13, fontWeight: '700' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  pickerSheet: { padding: spacing.lg, paddingBottom: spacing.xxl, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, backgroundColor: colors.surfaceRaised },
  pickerHeader: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerAction: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  pickerDone: { color: colors.textAccent, fontSize: 14, fontWeight: '800' },
  pickerTitle: { color: colors.text, fontSize: 14, fontWeight: '800', textTransform: 'capitalize' },
});
