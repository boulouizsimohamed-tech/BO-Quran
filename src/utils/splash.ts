import * as SplashScreen from 'expo-splash-screen';

let hidePromise: Promise<void> | null = null;

/**
 * Keeps the native splash screen visible while fonts, theme and settings
 * hydrate. Called once from the app entry module; never throws.
 */
export function preventSplashAutoHideSafely(): void {
  try {
    SplashScreen.preventAutoHideAsync().catch((error: unknown) => {
      console.warn('[splash] Failed to prevent auto hide', error);
    });
  } catch (error) {
    console.warn('[splash] Failed to prevent auto hide', error);
  }
}

/**
 * Hides the native splash at most once. All failures are swallowed so a
 * missing native splash controller (or an already-dismissed splash) can never
 * block or crash startup.
 */
export function hideSplashSafely(): Promise<void> {
  if (hidePromise) return hidePromise;

  hidePromise = (async () => {
    try {
      await SplashScreen.hideAsync();
    } catch (error) {
      console.warn('[splash] Failed to hide', error);
    } finally {
      // The promise is cached above, so concurrent/duplicate calls are harmless.
    }
  })();

  return hidePromise;
}
