import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
  type ListViewToken,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MUSHAF_FRAME_INNER_BORDER,
  MUSHAF_FRAME_OUTER_BORDER,
  MUSHAF_FRAME_OUTER_PAD,
  MUSHAF_MAX_PAGE_WIDTH,
  MUSHAF_PAGE_NUMBER_HEIGHT,
  MUSHAF_PAGE_TOP_PAD,
  MushafPageItem,
  getMushafPalette,
  type MushafPageGeometry,
} from '../components/MushafPage';
import { PressableScale } from '../components/PressableScale';
import { ThemedText } from '../components/ThemedText';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import { QURAN_FONT_SIZE, fontFamily, layout, spacing, useTheme } from '../theme';
import { clamp, formatNumber } from '../utils/format';
import {
  MUSHAF_PAGE_COUNT,
  buildMushafPage,
  getPageMeta,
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
}

const HEADER_BAR_HEIGHT = 56;
const PAGE_NUMBER_GAP = 2;
const SAVE_DEBOUNCE_MS = 320;

interface PendingPosition {
  surahNumber: number;
  ayahNumber: number;
}

/**
 * Full-page traditional Madani Mushaf reader (604 pages).
 *
 *  - Every page is a real standard Mushaf page, derived offline from the
 *    bundled Quran text + the 604-page mapping in `src/data/mushafMeta.ts`.
 *  - Horizontal RTL paging (next page to the left), one full viewport page at a
 *    time, fitted dynamically in both portrait and landscape.
 *  - Inline surah banner (name, order number, ayah count) + basmala whenever a
 *    surah starts on the page, including mid-page.
 *  - Thin double emerald/gold frame on parchment (light) or deep emerald slate
 *    (dark); top bar shows surah name + juz/hizb; bottom bar shows page number.
 *  - A+/A− zooms the text beyond the fitted page (scrollable) and back.
 *  - Bookmark saves the exact Mushaf page; reading position is remembered.
 */
