import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, StyleSheet, View } from 'react-native';

import { NoxaScreen } from '@/src/components/ui';
import { VehicleFinalizeFlow } from '@/src/features/garage/vehicle-picker/VehicleFinalizeFlow';
import { VehiclePicker, type VehiclePickerSelection } from '@/src/features/garage/vehicle-picker';
import { OnboardingCitySetup } from '@/src/features/onboarding/OnboardingCitySetup';
import { OnboardingIdentitySetup } from '@/src/features/onboarding/OnboardingIdentitySetup';
import { NoxaFirstJourney } from '@/src/features/onboarding/NoxaFirstJourney';
import { markOnboardingComplete } from '@/src/lib/onboarding';
import { supabase } from '@/src/lib/supabase';
import { colors } from '@/src/theme';

type OnboardingStage = 'identity' | 'city' | 'vehicle';

export default function OnboardingScreen() {
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const isReplay = replay === '1';
  const isFinishingRef = useRef(false);
  const [stage, setStage] = useState<OnboardingStage>('identity');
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
    try {
      await markOnboardingComplete(userId);
      // The separate visibility consent screen remains mandatory.
      router.replace('/visibility-setup');
    } catch {
      isFinishingRef.current = false;
      Alert.alert('Could not finish setup', 'NOXA could not save onboarding completion. Check your connection and try again.');
    }
  }, [isReplay, userId]);

  const openCitySetup = useCallback(() => setStage('city'), []);
  const openVehicleSetup = useCallback(() => {
    setVehicleSelection(null);
    setStage('vehicle');
  }, []);

  const handleBack = useCallback(() => {
    if (isReplay) { router.back(); return true; }
    if (stage === 'vehicle') {
      if (vehicleSelection) setVehicleSelection(null);
      else setStage('city');
      return true;
    }
    if (stage === 'city') { setStage('identity'); return true; }
    return true;
  }, [isReplay, stage, vehicleSelection]);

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
  if (stage === 'identity') {
    return <NoxaScreen padded={false}><OnboardingIdentitySetup onContinue={openCitySetup} /></NoxaScreen>;
  }
  if (stage === 'city') {
    return <NoxaScreen padded={false}><OnboardingCitySetup onBack={() => setStage('identity')} onContinue={openVehicleSetup} /></NoxaScreen>;
  }
  return (
    <NoxaScreen padded={false}>
      {vehicleSelection ? (
        <VehicleFinalizeFlow onBackToPicker={() => setVehicleSelection(null)} onSaved={() => void finish()} selection={vehicleSelection} />
      ) : (
        <VehiclePicker onCancel={() => setStage('city')} onComplete={setVehicleSelection} onSkip={() => void finish()} />
      )}
    </NoxaScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
});
