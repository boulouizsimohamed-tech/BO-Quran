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
import type {
  LastRead,
  MushafTextAlign,
  NumeralStyle,
  ReadingBookmark,
  ReadingBookmarkInput,
  Reciter,
  ReciterSource,
} from '../types';
import {
  describeRecitersError,
  fetchRecitersFromApi,
  getDefaultReciter,
  getFallbackReciters,
  ReciterApiError,
} from '../services/mp3QuranApi';
import {
  getStoredBookmark,
  getStoredFontSize,
  getStoredLastRead,
  getStoredMushafTextAlign,
  getStoredNumeralStyle,
  getStoredRecitersCache,
  getStoredSelectedReciter,
  removeStoredBookmark,
  setStoredBookmark,
  setStoredFontSize,
  setStoredLastRead,
  setStoredMushafTextAlign,
  setStoredNumeralStyle,
  setStoredRecitersCache,
  setStoredSelectedReciter,
} from '../services/storageService';
import { QURAN_FONT_SIZE } from '../theme/typography';
import { clamp } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

export interface LastReadInput {
  surahNumber: number;
  ayahNumber: number;
}

export interface SettingsContextValue {
  /* Quran font */
  fontSize: number;
  minFontSize: number;
  maxFontSize: number;
  canIncreaseFont: boolean;
  canDecreaseFont: boolean;
  increaseFontSize: () => void;
  decreaseFontSize: () => void;
  /** Restores the fitted (non-zoomed) default Mushaf font size. */
  resetFontSize: () => void;

  /* Numeral style */
  numeralStyle: NumeralStyle;
  setNumeralStyle: (style: NumeralStyle) => void;

  /* Mushaf text alignment */
  mushafTextAlign: MushafTextAlign;
  setMushafTextAlign: (align: MushafTextAlign) => void;

  /* Last read position */
  lastRead: LastRead | null;
  setLastRead: (entry: LastReadInput) => void;

  /* Bookmark ribbon */
  bookmark: ReadingBookmark | null;
  setBookmark: (entry: ReadingBookmarkInput) => void;
  clearBookmark: () => void;

