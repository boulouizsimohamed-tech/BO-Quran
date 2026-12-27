import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DuaKhatmModal } from '../components/DuaKhatmModal';
import {
  MUSHAF_FRAME_INNER_BORDER,
  MUSHAF_FRAME_OUTER_BORDER,
  MUSHAF_FRAME_OUTER_PAD,
  MUSHAF_MAX_PAGE_WIDTH,
  MUSHAF_PAGE_NUMBER_HEIGHT,
  MushafPageItem,
  getMushafPalette,
  type MushafPageGeometry,
} from '../components/MushafPage';
import { PressableScale } from '../components/PressableScale';
import { ReaderMenuSheet } from '../components/ReaderMenuSheet';
import { TafsirModal } from '../components/TafsirModal';
import { ThemedText } from '../components/ThemedText';
import { useAudioState } from '../context/AudioContext';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import { QURAN_FONT_SIZE, fontFamily, layout, spacing, useTheme } from '../theme';
import { clamp, formatNumber } from '../utils/format';
import {
  buildDynamicMushafPages,
  findDynamicPageIndexForVerse,
} from '../utils/dynamicPagination';
import {
  MUSHAF_PAGE_COUNT,
  buildMushafPage,
  getMushafPageStartVerse,
  getPageIndexForVerse,
  resolveMushafPageIndex,
  type MushafPageContent,
} from '../utils/mushaf';

export interface ReadingScreenProps {
  surahNumber: number;
  /** Verse to bring into view when the surah opens (1 = beginning). */
  startAyah: number;
  /** Preferred Mushaf page (bookmark); falls back to the verse's page. */
  startPageIndex?: number;
  /** Returns to the surah index. */
  onBack: () => void;
  /** Opens the full-screen audio player. */
  onOpenPlayer: () => void;
}

const SAVE_DEBOUNCE_MS = 320;
/** Gap under the inline surah/juz meta line inside the page frame. */
const META_ROW_GAP = 2;
/** Small pause after the menu sheet animates away before a modal can present. */
const MODAL_PRESENT_DELAY_MS = 160;

interface PendingPosition {
  surahNumber: number;
  ayahNumber: number;
}

interface ReadingAnchor {
  surahNumber: number;
  ayahNumber: number;
}

/** Minimal shape of a FlatList viewability token used by the reader. */
interface ViewableToken {
  isViewable: boolean;
  index: number | undefined;
}

/**
 * Resolves the zero-based page index containing a verse in the active
 * pagination. Standard mode honors a saved Mushaf page hint when it still
 * matches the verse; dynamic mode locates the verse by binary search.
 */
function resolveRoutePageIndex(
  pages: readonly MushafPageContent[],
  dynamic: boolean,
  surahNumber: number,
  ayahNumber: number,
  preferredPageIndex?: number,
): number {
  if (pages.length === 0) return 0;
  if (dynamic) return findDynamicPageIndexForVerse(pages, surahNumber, ayahNumber);
  return clamp(
    resolveMushafPageIndex(surahNumber, ayahNumber, preferredPageIndex),
    0,
    pages.length - 1,
  );
}

/**
 * Full-screen traditional Madani Mushaf reader.
 *
 *  - Clean, edge-to-edge page by default: the parchment fills the whole window
 *    and the thin double emerald/gold frame respects the safe areas only.
 *  - At the default font size the exact 604-page Madani Mushaf is shown, with
 *    every page auto-fitted to fill the frame.
 *  - Any other font size switches to dynamic reflow pagination: smaller fonts
 *    pull following ayahs forward (fewer pages), larger fonts split overflowing
 *    ayahs onto new pages (more pages), and every page is filled top to bottom.
 *  - Changing font size or rotating keeps the reader anchored to the verse
 *    they were viewing; bookmarks always save (surah, ayah) and open the page
 *    containing that verse in whichever pagination is active.
 *  - Tapping the page toggles the floating overlay: top bar (back, bookmark,
 *    audio, ☰ menu) and a bottom quick page bar (previous / next / page X of Y).
 */
