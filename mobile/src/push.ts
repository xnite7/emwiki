import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SITE } from './theme';

const PUSH_TOKEN_KEY = 'push:token';

if (Platform.OS !== 'web') {
  // Show notifications even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export type PushResult = 'on' | 'denied' | 'unavailable';

/** Ask permission (once) and tell the server this device belongs to the signed-in user. */
export async function enablePush(sessionToken: string): Promise<PushResult> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unavailable';
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return 'unavailable';

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Trades and messages',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return 'denied';

    const { data: pushToken } = await Notifications.getExpoPushTokenAsync({ projectId });
    const res = await fetch(`${SITE}/api/push/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ token: pushToken, platform: Platform.OS }),
    });
    if (!res.ok) return 'unavailable';
    await AsyncStorage.setItem(PUSH_TOKEN_KEY, pushToken);
    return 'on';
  } catch {
    return 'unavailable';
  }
}

/** Stop sending this device the signed-in user's notifications (on sign-out). */
export async function disablePush(sessionToken: string): Promise<void> {
  try {
    const pushToken = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
    if (!pushToken) return;
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
    await fetch(`${SITE}/api/push/unregister`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ token: pushToken }),
    });
  } catch {
    /* best effort */
  }
}

/** The site link carried by a tapped notification, e.g. "/trading?trade=12". */
export function onNotificationTap(handler: (link: string) => void): () => void {
  if (Platform.OS === 'web') return () => {};
  const read = (response: Notifications.NotificationResponse | null) => {
    const link = response?.notification.request.content.data?.link;
    if (typeof link === 'string' && link.startsWith('/')) handler(link);
  };
  read(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(read);
  return () => sub.remove();
}
