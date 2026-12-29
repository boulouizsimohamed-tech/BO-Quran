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
  NumeralStyle,
  ReadingBookmark,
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
  getStoredLastRead,
  getStoredNumeralStyle,
  getStoredRecitersCache,
  getStoredSelectedReciter,
  removeLegacyReaderPreferences,
  setStoredLastRead,
  setStoredNumeralStyle,
  setStoredRecitersCache,
  setStoredSelectedReciter,
} from '../services/storageService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBookmarkRepository } from '../services/bookmarkRepository';
import {
  bookmarkPageIndex, createReadingBookmark, renameReadingBookmark, moveReadingBookmark, deleteReadingBookmark,
  type BookmarkLocation, type ReadingBookmarkEntry,
} from '../utils/readingBookmarks';
import { clamp } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

const bookmarkRepository = createBookmarkRepository(AsyncStorage);

export interface LastReadInput {
  surahNumber: number;
  ayahNumber: number;
}

export interface SettingsContextValue {
  /* Numeral style */
  numeralStyle: NumeralStyle;
  setNumeralStyle: (style: NumeralStyle) => void;

  /* Last read position */
  lastRead: LastRead | null;
  setLastRead: (entry: LastReadInput) => void;

  /* Bookmark ribbon */
  bookmark: ReadingBookmark | null;
  bookmarks: readonly ReadingBookmarkEntry[];
  bookmarksError: string | null;
  addReadingBookmark: (location: BookmarkLocation, name: string) => Promise<void>;
  renameBookmark: (id: string, name: string) => Promise<void>;
  updateBookmarkLocation: (id: string, location: BookmarkLocation) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;
  retryBookmarks: () => Promise<void>;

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

  const [numeralStyle, setNumeralStyleState] = useState<NumeralStyle>('eastern');
  const numeralStyleRef = useRef<NumeralStyle>('eastern');

  const [lastRead, setLastReadState] = useState<LastRead | null>(null);
  const lastReadRef = useRef<LastRead | null>(null);

  const [bookmarks, setBookmarks] = useState<ReadingBookmarkEntry[]>([]);
  const bookmarksRef = useRef<ReadingBookmarkEntry[]>([]);
  const [bookmarksError, setBookmarksError] = useState<string | null>(null);
  const bookmarksErrorRef = useRef<string | null>(null);
  const bookmarkWriteQueue = useRef<Promise<void>>(Promise.resolve());
  // Compatibility for the existing Continue Reading card: only genuine saved
  // verse anchors are exposed; page-only bookmarks never invent an ayah.
  const bookmark = useMemo<ReadingBookmark | null>(() => {
    const verse = [...bookmarks].filter((item) => item.kind === 'verse').sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!verse || verse.kind !== 'verse') return null;
    const pageIndex = bookmarkPageIndex(verse);
    return { surahNumber: verse.surahNumber, ayahNumber: verse.ayahNumber, pageIndex, pageNumber: pageIndex + 1, updatedAt: verse.updatedAt };
  }, [bookmarks]);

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
        storedNumeralStyle,
        storedLastRead,
        storedBookmarks,
        storedReciter,
        cached,
      ] = await Promise.all([
        getStoredNumeralStyle(),
        getStoredLastRead(),
        bookmarkRepository.load().then((items) => ({ items, error: null as string | null })).catch(() => ({
          items: [] as ReadingBookmarkEntry[], error: 'تعذّر قراءة العلامات المحفوظة. أعد المحاولة؛ بياناتك لم تتغيّر.',
        })),
        getStoredSelectedReciter(),
        getStoredRecitersCache(),
      ]);
      if (cancelled) return;
      void removeLegacyReaderPreferences().catch(() => undefined);

      if (storedNumeralStyle !== null) {
        numeralStyleRef.current = storedNumeralStyle;
        setNumeralStyleState(storedNumeralStyle);
      }

      if (storedLastRead) {
        lastReadRef.current = storedLastRead;
        setLastReadState(storedLastRead);
      }

      bookmarksRef.current = storedBookmarks.items;
      setBookmarks(storedBookmarks.items);
      bookmarksErrorRef.current = storedBookmarks.error;
      setBookmarksError(storedBookmarks.error);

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
  const setNumeralStyle = useCallback((style: NumeralStyle) => {
    if (numeralStyleRef.current === style) return;
    numeralStyleRef.current = style;
    setNumeralStyleState(style);
    void setStoredNumeralStyle(style);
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

  const mutateBookmarks = useCallback((update: (items: readonly ReadingBookmarkEntry[]) => ReadingBookmarkEntry[]) => {
    const operation = bookmarkWriteQueue.current.then(async () => {
      if (bookmarksErrorRef.current) throw new Error(bookmarksErrorRef.current);
      const next = update(bookmarksRef.current);
      try { await bookmarkRepository.save(next); }
      catch { throw new Error('تعذّر حفظ التغيير على الجهاز. أعد المحاولة؛ علامتك السابقة محفوظة.'); }
      bookmarksRef.current = next;
      setBookmarks(next);
    });
    bookmarkWriteQueue.current = operation.catch(() => undefined);
    return operation;
  }, []);
  const addReadingBookmark = useCallback((location: BookmarkLocation, name: string) =>
    mutateBookmarks((items) => createReadingBookmark(items, location, name)), [mutateBookmarks]);
  const renameBookmark = useCallback((id: string, name: string) =>
    mutateBookmarks((items) => renameReadingBookmark(items, id, name)), [mutateBookmarks]);
  const updateBookmarkLocation = useCallback((id: string, location: BookmarkLocation) =>
    mutateBookmarks((items) => moveReadingBookmark(items, id, location)), [mutateBookmarks]);
  const deleteBookmark = useCallback((id: string) =>
    mutateBookmarks((items) => deleteReadingBookmark(items, id)), [mutateBookmarks]);
  const retryBookmarks = useCallback(async () => {
    try {
      const items = await bookmarkRepository.load();
      bookmarksRef.current = items;
      setBookmarks(items);
      bookmarksErrorRef.current = null;
      setBookmarksError(null);
    } catch { throw new Error('تعذّر قراءة العلامات. أعد المحاولة لاحقاً؛ بياناتك الأصلية محفوظة.'); }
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
      numeralStyle,
      setNumeralStyle,
      lastRead,
      setLastRead,
      bookmark,
      bookmarks, bookmarksError, addReadingBookmark, renameBookmark, updateBookmarkLocation, deleteBookmark, retryBookmarks,
      reciter,
      reciters,
      reciterSource,
      isRecitersLoading,
      recitersError,
      selectReciter,
      refreshReciters,
    }),
    [
      numeralStyle,
      setNumeralStyle,
      lastRead,
      setLastRead,
      bookmark,
      bookmarks, bookmarksError, addReadingBookmark, renameBookmark, updateBookmarkLocation, deleteBookmark, retryBookmarks,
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
