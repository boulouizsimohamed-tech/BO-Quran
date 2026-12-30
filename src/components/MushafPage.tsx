import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { fontFamily, useTheme } from '../theme';
import { useQuran } from '../context/QuranContext';
import type { NumeralStyle } from '../types';
import { formatNumber } from '../utils/format';
import type { MushafPageContent } from '../utils/mushaf';
import { getMushafRows, MUSHAF_EDITION, type MushafRow } from '../utils/mushafLines';
import { BookmarkRibbon } from './ReadingBookmark';
import { ReaderOrnaments } from './ReaderOrnaments';
import { useReaderDisplay } from '../context/ReaderDisplayContext';
import { landscapeReaderFont } from '../utils/readerDisplay';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming, useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

export interface MushafPalette {
  pageBg: string;
  text: string;
  gold: string;
  bismillah: string;
  outerFrame: string;
  innerFrame: string;
  bannerBg: string;
  bannerBorder: string;
  bannerTitle: string;
  bannerMeta: string;
  bannerStar: string;
  bannerStarSecondary: string;
}

/**
 * Traditional Mushaf page palette: warm parchment with emerald + gold frame in
 * light mode, deep slate/emerald with luminous frame in dark mode.
 */
export function getMushafPalette(isDark: boolean): MushafPalette {
  if (isDark) {
    return {
      pageBg: '#0B1C1B',
      text: '#F3F0E6',
      gold: '#E2BE55',
      bismillah: '#F2D27A',
      outerFrame: '#14B8A6',
      innerFrame: '#D4AF37',
      bannerBg: '#0F3B36',
      bannerBorder: '#D4AF37',
      bannerTitle: '#F8FAFC',
      bannerMeta: '#F5DC9A',
      bannerStar: '#F5DC9A',
      bannerStarSecondary: '#FFFFFF',
    };
  }
  return {
    pageBg: '#FBF7EC',
    text: '#1C1917',
    gold: '#9A742B',
    bismillah: '#6F4A12',
    outerFrame: '#0F766E',
    innerFrame: '#B08A3E',
    bannerBg: '#0F766E',
    bannerBorder: '#C9A244',
    bannerTitle: '#FFFFFF',
    bannerMeta: '#F5E6B8',
    bannerStar: '#F5DC9A',
    bannerStarSecondary: '#FFFFFF',
  };
}

interface PageProps {
  page: MushafPageContent;
  pageWidth: number;
  pageHeight: number;
  insets: EdgeInsets;
  numeralStyle: NumeralStyle;
  isBookmarked: boolean;
  onToggleOverlay: () => void;
  onOpenBookmarks: () => void;
  onTurnPage: () => void;
  canTurnPage: boolean;
  readingRows: React.RefObject<Map<number, number>>;
}

const REFERENCE_FONT = 32;
const MIN_READABLE_FONT = 18;
interface LineMetric { width: number; height: number }
const metricCache = new Map<string, readonly LineMetric[]>();

function RowText({ row, font, palette, onTextLayout, onLayout }: {
  row: MushafRow; font: number; palette: MushafPalette;
  onTextLayout?: React.ComponentProps<typeof Text>['onTextLayout'];
  onLayout?: React.ComponentProps<typeof Text>['onLayout'];
}) {
  return <Text allowFontScaling={false} textBreakStrategy="simple" android_hyphenationFrequency="none"
    onTextLayout={onTextLayout} onLayout={onLayout}
    style={[styles.quran, { fontSize: font,
      color: row.kind === 'surah' ? palette.bannerTitle : row.kind === 'bismillah' ? palette.bismillah : palette.text }]}>
    {row.tokens ? row.tokens.map((token, index) => <React.Fragment key={index}>
      {index ? token.marker ? '\u00a0' : ' ' : ''}
      {token.marker ? <Text style={{ color: palette.gold }}>{token.text}</Text> : token.text}
    </React.Fragment>) : row.text}
  </Text>;
}

// Reuse the identical glyph renderer without altering portrait composition.
export { RowText as MushafRowText };

/** One native measurement at a fixed font size, with no word rearrangement. */
function NativeLineMeasure({ rows, palette, onComplete }: {
  rows: readonly MushafRow[]; palette: MushafPalette;
  onComplete: (metrics: readonly LineMetric[]) => void;
}) {
  const widths = useRef(new Map<number, number>());
  const heights = useRef(new Map<number, number>());
  const extents = useRef(new Map<number, number>());
  const frame = useRef<number | null>(null);
  const sent = useRef(false);
  const schedule = useCallback(() => {
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (sent.current || widths.current.size !== rows.length || heights.current.size !== rows.length) return;
      sent.current = true;
      onComplete(rows.map((_, index) => ({ width: widths.current.get(index)!,
        height: Math.max(heights.current.get(index)!, extents.current.get(index) ?? 0) })));
    });
  }, [rows, onComplete]);
  useEffect(() => () => { if (frame.current != null) cancelAnimationFrame(frame.current); }, []);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={styles.measure}>
    {rows.map((row, index) => <RowText key={index} row={row} font={REFERENCE_FONT} palette={palette}
      onLayout={(event) => { heights.current.set(index, event.nativeEvent.layout.height); schedule(); }}
      onTextLayout={(event) => {
        const lines = event.nativeEvent.lines;
        widths.current.set(index, Math.max(1, ...lines.map((line) => line.width)));
        extents.current.set(index, Math.max(0, ...lines.map((line) => Math.abs(line.ascender) + Math.abs(line.descender))));
        schedule();
      }} />)}
  </View>;
}

