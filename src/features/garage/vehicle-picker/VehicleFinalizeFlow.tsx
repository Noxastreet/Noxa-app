import { useLanguage } from '@/src/i18n/language';
import { NoxaMotionPressable } from '@/src/components/ui/NoxaMotionPressable';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  getCatalogVehicleGeneration,
  getCatalogVehicleMake,
  getCatalogVehicleModel,
} from '@/src/data/vehicleCatalogRegistry';
import { NoxaButton } from '@/src/components/ui';
import Animated from 'react-native-reanimated';
import { pickerMotion } from './motion';
import { colors, radius, spacing, typography } from '@/src/theme';

import { createVehicleFromPicker, getVehicleQuickAddErrorMessage } from '../vehicleQuickAdd';
import { ColorCard } from './components/ColorCard';
import { VehicleIdentityPreview } from './components/VehicleIdentityPreview';
import { VehiclePhotoCard } from './components/VehiclePhotoCard';
import { VehiclePickerStage } from './components/VehiclePickerStage';
import { VehicleTypeIcon } from './components/VehicleTypeIcon';
import type { VehiclePickerSelection } from './types';
import { vehicleColorOptions, type VehicleColorOption } from './vehicleColors';

type FinalizeStep = 'color' | 'photo' | 'confirm';

type VehicleFinalizeFlowProps = {
  quickSetup?: boolean;
  onBackToPicker: () => void;
  onSaved: (vehicleId: string) => void;
  selection: VehiclePickerSelection;
};

const progressByStep: Record<FinalizeStep, `${number}%`> = {
  color: '75%',
  photo: '87.5%',
  confirm: '100%',
};