export function ReadingScreen({
  surahNumber,
  startAyah,
  startPageIndex,
  onBack,
}: ReadingScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isDark } = useTheme();
  const { data, bismillahText } = useQuran();
  const {
    fontSize,
    canIncreaseFont,
    canDecreaseFont,
    increaseFontSize,
    decreaseFontSize,
    numeralStyle,
    setLastRead,
    bookmark,
    setBookmark,
    clearBookmark,
  } = useSettings();

  /* ----------------------------- Page geometry ---------------------------- */
  const landscape = windowWidth > windowHeight;
  const headerHeight = insets.top + HEADER_BAR_HEIGHT;
  const pageHeight = Math.max(120, windowHeight - headerHeight);
  const densePage = pageHeight < 430;
  const playerReserve = landscape
    ? layout.miniPlayerCompactHeight + layout.miniPlayerOffset
    : layout.miniPlayerHeight + layout.miniPlayerOffset;
  const bottomPad = insets.bottom + playerReserve + spacing.sm;
  const leftPad = Math.max(insets.left, landscape ? spacing.xs : spacing.sm);
  const rightPad = Math.max(insets.right, landscape ? spacing.xs : spacing.sm);
  const framePad = densePage || landscape ? 4 : 6;

  const geometry = useMemo<MushafPageGeometry>(() => {
    const outerPadding = MUSHAF_FRAME_OUTER_BORDER + MUSHAF_FRAME_OUTER_PAD;
    const innerBorder = MUSHAF_FRAME_INNER_BORDER + framePad;
    const pageInnerWidth = Math.min(
      MUSHAF_MAX_PAGE_WIDTH,
      Math.max(120, windowWidth - leftPad - rightPad),
    );
    const innerWidth = Math.max(
      80,
      pageInnerWidth - 2 * outerPadding - 2 * innerBorder - 2,
    );
    const frameHeight = Math.max(
      90,
      pageHeight -
        MUSHAF_PAGE_TOP_PAD -
        bottomPad -
        (MUSHAF_PAGE_NUMBER_HEIGHT + PAGE_NUMBER_GAP),
    );
    const innerHeight = Math.max(
      60,
      frameHeight - 2 * outerPadding - 2 * innerBorder - 2,
    );
    return { leftPad, rightPad, framePad, innerWidth, innerHeight, bottomPad };
  }, [bottomPad, framePad, leftPad, pageHeight, rightPad, windowWidth]);

  const palette = useMemo(() => getMushafPalette(isDark), [isDark]);

  /* ------------------------------- Pages ---------------------------------- */
  // All 604 pages are derived from the bundled Quran text once per data load.
  const pages = useMemo<MushafPageContent[]>(() => {
    if (!data) return [];
    const list: MushafPageContent[] = [];
    for (let index = 0; index < MUSHAF_PAGE_COUNT; index += 1) {
      const page = buildMushafPage(data, index);
      if (page) list.push(page);
    }
    return list;
  }, [data]);

  const targetPageIndex = useMemo(
    () => resolveMushafPageIndex(surahNumber, startAyah, startPageIndex),
    [startAyah, startPageIndex, surahNumber],
  );

  const [currentPageIndex, setCurrentPageIndex] = useState(targetPageIndex);
  const currentPageIndexRef = useRef(currentPageIndex);
  currentPageIndexRef.current = currentPageIndex;

  const currentPage = pages[currentPageIndex] ?? null;
  const fallbackMeta = getPageMeta(targetPageIndex);

  // Saved bookmark resolves to its exact Mushaf page; old bookmarks saved with
  // the previous per-surah pagination fall back to the verse's page.
  const bookmarkedPageIndex = useMemo(() => {
    if (!bookmark) return -1;
    return resolveMushafPageIndex(
      bookmark.surahNumber,
      bookmark.ayahNumber,
      bookmark.pageIndex,
    );
  }, [bookmark]);

  const isCurrentPageBookmarked =
    currentPage != null && currentPage.pageIndex === bookmarkedPageIndex;

  /* ------------------------------ Refs ------------------------------------ */
  const listRef = useRef<FlatList<MushafPageContent>>(null);
  const previousTargetRef = useRef(targetPageIndex);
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

  /* --------------------- Navigate when the route changes ------------------ */
  useEffect(() => {
    if (previousTargetRef.current === targetPageIndex) return;
    previousTargetRef.current = targetPageIndex;
    currentPageIndexRef.current = targetPageIndex;
    setCurrentPageIndex(targetPageIndex);
    const list = listRef.current;
    if (list) {
      try {
        list.scrollToIndex({ index: targetPageIndex, animated: false });
      } catch {
        list.scrollToOffset({ offset: targetPageIndex * windowWidth, animated: false });
      }
    }
  }, [targetPageIndex, windowWidth]);

  /* ------------------------------ Viewability ----------------------------- */
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 55,
    minimumViewTime: 60,
  }).current;

  const handleViewableItemsChanged = useRef(
    (info: { viewableItems: ListViewToken[] }) => {
      let bestIndex: number | null = null;
      for (const token of info.viewableItems) {
        if (!token.isViewable || token.index == null) continue;
        if (token.index < 0 || token.index >= MUSHAF_PAGE_COUNT) continue;
        if (bestIndex == null || token.index < bestIndex) bestIndex = token.index;
      }
      if (bestIndex == null || bestIndex === currentPageIndexRef.current) return;
      currentPageIndexRef.current = bestIndex;
      setCurrentPageIndex(bestIndex);
    },
  ).current;

  /* ------------------------------ FlatList -------------------------------- */
  const handleScrollToIndexFailed = useCallback(
    (info: { index: number }) => {
      const target = clamp(info.index, 0, MUSHAF_PAGE_COUNT - 1);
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
  const handleBookmarkPress = useCallback(() => {
    if (!currentPage) return;
    if (isCurrentPageBookmarked) {
      clearBookmark();
      return;
    }
    setBookmark({
      surahNumber: currentPage.firstSurah.number,
      ayahNumber: currentPage.firstAyah,
      pageIndex: currentPage.pageIndex,
      pageNumber: currentPage.pageNumber,
    });
  }, [clearBookmark, currentPage, isCurrentPageBookmarked, setBookmark]);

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
        fontSize={fontSize}
        isBookmarked={item.pageIndex === bookmarkedPageIndex}
      />
    ),
    [
      bismillahText,
      bookmarkedPageIndex,
      fontSize,
      geometry,
      numeralStyle,
      pageHeight,
      palette,
      windowWidth,
    ],
  );

  const displayMeta = currentPage ?? fallbackMeta;
  const pageSurahNames = currentPage?.surahNames;
  let headerTitle = 'المصحف الشريف';
  if (pageSurahNames && pageSurahNames.length === 1) {
    headerTitle = `سورة ${pageSurahNames[0]}`;
  } else if (pageSurahNames && pageSurahNames.length > 1) {
    headerTitle = pageSurahNames.map((name) => `سورة ${name}`).join(' • ');
  }

  if (!data || pages.length === 0 || !currentPage) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <View style={[styles.missing, { paddingTop: insets.top + spacing['2xl'] }]}>
          <PressableScale
            onPress={onBack}
            scaleTo={0.86}
            haptic="light"
            style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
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

  const zoomed = fontSize / QURAN_FONT_SIZE.default > 1.001;

  return (
    <View style={[styles.root, { backgroundColor: palette.pageBg }]}>
      <View style={[styles.pagesArea, { marginTop: headerHeight }]}>
        <FlatList
          key={`${Math.round(windowWidth)}x${Math.round(pageHeight)}`}
          ref={listRef}
          data={pages}
          horizontal
          inverted
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={keyExtractor}
          renderItem={renderPage}
          getItemLayout={getItemLayout}
          initialScrollIndex={clamp(currentPageIndex, 0, pages.length - 1)}
          onScrollToIndexFailed={handleScrollToIndexFailed}
          onViewableItemsChanged={handleViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          scrollEnabled={pages.length > 1}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={5}
          removeClippedSubviews={false}
        />
      </View>

      <View
        style={[
          styles.header,
          {
            height: headerHeight,
            paddingTop: insets.top,
            backgroundColor: colors.background,
            borderBottomColor: palette.outerFrame,
          },
        ]}
      >
        <View
          style={[
            styles.headerBar,
            {
              paddingLeft: Math.max(insets.left, spacing.md),
              paddingRight: Math.max(insets.right, spacing.md),
            },
          ]}
        >
          <PressableScale
            onPress={onBack}
            scaleTo={0.86}
            haptic="light"
            style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="العودة إلى قائمة السور"
          >
            {/* RTL: "back" points to the right. */}
            <Ionicons name="arrow-forward" size={21} color={colors.text} />
          </PressableScale>

          <View style={styles.headerTitleWrap}>
            <ThemedText numberOfLines={1} style={styles.headerTitle}>
              {headerTitle}
            </ThemedText>
            <ThemedText color="textMuted" numberOfLines={1} style={styles.headerSubtitle}>
              الجزء {formatNumber(displayMeta.juz, numeralStyle)} • الحزب{' '}
              {formatNumber(displayMeta.hizb, numeralStyle)}
            </ThemedText>
          </View>

          <PressableScale
            onPress={handleBookmarkPress}
            scaleTo={0.86}
            haptic="selection"
            style={[
              styles.bookmarkButton,
              {
                backgroundColor: isCurrentPageBookmarked ? colors.goldSoft : colors.surfaceAlt,
                borderColor: isCurrentPageBookmarked ? colors.gold : 'transparent',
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
              size={19}
              color={isCurrentPageBookmarked ? colors.gold : colors.textSecondary}
            />
          </PressableScale>

          <View style={styles.fontControls}>
            <PressableScale
              onPress={decreaseFontSize}
              disabled={!canDecreaseFont}
              scaleTo={0.85}
              haptic="selection"
              style={[
                styles.fontButton,
                { backgroundColor: colors.surfaceAlt, opacity: canDecreaseFont ? 1 : 0.35 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="تصغير حجم خط المصحف"
              accessibilityState={{ disabled: !canDecreaseFont }}
            >
              <Text style={[styles.fontLetter, { color: colors.text }]}>أ</Text>
              <Ionicons name="remove" size={11} color={colors.textSecondary} />
            </PressableScale>

            <PressableScale
              onPress={increaseFontSize}
              disabled={!canIncreaseFont}
              scaleTo={0.85}
              haptic="selection"
              style={[
                styles.fontButton,
                {
                  backgroundColor: zoomed ? colors.accentSoft : colors.surfaceAlt,
                  opacity: canIncreaseFont ? 1 : 0.35,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="تكبير حجم خط المصحف"
              accessibilityState={{ disabled: !canIncreaseFont }}
            >
              <Text style={[styles.fontLetterLarge, { color: colors.accent }]}>أ</Text>
              <Ionicons name="add" size={11} color={colors.accent} />
            </PressableScale>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pagesArea: {
    flex: 1,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    borderBottomWidth: 1.5,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  headerBar: {
    height: HEADER_BAR_HEIGHT,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 0,
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 25,
  },
  headerSubtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    marginTop: -1,
  },
  bookmarkButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  fontControls: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  fontButton: {
    width: 42,
    height: 38,
    borderRadius: 13,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  fontLetter: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 24,
  },
  fontLetterLarge: {
    fontFamily: fontFamily.bold,
    fontSize: 17.5,
    lineHeight: 24,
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
