import { useLanguage } from '@/src/i18n/language';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '@/src/theme';

// Web and unsupported runtimes keep account entry usable without the native map SDK.
export function JourneyMap(_props: { driving: boolean; selected: boolean }) {
  const { t } = useLanguage();
  return <View style={styles.root}><Text style={styles.title}>{t("NOXA Map")}</Text><Text style={styles.detail}>{t("Interactive map preview is available in the mobile app.")}</Text></View>;
}
const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.surfaceBase, padding: spacing.lg },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  detail: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
});
