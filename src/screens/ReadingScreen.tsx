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
import { OrnamentDivider, SurahBadge } from '../components/Ornament';
import { PressableScale } from '../components/PressableScale';
import { ThemedText } from '../components/ThemedText';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  QURAN_LINE_HEIGHT_RATIO,
  fontFamily,
  layout,
  radius,
  spacing,
  useTheme,
} from '../theme';
import {
  paginateMushaf,
  resolvePageIndex,
  type MushafPage,
  type MushafToken,
} from '../utils/quranPagination';
import { clamp, formatVerseCount, toArabicDigits } from '../utils/format';

export interface ReadingScreenProps {
  surahNumber: number;
  /** Verse to bring into view when the surah opens (1 = beginning). */
  startAyah: number;
  /** Preferred page to open (bookmark); ignored if it no longer holds the verse. */
  startPageIndex?: number;
  /** Returns to the surah index. */
  onBack: () => void;
}

const HEADER_BAR_HEIGHT = 56;
const PAGE_TOP_PAD = 6;
const PAGE_META_HEIGHT = 26;
const MAX_TEXT_WIDTH = 760;
const SAVE_DEBOUNCE_MS = 320;

interface PendingPosition {
  surahNumber: number;
  ayahNumber: number;
}

interface AnchorState {
  surahNumber: number;
  ayahNumber: number;
  /** Page holding the anchor; handy for verses continued across a page break. */
  pageIndex?: number;
}

/**
 * Paged Mushaf reader.
 *
 *  - horizontal, RTL-paged Mushaf (next page to the left) with one measured
 *    page per viewport; each page fits whole verses or word-boundary verse
 *    continuations without ever clipping text
 *  - every page is framed with its surah name and page number
 *  - the first page carries the surah opener and the ornate basmala (except
 *    Al-Fatiha and At-Tawbah)
 *  - a bookmark button saves the exact page + verse; a gold bookmark ribbon
 *    marks the bookmarked page while it is visible
 *  - remembers the page currently being read (debounced) so home can resume
 *  - re-flows on rotation / font-size changes while staying on the same verse
 */