export function VehicleFinalizeFlow({ quickSetup = false, onBackToPicker, onSaved, selection }: VehicleFinalizeFlowProps) {
  const { t } = useLanguage();
  const [step, setStep] = useState<FinalizeStep>('color');
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [selectedColor, setSelectedColor] = useState<VehicleColorOption | null>(null);
  const [coverAsset, setCoverAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [failedCoverUri, setFailedCoverUri] = useState<string | null>(null);
  const [coverRevision, setCoverRevision] = useState(0);
  const coverFailed = Boolean(coverAsset && failedCoverUri === coverAsset.uri);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const choosingPhoto = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const vehicleType = selection.vehicleType ?? 'car';
  const make = selection.vehicleType && selection.makeId
    ? getCatalogVehicleMake(selection.vehicleType, selection.makeId)
    : selection.manualIdentity ? { name: selection.manualIdentity.brand } : null;
  const model = selection.vehicleType && selection.makeId && selection.modelId
    ? getCatalogVehicleModel(selection.vehicleType, selection.makeId, selection.modelId)
    : selection.manualIdentity ? { name: selection.manualIdentity.model } : null;
  const generation = selection.vehicleType && selection.makeId && selection.modelId && selection.generationId
    ? getCatalogVehicleGeneration(selection.vehicleType, selection.makeId, selection.modelId, selection.generationId)
    : null;

  const vehicleName = useMemo(
    () => [make?.name, model?.name].filter(Boolean).join(' ') || 'YOUR VEHICLE',
    [make?.name, model?.name],
  );

  const choosePhoto = async () => {
    if (isSaving || choosingPhoto.current) return;
    choosingPhoto.current = true;
    try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        t('Photo access needed'),
        t('Allow photo library access to choose a vehicle cover. You can continue without a photo.'),
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: false,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.78,
      exif: false,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > 6 * 1024 * 1024) {
        setSaveError('Please choose an image smaller than 6 MB.');
        return;
      }
      setFailedCoverUri(null);
      setCoverRevision(value => value + 1);
      setCoverAsset(asset);
      setSaveError(null);
    }
    } catch {
      setSaveError('Photo unavailable. Choose another photo.');
    } finally { choosingPhoto.current = false; }
  };

  const goBack = () => {
    if (isSaving) return;
    setDirection('back');
    setSaveError(null);

    if (step === 'color') {
      onBackToPicker();
      return;
    }

    if (step === 'photo') {
      setStep('color');
      return;
    }

    setStep('photo');
  };

  const saveVehicle = async () => {
    if (!selectedColor || saving.current || coverFailed) return;
    saving.current = true;

    setIsSaving(true);
    setSaveError(null);

    try {
      const vehicleId = await createVehicleFromPicker({
        color: selectedColor,
        coverAsset,
        selection,
      });
      onSaved(vehicleId);
    } catch (error) {
      saving.current = false;
      setSaveError(getVehicleQuickAddErrorMessage(error));
      setIsSaving(false);
    }
  };

  if (quickSetup) return (
    <View style={styles.root}>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: '100%' }]} /></View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <VehiclePickerStage eyebrow={t("GARAGE")} title={t("Finish your vehicle")} subtitle={t("Choose a color. A photo is optional.")} onBack={isSaving ? undefined : onBackToPicker}>
          <VehicleIdentityPreview generation={generation?.label} make={make?.name} model={model?.name} vehicleType={vehicleType} year={selection.year} />
          <View pointerEvents={isSaving ? 'none' : 'auto'} style={styles.colorGrid}>
            {vehicleColorOptions.map(option => <View key={option.id} style={styles.colorCell}><ColorCard color={option} selected={selectedColor?.id === option.id} onPress={() => { if (!isSaving) { setSelectedColor(option); setSaveError(null); } }} /></View>)}
          </View>
          <VehiclePhotoCard key={coverRevision} disabled={isSaving} onChoose={() => void choosePhoto()} onPhotoError={setFailedCoverUri} onRemove={() => { if (!isSaving) setCoverAsset(null); }} photoUri={coverAsset?.uri ?? null} vehicleType={vehicleType} />
          <Text style={styles.finalNoteText}>{t("Your vehicle is public by default. Change its visibility later in Garage.")}</Text>
          {saveError ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{t(saveError)}</Text> : null}
        </VehiclePickerStage>
      </ScrollView>
      <View style={styles.quickFooter}>
        <NoxaButton fullWidth title={t("Add to Garage")} disabled={!selectedColor || isSaving || coverFailed} loading={isSaving} onPress={() => void saveVehicle()} />
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={styles.progressTrack}>
        <Animated.View layout={pickerMotion.layout} style={[styles.progressFill, { width: progressByStep[step] }]} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {step === 'color' ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={t("YOUR VEHICLE")}
            onBack={goBack}
            subtitle={t("Choose the closest color. You can refine it later in Garage.")}
            title={t("Choose color")}>
            <VehicleIdentityPreview
              generation={generation?.label}
              make={make?.name}
              model={model?.name}
              vehicleType={vehicleType}
              year={selection.year}
            />
            <View style={styles.colorGrid}>
              {vehicleColorOptions.map((option) => (
                <View key={option.id} style={styles.colorCell}>
                  <ColorCard
                    color={option}
                    onPress={() => {
                      setSelectedColor(option);
                      setSaveError(null);
                    }}
                    selected={selectedColor?.id === option.id}
                  />
                </View>
              ))}
            </View>
            <NoxaMotionPressable
              accessibilityRole="button"
              disabled={!selectedColor}
              onPress={() => { setDirection('forward'); setStep('photo'); }}
              style={[styles.primaryButton, !selectedColor && styles.disabled]}>
              <Text style={styles.primaryButtonText}>{t("CONTINUE")}</Text>
              <Ionicons name="arrow-forward" size={17} color={colors.text} />
            </NoxaMotionPressable>
          </VehiclePickerStage>
        ) : null}

        {step === 'photo' ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={selectedColor ? t(selectedColor.name).toUpperCase() : t("PHOTO")}
            onBack={goBack}
            subtitle={t("Make the vehicle recognizable in Garage. A photo is optional.")}
            title={t("Add a photo")}>
            <VehicleIdentityPreview
              generation={generation?.label}
              make={make?.name}
              model={model?.name}
              vehicleType={vehicleType}
              year={selection.year}
            />
            <VehiclePhotoCard
              key={coverRevision}
              disabled={isSaving}
              onChoose={() => void choosePhoto()} onPhotoError={setFailedCoverUri}
              onRemove={() => setCoverAsset(null)}
              photoUri={coverAsset?.uri ?? null}
              vehicleType={vehicleType}
            />
            {saveError ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{t(saveError)}</Text> : null}
            <NoxaMotionPressable
              accessibilityRole="button"
              disabled={coverFailed}
              onPress={() => { if (!coverFailed) { setDirection('forward'); setStep('confirm'); } }}
              style={[styles.primaryButton]}>
              <Text style={styles.primaryButtonText}>{coverAsset ? t("CONTINUE") : t("CONTINUE WITHOUT PHOTO")}</Text>
              <Ionicons name="arrow-forward" size={17} color={colors.text} />
            </NoxaMotionPressable>
          </VehiclePickerStage>
        ) : null}

        {step === 'confirm' && selectedColor ? (
          <VehiclePickerStage
            direction={direction}
            eyebrow={t("READY FOR GARAGE")}
            onBack={goBack}
            subtitle={t("You can add power, tuning and other build details later.")}
            title={t("Add to garage")}>
            <View style={styles.finalCard}>
              <View style={styles.finalArtwork}>
                {coverAsset && !coverFailed ? (
                  <Image source={{ uri: coverAsset.uri }} onError={() => setFailedCoverUri(coverAsset.uri)} style={styles.finalImage} />
                ) : (
                  <View style={styles.finalPlaceholder}>
                    <VehicleTypeIcon vehicleType={vehicleType} size={56} color={colors.primaryHover} />
                  </View>
                )}
                <View style={styles.finalShade} />
                <View style={styles.finalCopy}>
                  <Text numberOfLines={2} style={styles.finalTitle}>{vehicleName}</Text>
                  <Text style={styles.finalMeta}>
                    {[generation?.label, selection.year, t(selectedColor.name)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </View>
              <View style={styles.finalNote}>
                <Ionicons name="information-circle-outline" size={17} color={colors.textMuted} />
                <Text style={styles.finalNoteText}>{t("Saved as Public by default. Visibility can be changed later.")}</Text>
              </View>
            </View>

            {coverFailed ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{t('Choose another photo or remove the current one.')}</Text> : null}
            {saveError ? <Text style={styles.errorText}>{t(saveError)}</Text> : null}

            <NoxaMotionPressable
              accessibilityRole="button"
              disabled={isSaving || coverFailed}
              onPress={() => void saveVehicle()}
              style={[styles.primaryButton, (isSaving || coverFailed) && styles.disabled]}>
              {isSaving ? <ActivityIndicator color={colors.text} size="small" /> : <Ionicons name="add" size={18} color={colors.text} />}
              <Text style={styles.primaryButtonText}>{isSaving ? t("ADDING…") : t("ADD TO GARAGE")}</Text>
            </NoxaMotionPressable>
          </VehiclePickerStage>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  quickFooter: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, borderTopColor: colors.divider, borderTopWidth: StyleSheet.hairlineWidth },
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
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  colorCell: {
    width: '48%',
  },
  primaryButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  finalCard: {
    overflow: 'hidden',
    borderRadius: radius.hero,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
  },
  finalArtwork: {
    aspectRatio: 16 / 9,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSoft,
  },
  finalImage: {
    width: '100%',
    height: '100%',
  },
  finalPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finalShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6,6,10,0.30)',
  },
  finalCopy: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.lg,
  },
  finalTitle: {
    color: colors.text,
    fontFamily: typography.fontFamily.display,
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 31,
    textTransform: 'uppercase',
  },
  finalMeta: {
    marginTop: spacing.xs,
    color: 'rgba(240,240,244,0.72)',
    fontSize: typography.caption,
    fontWeight: '800',
  },
  finalNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    padding: spacing.md,
  },
  finalNoteText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 17,
  },
  errorText: {
    color: colors.textAccent,
    fontSize: typography.caption,
    fontWeight: '700',
    lineHeight: 18,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.45,
  },
});