  /* Reciters */
  reciter: Reciter;
  reciters: Reciter[];
  reciterSource: ReciterSource;
  isRecitersLoading: boolean;
  recitersError: string | null;
  selectReciter: (reciter: Reciter) => void;
  refreshReciters: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

interface SettingsProviderProps {
  /** Called once persisted settings have been restored. */
  onReady?: () => void;
}

export function SettingsProvider({ children, onReady }: PropsWithChildren<SettingsProviderProps>) {
  const [isReady, setIsReady] = useState(false);

  const [fontSize, setFontSize] = useState<number>(QURAN_FONT_SIZE.default);
  const fontSizeRef = useRef<number>(QURAN_FONT_SIZE.default);

  const [numeralStyle, setNumeralStyleState] = useState<NumeralStyle>('eastern');
  const numeralStyleRef = useRef<NumeralStyle>('eastern');

  const [mushafTextAlign, setMushafTextAlignState] = useState<MushafTextAlign>('justify');
  const mushafTextAlignRef = useRef<MushafTextAlign>('justify');

  const [lastRead, setLastReadState] = useState<LastRead | null>(null);
  const lastReadRef = useRef<LastRead | null>(null);

  const [bookmark, setBookmarkState] = useState<ReadingBookmark | null>(null);
  const bookmarkRef = useRef<ReadingBookmark | null>(null);

  const initialFallback = useMemo(() => getFallbackReciters(), []);
  const [reciters, setReciters] = useState<Reciter[]>(initialFallback);
  const [reciter, setReciterState] = useState<Reciter>(() => getDefaultReciter(initialFallback));
  const reciterRef = useRef<Reciter>(reciter);
  const [reciterSource, setReciterSource] = useState<ReciterSource>('fallback');

  const [isRecitersLoading, setIsRecitersLoading] = useState(false);
  const [recitersError, setRecitersError] = useState<string | null>(null);

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const reciterRequestIdRef = useRef(0);

  /* ----------------------------- Hydration ------------------------------ */
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [
        storedFont,
        storedNumeralStyle,
        storedTextAlign,
        storedLastRead,
        storedBookmark,
        storedReciter,
        cached,
      ] = await Promise.all([
        getStoredFontSize(),
        getStoredNumeralStyle(),
        getStoredMushafTextAlign(),
        getStoredLastRead(),
        getStoredBookmark(),
        getStoredSelectedReciter(),
        getStoredRecitersCache(),
      ]);
      if (cancelled) return;

      if (storedFont !== null) {
        fontSizeRef.current = storedFont;
        setFontSize(storedFont);
      }

      if (storedNumeralStyle !== null) {
        numeralStyleRef.current = storedNumeralStyle;
        setNumeralStyleState(storedNumeralStyle);
      }

      if (storedTextAlign !== null) {
        mushafTextAlignRef.current = storedTextAlign;
        setMushafTextAlignState(storedTextAlign);
      }

      if (storedLastRead) {
        lastReadRef.current = storedLastRead;
        setLastReadState(storedLastRead);
      }

      if (storedBookmark) {
        bookmarkRef.current = storedBookmark;
        setBookmarkState(storedBookmark);
      }

      const cachedReciters = cached?.reciters?.length ? cached.reciters : [];
      const list = cachedReciters.length > 0 ? cachedReciters : getFallbackReciters();
      setReciters(list);
      setReciterSource(cachedReciters.length > 0 ? 'cache' : 'fallback');

      const preferred =
        storedReciter && storedReciter.surahIds.length > 0
          ? storedReciter
          : getDefaultReciter(list);
      reciterRef.current = preferred;
      setReciterState(preferred);

      setIsReady(true);
      onReadyRef.current?.();
    })().catch((error: unknown) => {
      console.warn('[SettingsProvider] Failed to restore settings', error);
      if (cancelled) return;
      setIsReady(true);
      onReadyRef.current?.();
    });

    return () => {
      cancelled = true;
    };
  }, []);

  /* --------------------------- Reciter catalogue ------------------------ */
  const refreshReciters = useCallback(async (): Promise<void> => {
    const requestId = ++reciterRequestIdRef.current;
    setIsRecitersLoading(true);
    setRecitersError(null);

    try {
      const fresh = await fetchRecitersFromApi();
      if (requestId !== reciterRequestIdRef.current) return;

      setReciters(fresh);
      setReciterSource('network');
      setRecitersError(null);
      void setStoredRecitersCache({ reciters: fresh, savedAt: Date.now() });

      // Keep the active selection, refreshing its server data when needed.
      const current = reciterRef.current;
      const match = fresh.find((item) => item.id === current.id);
      if (
        match &&
        (match.moshafId !== current.moshafId ||
          match.serverUrl !== current.serverUrl ||
          match.surahCount !== current.surahCount)
      ) {
        reciterRef.current = match;
        setReciterState(match);
        void setStoredSelectedReciter(match);
      }
    } catch (error) {
      if (requestId !== reciterRequestIdRef.current) return;
      if (error instanceof ReciterApiError && error.code === 'ABORTED') return;
      console.warn('[SettingsProvider] Failed to refresh reciters', error);
      setRecitersError(describeRecitersError(error));
    } finally {
      if (requestId === reciterRequestIdRef.current) {
        setIsRecitersLoading(false);
      }
    }
  }, []);

  // Refresh online as soon as local settings are restored. Cached/fallback
  // reciters are already usable while this request is in flight.
  useEffect(() => {
    if (!isReady) return;
    void refreshReciters();
  }, [isReady, refreshReciters]);

  /* ------------------------------- Actions ------------------------------ */
  const changeFontSize = useCallback((delta: number) => {
    const next = clamp(
      fontSizeRef.current + delta,
      QURAN_FONT_SIZE.min,
      QURAN_FONT_SIZE.max,
    );
    if (next === fontSizeRef.current) return;
    fontSizeRef.current = next;
    setFontSize(next);
    void setStoredFontSize(next);
    triggerHaptic('selection');
  }, []);

  const increaseFontSize = useCallback(() => changeFontSize(QURAN_FONT_SIZE.step), [changeFontSize]);
  const decreaseFontSize = useCallback(() => changeFontSize(-QURAN_FONT_SIZE.step), [changeFontSize]);

  const resetFontSize = useCallback(() => {
    const next = QURAN_FONT_SIZE.default;
    if (fontSizeRef.current === next) return;
    fontSizeRef.current = next;
    setFontSize(next);
    void setStoredFontSize(next);
    triggerHaptic('selection');
  }, []);

  const setNumeralStyle = useCallback((style: NumeralStyle) => {
    if (numeralStyleRef.current === style) return;
    numeralStyleRef.current = style;
    setNumeralStyleState(style);
    void setStoredNumeralStyle(style);
    triggerHaptic('selection');
  }, []);

  const setMushafTextAlign = useCallback((align: MushafTextAlign) => {
    if (mushafTextAlignRef.current === align) return;
    mushafTextAlignRef.current = align;
    setMushafTextAlignState(align);
    void setStoredMushafTextAlign(align);
    triggerHaptic('selection');
  }, []);

  const setLastRead = useCallback((entry: LastReadInput) => {
    const surahNumber = clamp(Math.round(entry.surahNumber), 1, 114);
    const ayahNumber = Math.max(1, Math.round(entry.ayahNumber));
    const previous = lastReadRef.current;
    if (
      previous &&
      previous.surahNumber === surahNumber &&
      previous.ayahNumber === ayahNumber
    ) {
      return;
    }
    const next: LastRead = { surahNumber, ayahNumber, updatedAt: Date.now() };
    lastReadRef.current = next;
    setLastReadState(next);
    void setStoredLastRead(next);
  }, []);

  const setBookmark = useCallback((entry: ReadingBookmarkInput) => {
    const surahNumber = clamp(Math.round(entry.surahNumber), 1, 114);
    const ayahNumber = Math.max(1, Math.round(entry.ayahNumber));
    const pageIndex = Math.max(0, Math.round(entry.pageIndex));
    const pageNumber = Math.max(1, Math.round(entry.pageNumber));
    const previous = bookmarkRef.current;
    if (
      previous &&
      previous.surahNumber === surahNumber &&
      previous.ayahNumber === ayahNumber &&
      previous.pageIndex === pageIndex &&
      previous.pageNumber === pageNumber
    ) {
      return;
    }
    const next: ReadingBookmark = {
      surahNumber,
      ayahNumber,
      pageIndex,
      pageNumber,
      updatedAt: Date.now(),
    };
    bookmarkRef.current = next;
    setBookmarkState(next);
    void setStoredBookmark(next);
  }, []);

  const clearBookmark = useCallback(() => {
    if (!bookmarkRef.current) return;
    bookmarkRef.current = null;
    setBookmarkState(null);
    void removeStoredBookmark();
  }, []);

  const selectReciter = useCallback((next: Reciter) => {
    if (reciterRef.current.id === next.id && reciterRef.current.moshafId === next.moshafId) {
      triggerHaptic('selection');
      return;
    }
    reciterRef.current = next;
    setReciterState(next);
    void setStoredSelectedReciter(next);
    triggerHaptic('selection');
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      fontSize,
      minFontSize: QURAN_FONT_SIZE.min,
      maxFontSize: QURAN_FONT_SIZE.max,
      canIncreaseFont: fontSize < QURAN_FONT_SIZE.max,
      canDecreaseFont: fontSize > QURAN_FONT_SIZE.min,
      increaseFontSize,
      decreaseFontSize,
      resetFontSize,
      numeralStyle,
      setNumeralStyle,
      mushafTextAlign,
      setMushafTextAlign,
      lastRead,
      setLastRead,
      bookmark,
      setBookmark,
      clearBookmark,
      reciter,
      reciters,
      reciterSource,
      isRecitersLoading,
      recitersError,
      selectReciter,
      refreshReciters,
    }),
    [
      fontSize,
      increaseFontSize,
      decreaseFontSize,
      resetFontSize,
      numeralStyle,
      setNumeralStyle,
      mushafTextAlign,
      setMushafTextAlign,
      lastRead,
      setLastRead,
      bookmark,
      setBookmark,
      clearBookmark,
      reciter,
      reciters,
      reciterSource,
      isRecitersLoading,
      recitersError,
      selectReciter,
      refreshReciters,
    ],
  );

  if (!isReady) return null;

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used inside <SettingsProvider>.');
  }
  return context;
}
