import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Brightness from 'expo-brightness';
import { useReaderDisplay } from '../context/ReaderDisplayContext';

/** Activity override only. Never writes Android global brightness/mode or requests WRITE_SETTINGS. */
export function useReaderBrightness() {
  const { preferences, setHardwareBrightness, setBrightnessError } = useReaderDisplay();
  const desired = useRef(preferences.brightness);
  desired.current = preferences.brightness;
  const applyRef = useRef<() => void>(() => {});
  useEffect(() => {
    let disposed = false;
    let foreground = true;
    let baseline: { system: boolean; value: number } | null = null;
    let queue = Promise.resolve();
    const restore = async () => {
      if (!baseline) return;
      if (Platform.OS === 'android' && baseline.system) await Brightness.restoreSystemBrightnessAsync();
      else await Brightness.setBrightnessAsync(baseline.value);
    };
    const apply = () => {
      queue = queue.then(async () => {
        if (!baseline) return;
        if (disposed || !foreground || desired.current === null) await restore();
        else await Brightness.setBrightnessAsync(Math.max(0.05, desired.current));
        if (!disposed) setBrightnessError(null);
      }).catch(() => setBrightnessError('التحكم بالسطوع غير متاح على هذا الجهاز. استخدم إعدادات النظام.'));
    };
    applyRef.current = apply;
    queue = (async () => {
      if (!(await Brightness.isAvailableAsync())) throw new Error('Unavailable');
      const value = await Brightness.getBrightnessAsync();
      const system = Platform.OS === 'android' ? await Brightness.isUsingSystemBrightnessAsync() : false;
      baseline = { system, value };
      if (!disposed) { setHardwareBrightness(value); setBrightnessError(null); }
    })().catch(() => setBrightnessError('التحكم بالسطوع غير متاح على هذا الجهاز.'));
    apply();
    const subscription = AppState.addEventListener('change', (state) => { foreground = state === 'active'; apply(); });
    return () => {
      disposed = true; subscription.remove(); applyRef.current = () => {};
      queue = queue.then(restore).catch(() => undefined);
    };
  }, [setHardwareBrightness, setBrightnessError]);
  useEffect(() => {
    const timer = setTimeout(() => applyRef.current(), 50);
    return () => clearTimeout(timer);
  }, [preferences.brightness]);
}
