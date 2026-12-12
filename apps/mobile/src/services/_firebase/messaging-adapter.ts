import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  DEFAULT_ANDROID_NOTIFICATION_CHANNEL,
  NOTIFICATION_CATEGORY_META,
  getVisibleNotificationCategories,
} from '@cookbook/core/notification-prefs';
import { IS_DTU_MODE } from './firebase-app';

export const ANDROID_NOTIFICATION_CHANNEL_ID = DEFAULT_ANDROID_NOTIFICATION_CHANNEL;

export type NativePushPlatform = 'android' | 'ios';

export interface IncomingPushPayload {
  id: string;
  title: string;
  body: string;
  url: string;
  data: Record<string, string>;
}

const DEFAULT_NOTIFICATION_TITLE = 'התראה חדשה';
const DEFAULT_NOTIFICATION_URL = '/dashboard';

// Foreground notifications are surfaced by our custom in-app <PushForegroundBanner />
// so we suppress the OS heads-up banner while the app is open (background/closed
// notifications are still delivered directly by Android/iOS).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function getNativePushPlatform(): NativePushPlatform {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

export function isPushSupported(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

/**
 * Builds a PII-free device label (<= 200 chars) for users/{uid}/devices/{deviceId}.ua.
 * Intentionally avoids Device.deviceName which can contain personal names on iOS.
 */
export function getDeviceUserAgent(): string {
  const platform = getNativePushPlatform();
  const model = Device.modelName || Device.brand || platform;
  const osName = Device.osName || (platform === 'ios' ? 'iOS' : 'Android');
  const osVersion = Device.osVersion || String(Platform.Version || '');
  const versionPart = osVersion ? ` ${osVersion}` : '';
  return `CookbookMobile/${platform} (${model}; ${osName}${versionPart})`.slice(0, 200);
}

function extractNotificationPayload(notification: Notifications.Notification): IncomingPushPayload {
  const content = notification.request?.content;
  const rawData =
    content?.data && typeof content.data === 'object'
      ? (content.data as Record<string, unknown>)
      : {};

  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (value === null || value === undefined) continue;
    data[key] = typeof value === 'string' ? value : String(value);
  }

  const title =
    (typeof content?.title === 'string' && content.title.trim()) ||
    (typeof data.title === 'string' && data.title.trim()) ||
    DEFAULT_NOTIFICATION_TITLE;

  const body =
    (typeof content?.body === 'string' && content.body.trim()) ||
    (typeof data.body === 'string' && data.body.trim()) ||
    '';

  const url = (typeof data.url === 'string' && data.url.trim()) || DEFAULT_NOTIFICATION_URL;

  return {
    id: notification.request?.identifier || `${Date.now()}`,
    title,
    body,
    url,
    data,
  };
}

let lastSyncedChannelRole: string | undefined;

export async function ensureAndroidNotificationChannel(role?: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const resolvedRole = role && role !== 'guest' ? role : lastSyncedChannelRole;
    if (role && role !== 'guest') {
      lastSyncedChannelRole = role;
    }

    await Notifications.setNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID, {
      name: 'עדכונים כלליים',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      sound: 'default',
    });

    // Only sync/prune role-specific channels once a concrete role is known
    if (!resolvedRole) return;

    const visible = getVisibleNotificationCategories(resolvedRole);
    const visibleChannelIds = new Set(visible.map((c) => c.channelId));

    // Register role-appropriate per-category channels so Android Settings mirrors in-app prefs
    await Promise.all(
      visible.map((cat) =>
        Notifications.setNotificationChannelAsync(cat.channelId, {
          name: cat.title,
          description: cat.subtitle,
          importance:
            cat.key === 'newRecipes'
              ? Notifications.AndroidImportance.DEFAULT
              : Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          sound: 'default',
        }),
      ),
    );

    // Clean up channels outside the user's current role (e.g. manager channel for non-managers)
    const hidden = NOTIFICATION_CATEGORY_META.filter((c) => !visibleChannelIds.has(c.channelId));
    await Promise.all(
      hidden.map((cat) =>
        Notifications.deleteNotificationChannelAsync(cat.channelId).catch(() => {}),
      ),
    );
  } catch {
    // Channel setup is best-effort on non-Android or restricted runtimes
  }
}

export async function requestPushPermission(): Promise<boolean> {
  await ensureAndroidNotificationChannel();
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    // In DTU E2E environments without native notification permissions bridge, keep deterministic
    return IS_DTU_MODE;
  }
}

