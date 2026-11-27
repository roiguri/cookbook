import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Tracks soft-keyboard visibility across iOS and Android.
 *
 * Workaround for RN 0.79 + Android 15 edge-to-edge where `ReactRootView` emits
 * `mVisibleViewArea.height()` on `keyboardDidHide` and `KeyboardAvoidingView`
 * routes `keyboardDidHide` through `_onKeyboardChange`, leaving stale bottom
 * padding after the keyboard closes. Gating `KeyboardAvoidingView` via
 * `enabled={Platform.OS === 'ios' || keyboardVisible}` resets bottom padding to 0
 * as soon as the keyboard hides while preserving normal keyboard lift on open
 * (and avoiding double padding on Android 10-14 `adjustResize`).
 */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return visible;
}
