import { useLanguage } from '@/src/i18n/language';
import { Redirect, Tabs, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { NoxaBottomTabBar } from '@/components/noxa-bottom-tab-bar';
import { PushNotificationBridge } from '@/src/features/notifications/PushNotificationBridge';
import { resolveOnboardingCompletion } from '@/src/lib/onboarding';
import { supabase } from '@/src/lib/supabase';
import {
  hasCompletedVisibilitySetup,
  markVisibilitySetupComplete,
} from '@/src/lib/visibilitySetup';
import { animations, colors } from '@/src/theme';

type TabDestination =
  | 'ready'
  | '/welcome'
  | '/'
  | '/onboarding'
  | '/choose-username'
  | '/visibility-setup'
  | null;

export default function TabLayout() {
  const { t } = useLanguage();
  const [destination, setDestination] = useState<TabDestination>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let isMounted = true;

    async function checkAccess() {
      const { data, error } = await supabase.auth.getSession();

      if (!isMounted) return;

      const user = data.session?.user;
      if (error || !user) {
        setDestination('/welcome');
        return;
      }

      const onboardingState = await resolveOnboardingCompletion(user.id);
      if (!isMounted) return;

      if (onboardingState === 'incomplete') {
        setDestination('/onboarding');
        return;
      }

      if (onboardingState === 'unknown') {
        setDestination('/');
        return;
      }

      if (
        onboardingState === 'profile' &&
        !hasCompletedVisibilitySetup(user.id)
      ) {
        markVisibilitySetupComplete(user.id, 'ghost');
      }

      const visibilityComplete = hasCompletedVisibilitySetup(user.id);

      // Returning users should not stare at a full-screen spinner while a
      // non-critical profile lookup crosses the network. A transport failure
      // is not proof that an authenticated user needs first-run setup.
      if (visibilityComplete) {
        setDestination('ready');
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', user.id)
        .maybeSingle();

      if (!isMounted) return;

      if (!profileError && !profile?.username?.trim()) {
        setDestination('/choose-username');
        return;
      }

      if (!visibilityComplete) {
        setDestination('/visibility-setup');
      }
    }

    void checkAccess();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!destination) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (destination !== 'ready') {
    return <Redirect href={destination as Href} />;
  }

  return (
    <>
      <PushNotificationBridge />
      <Tabs
        tabBar={(props) => <NoxaBottomTabBar {...props} />}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarShowLabel: false,
          tabBarHideOnKeyboard: true,
          // Native map remains stationary; content tabs get a brief, interruptible
          // opacity transition rather than sliding the entire native map.
          animation: reduceMotion || route.name === 'index' ? 'none' : 'fade',
          transitionSpec: {
            animation: 'timing',
            config: { duration: reduceMotion || route.name === 'index' ? 0 : animations.rootTab, easing: Easing.out(Easing.cubic) },
          },
          sceneStyle: { backgroundColor: colors.background },
        })}>
        <Tabs.Screen
          name="index"
          options={{
            title: t('Map'),
            tabBarAccessibilityLabel: t('Map'),
          }}
        />
        <Tabs.Screen
          name="crews"
          options={{
            title: t('Crew'),
            tabBarAccessibilityLabel: t('Crew'),
          }}
        />
        <Tabs.Screen
          name="events"
          options={{
            title: t('Events'),
            tabBarAccessibilityLabel: t('Events'),
          }}
        />
        <Tabs.Screen
          name="garage"
          options={{
            title: t('Garage'),
            tabBarAccessibilityLabel: t('Garage'),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t('Profile'),
            tabBarAccessibilityLabel: t('Profile'),
          }}
        />
      </Tabs>
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },

});
