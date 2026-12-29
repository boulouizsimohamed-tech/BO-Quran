import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { DEFAULT_READER_DISPLAY, validReaderDisplay, type ReaderDisplayPreferences } from '../utils/readerDisplay';

const KEY = 'sakinah:v1:reader-display';
interface Value {
  preferences: ReaderDisplayPreferences;
  updateDisplay: (patch: Partial<ReaderDisplayPreferences>, persist?: boolean) => void;
  hardwareBrightness: number;
  brightnessError: string | null;
  setHardwareBrightness: (value: number) => void;
  setBrightnessError: (value: string | null) => void;
  storageError: string | null;
}
const Context = createContext<Value | null>(null);
export function ReaderDisplayProvider({ children }: PropsWithChildren) {
  const [preferences, setPreferences] = useState(DEFAULT_READER_DISPLAY);
  const latest = useRef(preferences);
  const edited = useRef(false);
  const dirty = useRef(false);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [hardwareBrightness, setHardwareBrightness] = useState(0.5);
  const [brightnessError, setBrightnessError] = useState<string | null>(null);
  const save = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    const snapshot = latest.current;
    writes.current = writes.current.then(async () => {
      try { await AsyncStorage.setItem(KEY, JSON.stringify(snapshot)); setStorageError(null); }
      catch { dirty.current = true; setStorageError('تعذّر حفظ إعدادات الشاشة. أعد المحاولة.'); }
    });
  }, []);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(KEY).then((raw) => {
      if (!active || edited.current || !raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (validReaderDisplay(parsed)) { latest.current = parsed; setPreferences(parsed); }
    }).catch(() => { if (active) setStorageError('تعذّر استعادة إعدادات الشاشة؛ يمكنك اختيارها مجدداً.'); });
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') save(); });
    return () => { active = false; subscription.remove(); save(); };
  }, [save]);
  const updateDisplay = useCallback((patch: Partial<ReaderDisplayPreferences>, persist = true) => {
    const next = { ...latest.current, ...patch };
    if (!validReaderDisplay(next)) return;
    edited.current = true; dirty.current = true; latest.current = next;
    setPreferences(next);
    if (persist) save();
  }, [save]);
  return <Context.Provider value={{ preferences, updateDisplay, hardwareBrightness, brightnessError,
    setHardwareBrightness, setBrightnessError, storageError }}>{children}</Context.Provider>;
}
export function useReaderDisplay() {
  const value = useContext(Context);
  if (!value) throw new Error('ReaderDisplayProvider is required');
  return value;
}
