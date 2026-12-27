import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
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
import { MUSHAF_IMAGE_STORAGE_MIB, MUSHAF_IMAGE_TOTAL_BYTES, MushafImageDownload, pageImageFile, type ImageDownloadProgress } from '../services/mushafImageService';

export interface ReadingScreenProps {
  surahNumber: number;
  startAyah: number;
  startPageIndex?: number;
  onBack: () => void;
  onOpenPlayer: () => void;
}

function PageImage({ page, width, height, top, bottom, onPress, onFailure }: {
  page: number; width: number; height: number; top: number; bottom: number;
  onPress: () => void; onFailure: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} scaleTo={1} style={{ width, height, paddingTop: top, paddingBottom: bottom }} accessibilityRole="button" accessibilityLabel={`صفحة المصحف ${page}. اضغط لإظهار أدوات القراءة`}>
      <View style={styles.imageViewport}>
        {!loaded ? <ActivityIndicator style={styles.imageLoading} color={colors.accent} /> : null}
        <Image source={{ uri: pageImageFile(page).uri }} resizeMode="contain" style={styles.pageImage}
          onLoad={() => setLoaded(true)} onError={onFailure} accessibilityLabel={`صورة صفحة المصحف ${page}`} />
      </View>
    </PressableScale>
  );
}

