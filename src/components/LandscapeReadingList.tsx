import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useQuran } from '../context/QuranContext';
import { useReaderDisplay } from '../context/ReaderDisplayContext';
import { fontFamily, useTheme } from '../theme';
import type { NumeralStyle } from '../types';
import { formatNumber } from '../utils/format';
import type { MushafPageContent } from '../utils/mushaf';
import { getMushafRows, type MushafRow } from '../utils/mushafLines';
import { landscapeReaderFont } from '../utils/readerDisplay';
import { landscapeAnchorAtOffset, landscapeAnchorOffset, previousLandscapeStart, type LandscapeCellFrame } from '../utils/landscapeNavigation';
import { getMushafPalette, MushafRowText, type MushafPalette } from './MushafPage';

interface Props {
  pages: readonly MushafPageContent[];
  width: number;
  initialPageIndex: number;
  initialRowIndex: number;
  readingRows: React.RefObject<Map<number, number>>;
  numeralStyle: NumeralStyle;
  onPageVisible: (pageIndex: number) => void;
  onToggleOverlay: () => void;
}

const LandscapeSection = memo(function LandscapeSection({ page, rows, font, palette, numeralStyle, onRowLayout, onPress }: {
  page: MushafPageContent; rows: readonly MushafRow[]; font: number; palette: MushafPalette; numeralStyle: NumeralStyle;
  onRowLayout: (page: number, row: number, y: number) => void; onPress: () => void;
}) {
  const ink = useMemo(() => ({ ...palette, bannerTitle: palette.gold }), [palette]);
  return <Pressable onPress={onPress} accessible={false} style={styles.section}>
    <Text allowFontScaling={false} style={[styles.pageLabel, { color: palette.gold }]}>
      سورة {page.firstSurah.name} • الجزء {formatNumber(page.juz, numeralStyle)} • الصفحة {formatNumber(page.pageNumber, numeralStyle)}
    </Text>
    {rows.map((row, index) => <View key={index} style={styles.row}
      onLayout={(event) => onRowLayout(page.pageIndex, index, event.nativeEvent.layout.y)}>
      <MushafRowText row={row} font={font} palette={ink} />
    </View>)}
  </Pressable>;
});

