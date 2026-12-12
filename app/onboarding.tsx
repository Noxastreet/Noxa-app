import { useLanguage } from '@/src/i18n/language';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, StyleSheet, View } from 'react-native';

import { NoxaButton, NoxaScreen } from '@/src/components/ui';
import { VehicleFinalizeFlow } from '@/src/features/garage/vehicle-picker/VehicleFinalizeFlow';
import { VehiclePicker, type VehiclePickerSelection } from '@/src/features/garage/vehicle-picker';
import { OnboardingCitySetup } from '@/src/features/onboarding/OnboardingCitySetup';
import { OnboardingIdentitySetup } from '@/src/features/onboarding/OnboardingIdentitySetup';
import { OnboardingPermissionSetup } from '@/src/features/onboarding/OnboardingPermissionSetup';
import { NoxaFirstJourney } from '@/src/features/onboarding/NoxaFirstJourney';
import { markOnboardingComplete } from '@/src/lib/onboarding';
import { supabase } from '@/src/lib/supabase';
import { colors } from '@/src/theme';

type OnboardingStage = 'identity' | 'city' | 'permissions' | 'vehicle';

export default function OnboardingScreen() {
  const { t } = useLanguage();
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const isReplay = replay === '1';
  const isFinishingRef = useRef(false);
  const [stage, setStage] = useState<OnboardingStage>('identity');
  const [vehicleDraft, setVehicleDraft] = useState<VehiclePickerSelection | null>(null);
  const [finishState, setFinishState] = useState<'idle' | 'saving' | 'retry'>('idle');
  const [vehicleSelection, setVehicleSelection] = useState<VehiclePickerSelection | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      if (!isMounted) return;
      const authenticatedUserId = data.session?.user.id;
      if (!authenticatedUserId) {
        router.replace('/welcome');
        return;
      }
      setUserId(authenticatedUserId);
      setIsCheckingSession(false);
    }
    void checkSession();
    return () => { isMounted = false; };
  }, []);

  const finish = useCallback(async () => {
    if (isFinishingRef.current || !userId) return;
    isFinishingRef.current = true;
    // Replay is a read-only tour and never writes onboarding completion.
    if (isReplay) {
      router.back();
      return;
    }
    setFinishState('saving');
    try {
      await markOnboardingComplete(userId);
      // The separate visibility consent screen remains mandatory.
      router.replace('/visibility-setup');
    } catch {
      isFinishingRef.current = false;
      setFinishState('retry');
      Alert.alert(t("Could not finish setup"), t("NOXA could not save onboarding completion. Check your connection and try again."));
    }
  }, [isReplay, t, userId]);

  const openCitySetup = useCallback(() => setStage('city'), []);
  const openPermissionSetup = useCallback(() => setStage('permissions'), []);
  const openVehicleSetup = useCallback(() => {
    setVehicleSelection(null);
    setVehicleDraft(null);
    setStage('vehicle');
  }, []);

  const handleBack = useCallback(() => {
    if (isReplay) { router.back(); return true; }
    if (finishState !== 'idle') return true;
    if (stage === 'vehicle') {
      if (vehicleSelection) setVehicleSelection(null);
      else setStage('permissions');
      return true;
    }
    // The permission screen handles hardware Back, including while a request is pending.
    if (stage === 'permissions') return false;
    if (stage === 'city') { setStage('identity'); return true; }
    return true;
  }, [finishState, isReplay, stage, vehicleSelection]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => subscription.remove();
  }, [handleBack]);

  if (isCheckingSession) {
    return <NoxaScreen padded={false}><View style={styles.loading}><ActivityIndicator color={colors.primary} /></View></NoxaScreen>;
  }
  if (isReplay) {
    return <NoxaScreen padded={false}><NoxaFirstJourney mode="replay" onFinish={() => void finish()} /></NoxaScreen>;
  }
  if (finishState !== 'idle') {
    return <NoxaScreen><View style={styles.loading}>{finishState === 'saving' ? <ActivityIndicator color={colors.primary} /> : <NoxaButton title={t("Retry finishing setup")} onPress={() => void finish()} />}</View></NoxaScreen>;
  }
  if (stage === 'identity') {
    return <NoxaScreen padded={false}><OnboardingIdentitySetup onContinue={openCitySetup} /></NoxaScreen>;
  }
  if (stage === 'city') {
    return <NoxaScreen padded={false}><OnboardingCitySetup onBack={() => setStage('identity')} onContinue={openPermissionSetup} onSkip={openPermissionSetup} /></NoxaScreen>;
  }
  if (stage === 'permissions') {
    return <NoxaScreen padded={false}><OnboardingPermissionSetup onBack={() => setStage('city')} onContinue={openVehicleSetup} /></NoxaScreen>;
  }
  return (
    <NoxaScreen padded={false}>
      {vehicleSelection ? (
        <VehicleFinalizeFlow quickSetup onBackToPicker={() => { setVehicleDraft(vehicleSelection); setVehicleSelection(null); }} onSaved={() => void finish()} selection={vehicleSelection} />
      ) : (
        <VehiclePicker quickSetup initialSelection={vehicleDraft} onCancel={() => setStage('permissions')} onComplete={setVehicleSelection} onSkip={() => void finish()} />
      )}
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
});
