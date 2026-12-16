import { getApps } from '@react-native-firebase/app';
import {
  AuthorizationStatus,
  getMessaging,
  getToken,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';

import { authService } from '@/services/auth';

/**
 * Class reminders (1 day and 15 minutes before) are sent by the backend through Firebase Cloud Messaging.
 * This asks for permission and keeps the device's token saved on the student's account.
 */

async function askPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ needs the runtime permission; older versions allow notifications by default.
    if (Number(Platform.Version) < 33) return true;
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  }
  const status = await requestPermission(getMessaging());
  return status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
}

const saveToken = (pushToken: string) => authService.updateProfile({ pushToken }).catch(() => {});

/** Registers this device for reminders. Returns a cleanup function. Never throws. */
export async function registerForPush(): Promise<() => void> {
  try {
    if (getApps().length === 0) return () => {}; // Firebase not configured yet.
    if (!(await askPermission())) return () => {};
    const messaging = getMessaging();
    await saveToken(await getToken(messaging));
    return onTokenRefresh(messaging, saveToken);
  } catch {
    return () => {};
  }
}

/** Stops reminders reaching this device after sign-out (the phone may be shared). */
export function unregisterPush(): Promise<unknown> {
  return authService.updateProfile({ pushToken: '' }).catch(() => {});
}
