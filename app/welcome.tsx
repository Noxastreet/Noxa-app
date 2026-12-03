import { router } from 'expo-router';
import { NoxaScreen } from '@/src/components/ui';
import { NoxaFirstJourney } from '@/src/features/onboarding/NoxaFirstJourney';

export default function WelcomeScreen() {
  return (
    <NoxaScreen padded={false}>
      <NoxaFirstJourney
        mode="welcome"
        onFinish={() => router.push('/sign-up')}
        onSignIn={() => router.push('/sign-in')}
        onTerms={() => router.push('/terms-of-service')}
        onPrivacy={() => router.push('/privacy-policy')}
      />
    </NoxaScreen>
  );
}