export async function getCurrentPushPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined'
> {
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.status === 'granted') {
      return 'granted';
    }
    if (res.status === 'denied') {
      // On Android 13+ (API 33+), expo-notifications returns status='denied' with
      // canAskAgain=true BEFORE POST_NOTIFICATIONS has ever been requested (because
      // NotificationManagerCompat.areNotificationsEnabled() is false until granted).
      // Only treat as permanently 'denied' when the OS can no longer show the prompt.
      return res.canAskAgain === false ? 'denied' : 'undetermined';
    }
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function getNativeDevicePushToken(uid: string): Promise<string | null> {
  const platform = getNativePushPlatform();
  if (IS_DTU_MODE || !Device.isDevice) {
    // Deterministic DTU / Simulator token so deviceIdForToken(token) is stable
    // and users/{uid}/devices/{deviceId} + fcm-twin flows are 100% testable without APNs certs.
    return `dtu-fcm-${platform}-${uid}-device1`;
  }
  try {
    const res = await Notifications.getDevicePushTokenAsync();
    const raw = typeof res.data === 'string' ? res.data.trim() : String(res.data || '').trim();
    return raw || null;
  } catch {
    return null;
  }
}

export async function unregisterNativePushToken(): Promise<void> {
  if (IS_DTU_MODE || !Device.isDevice) return;
  try {
    await Notifications.unregisterForNotificationsAsync();
  } catch {
    // Best-effort cleanup; server-side pruning handles any stale FCM tokens
  }
}

export function subscribeForegroundNotifications(
  onMessage: (payload: IncomingPushPayload) => void,
): () => void {
  const sub = Notifications.addNotificationReceivedListener((notification) => {
    onMessage(extractNotificationPayload(notification));
  });
  return () => sub.remove();
}

/**
 * Guards against a known `expo-notifications` Android quirk where
 * `ExpoNotificationLifecycleListener` forwards ANY `onCreate` / `onNewIntent`
 * Intent carrying non-empty `extras` (such as deep links launched from Chrome,
 * Keep, or WhatsApp with `com.android.browser.application_id`) as a synthetic
 * notification response with no title, body, url, or FCM message ID.
 */
function isGenuineNotificationResponse(notification: Notifications.Notification): boolean {
  const content = notification?.request?.content;
  if (!content) return false;

  const hasText =
    (typeof content.title === 'string' && content.title.trim().length > 0) ||
    (typeof content.body === 'string' && content.body.trim().length > 0);
  if (hasText) return true;

  const rawData =
    content.data && typeof content.data === 'object'
      ? (content.data as Record<string, unknown>)
      : null;
  if (!rawData) return false;

  return (
    (typeof rawData.url === 'string' && rawData.url.trim().length > 0) ||
    (typeof rawData.title === 'string' && rawData.title.trim().length > 0) ||
    (typeof rawData.body === 'string' && rawData.body.trim().length > 0) ||
    (typeof rawData['google.message_id'] === 'string' &&
      rawData['google.message_id'].trim().length > 0) ||
    (typeof rawData['gcm.message_id'] === 'string' && rawData['gcm.message_id'].trim().length > 0)
  );
}

export function subscribeNotificationResponses(
  onUrl: (url: string, payload: IncomingPushPayload) => void,
): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    if (!response?.notification || !isGenuineNotificationResponse(response.notification)) {
      return;
    }
    const payload = extractNotificationPayload(response.notification);
    onUrl(payload.url, payload);
  });
  return () => sub.remove();
}

export async function getInitialNotificationResponse(): Promise<IncomingPushPayload | null> {
  try {
    const last = await Notifications.getLastNotificationResponseAsync();
    if (!last?.notification) return null;
    await Notifications.clearLastNotificationResponseAsync().catch(() => {});
    if (!isGenuineNotificationResponse(last.notification)) return null;
    return extractNotificationPayload(last.notification);
  } catch {
    return null;
  }
}

export async function getInitialNotificationUrl(): Promise<string | null> {
  const payload = await getInitialNotificationResponse();
  return payload ? payload.url : null;
}

export function subscribePushTokenRefresh(onToken: (token: string) => void): () => void {
  const sub = Notifications.addPushTokenListener((deviceToken) => {
    const raw =
      typeof deviceToken?.data === 'string'
        ? deviceToken.data.trim()
        : String(deviceToken?.data || '').trim();
    if (raw) {
      onToken(raw);
    }
  });
  return () => sub.remove();
}