export function ReadingScreen({
  surahNumber,
  startAyah,
  startPageIndex,
  onBack,
  onOpenPlayer,
}: ReadingScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const { data, bismillahText } = useQuran();
  const audio = useAudioState();
  const {
    fontSize,
    numeralStyle,
    mushafTextAlign,
    setLastRead,
    bookmark,
    setBookmark,
    clearBookmark,
  } = useSettings();

  /* ----------------------------- Page geometry ---------------------------- */
  const landscape = windowWidth > windowHeight;
  const pageHeight = windowHeight;
  const densePage = landscape || pageHeight < 560;
  const topPad = Math.max(insets.top, 0) + 4;
  const bottomPad = Math.max(insets.bottom, 0) + 4;
  const sideMargin = densePage ? 5 : 7;
  const leftPad = Math.max(insets.left, 0) + sideMargin;
  const rightPad = Math.max(insets.right, 0) + sideMargin;
  const framePad = densePage ? 4 : 6;
  // Slim horizontal padding: enough for diacritics/swash tails without the
  // frame, while keeping the printed-Mushaf density (~7–9 words per line).
  const textPadX = densePage ? 8 : 10;
  const metaHeight = densePage ? 21 : 24;
  const pageNumberHeight = MUSHAF_PAGE_NUMBER_HEIGHT;

  const geometry = useMemo<MushafPageGeometry>(() => {
    const outerFrameExtra = MUSHAF_FRAME_OUTER_BORDER + MUSHAF_FRAME_OUTER_PAD;
    const innerFrameExtra = MUSHAF_FRAME_INNER_BORDER + framePad;
    const pageInnerWidth = Math.min(
      MUSHAF_MAX_PAGE_WIDTH,
      Math.max(140, windowWidth - leftPad - rightPad),
    );
    const innerWidth = Math.max(
      80,
      pageInnerWidth - 2 * (outerFrameExtra + innerFrameExtra) - 2 * textPadX - 2,
    );
    const frameContentHeight =
      pageHeight - topPad - bottomPad - 2 * (outerFrameExtra + innerFrameExtra);
    const innerHeight = Math.max(
      60,
      frameContentHeight - metaHeight - META_ROW_GAP - pageNumberHeight - 2,
    );
    return {
      leftPad,
      rightPad,
      topPad,
      bottomPad,
      framePad,
      innerWidth,
      innerHeight,
      metaHeight,
      pageNumberHeight,
      textPadX,
    };
  }, [bottomPad, framePad, leftPad, metaHeight, pageHeight, rightPad, textPadX, topPad, windowWidth]);

  const [measuredTextViewport, setMeasuredTextViewport] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => setMeasuredTextViewport(null), [geometry.innerWidth, geometry.innerHeight]);
  const handleViewportMeasured = useCallback((width: number, height: number) => {
    setMeasuredTextViewport((current) =>
      current && Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1
        ? current : { width, height },
    );
  }, []);
  const paginationWidth = measuredTextViewport?.width ?? geometry.innerWidth;
  const paginationHeight = measuredTextViewport?.height ?? geometry.innerHeight;

  const palette = useMemo(() => getMushafPalette(isDark), [isDark]);

  /* ------------------------------- Pages ---------------------------------- */
  // Default size: the exact 604-page Madani Mushaf (derived once per data load).
  const standardPages = useMemo<MushafPageContent[]>(() => {
    if (!data) return [];
    const list: MushafPageContent[] = [];
    for (let index = 0; index < MUSHAF_PAGE_COUNT; index += 1) {
      const page = buildMushafPage(data, index);
      if (page) list.push(page);
    }
    return list;
  }, [data]);

  // Any font size other than the default: dynamic reflow pagination, cached by
  // (fontSize, innerWidth, innerHeight).
  const dynamicActive = fontSize !== QURAN_FONT_SIZE.default;
  const dynamicPages = useMemo<MushafPageContent[]>(() => {
    if (!data || !dynamicActive) return [];
    return buildDynamicMushafPages(data, {
      fontSize,
      width: paginationWidth,
      height: paginationHeight,
    });
  }, [data, dynamicActive, fontSize, paginationHeight, paginationWidth]);

  const pages = dynamicActive ? dynamicPages : standardPages;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const pageCount = pages.length;
  const paginationKey = dynamicActive
    ? `dynamic:${fontSize}:${Math.round(paginationWidth)}:${Math.round(paginationHeight)}`
    : 'mushaf';

  const routeKey = `${surahNumber}:${startAyah}:${startPageIndex ?? ''}`;
  const targetPageIndex = useMemo(
    () => resolveRoutePageIndex(pages, dynamicActive, surahNumber, startAyah, startPageIndex),
    [dynamicActive, pages, startAyah, startPageIndex, surahNumber],
  );

  const [currentPageIndex, setCurrentPageIndex] = useState(targetPageIndex);
  const currentPageIndexRef = useRef(currentPageIndex);
  const paginationKeyRef = useRef(paginationKey);
  const previousRouteKeyRef = useRef(routeKey);

  // The verse the reader is anchored to. Updated only when the reader
  // navigates (swipe, jump, open, bookmark); changing font size or rotating
  // keeps the same anchor and jumps to the page containing it.
  const anchorRef = useRef<ReadingAnchor | null>(
    pages[targetPageIndex]
      ? {
          surahNumber: pages[targetPageIndex].firstSurah.number,
          ayahNumber: pages[targetPageIndex].firstAyah,
        }
      : null,
  );

  /* ---------------- Pagination change: preserve reading position ---------- */
  const paginationChanged = paginationKeyRef.current !== paginationKey;
  let activePageIndex = currentPageIndex;
  if (paginationChanged) {
    const anchor = anchorRef.current;
    if (anchor && pages.length > 0) {
      activePageIndex = dynamicActive
        ? findDynamicPageIndexForVerse(pages, anchor.surahNumber, anchor.ayahNumber)
        : clamp(getPageIndexForVerse(anchor.surahNumber, anchor.ayahNumber), 0, pages.length - 1);
    } else {
      activePageIndex = targetPageIndex;
    }
  }
  activePageIndex = clamp(activePageIndex, 0, Math.max(0, pages.length - 1));
  currentPageIndexRef.current = activePageIndex;
  const currentPage = pages[activePageIndex] ?? pages[0] ?? null;

  const resolveVersePageIndex = useCallback(
    (targetSurah: number, targetAyah: number): number => {
      const list = pagesRef.current;
      if (list.length === 0) return 0;
      if (dynamicActive) return findDynamicPageIndexForVerse(list, targetSurah, targetAyah);
      return clamp(getPageIndexForVerse(targetSurah, targetAyah), 0, list.length - 1);
    },
    [dynamicActive],
  );

  const resolveMushafPageToActivePage = useCallback(
    (mushafPageNumber: number): number => {
      const safePage = clamp(Math.round(mushafPageNumber), 1, MUSHAF_PAGE_COUNT);
      if (!dynamicActive) return safePage - 1;
      const list = pagesRef.current;
      if (list.length === 0) return 0;
      const startVerse = getMushafPageStartVerse(safePage - 1);
      return findDynamicPageIndexForVerse(list, startVerse.surahNumber, startVerse.ayahNumber);
    },
    [dynamicActive],
  );

  /* ------------------------------ Overlays -------------------------------- */
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [tafsirVisible, setTafsirVisible] = useState(false);
  const [duaVisible, setDuaVisible] = useState(false);
  const modalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    },
    [],
  );

  const toggleOverlay = useCallback(() => setOverlayVisible((visible) => !visible), []);
  const openMenu = useCallback(() => {
    // The sheet replaces the floating bars; close returns to a clean page.
    setOverlayVisible(false);
    setMenuVisible(true);
  }, []);
  const closeMenu = useCallback(() => setMenuVisible(false), []);
  const closeTafsir = useCallback(() => setTafsirVisible(false), []);
  const closeDua = useCallback(() => setDuaVisible(false), []);

  const openModalSoon = useCallback((open: () => void) => {
    if (modalTimerRef.current) clearTimeout(modalTimerRef.current);
    modalTimerRef.current = setTimeout(() => {
      modalTimerRef.current = null;
      open();
    }, MODAL_PRESENT_DELAY_MS);
  }, []);

  const handleOpenTafsir = useCallback(
    () => openModalSoon(() => setTafsirVisible(true)),
    [openModalSoon],
  );
  const handleOpenDua = useCallback(
    () => openModalSoon(() => setDuaVisible(true)),
    [openModalSoon],
  );

  /* ------------------------------ Refs ------------------------------------ */
  const listRef = useRef<FlatList<MushafPageContent>>(null);
  const setLastReadRef = useRef(setLastRead);
  setLastReadRef.current = setLastRead;

  const pendingSaveRef = useRef<PendingPosition | null>(null);
  const lastSavedRef = useRef<PendingPosition | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* --------------------------- Last-read tracking ------------------------- */
  const flushPending = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (!pending) return;
    const last = lastSavedRef.current;
    if (
      last &&
      last.surahNumber === pending.surahNumber &&
      last.ayahNumber === pending.ayahNumber
    ) {
      return;
    }
    lastSavedRef.current = { ...pending };
    setLastReadRef.current({
      surahNumber: pending.surahNumber,
      ayahNumber: pending.ayahNumber,
    });
  }, []);

  const recordPosition = useCallback(
    (surahNum: number, ayahNumber: number) => {
      const entry: PendingPosition = {
        surahNumber: surahNum,
        ayahNumber: Math.max(1, Math.round(ayahNumber)),
      };
      const last = lastSavedRef.current;
      if (
        last &&
        last.surahNumber === entry.surahNumber &&
        last.ayahNumber === entry.ayahNumber
      ) {
        return;
      }
      pendingSaveRef.current = entry;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        flushPending();
      }, SAVE_DEBOUNCE_MS);
    },
    [flushPending],
  );

  useEffect(() => {
    if (!currentPage) return;
    recordPosition(currentPage.firstSurah.number, currentPage.firstAyah);
  }, [currentPage, recordPosition]);

  useEffect(
    () => () => {
      flushPending();
    },
    [flushPending],
  );

  /* --------------------------- Page navigation ---------------------------- */
  const jumpToPageIndex = useCallback(
    (targetIndex: number) => {
      const list = pagesRef.current;
      if (list.length === 0) return;
      const index = clamp(Math.round(targetIndex), 0, list.length - 1);
      currentPageIndexRef.current = index;
      setCurrentPageIndex(index);
      const page = list[index];
      if (page) {
        anchorRef.current = {
          surahNumber: page.firstSurah.number,
          ayahNumber: page.firstAyah,
        };
      }
      const listInstance = listRef.current;
      if (!listInstance) return;
      try {
        listInstance.scrollToIndex({ index, animated: false });
      } catch {
        listInstance.scrollToOffset({ offset: index * windowWidth, animated: false });
      }
    },
    [windowWidth],
  );

  const goToPreviousPage = useCallback(() => {
    jumpToPageIndex(currentPageIndexRef.current - 1);
  }, [jumpToPageIndex]);

  const goToNextPage = useCallback(() => {
    jumpToPageIndex(currentPageIndexRef.current + 1);
  }, [jumpToPageIndex]);

  /* ---------------- Initial positioning once the text is loaded ----------- */
  const positionedRef = useRef(false);
  useEffect(() => {
    if (pages.length === 0 || positionedRef.current) return;
    positionedRef.current = true;
    const page = pages[targetPageIndex];
    if (page) {
      anchorRef.current = {
        surahNumber: page.firstSurah.number,
        ayahNumber: page.firstAyah,
      };
    }
    if (currentPageIndexRef.current !== targetPageIndex) {
      jumpToPageIndex(targetPageIndex);
    }
  }, [jumpToPageIndex, pages, targetPageIndex]);

  /* ---------------- Apply pagination changes (render -> effect) ----------- */
  useEffect(() => {
    if (paginationKeyRef.current === paginationKey) {
      // Keep the ref aligned when nothing changed this render.
      return;
    }
    paginationKeyRef.current = paginationKey;
    const index = clamp(activePageIndex, 0, Math.max(0, pages.length - 1));
    currentPageIndexRef.current = index;
    setCurrentPageIndex(index);
    setOverlayVisible(false);
    if (!anchorRef.current) {
      const page = pages[index];
      if (page) {
        anchorRef.current = {
          surahNumber: page.firstSurah.number,
          ayahNumber: page.firstAyah,
        };
      }
    }
  }, [activePageIndex, pages, paginationKey]);

  /* --------------------- Navigate when the route changes ------------------ */
  useEffect(() => {
    if (previousRouteKeyRef.current === routeKey) return;
    previousRouteKeyRef.current = routeKey;
    setOverlayVisible(false);
    jumpToPageIndex(targetPageIndex);
  }, [jumpToPageIndex, routeKey, targetPageIndex]);

  /* ------------------------------ Viewability ----------------------------- */
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 55,
    minimumViewTime: 60,
  }).current;

  const handleViewableItemsChanged = useRef(
    (info: { viewableItems: ViewableToken[] }) => {
      const list = pagesRef.current;
      let bestIndex: number | null = null;
      for (const token of info.viewableItems) {
        if (!token.isViewable || token.index == null) continue;
        if (token.index < 0 || token.index >= list.length) continue;
        if (bestIndex == null || token.index < bestIndex) bestIndex = token.index;
      }
      if (bestIndex == null || bestIndex === currentPageIndexRef.current) return;
      currentPageIndexRef.current = bestIndex;
      setCurrentPageIndex(bestIndex);
      const page = list[bestIndex];
      if (page) {
        anchorRef.current = {
          surahNumber: page.firstSurah.number,
          ayahNumber: page.firstAyah,
        };
      }
    },
  ).current;

  /* ------------------------------ FlatList -------------------------------- */
  const handleScrollToIndexFailed = useCallback(
    (info: { index: number }) => {
      const target = clamp(info.index, 0, Math.max(0, pagesRef.current.length - 1));
      listRef.current?.scrollToOffset({
        offset: target * windowWidth,
        animated: false,
      });
    },
    [windowWidth],
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<MushafPageContent> | null | undefined, index: number) => ({
      length: windowWidth,
      offset: windowWidth * index,
      index,
    }),
    [windowWidth],
  );

  const keyExtractor = useCallback(
    (item: MushafPageContent) => String(item.pageIndex),
    [],
  );

  /* ------------------------------ Bookmark -------------------------------- */
  // In the active pagination, the page containing the saved verse.
  const bookmarkedPageIndex = useMemo(() => {
    if (!bookmark || pages.length === 0) return -1;
    if (dynamicActive) {
      return findDynamicPageIndexForVerse(pages, bookmark.surahNumber, bookmark.ayahNumber);
    }
    return clamp(
      resolveMushafPageIndex(bookmark.surahNumber, bookmark.ayahNumber, bookmark.pageIndex),
      0,
      pages.length - 1,
    );
  }, [bookmark, dynamicActive, pages]);

  const isCurrentPageBookmarked =
    currentPage != null && activePageIndex === bookmarkedPageIndex;

  // Bookmarks always persist the exact (surah, ayah) plus the standard 604-page
  // Mushaf page as a fallback for older builds / non-reflow layouts.
  const buildBookmarkInput = useCallback(() => {
    if (!currentPage) return null;
    const standardPageNumber =
      currentPage.standardPageNumber ??
      getPageIndexForVerse(currentPage.firstSurah.number, currentPage.firstAyah) + 1;
    const pageIndex = clamp(standardPageNumber - 1, 0, MUSHAF_PAGE_COUNT - 1);
    return {
      surahNumber: currentPage.firstSurah.number,
      ayahNumber: currentPage.firstAyah,
      pageIndex,
      pageNumber: pageIndex + 1,
    };
  }, [currentPage]);

  const handleBookmarkPress = useCallback(() => {
    if (!currentPage) return;
    if (isCurrentPageBookmarked) {
      clearBookmark();
      return;
    }
    const input = buildBookmarkInput();
    if (input) setBookmark(input);
  }, [buildBookmarkInput, clearBookmark, currentPage, isCurrentPageBookmarked, setBookmark]);

  const handleSaveBookmark = useCallback(() => {
    const input = buildBookmarkInput();
    if (input) setBookmark(input);
  }, [buildBookmarkInput, setBookmark]);

  const handleGoToBookmark = useCallback(() => {
    if (bookmarkedPageIndex < 0) return;
    jumpToPageIndex(bookmarkedPageIndex);
  }, [bookmarkedPageIndex, jumpToPageIndex]);

  /* -------------------------------- Audio --------------------------------- */
  const currentSurahNumber = currentPage?.firstSurah.number ?? surahNumber;
  const audioActiveForPage =
    audio.currentSurahNumber === currentSurahNumber && audio.status !== 'idle';

  const handleAudioTrigger = useCallback(() => {
    if (!currentPage) return;
    const targetSurah = currentPage.firstSurah.number;
    if (!(audio.currentSurahNumber === targetSurah && audio.status !== 'idle')) {
      void audio.playSurah(targetSurah);
    }
    onOpenPlayer();
  }, [audio, currentPage, onOpenPlayer]);

  /* ------------------------------ Rendering ------------------------------- */
  const renderPage = useCallback(
    ({ item }: ListRenderItemInfo<MushafPageContent>) => (
      <MushafPageItem
        page={item}
        pageIndex={item.pageIndex}
        pageWidth={windowWidth}
        pageHeight={pageHeight}
        geometry={geometry}
        palette={palette}
        bismillahText={bismillahText}
        numeralStyle={numeralStyle}
        textAlign={mushafTextAlign}
        fontSize={fontSize}
        isBookmarked={item.pageIndex === bookmarkedPageIndex}
        onToggleOverlay={toggleOverlay}
        onViewportMeasured={handleViewportMeasured}
      />
    ),
    [
      bismillahText,
      bookmarkedPageIndex,
      fontSize,
      geometry,
      handleViewportMeasured,
      mushafTextAlign,
      numeralStyle,
      pageHeight,
      palette,
      toggleOverlay,
      windowWidth,
    ],
  );

  if (!data || pages.length === 0 || !currentPage) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <View style={[styles.missing, { paddingTop: insets.top + spacing['2xl'] }]}>
          <PressableScale
            onPress={onBack}
            scaleTo={0.86}
            haptic="light"
            style={[styles.roundButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="العودة إلى قائمة السور"
          >
            <Ionicons name="arrow-forward" size={21} color={colors.text} />
          </PressableScale>
          <ThemedText preset="title" align="center" style={styles.missingTitle}>
            المصحف غير متاح
          </ThemedText>
          <ThemedText color="textMuted" align="center" style={styles.missingText}>
            تعذّر تحميل نص المصحف من الملف المرفق.
          </ThemedText>
        </View>
      </View>
    );
  }

  const displayMeta = currentPage;
  const pageSurahNames =
    currentPage.mode === 'dynamic' ? [currentPage.firstSurah.name] : currentPage.surahNames;
  let pageTitle = 'المصحف الشريف';
  if (pageSurahNames.length === 1) {
    pageTitle = `سورة ${pageSurahNames[0]}`;
  } else if (pageSurahNames.length > 1) {
    pageTitle = pageSurahNames.map((name) => `سورة ${name}`).join(' • ');
  }
  const metaLine = `الجزء ${formatNumber(displayMeta.juz, numeralStyle)} • الحزب ${formatNumber(
    displayMeta.hizb,
    numeralStyle,
  )}`;
  const standardMushafPage =
    currentPage.standardPageNumber ??
    getPageIndexForVerse(currentPage.firstSurah.number, currentPage.firstAyah) + 1;

  const canGoPrevious = activePageIndex > 0;
  const canGoNext = activePageIndex < pageCount - 1;

  const miniPlayerVisible = audio.currentSurahNumber != null && audio.status !== 'idle';
  const quickBarBottom =
    insets.bottom +
    (miniPlayerVisible
      ? (landscape ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) +
        layout.miniPlayerOffset +
        8
      : 10);

  return (
    <View style={[styles.root, { backgroundColor: palette.pageBg }]}>
      <FlatList
        key={`${paginationKey}:${Math.round(windowWidth)}x${Math.round(pageHeight)}`}
        ref={listRef}
        data={pages}
        horizontal
        inverted
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={keyExtractor}
        renderItem={renderPage}
        getItemLayout={getItemLayout}
        initialScrollIndex={activePageIndex}
        onScrollToIndexFailed={handleScrollToIndexFailed}
        onViewableItemsChanged={handleViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        scrollEnabled={pages.length > 1}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        removeClippedSubviews={false}
      />

      {/* --------------------------- Floating overlay ---------------------- */}
      {overlayVisible ? (
        <>
          <Animated.View
            entering={FadeInDown.duration(190)}
            style={[
              styles.topBar,
              {
                top: insets.top + 6,
                left: Math.max(insets.left, 8) + 2,
                right: Math.max(insets.right, 8) + 2,
                backgroundColor: colors.surface,
                borderColor: palette.innerFrame,
              },
            ]}
          >
            <PressableScale
              onPress={onBack}
              scaleTo={0.86}
              haptic="light"
              style={[styles.barIconButton, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
              accessibilityLabel="العودة إلى قائمة السور"
            >
              {/* RTL: "back" points to the right. */}
              <Ionicons name="arrow-forward" size={20} color={colors.text} />
            </PressableScale>

            <View style={styles.topBarTitleWrap}>
              <ThemedText numberOfLines={1} style={styles.topBarTitle}>
                {pageTitle}
              </ThemedText>
              <ThemedText color="textMuted" numberOfLines={1} style={styles.topBarMeta}>
                {metaLine}
                {dynamicActive
                  ? ` • ص. مصحف ${formatNumber(standardMushafPage, numeralStyle)}`
                  : ''}
              </ThemedText>
            </View>

            <PressableScale
              onPress={handleBookmarkPress}
              scaleTo={0.86}
              haptic="selection"
              style={[
                styles.barIconButton,
                {
                  backgroundColor: isCurrentPageBookmarked
                    ? colors.goldSoft
                    : colors.surfaceAlt,
                  borderColor: isCurrentPageBookmarked ? colors.gold : 'transparent',
                  borderWidth: 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isCurrentPageBookmarked }}
              accessibilityLabel={
                isCurrentPageBookmarked
                  ? 'إزالة علامة التوقف من هذه الصفحة'
                  : 'حفظ علامة التوقف عند هذه الصفحة'
              }
            >
              <Ionicons
                name={isCurrentPageBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={isCurrentPageBookmarked ? colors.gold : colors.textSecondary}
              />
            </PressableScale>

            <PressableScale
              onPress={handleAudioTrigger}
              scaleTo={0.86}
              haptic="light"
              style={[
                styles.barIconButton,
                {
                  backgroundColor: audioActiveForPage
                    ? colors.accentSoft
                    : colors.surfaceAlt,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                audioActiveForPage
                  ? 'فتح مشغّل التلاوة لهذه السورة'
                  : `تشغيل صوت سورة ${currentPage.firstSurah.name} وفتح المشغّل`
              }
            >
              <Ionicons
                name="headset-outline"
                size={18}
                color={audioActiveForPage ? colors.accent : colors.textSecondary}
              />
            </PressableScale>

            <PressableScale
              onPress={openMenu}
              scaleTo={0.94}
              haptic="light"
              style={[styles.menuButton, { backgroundColor: colors.accent }]}
              accessibilityRole="button"
              accessibilityLabel="فتح قائمة المصحف"
            >
              <Ionicons name="menu" size={17} color={colors.onAccent} />
              <ThemedText style={[styles.menuButtonText, { color: colors.onAccent }]}>
                القائمة
              </ThemedText>
            </PressableScale>
          </Animated.View>

          <Animated.View
            pointerEvents="box-none"
            entering={FadeInUp.duration(190)}
            style={[
              styles.quickBarWrap,
              {
                bottom: quickBarBottom,
                paddingLeft: Math.max(insets.left, 12),
                paddingRight: Math.max(insets.right, 12),
              },
            ]}
          >
            <View
              style={[
                styles.quickBar,
                {
                  backgroundColor: colors.surface,
                  borderColor: palette.innerFrame,
                },
              ]}
            >
              <PressableScale
                onPress={goToPreviousPage}
                disabled={!canGoPrevious}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.pageNavButton,
                  { backgroundColor: colors.surfaceAlt, opacity: canGoPrevious ? 1 : 0.3 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="الصفحة السابقة"
                accessibilityState={{ disabled: !canGoPrevious }}
              >
                {/* RTL: previous page sits to the right. */}
                <Ionicons name="chevron-forward" size={20} color={colors.text} />
              </PressableScale>

              <View
                style={styles.quickBarLabel}
                accessible
                accessibilityRole="text"
                accessibilityLabel={`الصفحة ${formatNumber(
                  currentPage.pageNumber,
                  numeralStyle,
                )} من ${formatNumber(pageCount, numeralStyle)}${
                  dynamicActive
                    ? ` — صفحة المصحف القياسي ${formatNumber(
                        standardMushafPage,
                        numeralStyle,
                      )}`
                    : ''
                }`}
              >
                <ThemedText color="textSecondary" style={styles.quickBarText}>
                  الصفحة {formatNumber(currentPage.pageNumber, numeralStyle)} من{' '}
                  {formatNumber(pageCount, numeralStyle)}
                </ThemedText>
                {dynamicActive ? (
                  <ThemedText color="gold" style={styles.quickBarSubText}>
                    ص. مصحف {formatNumber(standardMushafPage, numeralStyle)} • إعادة تدفّق
                  </ThemedText>
                ) : null}
              </View>

              <PressableScale
                onPress={goToNextPage}
                disabled={!canGoNext}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.pageNavButton,
                  { backgroundColor: colors.surfaceAlt, opacity: canGoNext ? 1 : 0.3 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="الصفحة التالية"
                accessibilityState={{ disabled: !canGoNext }}
              >
                {/* RTL: next page sits to the left. */}
                <Ionicons name="chevron-back" size={20} color={colors.text} />
              </PressableScale>
            </View>
          </Animated.View>
        </>
      ) : null}

      <ReaderMenuSheet
        visible={menuVisible}
        onClose={closeMenu}
        page={currentPage}
        pageCount={pageCount}
        dynamicMode={dynamicActive}
        resolveVersePageIndex={resolveVersePageIndex}
        resolveMushafPageToActivePage={resolveMushafPageToActivePage}
        isBookmarked={isCurrentPageBookmarked}
        onSaveBookmark={handleSaveBookmark}
        onGoToBookmark={handleGoToBookmark}
        onJumpToPage={jumpToPageIndex}
        onOpenTafsir={handleOpenTafsir}
        onOpenDua={handleOpenDua}
        onOpenPlayer={onOpenPlayer}
      />

      <TafsirModal
        visible={tafsirVisible}
        onClose={closeTafsir}
        page={currentPage}
      />

      <DuaKhatmModal visible={duaVisible} onClose={closeDua} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    position: 'absolute',
    zIndex: 20,
    elevation: 8,
    minHeight: 52,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1.2,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  barIconButton: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  topBarTitleWrap: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  topBarTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 13.5,
    lineHeight: 19,
    writingDirection: 'rtl',
  },
  topBarMeta: {
    fontFamily: fontFamily.medium,
    fontSize: 9.5,
    lineHeight: 14,
    writingDirection: 'rtl',
  },
  menuButton: {
    height: 36,
    paddingHorizontal: 9,
    borderRadius: 13,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexShrink: 0,
  },
  menuButtonText: {
    fontFamily: fontFamily.bold,
    fontSize: 11.5,
    lineHeight: 17,
    writingDirection: 'rtl',
  },
  quickBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    alignItems: 'center',
  },
  quickBar: {
    height: 48,
    maxWidth: 380,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 7,
    borderRadius: 17,
    borderWidth: 1.2,
    elevation: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  pageNavButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  quickBarLabel: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    minWidth: 128,
    flexShrink: 1,
  },
  quickBarText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  quickBarSubText: {
    fontFamily: fontFamily.semibold,
    fontSize: 9,
    lineHeight: 13,
    writingDirection: 'rtl',
  },
  roundButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing['3xl'],
  },
  missingTitle: {
    marginTop: spacing['2xl'],
  },
  missingText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 22,
    marginTop: spacing.sm,
  },
});