const FixedPageRows = memo(function FixedPageRows({ rows, width, height, pageIndex, palette, onFallback, landscape, readingRows }: {
  rows: readonly MushafRow[]; width: number; height: number; pageIndex: number;
  palette: MushafPalette; onFallback: (fallback: boolean) => void;
  landscape: boolean; readingRows: React.RefObject<Map<number, number>>;
}) {
  const key = `${MUSHAF_EDITION}:KFGQPCHafs:${pageIndex}`;
  const [metrics, setMetrics] = useState<readonly LineMetric[] | undefined>(() => metricCache.get(key));
  const [nativeOverflow, setNativeOverflow] = useState(false);
  const rowHeight = height / rows.length;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const rowPositions = useRef(new Map<number, number>());
  const restored = useRef(false);
  const savedRow = useRef(readingRows.current.get(pageIndex) ?? 0);
  const restoreRow = useCallback(() => {
    if (!metrics || restored.current || rowPositions.current.size !== rows.length) return;
    restored.current = true;
    scrollRef.current?.scrollTo({ y: rowPositions.current.get(savedRow.current) ?? 0, animated: false });
  }, [rows.length, metrics]);
  const font = useMemo(() => {
    if (!metrics) return MIN_READABLE_FONT;
    const widest = Math.max(...metrics.map((line) => line.width));
    const tallest = Math.max(...metrics.map((line) => line.height));
    // Extra pixel clearance handles native rounding at a different font size.
    return Math.floor(Math.min(48, (width - 8) / widest * REFERENCE_FONT,
      (rowHeight - 6) / tallest * REFERENCE_FONT) * 4) / 4;
  }, [metrics, rowHeight, width]);
  const fallback = landscape || !metrics || font < MIN_READABLE_FONT || nativeOverflow;
  const scrollFont = landscape ? landscapeReaderFont(width, metrics ? Math.max(...metrics.map((line) => line.width)) : 0, REFERENCE_FONT) : MIN_READABLE_FONT;
  const positionsFont = useRef(scrollFont);
  if (positionsFont.current !== scrollFont) {
    positionsFont.current = scrollFont;
    rowPositions.current.clear(); restored.current = false;
    savedRow.current = readingRows.current.get(pageIndex) ?? savedRow.current;
  }
  useEffect(() => {
    const frame = requestAnimationFrame(restoreRow);
    return () => cancelAnimationFrame(frame);
  }, [restoreRow]);
  useEffect(() => { onFallback(!!metrics && fallback); }, [metrics, fallback, onFallback]);
  const saveMetrics = useCallback((value: readonly LineMetric[]) => {
    metricCache.set(key, value);
    setMetrics(value);
  }, [key]);
  return <View style={styles.fill}>
    {fallback ? <ScrollView ref={scrollRef} style={styles.fill} contentContainerStyle={styles.fallbackContent}
      onContentSizeChange={restoreRow} scrollEventThrottle={80}
      onScroll={(event) => {
        if (!restored.current) return;
        let row = 0;
        for (const [index, y] of rowPositions.current) if (y <= event.nativeEvent.contentOffset.y + 2) row = Math.max(row, index);
        readingRows.current.set(pageIndex, row);
      }}
      showsVerticalScrollIndicator={!!metrics} nestedScrollEnabled accessibilityLabel="قراءة الصفحة كاملة مع تمرير عمودي عند ضيق الشاشة">
      {rows.map((row, index) => <View key={index}
        onLayout={(event) => { rowPositions.current.set(index, event.nativeEvent.layout.y); restoreRow(); }}
        style={[styles.fallbackRow, !landscape && row.kind === 'surah' && { backgroundColor: palette.bannerBg }]}>
        <RowText row={row} font={scrollFont} palette={landscape && row.kind === 'surah' ? { ...palette, bannerTitle: palette.gold } : palette} />
      </View>)}
    </ScrollView> : <View style={styles.fill}>
      {rows.map((row, index) => <View key={index} style={[styles.row, { height: rowHeight },
        row.kind === 'surah' && { backgroundColor: palette.bannerBg }]}>
        <RowText row={row} font={font} palette={palette}
          onLayout={(event) => { if (event.nativeEvent.layout.height > rowHeight - 2) setNativeOverflow(true); }}
          onTextLayout={(event) => {
            if (event.nativeEvent.lines.length > 1 || event.nativeEvent.lines.some((line) => line.width > width - 2)) setNativeOverflow(true);
          }} />
      </View>)}
    </View>}
    {!metrics ? <NativeLineMeasure rows={rows} palette={palette} onComplete={saveMetrics} /> : null}
  </View>;
});