/** One vertical native scroll owner. Canonical pages are natural-height cells. */
export function LandscapeReadingList({ pages, width, initialPageIndex, initialRowIndex, readingRows, numeralStyle, onPageVisible, onToggleOverlay }: Props) {
  const { data } = useQuran();
  const { isDark } = useTheme();
  const { preferences } = useReaderDisplay();
  const palette = useMemo(() => getMushafPalette(isDark), [isDark]);
  const reduceMotion = useReducedMotion();
  const warmth = useSharedValue(preferences.warmth);
  useEffect(() => { warmth.value = reduceMotion ? preferences.warmth : withTiming(preferences.warmth, { duration: 160 }); }, [warmth, preferences.warmth, reduceMotion]);
  const paper = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(warmth.value, [0, 0.5, 1],
    isDark ? ['#0C1B1D', '#0B1C1B', '#201E13'] : ['#FBFBF7', '#FBF7EC', '#F3E5C5']) }));
  // A viewport-wide profile stays constant across pages. Native Text wraps as
  // needed; measuring a new cell can never resize preceding Quran content.
  const font = useMemo(() => landscapeReaderFont(width, 0, 32), [width]);
  const [firstPage, setFirstPage] = useState(initialPageIndex);
  const items = useMemo(() => pages.slice(firstPage), [pages, firstPage]);
  const firstRef = useRef(firstPage); firstRef.current = firstPage;
  const list = useRef<FlatList<MushafPageContent>>(null);
  const cells = useRef(new Map<number, LandscapeCellFrame>());
  const rowFrames = useRef(new Map<number, Map<number, number>>());
  const restore = useRef({ pageIndex: initialPageIndex, rowIndex: initialRowIndex });
  const restoring = useRef(true);
  const prepending = useRef(false);
  const lastPage = useRef(initialPageIndex);
  const callbacks = useRef({ onPageVisible, onToggleOverlay }); callbacks.current = { onPageVisible, onToggleOverlay };
  const layoutCallback = useRef<() => void>(() => {});
  const prependFrame = useRef<number | null>(null);
  useEffect(() => () => { if (prependFrame.current != null) cancelAnimationFrame(prependFrame.current); }, []);

  const prepend = useCallback(() => {
    if (restoring.current || prepending.current || firstRef.current === 0) return;
    prepending.current = true;
    cells.current.clear();
    setFirstPage((start) => previousLandscapeStart(start));
  }, []);
  const finishInitialPosition = useCallback(() => {
    if (!restoring.current || !data) return;
    const anchor = restore.current;
    if (rowFrames.current.get(anchor.pageIndex)?.size !== getMushafRows(data, anchor.pageIndex).length) return;
    const offset = landscapeAnchorOffset(anchor, cells.current, rowFrames.current);
    if (offset === null) return;
    restoring.current = false;
    readingRows.current.set(anchor.pageIndex, anchor.rowIndex);
    list.current?.scrollToOffset({ offset, animated: false });
    prependFrame.current = requestAnimationFrame(prepend);
  }, [data, readingRows, prepend]);
  layoutCallback.current = finishInitialPosition;

  // Forward RN's layout/focus handlers. Stable identity preserves the native
  // cells used by maintainVisibleContentPosition while earlier pages prepend.
  const Cell = useCallback(({ item, children, style, onLayout, onFocusCapture }: {
    item: MushafPageContent; children: React.ReactNode; style?: StyleProp<ViewStyle>;
    onLayout?: (event: LayoutChangeEvent) => void; onFocusCapture?: ViewProps['onFocusCapture'];
  }) => {
    useEffect(() => () => { cells.current.delete(item.pageIndex); }, [item.pageIndex]);
    return <View collapsable={false} style={style} onFocusCapture={onFocusCapture} onLayout={(event) => {
      onLayout?.(event);
      cells.current.set(item.pageIndex, { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height });
      layoutCallback.current();
    }}>{children}</View>;
  }, []);
  const onRowLayout = useCallback((pageIndex: number, row: number, y: number) => {
    let values = rowFrames.current.get(pageIndex);
    if (!values) { values = new Map(); rowFrames.current.set(pageIndex, values); }
    values.set(row, y);
    layoutCallback.current();
  }, []);
  const toggle = useCallback(() => callbacks.current.onToggleOverlay(), []);
  const renderItem = useCallback(({ item }: { item: MushafPageContent }) => data ?
    <LandscapeSection page={item} rows={getMushafRows(data, item.pageIndex)} font={font} palette={palette}
      numeralStyle={numeralStyle} onRowLayout={onRowLayout} onPress={toggle} /> : null,
  [data, font, palette, numeralStyle, onRowLayout, toggle]);
  const retainPosition = useRef({ minIndexForVisible: 0 }).current;

  return <Animated.View style={[styles.root, paper]}>
    <FlatList ref={list} data={items} renderItem={renderItem} CellRendererComponent={Cell}
      keyExtractor={(item) => String(item.pageIndex)}
      horizontal={false} pagingEnabled={false} inverted={false}
      maintainVisibleContentPosition={retainPosition}
      onStartReached={prepend} onStartReachedThreshold={1}
      onContentSizeChange={() => {
        layoutCallback.current();
        if (prepending.current) {
          if (prependFrame.current != null) cancelAnimationFrame(prependFrame.current);
          prependFrame.current = requestAnimationFrame(() => { prepending.current = false; });
        }
      }}
      onScrollBeginDrag={() => {
        if (restoring.current) { restoring.current = false; prepend(); }
      }}
      onScroll={(event) => {
        if (restoring.current || prepending.current) return;
        const anchor = landscapeAnchorAtOffset(cells.current, rowFrames.current, Math.max(0, event.nativeEvent.contentOffset.y));
        if (!anchor) return;
        readingRows.current.set(anchor.pageIndex, anchor.rowIndex);
        if (lastPage.current !== anchor.pageIndex) {
          lastPage.current = anchor.pageIndex;
          callbacks.current.onPageVisible(anchor.pageIndex);
        }
      }} scrollEventThrottle={64}
      initialNumToRender={3} maxToRenderPerBatch={3} windowSize={9} updateCellsBatchingPeriod={32}
      removeClippedSubviews={false} showsVerticalScrollIndicator
      contentContainerStyle={styles.content} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingBottom: 12 },
  section: { paddingBottom: 12 },
  pageLabel: { fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 24, writingDirection: 'rtl', textAlign: 'right' },
  row: { paddingVertical: 4 },
});
