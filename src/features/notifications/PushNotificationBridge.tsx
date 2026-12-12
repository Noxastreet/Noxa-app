import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import {
  refreshCurrentPushDevice,
  registerCurrentPushDevice,
  rememberCurrentAccessToken,
  unregisterLastPushDevice,
} from '@/src/lib/pushNotifications';
import { supabase } from '@/src/lib/supabase';

const handledResponses = new Set<string>();

function dataString(data: Record<string, unknown>, key: string) {
  const value = data[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function firstDataString(data: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = dataString(data, key);
    if (value) return value;
  }
  return null;
}

// Remote notification data is a routing hint only. Read the owned server row
// before navigating, so an old notification cannot open another account's data.
async function openNotificationResponse(
  response: Notifications.NotificationResponse,
  isCurrent: () => boolean,
) {
  const identifier = response.notification.request.identifier;
  if (handledResponses.has(identifier)) return;
  handledResponses.add(identifier);
  if (handledResponses.size > 200) {
    const oldest = handledResponses.values().next().value;
    if (oldest !== undefined) handledResponses.delete(oldest);
  }

  const rawData = response.notification.request.content.data;
  const data = rawData && typeof rawData === 'object'
    ? (rawData as Record<string, unknown>)
    : {};
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!isCurrent() || sessionError || !userId) return;

    const notificationId = firstDataString(data, 'notificationId', 'notification_id');
    if (!notificationId) {
      // Local saved-event reminders have no server notification row.
      const eventId = firstDataString(data, 'event_id', 'eventId');
      if (data.noxaKind === 'event-reminder' && eventId) {
        const [eventResult, savedResult] = await Promise.all([
          supabase.from('events').select('id,creator_id').eq('id', eventId).maybeSingle(),
          supabase.from('saved_events').select('event_id').eq('user_id', userId).eq('event_id', eventId).maybeSingle(),
        ]);
        if (!isCurrent()) return;
        if (!eventResult.error && !savedResult.error && eventResult.data
          && (eventResult.data.creator_id === userId || savedResult.data)) {
          openNotificationData({ event_id: eventId });
          return;
        }
      }
      if (isCurrent()) router.push('/notifications');
      return;
    }
    const { data: row, error } = await supabase.from('notifications')
      .select('id,kind,data,actor_id,read_at')
      .eq('user_id', userId).eq('id', notificationId).maybeSingle();
    if (!isCurrent()) return;
    if (error || !row) {
      router.push('/notifications');
      return;
    }

    if (!row.read_at) {
      const { error: readError } = await supabase.from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', userId).eq('id', row.id).is('read_at', null);
      if (readError) console.warn('[noxa-push] Unable to mark notification read.');
    }
    if (!isCurrent()) return;
    openNotificationData({ ...row.data, kind: row.kind, actor_id: row.actor_id ?? row.data?.actor_id });
  } catch {
    if (isCurrent()) router.push('/notifications');
  }
}

export function openNotificationData(data: Record<string, unknown>) {
  const driveInvitationId = firstDataString(
    data,
    'drive_invitation_id',
    'driveInvitationId',
  );
  if (driveInvitationId) {
    // Quick Drive Together invitations resolve on Home/Map. The Map layer
    // safely redirects legacy planned invitations to the old invitation route.
    router.push({
      pathname: '/(tabs)',
      params: { driveInvitationId },
    });
    return;
  }

  if (firstDataString(data, 'kind') === 'crew_invite') {
    router.push('/notifications');
    return;
  }

  const eventChatId = firstDataString(data, 'event_chat_id', 'eventChatId');
  if (eventChatId) {
    router.push({ pathname: '/event-chat', params: { id: eventChatId } });
    return;
  }

  const eventId = firstDataString(data, 'event_id', 'eventId');
  if (eventId) {
    router.push({ pathname: '/event-details', params: { id: eventId } });
    return;
  }

  const crewId = firstDataString(data, 'crew_id', 'crewId');
  if (crewId) {
    router.push({ pathname: '/crew/[id]', params: { id: crewId } });
    return;
  }

  const postId = firstDataString(data, 'post_id', 'postId');
  if (postId) {
    router.push({ pathname: '/post-details', params: { id: postId } });
    return;
  }

  const actorId = firstDataString(data, 'actor_id', 'actorId');
  if (actorId) {
    router.push({ pathname: '/driver-profile/[id]', params: { id: actorId } });
    return;
  }

  if (firstDataString(data, 'drive_session_id', 'driveSessionId')) {
    router.push('/group-drives');
    return;
  }

  router.push('/notifications');
}

export function PushNotificationBridge() {
  useEffect(() => {
    let mounted = true;
    let responseGeneration = 0;
    let lastAuthUserId: string | null = null;
    const handleResponse = (response: Notifications.NotificationResponse) => {
      const identifier = response.notification.request.identifier;
      // Startup read and live listener may report the same tap. Do not cancel
      // the first in-flight handler when that duplicate arrives.
      if (handledResponses.has(identifier)) return;
      const current = ++responseGeneration;
      const isCurrent = () => mounted && current === responseGeneration;
      void openNotificationResponse(response, isCurrent).finally(() => {
        if (!isCurrent()) return;
        void Notifications.getLastNotificationResponseAsync().then(latest => {
          if (isCurrent() && latest?.notification.request.identifier === identifier) {
            return Notifications.clearLastNotificationResponseAsync();
          }
        }).catch(() => undefined);
      });
    };

    const syncDevice = () => void registerCurrentPushDevice().catch((error) => {
      if (mounted) {
        console.warn('[noxa-push] Push setup failed.', error);
      }
    });

    syncDevice();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshCurrentPushDevice().catch((error) => {
          if (mounted) console.warn('[noxa-push] Push registration retry failed.', error);
        });
      }
    });

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (mounted && response) handleResponse(response);
      })
      .catch((error) => {
        if (mounted) console.warn('[noxa-push] Unable to read launch notification.', error);
      });

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(
      handleResponse,
    );
    const tokenSubscription = Notifications.addPushTokenListener((devicePushToken) => {
      void refreshCurrentPushDevice(devicePushToken).catch((error) => {
        console.warn('[noxa-push] Push token refresh failed.', error);
      });
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (event === 'SIGNED_OUT' || (lastAuthUserId !== null && lastAuthUserId !== nextUserId)) responseGeneration += 1;
      lastAuthUserId = nextUserId;
      if (event === 'TOKEN_REFRESHED') rememberCurrentAccessToken(session?.access_token);

      if (event === 'SIGNED_IN') {
        setTimeout(() => { if (mounted) syncDevice(); }, 0);
      }

      if (event === 'SIGNED_OUT') {
        setTimeout(() => {
          void unregisterLastPushDevice().catch((error) => {
            console.warn('[noxa-push] Push device unregister failed.', error);
          });
        }, 0);
      }
    });

    return () => {
      mounted = false;
      appStateSubscription.remove();
      responseSubscription.remove();
      tokenSubscription.remove();
      authListener.subscription.unsubscribe();
    };
  }, []);

  return null;
}
