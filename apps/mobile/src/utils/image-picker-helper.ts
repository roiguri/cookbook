import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export type SafePickerResult =
  | { status: 'picked'; assets: ImagePicker.ImagePickerAsset[] }
  | { status: 'canceled' }
  | { status: 'denied'; canAskAgain: boolean }
  | { status: 'error'; error: unknown };

/**
 * Waits briefly for a React Native `<Modal>` Dialog window to finish dismissing
 * before launching a system permission prompt or camera/library activity.
 */
export function waitForModalDismiss(ms?: number): Promise<void> {
  const delay = ms ?? (Platform.OS === 'ios' ? 300 : 180);
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Launches the native camera safely without double-requesting Android camera
 * permissions (`requestCameraPermissionsAsync` + `launchCameraAsync` causes an
 * Activity/permission-listener race on Android `expo-image-picker`).
 */
export async function launchCameraSafely(
  options: ImagePicker.ImagePickerOptions,
): Promise<SafePickerResult> {
  try {
    const existing = await ImagePicker.getCameraPermissionsAsync();
    if (!existing.granted && !existing.canAskAgain) {
      return { status: 'denied', canAskAgain: false };
    }

    if (Platform.OS !== 'android' && !existing.granted) {
      const requested = await ImagePicker.requestCameraPermissionsAsync();
      if (!requested.granted) {
        return { status: 'denied', canAskAgain: requested.canAskAgain };
      }
    }

    const res = await ImagePicker.launchCameraAsync(options);
    if (res.canceled || !res.assets?.length) {
      return { status: 'canceled' };
    }
    return { status: 'picked', assets: res.assets };
  } catch (error) {
    try {
      const after = await ImagePicker.getCameraPermissionsAsync();
      if (!after.granted) {
        return { status: 'denied', canAskAgain: after.canAskAgain };
      }
    } catch {
      // Ignore secondary permission check errors
    }
    return { status: 'error', error };
  }
}

/**
 * Launches the native image library safely, requesting permission only when needed.
 */
export async function launchImageLibrarySafely(
  options: ImagePicker.ImagePickerOptions,
): Promise<SafePickerResult> {
  try {
    const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!existing.granted) {
      if (!existing.canAskAgain) {
        return { status: 'denied', canAskAgain: false };
      }
      const requested = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!requested.granted) {
        return { status: 'denied', canAskAgain: requested.canAskAgain };
      }
    }

    const res = await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets?.length) {
      return { status: 'canceled' };
    }
    return { status: 'picked', assets: res.assets };
  } catch (error) {
    return { status: 'error', error };
  }
}