export function ReadingScreen({ surahNumber, startAyah, startPageIndex, onBack, onOpenPlayer }: ReadingScreenProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { data } = useQuran();
  const { numeralStyle, bookmark, setBookmark, clearBookmark, setLastRead } = useSettings();
  const audio = useAudioState();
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
  const [tafsirVisible, setTafsirVisible] = useState(false);
  const [duaVisible, setDuaVisible] = useState(false);
  const [downloadState, setDownloadState] = useState<'checking' | 'downloading' | 'ready' | 'error' | 'cancelled'>('checking');
  const [downloadProgress, setDownloadProgress] = useState<ImageDownloadProgress>({ completed: 0, bytes: 0, page: 1, phase: 'checking' });
  const [downloadError, setDownloadError] = useState('');
  const jobRef = useRef<MushafImageDownload | null>(null);
  const runRef = useRef(0);

  const startDownload = useCallback(() => {
    jobRef.current?.cancel();
    const run = ++runRef.current;
    const job = new MushafImageDownload();
    jobRef.current = job;
    setDownloadError('');
    setDownloadState('checking');
    void job.run((progress) => {
      if (run !== runRef.current) return;
      setDownloadProgress(progress);
      setDownloadState(progress.phase);
    }).then(() => {
      if (run === runRef.current) setDownloadState('ready');
    }).catch((error: unknown) => {
      if (run !== runRef.current) return;
      setDownloadError(error instanceof Error ? error.message : 'تعذّر تنزيل صور المصحف. تحقّق من الاتصال والمساحة المتاحة.');
      setDownloadState('error');
    });
  }, []);
  useEffect(() => {
    startDownload();
    return () => { runRef.current += 1; jobRef.current?.cancel(); };
  }, [startDownload]);
  const cancelDownload = useCallback(() => {
    runRef.current += 1;
    jobRef.current?.cancel();
    setDownloadState('cancelled');
  }, []);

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

  const jump = useCallback((index: number) => {
    const target = Math.max(0, Math.min(MUSHAF_PAGE_COUNT - 1, Math.round(index)));
    commitRef.current(target);
    listRef.current?.scrollToIndex({ index: target, animated: false });
  }, []);
  useEffect(() => {
    const key = `${surahNumber}:${startAyah}:${startPageIndex ?? ''}`;
    if (routeRef.current === key) return;
    routeRef.current = key;
    setOverlayVisible(false);
    jump(resolveMushafPageIndex(surahNumber, startAyah, startPageIndex));
  }, [surahNumber, startAyah, startPageIndex, jump]);
  useEffect(() => {
    if (downloadState === 'ready' && page) commitRef.current(indexRef.current);
  }, [downloadState, pages.length]);

  const bookmarkedIndex = bookmark ? resolveMushafPageIndex(bookmark.surahNumber, bookmark.ayahNumber, bookmark.pageIndex) : -1;
  const isBookmarked = currentIndex === bookmarkedIndex;
  const saveBookmark = useCallback(() => {
    if (!page) return;
    setBookmark({ surahNumber: page.firstSurah.number, ayahNumber: page.firstAyah, pageIndex: currentIndex, pageNumber: currentIndex + 1 });
  }, [page, currentIndex, setBookmark]);
  const openAudio = useCallback(() => {
    if (!page) return;
    if (audio.currentSurahNumber !== page.firstSurah.number || audio.status === 'idle') void audio.playSurah(page.firstSurah.number);
    onOpenPlayer();
  }, [page, audio, onOpenPlayer]);
  const renderPage = useCallback(({ item }: { item: MushafPageContent }) => (
    <PageImage page={item.pageNumber} width={width} height={height}
      top={insets.top + 4} bottom={insets.bottom + 4}
      onPress={() => setOverlayVisible((visible) => !visible)}
      onFailure={() => setDownloadState('error')} />
  ), [width, height, insets.top, insets.bottom]);

  if (!data || pages.length !== MUSHAF_PAGE_COUNT) {
    return <View style={[styles.gate, { backgroundColor: colors.background }]}><ThemedText align="center">تعذّر تحميل بيانات المصحف.</ThemedText><PressableScale onPress={onBack}><ThemedText align="center">العودة</ThemedText></PressableScale></View>;
  }
  if (downloadState !== 'ready') {
    const checking = downloadState === 'checking';
    const active = checking || downloadState === 'downloading';
    return (
      <View style={[styles.gate, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Ionicons name="book-outline" size={46} color={colors.accent} />
        <ThemedText preset="title" align="center">صفحات المصحف</ThemedText>
        <ThemedText align="center" color="textSecondary">
          {checking ? 'جارٍ فحص الصفحات المحفوظة…' : active ? 'جارٍ تنزيل صفحات المصحف للاستخدام دون اتصال…' : downloadError || 'توقّف التنزيل. يمكنك المتابعة لاحقًا.'}
        </ThemedText>
        <ThemedText align="center">
          {checking ? `فحص الصفحة ${formatNumber(downloadProgress.page, numeralStyle)} من ${formatNumber(MUSHAF_PAGE_COUNT, numeralStyle)}` : `${formatNumber(downloadProgress.completed, numeralStyle)} من ${formatNumber(MUSHAF_PAGE_COUNT, numeralStyle)} صفحة`}
        </ThemedText>
        <ThemedText color="textMuted" align="center">المساحة المطلوبة نحو {MUSHAF_IMAGE_STORAGE_MIB} ميغابايت، مع مساحة مؤقتة إضافية للتنزيل</ThemedText>
        <ThemedText color="textMuted" align="center">المحفوظ: {(downloadProgress.bytes / 1024 / 1024).toFixed(1)} من {MUSHAF_IMAGE_STORAGE_MIB} ميغابايت</ThemedText>
        <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}><View style={[styles.progressFill, { backgroundColor: colors.accent, width: `${Math.min(100, checking ? downloadProgress.page / MUSHAF_PAGE_COUNT * 100 : downloadProgress.bytes / MUSHAF_IMAGE_TOTAL_BYTES * 100)}%` }]} /></View>
        {active ? <ActivityIndicator color={colors.accent} /> : null}
        <View style={styles.gateActions}>
          {active ? <PressableScale onPress={cancelDownload} style={[styles.action, { backgroundColor: colors.surfaceAlt }]}><ThemedText>إلغاء</ThemedText></PressableScale> : <PressableScale onPress={startDownload} style={[styles.action, { backgroundColor: colors.accent }]}><ThemedText style={{ color: colors.onAccent }}>إعادة المحاولة / متابعة</ThemedText></PressableScale>}
          <PressableScale onPress={onBack} style={[styles.action, { backgroundColor: colors.surfaceAlt }]}><ThemedText>العودة</ThemedText></PressableScale>
        </View>
        <ThemedText color="textMuted" align="center" style={styles.sourceNote}>مصدر الصور: Quran-Images، صفحة لكل رقم من ١ إلى ٦٠٤</ThemedText>
      </View>
    );
  }
  const bottom = insets.bottom + (audio.currentSurahNumber != null && audio.status !== 'idle' ? (width > height ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) + layout.miniPlayerOffset + 8 : 10);
  return (
    <View style={[styles.root, { backgroundColor: isDark ? '#151d1c' : '#e9e5dd' }]}>
      <FlatList key={`images:${Math.round(width)}x${Math.round(height)}`}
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
        showsHorizontalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3} removeClippedSubviews />
      {overlayVisible && page ? <>
        <View style={[styles.topBar, { top: insets.top + 6, backgroundColor: colors.surface }]}>
          <PressableScale onPress={onBack} accessibilityLabel="العودة" style={styles.icon}><Ionicons name="arrow-forward" size={22} color={colors.text} /></PressableScale>
          <ThemedText numberOfLines={1} style={styles.title}>سورة {page.firstSurah.name} • الجزء {formatNumber(page.juz, numeralStyle)}</ThemedText>
          <PressableScale onPress={() => isBookmarked ? clearBookmark() : saveBookmark()} accessibilityLabel={isBookmarked ? 'إزالة علامة التوقف' : 'حفظ علامة التوقف'} style={styles.icon}><Ionicons name={isBookmarked ? 'bookmark' : 'bookmark-outline'} size={21} color={colors.text} /></PressableScale>
          <PressableScale onPress={openAudio} accessibilityLabel="التلاوة" style={styles.icon}><Ionicons name="headset-outline" size={21} color={colors.text} /></PressableScale>
          <PressableScale onPress={() => { setOverlayVisible(false); setMenuVisible(true); }} accessibilityLabel="قائمة المصحف" style={styles.icon}><Ionicons name="menu" size={22} color={colors.text} /></PressableScale>
        </View>
        <View style={[styles.quickBar, { bottom, backgroundColor: colors.surface }]}>
          <PressableScale onPress={() => jump(currentIndex - 1)} disabled={currentIndex === 0} accessibilityLabel="الصفحة السابقة" style={styles.icon}><Ionicons name="chevron-forward" size={23} color={colors.text} /></PressableScale>
          <ThemedText>الصفحة {formatNumber(currentIndex + 1, numeralStyle)} من {formatNumber(MUSHAF_PAGE_COUNT, numeralStyle)}</ThemedText>
          <PressableScale onPress={() => jump(currentIndex + 1)} disabled={currentIndex === MUSHAF_PAGE_COUNT - 1} accessibilityLabel="الصفحة التالية" style={styles.icon}><Ionicons name="chevron-back" size={23} color={colors.text} /></PressableScale>
        </View>
      </> : null}
      <ReaderMenuSheet visible={menuVisible} onClose={() => setMenuVisible(false)} page={page} pageCount={MUSHAF_PAGE_COUNT}
        dynamicMode={false} resolveVersePageIndex={getPageIndexForVerse} resolveMushafPageToActivePage={(number) => number - 1}
        isBookmarked={isBookmarked} onSaveBookmark={saveBookmark}
        onGoToBookmark={() => { if (bookmarkedIndex >= 0) jump(bookmarkedIndex); }}
        onJumpToPage={jump} onOpenTafsir={() => setTafsirVisible(true)}
        onOpenDua={() => setDuaVisible(true)} onOpenPlayer={onOpenPlayer} />
      <TafsirModal visible={tafsirVisible} onClose={() => setTafsirVisible(false)} page={page} />
      <DuaKhatmModal visible={duaVisible} onClose={() => setDuaVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  imageViewport: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  pageImage: { width: '100%', height: '100%' },
  imageLoading: { position: 'absolute', alignSelf: 'center' },
  gate: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 30 },
  progressTrack: { width: '100%', height: 9, borderRadius: 5, overflow: 'hidden' },
  progressFill: { height: '100%' },
  gateActions: { flexDirection: 'row', gap: 12 },
  action: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 14 },
  sourceNote: { marginTop: 20, fontSize: 11 },
  topBar: { position: 'absolute', left: 8, right: 8, height: 52, borderRadius: 16, flexDirection: 'row-reverse', alignItems: 'center', paddingHorizontal: 4, elevation: 8 },
  quickBar: { position: 'absolute', alignSelf: 'center', borderRadius: 16, height: 48, flexDirection: 'row-reverse', alignItems: 'center', gap: 16, paddingHorizontal: 7, elevation: 8 },
  title: { flex: 1, textAlign: 'right', fontSize: 13 },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
