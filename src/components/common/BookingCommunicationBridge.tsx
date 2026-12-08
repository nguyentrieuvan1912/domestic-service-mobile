import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';
import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { usePathname, useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { operationRequest, operationSession } from '@/api/operations';
import { supportsNativeCalls, type IncomingBookingCall } from '@/api/bookingCalls';
import { NotificationRepository } from '@/data/connectedNotifications';

export function BookingCommunicationBridge() {
  const { currentUser, accessToken } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const currentPath = useRef(path);
  const [tappedNotificationId, setTappedNotificationId] = useState<string | null>(null);
  const userId = currentUser?.id;
  const role = currentUser?.role;
  const onAuthScreen = path.startsWith('/auth/');
  useEffect(() => { currentPath.current = path; }, [path]);

  useEffect(() => {
    if (onAuthScreen || !tappedNotificationId || !userId || (role !== 'STAFF' && role !== 'CUSTOMER')) return;
    const controller = new AbortController();
    const actor = { userId, role };
    const owner = operationSession()?.token;
    void NotificationRepository.load(actor, controller.signal).then(() => {
      if (controller.signal.aborted || owner !== operationSession()?.token) return;
      const target = NotificationRepository.resolveTarget(actor, tappedNotificationId);
      if (target.kind === 'AVAILABLE') {
        router.push(target.destination);
        void NotificationRepository.markRead(actor, tappedNotificationId).catch(() => {});
      } else if (target.kind === 'DETAIL_ONLY') {
        router.push({ pathname: '/notifications/[id]', params: { id: tappedNotificationId } });
      } else {
        router.push('/notifications');
      }
    }).catch(() => {
      if (!controller.signal.aborted && owner === operationSession()?.token) router.push('/notifications');
    }).finally(() => {
      if (!controller.signal.aborted) setTappedNotificationId(null);
    });
    return () => controller.abort();
  }, [onAuthScreen, tappedNotificationId, userId, role, accessToken, router]);

  useEffect(() => {
    if (!accessToken || !userId || (role !== 'STAFF' && role !== 'CUSTOMER')) return;
    const abort = new AbortController();
    const owner = operationSession()?.token;
    const canCall = supportsNativeCalls();
    let reading = false;
    let openedCallId: number | undefined;
    const ownsSession = () => !abort.signal.aborted && owner === operationSession()?.token;
    const canOpen = () => AppState.currentState === 'active' &&
      !currentPath.current.startsWith('/call/') && !currentPath.current.startsWith('/auth/');
    const poll = async () => {
      if (!canCall || reading || !canOpen()) return;
      reading = true;
      try {
        const [call] = await operationRequest<IncomingBookingCall[]>('booking', '/calls/incoming', 'GET', undefined, abort.signal);
        if (ownsSession() && canOpen() && call?.status === 'RINGING' && openedCallId !== call.id) {
          openedCallId = call.id;
          Keyboard.dismiss();
          router.navigate({ pathname: '/call/[id]', params: { id: String(call.id) } });
        }
      } catch {
        // A transient failure is retried on the next poll.
      } finally {
        reading = false;
      }
    };

    let remove: (() => void) | undefined;
    let registered = false;
    let registering = false;
    const register = async (devicePushToken?: import('expo-notifications').DevicePushToken) => {
      if (registered || registering || Platform.OS === 'web' || isRunningInExpoGo()) return;
      // Importing notifications without its native dependency can trigger a fatal Metro error.
      if (!requireOptionalNativeModule('ExpoApplication')) return;
      registering = true;
      try {
        const notifications: typeof import('expo-notifications') = require('expo-notifications');
        const isCall = (data: Record<string, unknown>) => /^\d+$/.test(String(data.callId ?? ''));
        const captureTap = (data: Record<string, unknown>) => {
          if (!ownsSession()) return;
          if (canCall && isCall(data)) {
            void poll();
            return;
          }
          const id = String(data.notificationId ?? '');
          if (/^\d+$/.test(id)) setTappedNotificationId(id);
        };
        notifications.setNotificationHandler({ handleNotification: async notification => {
          const show = !(ownsSession() && canCall && AppState.currentState === 'active' &&
            isCall(notification.request.content.data || {}));
          return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
        } });
        if (Platform.OS === 'android') {
          await notifications.setNotificationChannelAsync('booking-reminders', { name: 'Nhắc ca làm việc', importance: notifications.AndroidImportance.HIGH });
          await notifications.setNotificationChannelAsync('booking-calls', { name: 'Cuộc gọi đơn hàng', importance: notifications.AndroidImportance.MAX });
        }
        if (!ownsSession()) return;
        remove?.();
        const responseListener = notifications.addNotificationResponseReceivedListener(response => {
          captureTap(response.notification.request.content.data || {});
          void notifications.clearLastNotificationResponseAsync().catch(() => {});
        });
        const receiveListener = notifications.addNotificationReceivedListener(notification => {
          if (isCall(notification.request.content.data || {})) void poll();
          if (ownsSession()) void NotificationRepository.load({ userId, role }, abort.signal).catch(() => {});
        });
        const tokenListener = notifications.addPushTokenListener(deviceToken => {
          registered = false;
          void register(deviceToken).catch(() => {});
        });
        remove = () => { responseListener.remove(); receiveListener.remove(); tokenListener.remove(); };
        const response = await notifications.getLastNotificationResponseAsync();
        if (response && ownsSession()) {
          captureTap(response.notification.request.content.data || {});
          await notifications.clearLastNotificationResponseAsync();
        }
        const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
        if (!projectId || !ownsSession()) return;
        let permission = await notifications.getPermissionsAsync();
        if (!permission.granted && ownsSession()) permission = await notifications.requestPermissionsAsync();
        if (!permission.granted || !ownsSession()) return;
        const token = (await notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
        if (ownsSession()) {
          await operationRequest('identity', '/push/devices', 'POST', { token, platform: Platform.OS }, abort.signal);
          registered = true;
        }
      } finally {
        registering = false;
      }
    };
    const foreground = () => {
      void poll();
      void register().catch(() => { /* Retry registration on foreground entry. */ });
    };
    foreground();
    const timer = canCall ? setInterval(poll, 2500) : undefined;
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') foreground(); });
    return () => {
      abort.abort();
      clearInterval(timer);
      subscription.remove();
      remove?.();
    };
  }, [userId, role, accessToken, router]);
  return null;
}
