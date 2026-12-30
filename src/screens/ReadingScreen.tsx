import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../components/PressableScale';
import { ReaderMenuSheet } from '../components/ReaderMenuSheet';
import { TafsirModal } from '../components/TafsirModal';
import { DuaKhatmModal } from '../components/DuaKhatmModal';
import { ThemedText } from '../components/ThemedText';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import { useAudioState } from '../context/AudioContext';
import { layout, useTheme } from '../theme';
import { formatNumber } from '../utils/format';
import { MUSHAF_PAGE_COUNT, buildMushafPage, getPageIndexForVerse, resolveMushafPageIndex, type MushafPageContent } from '../utils/mushaf';
import { MushafPageItem } from '../components/MushafPage';
import { LandscapeReadingList } from '../components/LandscapeReadingList';
import { getMushafRows } from '../utils/mushafLines';
import { landscapeVerseRow } from '../utils/landscapeNavigation';
import { ReadingBookmark } from '../components/ReadingBookmark';
import { bookmarkPageIndex, type BookmarkLocation } from '../utils/readingBookmarks';
import { removeDownloadedMushafImages } from '../services/readerMigration';
import { useReaderDisplay } from '../context/ReaderDisplayContext';
import { useReaderBrightness } from '../hooks/useReaderBrightness';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { Platform } from 'react-native';

export interface ReadingScreenProps {
  surahNumber: number;
  startAyah: number;
  startPageIndex?: number;
  onBack: () => void;
  onOpenPlayer: () => void;
}