/** Local text and predefined rows from the same official Hafs edition. */
export const MushafPageItem = memo(function MushafPageItem({ page, pageWidth, pageHeight, insets, numeralStyle, isBookmarked, onToggleOverlay, onOpenBookmarks, onTurnPage, canTurnPage, readingRows }: PageProps) {
  const { isDark } = useTheme();
  const { preferences } = useReaderDisplay();
  const landscape = pageWidth > pageHeight;
  const reducedMotion = useReducedMotion();
  const warmth = useSharedValue(preferences.warmth);
  useEffect(() => { warmth.value = reducedMotion ? preferences.warmth : withTiming(preferences.warmth, { duration: 160 }); }, [preferences.warmth, warmth, reducedMotion]);
  const paperStyle = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(warmth.value, [0, 0.5, 1],
    isDark ? ['#0C1B1D', '#0B1C1B', '#201E13'] : ['#FBFBF7', '#FBF7EC', '#F3E5C5']) }));
  const { data } = useQuran();
  const palette = useMemo(() => getMushafPalette(isDark), [isDark]);
  const rows = useMemo(() => data ? getMushafRows(data, page.pageIndex) : [], [data, page.pageIndex]);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [fallback, setFallback] = useState(false);
  return <Animated.View style={[{ width: pageWidth, height: pageHeight, backgroundColor: palette.pageBg,
    paddingTop: insets.top + 3, paddingBottom: insets.bottom + 3,
    paddingLeft: insets.left + 5, paddingRight: insets.right + 5 }, paperStyle]}>
    <View style={[styles.frame, { borderColor: !landscape && preferences.showSideElements ? palette.outerFrame : 'transparent' }]}>
      <View style={styles.meta}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.metaText, { color: palette.text, flex: 1 }]}>سورة {page.firstSurah.name}</Text>
        <Text allowFontScaling={false} style={[styles.metaText, { color: palette.gold }]}>الجزء {formatNumber(page.juz, numeralStyle)}</Text>
        {!landscape && preferences.showSideElements ? <BookmarkRibbon saved={isBookmarked} onPress={onOpenBookmarks} /> : null}
      </View>
      <Pressable onPress={onToggleOverlay} accessible={false} style={styles.viewport}
        onLayout={({ nativeEvent: { layout } }) => setBox((old) =>
          Math.abs(old.width - layout.width) < 0.5 && Math.abs(old.height - layout.height) < 0.5 ? old : { width: layout.width, height: layout.height })}>
        {box.width > 0 && box.height > 0 && rows.length ? <FixedPageRows
          key={`${page.pageIndex}:${box.width.toFixed(1)}:${box.height.toFixed(1)}`}
          rows={rows} pageIndex={page.pageIndex} width={box.width} height={box.height} palette={palette} onFallback={setFallback} landscape={landscape} readingRows={readingRows} /> : null}
      </Pressable>
      <View style={[styles.footer, { borderTopColor: landscape || !preferences.showSideElements ? 'transparent' : palette.innerFrame }]}>
        <Text allowFontScaling={false} style={[styles.metaText, { color: palette.gold }]}>
          {formatNumber(page.pageNumber, numeralStyle)}{fallback ? ' • اسحب عمودياً لقراءة الصفحة كاملة' : ''}
        </Text>
        {preferences.showPageTurn ? <Pressable disabled={!canTurnPage} onPress={onTurnPage}
          accessibilityRole="button" accessibilityLabel="قلب الصفحة إلى التالية" hitSlop={{ top: 9, bottom: 9 }}
          style={{ position: 'absolute', left: 0, width: 36, height: 24, alignItems: 'center', justifyContent: 'center', opacity: canTurnPage ? 1 : 0.3 }}>
          <Ionicons name="chevron-back-circle-outline" size={21} color={palette.gold} />
        </Pressable> : null}
      </View>
      {!landscape && preferences.showSideElements ? <ReaderOrnaments gold={palette.innerFrame} emerald={palette.outerFrame} /> : null}
    </View>
  </Animated.View>;
});

const styles = StyleSheet.create({
  frame: { flex: 1, borderWidth: 1, borderRadius: 6, paddingHorizontal: 9 },
  meta: { height: 24, flexShrink: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  metaText: { fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 18, writingDirection: 'rtl' },
  viewport: { flex: 1, minHeight: 0 },
  fill: { flex: 1, minHeight: 0 },
  measure: { position: 'absolute', top: 0, left: 0, width: 16384, opacity: 0 },
  row: { justifyContent: 'center', borderRadius: 8 },
  quran: { fontFamily: fontFamily.mushaf, textAlign: 'center', writingDirection: 'rtl', includeFontPadding: true, letterSpacing: 0 },
  fallbackContent: { paddingVertical: 4 },
  fallbackRow: { paddingVertical: 4, borderRadius: 8 },
  footer: { height: 26, flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
