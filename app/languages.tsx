import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { NoxaDetailReveal, NoxaIconButton, NoxaScreen, NoxaTopBar } from '@/src/components/ui';
import { languages, useLanguage } from '@/src/i18n/language';
import { colors, spacing, typography } from '@/src/theme';

export default function LanguagesScreen() {
  const { language, setLanguage, t } = useLanguage();

  return (
    <NoxaScreen padded={false}>
      <View style={styles.shell}>
        <NoxaTopBar
          title={t('LANGUAGES')}
          subtitle={t('Choose the language of NOXA')}
          left={<NoxaIconButton accessibilityLabel={t('Go back')} icon="chevron-back" onPress={() => router.back()} variant="ghost" />}
        />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.list}>
            {languages.map((option, index) => {
              const selected = language === option.code;
              return (
                <NoxaMotionPressable
                  key={option.code}
                  accessibilityRole="radio"
                  accessibilityLabel={option.name}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    setLanguage(option.code);
                    if (!selected) void Haptics.selectionAsync().catch(() => undefined);
                  }}
                  style={[styles.row, index < languages.length - 1 && styles.divider]}>
                  <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
                    <Text allowFontScaling={false} style={styles.flagText}>{option.flag}</Text>
                  </View>
                  <Text style={[styles.name, selected && styles.selectedName]}>{option.name}</Text>
                  <View style={styles.checkSlot}>
                    {selected ? (
                      <NoxaDetailReveal>
                        <Ionicons name="checkmark-circle" size={23} color={colors.textAccent} />
                      </NoxaDetailReveal>
                    ) : null}
                  </View>
                </NoxaMotionPressable>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  content: { paddingTop: spacing.xl, paddingBottom: spacing.xxxl },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  row: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  flag: { width: 40, alignItems: 'center', justifyContent: 'center' },
  flagText: { fontSize: 28, lineHeight: 36 },
  name: { flex: 1, minWidth: 0, color: colors.text, fontSize: typography.v2.row.fontSize, lineHeight: typography.v2.row.lineHeight, fontWeight: '600' },
  checkSlot: { width: 26, alignItems: 'center' },
  selectedName: { fontWeight: '800' },
});
