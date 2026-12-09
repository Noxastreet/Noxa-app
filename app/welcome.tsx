import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NoxaButton, NoxaScreen } from '@/src/components/ui';
import { NoxaCompactLogo } from '@/src/components/brand';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { NoxaFirstJourney } from '@/src/features/onboarding/NoxaFirstJourney';
import { hasSavedLanguage, languages, useLanguage } from '@/src/i18n/language';
import { colors, spacing, radius } from '@/src/theme';

export default function WelcomeScreen() {
  const { language, setLanguage, t } = useLanguage();
  const [choosingLanguage, setChoosingLanguage] = useState(() => !hasSavedLanguage());
  return (
    <NoxaScreen padded={false}>
      {choosingLanguage ? (
        <View style={styles.root}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <NoxaCompactLogo />
            <Text accessibilityRole="header" style={styles.title}>{t('Choose your language')}</Text>
            <Text style={styles.note}>{t('You can change your language anytime in Settings.')}</Text>
            {languages.map(option => (
              <NoxaMotionPressable key={option.code} accessibilityRole="radio" accessibilityLabel={option.name}
                accessibilityState={{checked: language === option.code}}
                onPress={() => setLanguage(option.code)}
                style={[styles.row, language === option.code && styles.selected]}>
                <Text accessible={false} style={styles.flag}>{option.flag}</Text>
                <Text style={styles.name}>{option.name}</Text>
                {language === option.code && <Ionicons name="checkmark-circle" size={24} color={colors.primary} />}
              </NoxaMotionPressable>
            ))}
          </ScrollView>
          <View style={styles.footer}>
            <NoxaButton fullWidth title={t('Continue')} onPress={() => { setLanguage(language); setChoosingLanguage(false); }} />
          </View>
        </View>
      ) : (
        <NoxaFirstJourney
          mode="welcome"
          onLanguage={() => setChoosingLanguage(true)}
          onFinish={() => router.push('/sign-up')}
          onSignIn={() => router.push('/sign-in')}
          onTerms={() => router.push('/terms-of-service')}
          onPrivacy={() => router.push('/privacy-policy')}
        />
      )}
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.md, justifyContent: 'center' },
  title: { color: colors.text, fontSize: 30, fontWeight: '700', marginTop: spacing.lg },
  note: { color: colors.textMuted, fontSize: 15, marginBottom: spacing.md },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.divider, borderRadius: radius.lg, backgroundColor: colors.surfaceBase },
  selected: { borderColor: colors.primary },
  flag: { fontSize: 28 },
  name: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '600' },
  footer: { padding: spacing.lg },
});