export function ReadingScreen({
  surahNumber,
  startAyah,
  startPageIndex,
  onBack,
}: ReadingScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors } = useTheme();
  const { data, bismillahText } = useQuran();
  const {
    fontSize,
    canIncreaseFont,
    canDecreaseFont,
    increaseFontSize,
    decreaseFontSize,
    setLastRead,
    bookmark,
    setBookmark,
    clearBookmark,
  } = useSettings();

  const surah = data?.surahs[surahNumber - 1];
  const verseCount = surah?.verseCount ?? 0;
  const initialAyah = surah ? clamp(Math.round(startAyah) || 1, 1, surah.verseCount) : 1;

  /* ----------------------------- Page geometry ---------------------------- */
  const headerHeight = insets.top + HEADER_BAR_HEIGHT;
  const pageHeight = Math.max(1, windowHeight - headerHeight);
  const densePage = pageHeight < 430;
  const isLandscape = windowWidth > windowHeight;
  const playerReserve = isLandscape
    ? layout.miniPlayerCompactHeight + layout.miniPlayerOffset
    : layout.miniPlayerHeight + layout.miniPlayerOffset;
  const bottomReserve = insets.bottom + playerReserve + spacing.md;
  const leftPad = Math.max(insets.left, spacing.md + 4);
  const rightPad = Math.max(insets.right, spacing.md + 4);
  const usableWidth = Math.max(
    120,
    Math.min(windowWidth - leftPad - rightPad, MAX_TEXT_WIDTH),
  );
  const usableHeight = Math.max(
    60,
    pageHeight - PAGE_TOP_PAD - bottomReserve - PAGE_META_HEIGHT,
  );

  /* --------------------------- First-page metrics ------------------------- */
  const showsSeparateBismillah = surah != null && surah.number !== 1 && surah.number !== 9;
  const openRowHeight = densePage ? 32 : 46;
  const openRowMargin = densePage ? 2 : 4;
  const bismillahSize = densePage
    ? Math.min(20, Math.max(16, Math.round(fontSize * 0.62)))
    : clamp(Math.round(fontSize * 0.85), 21, 28);
  const bismillahLineHeight = Math.round(bismillahSize * (densePage ? 1.5 : 1.65));
  const ornamentRowHeight = densePage ? 14 : 22;
  const bismillahBlockHeight = showsSeparateBismillah
    ? bismillahLineHeight
    : ornamentRowHeight;
  const firstPageInsetHeight = openRowHeight + openRowMargin + bismillahBlockHeight;

  /* ------------------------------ Pagination ------------------------------ */
  const pages = useMemo<MushafPage[]>(() => {
    if (!surah) return [];
    return paginateMushaf({
      surahNumber: surah.number,
      ayahs: surah.ayahs,
      fontSize,
      width: usableWidth,
      height: usableHeight,
      firstPageInsetHeight,
    });
  }, [surah, fontSize, usableWidth, usableHeight, firstPageInsetHeight]);

  /* ------------------------------- Anchor -------------------------------- */
  const [anchor, setAnchor] = useState<AnchorState>({
    surahNumber,
    ayahNumber: initialAyah,
    pageIndex: startPageIndex,
  });

  // Reset the anchor when the reader is pointed at another surah (audio follow).
  const anchorIsStale = anchor.surahNumber !== surahNumber;
  const anchorAyah = anchorIsStale ? initialAyah : anchor.ayahNumber;
  const anchorPageHint = anchorIsStale ? startPageIndex : anchor.pageIndex;
  if (anchorIsStale) {
    setAnchor({ surahNumber, ayahNumber: initialAyah, pageIndex: startPageIndex });
  }

  const currentPageIndex = useMemo(
    () => resolvePageIndex(pages, anchorAyah, anchorPageHint),
    [anchorAyah, anchorPageHint, pages],
  );
  const currentPage = pages[currentPageIndex];

  // The bookmarked page is resolved through its saved page index so a verse
  // split across a page break still points at the exact page that was saved.
  const bookmarkedPageIndex = useMemo(() => {
    if (!bookmark || bookmark.surahNumber !== surahNumber || pages.length === 0) return -1;
    return resolvePageIndex(pages, bookmark.ayahNumber, bookmark.pageIndex);
  }, [bookmark, pages, surahNumber]);
  const isCurrentPageBookmarked =
    bookmarkedPageIndex >= 0 && currentPageIndex === bookmarkedPageIndex;

  /* ------------------------------ Refs ----------------------------------- */
  const listRef = useRef<FlatList<MushafPage>>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const surahNumberRef = useRef(surahNumber);
  surahNumberRef.current = surahNumber;
  const currentPageIndexRef = useRef(currentPageIndex);
  currentPageIndexRef.current = currentPageIndex;
  const setLastReadRef = useRef(setLastRead);
  setLastReadRef.current = setLastRead;

  const pendingSaveRef = useRef<PendingPosition | null>(null);
  const lastSavedRef = useRef<PendingPosition | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* --------------------------- Last-read tracking ---------------------- */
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
    (ayahNumber: number, immediate = false) => {
      const entry: PendingPosition = {
        surahNumber: surahNumberRef.current,
        ayahNumber,
      };

      if (immediate) {
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        pendingSaveRef.current = null;
        const last = lastSavedRef.current;
        if (
          last &&
          last.surahNumber === entry.surahNumber &&
          last.ayahNumber === entry.ayahNumber
        ) {
          return;
        }
        lastSavedRef.current = { ...entry };
        setLastReadRef.current(entry);
        return;
      }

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

  const lastRecordedSurahRef = useRef<number | null>(null);
  useEffect(() => {
    if (!surah || !currentPage) return;
    const isNewSurah = lastRecordedSurahRef.current !== surah.number;
    lastRecordedSurahRef.current = surah.number;
    if (isNewSurah) flushPending();
    recordPosition(currentPage.firstAyah, isNewSurah);
  }, [currentPage, flushPending, recordPosition, surah]);

  useEffect(
    () => () => {
      flushPending();
    },
    [flushPending],
  );

  /* --------------------------- Viewability ------------------------------- */
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 55,
    minimumViewTime: 60,
  }).current;

  const handleViewableItemsChanged = useRef(
    (info: { viewableItems: ListViewToken[] }) => {
      const currentPages = pagesRef.current;
      if (currentPages.length === 0) return;

      let bestIndex: number | null = null;
      for (const token of info.viewableItems) {
        if (!token.isViewable || token.index == null) continue;
        if (token.index < 0 || token.index >= currentPages.length) continue;
        if (bestIndex == null || token.index < bestIndex) bestIndex = token.index;
      }
      if (bestIndex == null) return;
      if (bestIndex === currentPageIndexRef.current) return;

      const page = currentPages[bestIndex];
      setAnchor({
        surahNumber: surahNumberRef.current,
        ayahNumber: page.firstAyah,
        pageIndex: bestIndex,
      });
    },
  ).current;

  /* ------------------------------ FlatList ------------------------------- */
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
    (_data: ArrayLike<MushafPage> | null | undefined, index: number) => ({
      length: windowWidth,
      offset: windowWidth * index,
      index,
    }),
    [windowWidth],
  );

  const keyExtractor = useCallback((item: MushafPage) => String(item.index), []);

  const handleBookmarkPress = useCallback(() => {
    if (!surah || !currentPage) return;
    if (isCurrentPageBookmarked) {
      clearBookmark();
      return;
    }
    setBookmark({
      surahNumber: surah.number,
      ayahNumber: currentPage.firstAyah,
      pageIndex: currentPage.index,
      pageNumber: currentPage.number,
    });
  }, [clearBookmark, currentPage, isCurrentPageBookmarked, setBookmark, surah]);

  const renderTokens = useCallback(
    (page: MushafPage) => {
      const groups: { ayahNumber: number; tokens: MushafToken[] }[] = [];
      for (const token of page.tokens) {
        const last = groups[groups.length - 1];
        if (last && last.ayahNumber === token.ayahNumber) {
          last.tokens.push(token);
        } else {
          groups.push({ ayahNumber: token.ayahNumber, tokens: [token] });
        }
      }

      return groups.map((group, groupIndex) => (
        <Text key={`${group.ayahNumber}-${groupIndex}`}>
          {groupIndex > 0 ? ' ' : ''}
          {group.tokens.map((token, tokenIndex) => {
            const tokenStyle =
              token.kind === 'marker'
                ? [styles.marker, { color: colors.gold, fontSize: fontSize * 0.8 }]
                : token.ornate
                  ? { color: colors.gold }
                  : undefined;
            return (
              <Text key={`${token.ayahNumber}-${token.kind}-${tokenIndex}`} style={tokenStyle}>
                {tokenIndex > 0 ? ' ' : ''}
                {token.text}
              </Text>
            );
          })}
        </Text>
      ));
    },
    [colors.gold, fontSize],
  );

  const renderPage = useCallback(
    ({ item }: ListRenderItemInfo<MushafPage>) => {
      const isBookmarkedPage = item.index === bookmarkedPageIndex;

      return (
        <View
          style={[
            styles.page,
            {
              width: windowWidth,
              height: pageHeight,
              paddingTop: PAGE_TOP_PAD,
              paddingBottom: bottomReserve,
              paddingLeft: leftPad,
              paddingRight: rightPad,
            },
          ]}
        >
          <View style={styles.pageInner}>
            <View style={styles.pageMetaRow}>
              <View style={styles.pageSurahWrap}>
                {isBookmarkedPage ? (
                  <Ionicons name="bookmark" size={13} color={colors.gold} />
                ) : null}
                <ThemedText
                  color="textMuted"
                  numberOfLines={1}
                  style={styles.pageSurahText}
                >
                  سورة {surah?.name ?? ''}
                </ThemedText>
              </View>
              <ThemedText color="textMuted" style={styles.pageNumberText}>
                الصفحة {toArabicDigits(item.number)}
              </ThemedText>
            </View>

            {item.index === 0 && surah ? (
              <>
                <View
                  style={[
                    styles.pageOpenerRow,
                    { height: openRowHeight, marginBottom: openRowMargin },
                  ]}
                >
                  <SurahBadge number={surah.number} size={densePage ? 24 : 38} />
                  <View style={styles.pageOpenerText}>
                    <ThemedText
                      numberOfLines={1}
                      style={[
                        styles.pageOpenerTitle,
                        densePage
                          ? { fontSize: 15, lineHeight: 26 }
                          : { fontSize: 20, lineHeight: 29 },
                      ]}
                    >
                      سورة {surah.name}
                    </ThemedText>
                    {!densePage ? (
                      <View style={styles.pageOpenerMetaRow}>
                        <ThemedText color="gold" style={styles.pageOpenerMetaGold}>
                          {surah.revelationLabel}
                        </ThemedText>
                        <View
                          style={[
                            styles.pageOpenerDot,
                            { backgroundColor: colors.borderStrong },
                          ]}
                        />
                        <ThemedText color="textMuted" style={styles.pageOpenerMeta}>
                          {formatVerseCount(surah.verseCount)}
                        </ThemedText>
                      </View>
                    ) : null}
                  </View>
                </View>

                {showsSeparateBismillah ? (
                  <View
                    style={[
                      styles.pageBismillahRow,
                      { height: bismillahBlockHeight },
                    ]}
                  >
                    <ThemedText
                      color="gold"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.55}
                      style={[
                        styles.pageBismillahText,
                        {
                          fontSize: bismillahSize,
                          lineHeight: bismillahLineHeight,
                          paddingHorizontal: densePage ? 4 : 12,
                        },
                      ]}
                    >
                      {bismillahText}
                    </ThemedText>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.pageOrnamentRow,
                      { height: ornamentRowHeight },
                    ]}
                  >
                    <OrnamentDivider color={colors.gold} width={densePage ? 140 : 200} />
                  </View>
                )}
              </>
            ) : null}

            <Text
              allowFontScaling={false}
              style={[
                styles.pageText,
                {
                  color: colors.text,
                  fontSize,
                  lineHeight: fontSize * QURAN_LINE_HEIGHT_RATIO,
                },
              ]}
            >
              {renderTokens(item)}
            </Text>
          </View>
        </View>
      );
    },
    [
      bismillahBlockHeight,
      bismillahLineHeight,
      bismillahSize,
      bismillahText,
      bookmarkedPageIndex,
      bottomReserve,
      colors.borderStrong,
      colors.gold,
      colors.text,
      densePage,
      fontSize,
      leftPad,
      openRowHeight,
      openRowMargin,
      ornamentRowHeight,
      pageHeight,
      renderTokens,
      rightPad,
      showsSeparateBismillah,
      surah,
      surahNumber,
      windowWidth,
    ],
  );

  /* ------------------------------ Header --------------------------------- */
  const headerContent = surah ? (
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
          سورة {surah.name}
        </ThemedText>
        <ThemedText color="textMuted" numberOfLines={1} style={styles.headerSubtitle}>
          {surah.revelationLabel} • {formatVerseCount(surah.verseCount)}
        </ThemedText>
      </View>

      <PressableScale
        onPress={handleBookmarkPress}
        disabled={!currentPage}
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
            { backgroundColor: colors.surfaceAlt, opacity: canIncreaseFont ? 1 : 0.35 },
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
  ) : null;

  /* ------------------------------ Rendering ------------------------------ */
  if (!surah) {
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
            السورة غير متاحة
          </ThemedText>
          <ThemedText color="textMuted" align="center" style={styles.missingText}>
            تعذّر العثور على نص هذه السورة في الملف المرفق.
          </ThemedText>
        </View>
      </View>
    );
  }

  const listKey = `${surah.number}:${fontSize}:${pages.length}:${Math.round(usableWidth)}x${Math.round(
    usableHeight,
  )}:${densePage ? 'dense' : 'full'}:${Math.round(firstPageInsetHeight)}`;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.pagesArea, { marginTop: headerHeight }]}>
        <FlatList
          key={listKey}
          ref={listRef}
          data={pages}
          horizontal
          inverted
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={keyExtractor}
          renderItem={renderPage}
          getItemLayout={getItemLayout}
          initialScrollIndex={Math.min(currentPageIndex, Math.max(0, pages.length - 1))}
          onScrollToIndexFailed={handleScrollToIndexFailed}
          onViewableItemsChanged={handleViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          scrollEnabled={pages.length > 1}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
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
            borderBottomColor: colors.border,
          },
        ]}
      >
        {headerContent}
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
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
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
    fontSize: 16.5,
    lineHeight: 26,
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
  page: {
    overflow: 'hidden',
  },
  pageInner: {
    flex: 1,
    width: '100%',
    maxWidth: MAX_TEXT_WIDTH,
    alignSelf: 'center',
  },
  pageMetaRow: {
    height: PAGE_META_HEIGHT,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  pageSurahWrap: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  pageSurahText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 18,
  },
  pageNumberText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 18,
    writingDirection: 'ltr',
    flexShrink: 0,
  },
  pageOpenerRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  pageOpenerText: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  pageOpenerTitle: {
    fontFamily: fontFamily.extrabold,
    textAlign: 'right',
  },
  pageOpenerMetaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    marginTop: -2,
  },
  pageOpenerMetaGold: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 17,
  },
  pageOpenerMeta: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
  },
  pageOpenerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  pageBismillahRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBismillahText: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    width: '100%',
  },
  pageOrnamentRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageText: {
    fontFamily: fontFamily.quran,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  marker: {
    fontFamily: fontFamily.quran,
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