export function ReadingScreen({ surahNumber, startAyah, startPageIndex, onBack, onOpenPlayer }: ReadingScreenProps) {
  const { preferences } = useReaderDisplay();
  useReaderBrightness();
  const readingRows = useRef(new Map<number, number>());
  const window = useWindowDimensions();
  const [viewport, setViewport] = useState({ width: window.width, height: window.height });
  const { width, height } = viewport;
  const landscape = width > height;
  const landscapeRef = useRef(landscape); landscapeRef.current = landscape;
  const [landscapeSession, setLandscapeSession] = useState(0);
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { data } = useQuran();
  const { numeralStyle, bookmarks, setLastRead } = useSettings();
  const audio = useAudioState();
  const miniPlayerReserve = audio.currentSurahNumber != null && audio.status !== 'idle'
    ? (width > height ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) + layout.miniPlayerOffset + 8
    : 0;
  const pages = useMemo(() => {
    if (!data) return [];
    const result: MushafPageContent[] = [];
    for (let index = 0; index < MUSHAF_PAGE_COUNT; index += 1) {
      const page = buildMushafPage(data, index);
      if (page) result.push(page);
    }
    return result;
  }, [data]);
  const routeIndex = resolveMushafPageIndex(surahNumber, startAyah, startPageIndex);
  const [currentIndex, setCurrentIndex] = useState(routeIndex);
  const indexRef = useRef(routeIndex);
  const listRef = useRef<FlatList<MushafPageContent>>(null);
  const swipingRef = useRef(false);
  const candidateRef = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const routeRef = useRef(`${surahNumber}:${startAyah}:${startPageIndex ?? ''}`);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [bookmarksVisible, setBookmarksVisible] = useState(false);
  const openBookmarks = useCallback(() => { setOverlayVisible(false); setBookmarksVisible(true); }, []);
  const [tafsirVisible, setTafsirVisible] = useState(false);
  const [duaVisible, setDuaVisible] = useState(false);
  // Migration is local and never gates opening the bundled Quran text.
  useEffect(() => { removeDownloadedMushafImages(); }, []);

  const page = pages[currentIndex] ?? null;
  const commitPage = useCallback((index: number) => {
    if (index < 0 || index >= pages.length) return;
    if (indexRef.current !== index) {
      indexRef.current = index;
      setCurrentIndex(index);
    }
    const current = pages[index];
    setLastRead({ surahNumber: current.firstSurah.number, ayahNumber: current.firstAyah });
  }, [pages, setLastRead]);
  const commitRef = useRef(commitPage);
  commitRef.current = commitPage;
  const viewability = useRef({ itemVisiblePercentThreshold: 55, minimumViewTime: 60 }).current;
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index: number | undefined; isViewable: boolean }[] }) => {
    if (landscapeRef.current) return;
    const visible = viewableItems.find((item) => item.isViewable && item.index != null)?.index;
    if (visible == null) return;
    if (swipingRef.current) candidateRef.current = visible;
    else commitRef.current(visible);
  }).current;
  const settle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    swipingRef.current = false;
    if (candidateRef.current != null) commitRef.current(candidateRef.current);
    candidateRef.current = null;
  }, []);
  useEffect(() => () => { if (settleTimer.current) clearTimeout(settleTimer.current); }, []);
  useEffect(() => {
    if (!landscape) return;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    swipingRef.current = false;
    candidateRef.current = null;
  }, [landscape]);

  const jump = useCallback((index: number) => {
    const target = Math.max(0, Math.min(MUSHAF_PAGE_COUNT - 1, Math.round(index)));
    commitRef.current(target);
    if (landscapeRef.current) {
      readingRows.current.set(target, 0);
      setLandscapeSession((value) => value + 1);
    } else listRef.current?.scrollToIndex({ index: target, animated: false });
  }, []);
  const jumpToVerse = useCallback((surah: number, ayah: number) => {
    const index = getPageIndexForVerse(surah, ayah);
    jump(index);
    if (landscapeRef.current && data) readingRows.current.set(index, landscapeVerseRow(getMushafRows(data, index), surah, ayah));
  }, [data, jump]);
  const landscapePageVisible = useCallback((index: number) => commitRef.current(index), []);
  useEffect(() => {
    const key = `${surahNumber}:${startAyah}:${startPageIndex ?? ''}`;
    if (routeRef.current === key) return;
    routeRef.current = key;
    setOverlayVisible(false);
    jump(resolveMushafPageIndex(surahNumber, startAyah, startPageIndex));
    if (landscapeRef.current && data) readingRows.current.set(getPageIndexForVerse(surahNumber, startAyah),
      landscapeVerseRow(getMushafRows(data, getPageIndexForVerse(surahNumber, startAyah)), surahNumber, startAyah));
  }, [surahNumber, startAyah, startPageIndex, jump, data]);
  useEffect(() => {
    if (pages.length) commitRef.current(indexRef.current);
  }, [pages.length]);

  const bookmarkedPages = useMemo(() => new Set(bookmarks.map(bookmarkPageIndex)), [bookmarks]);
  const isBookmarked = bookmarkedPages.has(currentIndex);
  // No exact ayah selection exists in this page reader. Persist an honest
  // page anchor instead of presenting the page's first verse as a selection.
  const currentBookmarkLocation = useMemo<BookmarkLocation>(() => ({
    kind: 'page', surahNumber: page?.firstSurah.number ?? surahNumber, pageNumber: currentIndex + 1,
  }), [page, surahNumber, currentIndex]);
  const openAudio = useCallback(() => {
    if (!page) return;
    if (audio.currentSurahNumber !== page.firstSurah.number || audio.status === 'idle') void audio.playSurah(page.firstSurah.number);
    onOpenPlayer();
  }, [page, audio, onOpenPlayer]);
  const renderPage = useCallback(({ item }: { item: MushafPageContent }) => (
    <MushafPageItem page={item} pageWidth={width} pageHeight={height}
      insets={{ ...insets, bottom: insets.bottom + miniPlayerReserve }}
      numeralStyle={numeralStyle} readingRows={readingRows} onTurnPage={() => jump(item.pageIndex + 1)} canTurnPage={item.pageIndex < 603}
      isBookmarked={bookmarkedPages.has(item.pageIndex)} onOpenBookmarks={openBookmarks}
      onToggleOverlay={() => setOverlayVisible((visible) => !visible)} />
  ), [width, height, insets, miniPlayerReserve, numeralStyle, bookmarkedPages, openBookmarks, jump]);

  if (!data || pages.length !== MUSHAF_PAGE_COUNT) {
    return <View style={[styles.gate, { backgroundColor: colors.background }]}><ThemedText align="center">تعذّر تحميل بيانات المصحف.</ThemedText><PressableScale onPress={onBack}><ThemedText align="center">العودة</ThemedText></PressableScale></View>;
  }
  const bottom = insets.bottom + (audio.currentSurahNumber != null && audio.status !== 'idle' ? (width > height ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) + layout.miniPlayerOffset + 8 : 10);
  return (
    <View onLayout={({ nativeEvent: { layout: box } }) => {
      if (box.width > 0 && box.height > 0) setViewport((old) =>
        Math.abs(old.width - box.width) < 0.5 && Math.abs(old.height - box.height) < 0.5 ? old : { width: box.width, height: box.height });
    }} style={[styles.root, { backgroundColor: isDark ? '#0B1C1B' : '#FBF7EC' }]}>
      <StatusBar hidden={!preferences.showStatusBar} style={isDark ? 'light' : 'dark'} />
      {Platform.OS === 'android' ? <NavigationBar hidden={!preferences.showBottomControls} /> : null}
      {landscape ? <View style={{ flex: 1, paddingTop: insets.top + 3,
        paddingBottom: insets.bottom + miniPlayerReserve + 3,
        paddingLeft: insets.left + 5, paddingRight: insets.right + 5 }}>
        <LandscapeReadingList key={`landscape:${Math.round(width - insets.left - insets.right - 10)}:${landscapeSession}`}
          pages={pages} width={width - insets.left - insets.right - 10}
          initialPageIndex={indexRef.current}
          initialRowIndex={readingRows.current.get(indexRef.current) ?? (data && indexRef.current === routeIndex
            ? landscapeVerseRow(getMushafRows(data, routeIndex), surahNumber, startAyah) : 0)}
          readingRows={readingRows} numeralStyle={numeralStyle}
          onPageVisible={landscapePageVisible} onToggleOverlay={() => setOverlayVisible((visible) => !visible)} />
      </View> : <>
      <FlatList key={`text:${Math.round(width)}x${Math.round(height)}`}
        ref={listRef} data={pages} horizontal inverted pagingEnabled
        renderItem={renderPage} keyExtractor={(item) => String(item.pageIndex)}
        getItemLayout={(_, index) => ({ index, length: width, offset: index * width })}
        initialScrollIndex={indexRef.current}
        onScrollToIndexFailed={({ index }) => listRef.current?.scrollToOffset({ offset: index * width, animated: false })}
        onViewableItemsChanged={onViewable} viewabilityConfig={viewability}
        onScrollBeginDrag={() => { swipingRef.current = true; candidateRef.current = null; if (settleTimer.current) clearTimeout(settleTimer.current); }}
        onMomentumScrollBegin={() => { if (settleTimer.current) clearTimeout(settleTimer.current); }}
        onScrollEndDrag={() => { settleTimer.current = setTimeout(settle, 180); }}
        onMomentumScrollEnd={settle}
        showsHorizontalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3} removeClippedSubviews={false} />
      </>}
      {overlayVisible && page ? <>
        <View style={[styles.topBar, { top: insets.top + 6, backgroundColor: colors.surface }]}>
          <PressableScale onPress={onBack} accessibilityLabel="العودة" style={styles.icon}><Ionicons name="arrow-forward" size={22} color={colors.text} /></PressableScale>
          <ThemedText numberOfLines={1} style={styles.title}>سورة {page.firstSurah.name} • الجزء {formatNumber(page.juz, numeralStyle)}</ThemedText>
          <PressableScale onPress={openBookmarks} accessibilityLabel="إدارة علامات القراءة" style={styles.icon}><Ionicons name={isBookmarked ? 'bookmark' : 'bookmark-outline'} size={21} color={colors.text} /></PressableScale>
          <PressableScale onPress={openAudio} accessibilityLabel="التلاوة" style={styles.icon}><Ionicons name="headset-outline" size={21} color={colors.text} /></PressableScale>
          <PressableScale onPress={() => { setOverlayVisible(false); setMenuVisible(true); }} accessibilityLabel="قائمة المصحف" style={styles.icon}><Ionicons name="menu" size={22} color={colors.text} /></PressableScale>
        </View>
        {preferences.showBottomControls ? <View style={[styles.quickBar, { bottom, backgroundColor: colors.surface }]}>
          <PressableScale onPress={() => jump(currentIndex - 1)} disabled={currentIndex === 0} accessibilityLabel="الصفحة السابقة" style={styles.icon}><Ionicons name="chevron-forward" size={23} color={colors.text} /></PressableScale>
          <ThemedText>الصفحة {formatNumber(currentIndex + 1, numeralStyle)} من {formatNumber(MUSHAF_PAGE_COUNT, numeralStyle)}</ThemedText>
          <PressableScale onPress={() => jump(currentIndex + 1)} disabled={currentIndex === MUSHAF_PAGE_COUNT - 1} accessibilityLabel="الصفحة التالية" style={styles.icon}><Ionicons name="chevron-back" size={23} color={colors.text} /></PressableScale>
        </View> : null}
      </> : null}
      <ReaderMenuSheet visible={menuVisible} onClose={() => setMenuVisible(false)} page={page} pageCount={MUSHAF_PAGE_COUNT}
        dynamicMode={false} resolveVersePageIndex={getPageIndexForVerse} resolveMushafPageToActivePage={(number) => number - 1}
        isBookmarked={isBookmarked} onSaveBookmark={openBookmarks}
        onGoToBookmark={openBookmarks}
        onJumpToVerse={landscape ? jumpToVerse : undefined}
        onJumpToPage={jump} onOpenTafsir={() => setTafsirVisible(true)}
        onOpenDua={() => setDuaVisible(true)} onOpenPlayer={onOpenPlayer} />
      <ReadingBookmark visible={bookmarksVisible} currentLocation={currentBookmarkLocation}
        onClose={() => setBookmarksVisible(false)} onJump={(item) => {
          if (landscape && item.kind === 'verse') jumpToVerse(item.surahNumber, item.ayahNumber);
          else jump(bookmarkPageIndex(item));
        }} />
      <TafsirModal visible={tafsirVisible} onClose={() => setTafsirVisible(false)} page={page} />
      <DuaKhatmModal visible={duaVisible} onClose={() => setDuaVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  gate: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 30 },
  topBar: { position: 'absolute', left: 8, right: 8, height: 52, borderRadius: 16, flexDirection: 'row-reverse', alignItems: 'center', paddingHorizontal: 4, elevation: 8 },
  quickBar: { position: 'absolute', alignSelf: 'center', borderRadius: 16, height: 48, flexDirection: 'row-reverse', alignItems: 'center', gap: 16, paddingHorizontal: 7, elevation: 8 },
  title: { flex: 1, textAlign: 'right', fontSize: 13 },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
