import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import type { QuranData, Surah } from '../types';
import { BISMILLAH_TEXT, loadQuranData } from '../services/quranService';

export type QuranStatus = 'loading' | 'ready' | 'error';

export interface QuranContextValue {
  status: QuranStatus;
  data: QuranData | null;
  error: string | null;
  reload: () => void;
  getSurah: (surahNumber: number) => Surah | undefined;
  /** Uthmani basmala text (taken from the first verse of Al-Fatiha). */
  bismillahText: string;
}

const QuranContext = createContext<QuranContextValue | null>(null);

export function QuranProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<QuranStatus>('loading');
  const [data, setData] = useState<QuranData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setError(null);
    try {
      const result = await loadQuranData();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setData(result);
      setStatus('ready');
    } catch (cause) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      console.warn('[QuranProvider] Failed to load the Quran text', cause);
      setError('تعذّر تحميل نص القرآن الكريم من الملف المرفق. أعد المحاولة.');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const reload = useCallback(() => {
    void load();
  }, [load]);

  const getSurah = useCallback(
    (surahNumber: number): Surah | undefined => data?.surahs[surahNumber - 1],
    [data],
  );

  const value = useMemo<QuranContextValue>(
    () => ({
      status,
      data,
      error,
      reload,
      getSurah,
      bismillahText: data?.surahs[0]?.ayahs[0]?.text ?? BISMILLAH_TEXT,
    }),
    [status, data, error, reload, getSurah],
  );

  return <QuranContext.Provider value={value}>{children}</QuranContext.Provider>;
}

export function useQuran(): QuranContextValue {
  const context = useContext(QuranContext);
  if (!context) {
    throw new Error('useQuran must be used inside <QuranProvider>.');
  }
  return context;
}
