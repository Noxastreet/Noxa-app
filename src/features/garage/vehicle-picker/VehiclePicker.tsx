import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { NoxaButton, NoxaInput } from '@/src/components/ui';
import { normalizeManualVehicleIdentity } from './identity';

import {
  getCatalogVehicleGeneration,
  getCatalogVehicleMake,
  getCatalogVehicleModel,
  type SupportedVehicleType,
} from '@/src/data/vehicleCatalogRegistry';
import { colors, radius, spacing, typography } from '@/src/theme';

import {
  getVehicleGenerationPickerItems,
  getVehicleMakePickerItems,
  getVehicleModelPickerItems,
  getVehicleTypePickerItems,
  getVehicleYearPickerItems,
  hasVehiclePickerGenerationStep,
} from './selectors';
import { emptyVehiclePickerSelection, type VehiclePickerSelection, type VehiclePickerStep } from './types';
import { GenerationCard } from './components/GenerationCard';
import { MakeCard } from './components/MakeCard';
import { ModelCard } from './components/ModelCard';
import { PopularMakeCard } from './components/PopularMakeCard';
import { VehicleIdentityPreview } from './components/VehicleIdentityPreview';
import { VehiclePickerStage } from './components/VehiclePickerStage';
import { VehicleTypeCard } from './components/VehicleTypeCard';
import { VehicleTypeIcon } from './components/VehicleTypeIcon';
import { YearCard } from './components/YearCard';
import { pickerMotion } from './motion';

type VehiclePickerProps = {
  quickSetup?: boolean;
  initialSelection?: VehiclePickerSelection | null;
  onCancel: () => void;
  onComplete: (selection: VehiclePickerSelection) => void;
  onManualEntry?: (vehicleType: SupportedVehicleType | null) => void;
  onSkip?: () => void;
};

const stepNumber: Partial<Record<VehiclePickerStep, number>> = {
  type: 1,
  make: 2,
  model: 3,
  generation: 4,
  year: 5,
  confirm: 6,
  manual: 4,
};

const preferredPopularMakeIds: Record<SupportedVehicleType, string[]> = {
  car: ['bmw', 'mercedes-benz', 'audi', 'volkswagen', 'toyota', 'honda', 'mazda', 'nissan'],
  motorcycle: ['honda', 'yamaha', 'kawasaki', 'suzuki', 'ducati', 'bmw-motorrad', 'ktm', 'triumph'],
};

function matchesQuery(label: string, query: string) {
  return label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}

function SearchField({ onChangeText, placeholder, value }: { onChangeText: (value: string) => void; placeholder: string; value: string }) {
  const { t } = useLanguage();
  return (
    <View style={styles.searchWrap}>
      <Ionicons name="search" size={18} color={colors.textMuted} />
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textQuiet}
        style={styles.searchInput}
        value={value}
      />
      {value ? (
        <NoxaMotionPressable accessibilityLabel={t("Clear search")} accessibilityRole="button" onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={18} color={colors.textQuiet} />
        </NoxaMotionPressable>
      ) : null}
    </View>
  );
}

function ManualEntryAction({ onPress }: { onPress: () => void }) {
  const { t } = useLanguage();
  return (
    <NoxaMotionPressable accessibilityRole="button" onPress={onPress} style={[styles.manualAction]}>
      <Ionicons name="create-outline" size={17} color={colors.textMuted} />
      <Text style={styles.manualText}>{t("CAN’T FIND IT? ADD MANUALLY")}</Text>
    </NoxaMotionPressable>
  );
}

