import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticKind = 'light' | 'medium' | 'selection' | 'success' | 'none';

/**
 * Best-effort haptic feedback. Never throws: unsupported devices (and web)
 * simply do nothing.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  if (kind === 'none' || Platform.OS === 'web') return;

  try {
    let promise: Promise<void>;
    switch (kind) {
      case 'selection':
        promise = Haptics.selectionAsync();
        break;
      case 'success':
        promise = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case 'medium':
        promise = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case 'light':
      default:
        promise = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
    }
    void promise.catch(() => undefined);
  } catch {
    // Haptics are a nice-to-have, never a failure path.
  }
}
