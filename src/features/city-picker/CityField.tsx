import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/src/theme';

import { CityPicker } from './CityPicker';

type CityFieldProps = {
  countryCode: string | null;
  disabled?: boolean;
  label?: string;
  onChange: (city: string) => void;
  value: string;
};

export function CityField({ countryCode, disabled = false, label = 'City · optional', onChange, value }: CityFieldProps) {
  const { t } = useLanguage();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const hasCountry = Boolean(countryCode);
  const trimmedValue = value.trim();
  const isInteractive = !disabled && hasCountry;

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <NoxaMotionPressable
        accessibilityHint={hasCountry ? undefined : 'Choose a country first'}
        accessibilityLabel={trimmedValue ? `City, ${trimmedValue}` : 'Choose your city'}
        accessibilityRole="button"
        disabled={!isInteractive}
        onPress={() => setIsPickerOpen(true)}
        style={[
          styles.shell,
          !isInteractive && styles.shellDisabled,
        ]}>
        <Ionicons color={colors.textQuiet} name="location-outline" size={20} style={styles.placeholderIcon} />
        <Text numberOfLines={1} style={[styles.value, !trimmedValue && styles.valuePlaceholder]}>
          {trimmedValue || (hasCountry ? 'Add your city' : 'Choose a country first')}
        </Text>
        {trimmedValue ? (
          <NoxaMotionPressable
            accessibilityLabel={t("Clear city")}
            accessibilityRole="button"
            disabled={!isInteractive}
            hitSlop={8}
            onPress={() => onChange('')}
            style={styles.clearButton}>
            <Ionicons color={colors.textQuiet} name="close-circle" size={18} />
          </NoxaMotionPressable>
        ) : isInteractive ? (
          <Ionicons color={colors.textQuiet} name="chevron-forward" size={16} />
        ) : null}
      </NoxaMotionPressable>

      {countryCode ? (
        <CityPicker
          countryCode={countryCode}
          onClose={() => setIsPickerOpen(false)}
          onSelect={(city) => onChange(city)}
          selectedCity={trimmedValue || null}
          visible={isPickerOpen}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: {
    color: colors.textQuiet,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.4,
    lineHeight: 14,
    textTransform: 'uppercase',
  },
  shell: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shellPressed: { borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised },
  shellDisabled: { opacity: 0.5 },
  placeholderIcon: { width: 24, textAlign: 'center' },
  value: { flex: 1, color: colors.text, fontSize: typography.body, fontWeight: '700' },
  valuePlaceholder: { color: colors.textMuted, fontWeight: '600' },
  clearButton: { padding: spacing.xxs },
});