export function VehiclePicker({ quickSetup = false, initialSelection = null, onCancel, onComplete, onManualEntry, onSkip }: VehiclePickerProps) {
  const { t } = useLanguage();
  const [step, setStep] = useState<VehiclePickerStep>(initialSelection?.manualIdentity ? 'manual' : initialSelection?.year ? 'year' : 'type');
  const [selection, setSelection] = useState<VehiclePickerSelection>(initialSelection ? { ...initialSelection, generationId: quickSetup ? null : initialSelection.generationId } : emptyVehiclePickerSelection);
  const [query, setQuery] = useState('');
  const [manualBrand, setManualBrand] = useState(initialSelection?.manualIdentity?.brand ?? '');
  const [manualModel, setManualModel] = useState(initialSelection?.manualIdentity?.model ?? '');
  const [manualYear, setManualYear] = useState(initialSelection?.manualIdentity && initialSelection.year ? String(initialSelection.year) : '');
  const [manualBackStep, setManualBackStep] = useState<VehiclePickerStep>('make');
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const scrollRef = useRef<ScrollView>(null);
  const reduceMotion = useReducedMotion();
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [step]);
  function feedback() { setDirection('forward'); if (!reduceMotion) void Haptics.selectionAsync().catch(() => undefined); }

  const make = selection.vehicleType && selection.makeId
    ? getCatalogVehicleMake(selection.vehicleType, selection.makeId)
    : null;
  const model = selection.vehicleType && selection.makeId && selection.modelId
    ? getCatalogVehicleModel(selection.vehicleType, selection.makeId, selection.modelId)
    : null;
  const generation = selection.vehicleType && selection.makeId && selection.modelId && selection.generationId
    ? getCatalogVehicleGeneration(selection.vehicleType, selection.makeId, selection.modelId, selection.generationId)
    : null;

  const makeItems = useMemo(
    () => selection.vehicleType ? getVehicleMakePickerItems(selection.vehicleType) : [],
    [selection.vehicleType],
  );
  const modelItems = useMemo(
    () => selection.vehicleType && selection.makeId
      ? getVehicleModelPickerItems(selection.vehicleType, selection.makeId)
      : [],
    [selection.makeId, selection.vehicleType],
  );
  const generationItems = useMemo(
    () => selection.vehicleType && selection.makeId && selection.modelId
      ? getVehicleGenerationPickerItems(selection.vehicleType, selection.makeId, selection.modelId)
      : [],
    [selection.makeId, selection.modelId, selection.vehicleType],
  );
  const yearItems = useMemo(
    () => selection.vehicleType && selection.makeId && selection.modelId
      ? getVehicleYearPickerItems(selection.vehicleType, selection.makeId, selection.modelId, selection.generationId)
      : [],
    [selection.generationId, selection.makeId, selection.modelId, selection.vehicleType],
  );

  const filteredMakes = useMemo(() => makeItems.filter((item) => matchesQuery(item.label, query)), [makeItems, query]);
  const filteredModels = useMemo(() => modelItems.filter((item) => matchesQuery(item.label, query)), [modelItems, query]);

  const popularMakes = useMemo(() => {
    if (!selection.vehicleType) return [];
    const preferredIds = preferredPopularMakeIds[selection.vehicleType];
    const itemsById = new Map(makeItems.map((item) => [item.makeId, item]));
    const preferred = preferredIds.flatMap((makeId) => {
      const item = itemsById.get(makeId);
      return item ? [item] : [];
    });
    const preferredSet = new Set(preferred.map((item) => item.makeId));
    const fallback = makeItems.filter((item) => item.popular && !preferredSet.has(item.makeId));
    return [...preferred, ...fallback].slice(0, 8);
  }, [makeItems, selection.vehicleType]);

  const otherMakes = useMemo(() => {
    const popularIds = new Set(popularMakes.map((item) => item.makeId));
    return makeItems.filter((item) => !popularIds.has(item.makeId));
  }, [makeItems, popularMakes]);

  const selectType = (vehicleType: SupportedVehicleType) => {
    feedback();
    setSelection({ ...emptyVehiclePickerSelection, vehicleType });
    setQuery('');
    setStep('make');
  };

  const selectMake = (makeId: string) => {
    feedback();
    setSelection((current) => ({ ...current, makeId, modelId: null, generationId: null, year: null }));
    setQuery('');
    setStep('model');
  };

  const selectModel = (modelId: string) => {
    if (!selection.vehicleType || !selection.makeId) return;
    feedback();
    const hasGenerations = hasVehiclePickerGenerationStep(selection.vehicleType, selection.makeId, modelId);
    setSelection((current) => ({ ...current, modelId, generationId: null, year: null }));
    setQuery('');
    setStep(!quickSetup && hasGenerations ? 'generation' : 'year');
  };

  const selectGeneration = (generationId: string) => {
    feedback();
    setSelection((current) => ({ ...current, generationId, year: null }));
    setStep('year');
  };

  const selectYear = (year: number) => {
    feedback();
    if (quickSetup && selection.vehicleType && selection.makeId && selection.modelId) {
      // Only resolve a generation when catalog year data identifies exactly one.
      const matches = generationItems.filter(item => getVehicleYearPickerItems(selection.vehicleType!, selection.makeId!, selection.modelId!, item.generationId).some(candidate => candidate.year === year));
      const next = { ...selection, year, generationId: matches.length === 1 ? matches[0].generationId : null };
      setSelection(next);
      onComplete(next);
      return;
    }
    setSelection((current) => ({ ...current, year }));
    setStep('confirm');
  };

  const openManual = () => {
    if (!selection.vehicleType) return;
    if (onManualEntry) { onManualEntry(selection.vehicleType); return; }
    setManualBrand(make?.name ?? (step === 'make' ? query.trim() : ''));
    setManualModel(model?.name ?? (step === 'model' ? query.trim() : ''));
    setManualYear(selection.year ? String(selection.year) : '');
    setManualBackStep(step);
    setDirection('forward');
    setStep('manual');
  };
  const manualValue = normalizeManualVehicleIdentity(manualBrand, manualModel, manualYear);
  const goBack = () => {
    setDirection('back');
    setQuery('');
    if (step === 'manual') {
      if (selection.manualIdentity) { setSelection({ ...emptyVehiclePickerSelection, vehicleType: selection.vehicleType }); setStep('make'); }
      else setStep(manualBackStep);
      return;
    }
    if (step === 'type') {
      onCancel();
      return;
    }
    if (step === 'make') {
      setSelection(emptyVehiclePickerSelection);
      setStep('type');
      return;
    }
    if (step === 'model') {
      setSelection((current) => ({ ...current, makeId: null, modelId: null, generationId: null, year: null }));
      setStep('make');
      return;
    }
    if (step === 'generation') {
      setSelection((current) => ({ ...current, modelId: null, generationId: null, year: null }));
      setStep('model');
      return;
    }
    if (step === 'year') {
      if (selection.generationId && !quickSetup) {
        setSelection((current) => ({ ...current, generationId: null, year: null }));
        setStep('generation');
      } else {
        setSelection((current) => ({ ...current, modelId: null, generationId: null, year: null }));
        setStep('model');
      }
      return;
    }
    if (step === 'confirm') {
      setSelection((current) => ({ ...current, year: null }));
      setStep('year');
    }
  };

  const progress = quickSetup ? (step === 'year' ? 4 : stepNumber[step] ?? 1) : stepNumber[step] ?? 1;
  const progressWidth = `${Math.min(progress, quickSetup ? 5 : 6) / (quickSetup ? 5 : 6) * 100}%` as `${number}%`;
  const hasMakeQuery = query.trim().length > 0;

  return (
    <View style={styles.root}>
      <View style={styles.progressTrack}>
        <Animated.View layout={pickerMotion.layout} style={[styles.progressFill, { width: progressWidth }]} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {step === 'type' ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={t("NOXA GARAGE")}
            onBack={goBack}
            subtitle={t("Start with the machine that represents you.")}
            title={t("What do you drive?")}>
            <View style={styles.stack}>
              {getVehicleTypePickerItems().map((item) => (
                <VehicleTypeCard key={item.motionKey} item={item} onPress={() => selectType(item.vehicleType)} />
              ))}
            </View>
          </VehiclePickerStage>
        ) : null}

        {step === 'make' && selection.vehicleType ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={selection.vehicleType === 'car' ? t("CAR") : t("MOTORCYCLE")}
            onBack={goBack}
            subtitle={t("Search or choose a manufacturer.")}
            title={t("Choose make")}>
            <SearchField onChangeText={setQuery} placeholder={t("Search make")} value={query} />

            {hasMakeQuery ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>{t("SEARCH RESULTS")}</Text>
                <View style={styles.stack}>
                  {filteredMakes.map((item) => (
                    <MakeCard key={item.motionKey} item={item} onPress={() => selectMake(item.makeId)} />
                  ))}
                </View>
              </View>
            ) : (
              <>
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionLabel}>{t("POPULAR")}</Text>
                  <View style={styles.popularGrid}>
                    {popularMakes.map((item) => (
                      <View key={`${item.motionKey}:popular-cell`} style={styles.popularCell}>
                        <PopularMakeCard item={item} onPress={() => selectMake(item.makeId)} />
                      </View>
                    ))}
                  </View>
                </View>

                {otherMakes.length > 0 ? (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionLabel}>{t("MORE MAKES")}</Text>
                    <View style={styles.stack}>
                      {otherMakes.map((item) => (
                        <MakeCard key={item.motionKey} item={item} onPress={() => selectMake(item.makeId)} />
                      ))}
                    </View>
                  </View>
                ) : null}
              </>
            )}

            {filteredMakes.length === 0 ? <Text style={styles.emptyText}>{t("No matching makes.")}</Text> : null}
            <ManualEntryAction onPress={openManual} />
          </VehiclePickerStage>
        ) : null}

        {step === 'model' && selection.vehicleType && selection.makeId ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={make?.name ?? t("MODEL")}
            onBack={goBack}
            subtitle={t("Select your model.")}
            title={t("Choose model")}>
            <VehicleIdentityPreview make={make?.name} vehicleType={selection.vehicleType} />
            <SearchField onChangeText={setQuery} placeholder={t("Search model")} value={query} />
            <View style={styles.stack}>
              {filteredModels.map((item) => (
                <ModelCard key={item.motionKey} item={item} onPress={() => selectModel(item.modelId)} />
              ))}
            </View>
            {filteredModels.length === 0 ? <Text style={styles.emptyText}>{t("No matching models.")}</Text> : null}
            <ManualEntryAction onPress={openManual} />
          </VehiclePickerStage>
        ) : null}

        {step === 'generation' && selection.vehicleType && selection.makeId && selection.modelId ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={model?.name ?? t("GENERATION")}
            onBack={goBack}
            subtitle={t("Pick the generation that matches your vehicle.")}
            title={t("Choose generation")}>
            <VehicleIdentityPreview make={make?.name} model={model?.name} vehicleType={selection.vehicleType} />
            <View style={styles.stack}>
              {generationItems.map((item) => (
                <GenerationCard key={item.motionKey} item={item} onPress={() => selectGeneration(item.generationId)} />
              ))}
            </View>
          </VehiclePickerStage>
        ) : null}

        {step === 'year' && selection.vehicleType && selection.makeId && selection.modelId ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={generation?.label ?? model?.name ?? t("YEAR")}
            onBack={goBack}
            subtitle={t("Choose the production year.")}
            title={t("Choose year")}>
            <VehicleIdentityPreview
              generation={generation?.label}
              make={make?.name}
              model={model?.name}
              vehicleType={selection.vehicleType}
            />
            <View style={styles.yearGrid}>
              {yearItems.map((item) => (
                <View key={item.motionKey} style={styles.yearCell}>
                  <YearCard item={item} onPress={() => selectYear(item.year)} />
                </View>
              ))}
            </View>
            <ManualEntryAction onPress={openManual} />
          </VehiclePickerStage>
        ) : null}

        {step === 'manual' && selection.vehicleType ? (
          <VehiclePickerStage direction={direction} eyebrow={t("YOUR VEHICLE")} title={t("Add vehicle manually")}
            subtitle={t("Enter your actual make, model and year if the catalog does not match.")} onBack={goBack}>
            <NoxaInput label={t("Brand · required")} value={manualBrand} onChangeText={setManualBrand} maxLength={60} autoCapitalize="words" />
            <NoxaInput label={t("Model")} value={manualModel} onChangeText={setManualModel} maxLength={60} autoCapitalize="words" />
            <NoxaInput label={t("Year")} value={manualYear} onChangeText={setManualYear} maxLength={4} keyboardType="number-pad" />
            <Text style={styles.emptyText}>{t("Use a four-digit year. Manual details do not change the shared catalog.")}</Text>
            <NoxaButton fullWidth title={t("Continue")} disabled={!manualValue} onPress={() => {
              if (!manualValue || !selection.vehicleType) return;
              onComplete({ ...emptyVehiclePickerSelection, vehicleType: selection.vehicleType, year: manualValue.year,
                manualIdentity: { brand: manualValue.brand, model: manualValue.model } });
            }} />
          </VehiclePickerStage>
        ) : null}

        {step === 'confirm' && selection.vehicleType && selection.makeId && selection.modelId && selection.year ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={t("YOUR VEHICLE")}
            onBack={goBack}
            subtitle={t("Confirm the identity before adding details.")}
            title={t("Looks right?")}>
            <View style={styles.confirmCard}>
              <View style={styles.confirmTopline}>
                <View style={styles.confirmIcon}>
                  <VehicleTypeIcon vehicleType={selection.vehicleType} size={24} color={colors.primaryHover} />
                </View>
                <Text style={styles.confirmEyebrow}>{selection.vehicleType === 'motorcycle' ? t("MOTORCYCLE") : t("CAR")}</Text>
              </View>
              <Text style={styles.confirmTitle}>{[make?.name, model?.name].filter(Boolean).join(' ')}</Text>
              <Text style={styles.confirmMeta}>{[generation?.label, selection.year].filter(Boolean).join(' · ')}</Text>
              <NoxaMotionPressable
                accessibilityRole="button"
                onPress={() => onComplete(selection)}
                style={[styles.primaryButton]}>
                <Text style={styles.primaryButtonText}>{t("USE THIS VEHICLE")}</Text>
                <Ionicons name="arrow-forward" size={17} color={colors.text} />
              </NoxaMotionPressable>
            </View>
          </VehiclePickerStage>
        ) : null}
      </ScrollView>
      {onSkip ? <View style={styles.skipFooter}><NoxaButton fullWidth variant="secondary" title={t("Skip vehicle for now")} onPress={onSkip} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  skipFooter: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, paddingTop: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  progressTrack: {
    height: 2,
    backgroundColor: colors.divider,
  },
  progressFill: {
    height: 2,
    backgroundColor: colors.primary,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  stack: {
    gap: spacing.sm,
  },
  sectionBlock: {
    gap: spacing.sm,
  },
  sectionLabel: {
    color: colors.textQuiet,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  popularCell: {
    width: '48%',
  },
  searchWrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceBase,
  },
  searchInput: {
    flex: 1,
    minHeight: 46,
    color: colors.text,
    fontSize: typography.body,
    fontWeight: '700',
  },
  emptyText: {
    paddingVertical: spacing.xl,
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: '700',
    textAlign: 'center',
  },
  manualAction: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  manualText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.75,
  },
  skipAction: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  skipText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  yearCell: {
    width: '30.8%',
  },
  confirmCard: {
    padding: spacing.xl,
    borderRadius: radius.hero,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
  },
  confirmTopline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  confirmIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.primarySubtle,
  },
  confirmEyebrow: {
    color: colors.textAccent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  confirmTitle: {
    marginTop: spacing.lg,
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 30,
    fontWeight: '900',
    lineHeight: 34,
    textTransform: 'uppercase',
  },
  confirmMeta: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: typography.body,
    fontWeight: '700',
  },
  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xl,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.985 }],
  },
});
