import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, TextLayoutEvent } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import { QURAN_FONT_SIZE, fontFamily, useTheme } from '../theme';
import type { MushafTextAlign, NumeralStyle } from '../types';
import { clamp, formatNumber, formatVerseCount } from '../utils/format';
import {
  buildSegmentTokens,
  fitMushafPage,
  formatAyahMarker,
  getBannerMetrics,
  getBismillahMetrics,
  getSegmentGap,
  getTextClearance,
  getTextMetrics,
  normalizeAyahText,
  resolveMushafTextAlign,
  type MushafPageContent,
  type MushafSegment,
} from '../utils/mushaf';
import { StarMark } from './Ornament';

/* -------------------------------------------------------------------------- */
/*  Page geometry constants (shared with the reader's layout math)            */
/* -------------------------------------------------------------------------- */

export const MUSHAF_PAGE_NUMBER_HEIGHT = 22;
export const MUSHAF_PAGE_TOP_PAD = 4;
export const MUSHAF_FRAME_OUTER_BORDER = 1.5;
export const MUSHAF_FRAME_OUTER_PAD = 3;
export const MUSHAF_FRAME_INNER_BORDER = 1;
export const MUSHAF_MAX_PAGE_WIDTH = 760;

export interface MushafPageGeometry {
  leftPad: number;
  rightPad: number;
  topPad: number;
  bottomPad: number;
  framePad: number;
  /** Width available to the page text (inside both frames + padding). */
  innerWidth: number;
  /** Height available to the page text (excluding the slim top meta line and bottom page number). */
  innerHeight: number;
  /** Height of the slim inline surah/juz line at the top of the frame. */
  metaHeight: number;
  /** Height of the slim centered page number at the bottom of the frame. */
  pageNumberHeight: number;
  /** Slim horizontal padding applied to the page text inside the frame. */
  textPadX: number;
}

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

const lightMushaf = getMushafPalette(false);
const darkMushaf = getMushafPalette(true);

export interface MushafPageItemProps {
  page: MushafPageContent | null;
  pageIndex: number;
  pageWidth: number;
  pageHeight: number;
  geometry: MushafPageGeometry;
  palette: MushafPalette;
  bismillahText: string;
  numeralStyle: NumeralStyle;
  /** Horizontal alignment of the Mushaf text (user-selectable). */
  textAlign?: MushafTextAlign;
  /** Global reader font-size setting (default = fitted; other sizes reflow). */
  fontSize: number;
  isBookmarked: boolean;
  /** Tapping the page toggles the reader's floating overlay bars. */
  onToggleOverlay?: () => void;
  onDynamicOverflow?: (pageIndex: number, startKey: string, overflow: number) => void;
}

/**
 * One full Mushaf page, rendered inside the horizontal pager:
 *  - thin double emerald/gold frame filling the whole viewport (edge-to-edge)
 *  - slim inline top line with the surah name + juz/hizb
 *  - inline surah banner (name, order number, ayah count) + basmala whenever
 *    a surah starts, including mid-page
 *  - continuous Uthmani text with golden verse markers, auto-fitted to fill
 *    ~96–99% of the inner frame without leaving a bottom gap
 *  - centered page number tucked at the very bottom inside the frame
 *  - standard 604-page Madani pages are auto-fitted; dynamic reflow pages use
 *    their precomputed font size and native overflow feedback
 */
export const MushafPageItem = memo(function MushafPageItem({
  page,
  pageIndex,
  pageWidth,
  pageHeight,
  geometry,
  palette,
  bismillahText,
  numeralStyle,
  textAlign = 'justify',
  fontSize,
  isBookmarked,
  onToggleOverlay,
  onDynamicOverflow,
}: MushafPageItemProps) {
  const { progress } = useTheme();
  const pageSurfaceStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [lightMushaf.pageBg, darkMushaf.pageBg]),
  }));
  const outerFrameStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(progress.value, [0, 1], [lightMushaf.outerFrame, darkMushaf.outerFrame]),
    backgroundColor: interpolateColor(progress.value, [0, 1], [lightMushaf.pageBg, darkMushaf.pageBg]),
  }));
  const innerFrameStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(progress.value, [0, 1], [lightMushaf.innerFrame, darkMushaf.innerFrame]),
    backgroundColor: interpolateColor(progress.value, [0, 1], [lightMushaf.pageBg, darkMushaf.pageBg]),
  }));
  const quranInkStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [lightMushaf.text, darkMushaf.text]),
  }));
  const bannerStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [lightMushaf.bannerBg, darkMushaf.bannerBg]),
    borderColor: interpolateColor(progress.value, [0, 1], [lightMushaf.bannerBorder, darkMushaf.bannerBorder]),
  }));
  const [measuredViewport, setMeasuredViewport] = useState<{ width: number; height: number } | null>(null);
  const [footerGuard, setFooterGuard] = useState<{ key: string; value: number }>({ key: '', value: 0 });
  const guardKey = `${pageIndex}:${pageWidth}:${pageHeight}:${fontSize}:${numeralStyle}:${page?.dynamicStartKey ?? ''}:${page?.heightAdjustment ?? 0}`;
  const guardKeyRef = useRef(guardKey);
  guardKeyRef.current = guardKey;
  const footerGlyphGuard = footerGuard.key === guardKey ? footerGuard.value : 0;
  const contentWidth = measuredViewport?.width ?? geometry.innerWidth;
  const viewportHeight = measuredViewport?.height ?? geometry.innerHeight;
  const contentHeight = Math.max(40, viewportHeight - footerGlyphGuard);
  const dynamicMode = page?.mode === 'dynamic';

  const fit = useMemo(() => {
    if (!page || page.mode === 'dynamic') {
      return {
        fontSize,
        lineHeight: getTextMetrics(fontSize).lineHeight,
        estimatedHeight: 0,
        lineCount: 0,
      };
    }
    return fitMushafPage(page, contentWidth, contentHeight);
  }, [contentHeight, contentWidth, fontSize, page]);

  const zoomFactor = fontSize / QURAN_FONT_SIZE.default;
  // Standard mode is only used at the default size (fit-to-page); any other
  // font size switches the reader to dynamic reflow pagination.
  const zoomed = !dynamicMode && zoomFactor > 1.001;
  const autoFit = !dynamicMode && Math.abs(zoomFactor - 1) <= 0.001;

  const [scale, setScale] = useState(1);
  const scaleRef = useRef(1);
  const [sparseNativeLine, setSparseNativeLine] = useState(false);
  const reportedOverflowRef = useRef('');
  const measuredTextHeightRef = useRef<{ key: string; height: number } | null>(null);
  const attemptsRef = useRef(0);
  const lastGoodScaleRef = useRef<number | null>(null);
  const firstBadScaleRef = useRef<number | null>(null);

  const dynamicLineHeight = dynamicMode ? page?.lineHeight : undefined;
  const fitKey = `${page?.mode ?? 'mushaf'}:${pageIndex}:${Math.round(contentWidth)}:${Math.round(
    contentHeight,
  )}:${fontSize}:${numeralStyle}:${dynamicLineHeight ?? ''}:${page?.heightAdjustment ?? 0}`;
  useEffect(() => {
    attemptsRef.current = 0;
    scaleRef.current = 1;
    lastGoodScaleRef.current = null;
    firstBadScaleRef.current = null;
    setScale(1);
    setSparseNativeLine(false);
    reportedOverflowRef.current = '';
  }, [fitKey]);

  const baseFont = dynamicMode ? fontSize : fit.fontSize;
  const displayedFont = dynamicMode ? fontSize : baseFont * zoomFactor * (zoomed ? 1 : scale);
  const compactHeader = dynamicMode && page?.compactHeader === true;

  const bannerMetrics = useMemo(() => getBannerMetrics(displayedFont, compactHeader), [compactHeader, displayedFont]);
  const bismillahMetrics = useMemo(() => getBismillahMetrics(displayedFont, compactHeader), [compactHeader, displayedFont]);
  const segmentGap = useMemo(() => getSegmentGap(displayedFont), [displayedFont]);
  const lineHeight = dynamicMode
    ? (page?.lineHeight ?? getTextMetrics(displayedFont).lineHeight)
    : getTextMetrics(displayedFont).lineHeight;
  const textClearance = getTextClearance(displayedFont);
  const cleanBismillahText = useMemo(() => normalizeAyahText(bismillahText), [bismillahText]);
  const effectiveTextAlign = useMemo(
    () =>
      page
        ? sparseNativeLine && textAlign === 'justify'
          ? 'right'
          : resolveMushafTextAlign(page, textAlign, displayedFont, contentWidth)
        : textAlign,
    [contentWidth, displayedFont, page, sparseNativeLine, textAlign],
  );

  const handleNativeLines = useCallback((event: TextLayoutEvent, isLastSegment: boolean) => {
    if (guardKeyRef.current !== guardKey) return;
    const lines = event.nativeEvent.lines;
    if (isLastSegment && lines.length > 0) {
      const last = lines[lines.length - 1];
      // Android's Text layout box does not account for all low Quranic marks.
      // Reserve the native last-line descent above the separate footer bar.
      const guard = Math.ceil(Math.min(displayedFont * 0.55, Math.abs(last.descender) + 4));
      setFooterGuard((current) => {
        const value = Math.max(current.key === guardKey ? current.value : 0, guard);
        return current.key === guardKey && current.value === value ? current : { key: guardKey, value };
      });
    }
    if (textAlign !== 'justify' || sparseNativeLine) return;
    // Android's shaped line breaks are authoritative. A short internal line
    // would spread its few spaces across the full frame under justify.
    if (lines.slice(0, -1).some((line) => {
      const words = line.text.trim().split(/\s+/).length;
      return words < 8 || (words > 1 && (contentWidth - line.width) / (words - 1) > displayedFont * 0.55);
    })) {
      setSparseNativeLine(true);
    }
  }, [contentWidth, displayedFont, guardKey, sparseNativeLine, textAlign]);

  const applyMeasuredHeight = useCallback(
    (height: number) => {
      const over = height > contentHeight;
      if (height <= 0) return;

      // Dynamic pages keep their natural line height. Native overflow changes
      // this page's pagination budget so trailing words move to the next page.
      if (dynamicMode) {
        if (footerGlyphGuard === 0) return;
        if (over && page?.dynamicStartKey && reportedOverflowRef.current !== fitKey) {
          reportedOverflowRef.current = fitKey;
          onDynamicOverflow?.(pageIndex, page.dynamicStartKey, height - contentHeight);
        }
        return;
      }

      if (zoomed) return;

      const current = scaleRef.current;
      if (attemptsRef.current >= 12) {
        if (over && lastGoodScaleRef.current != null && current !== lastGoodScaleRef.current) {
          scaleRef.current = lastGoodScaleRef.current;
          setScale(lastGoodScaleRef.current);
        }
        return;
      }
      let next = current;

      if (over) {
        firstBadScaleRef.current = current;
        if (lastGoodScaleRef.current != null && lastGoodScaleRef.current < current) {
          // A newly wrapped line crossed the fit boundary. Search between the
          // last native fit and this overflow instead of leaving a large gap.
          next = (lastGoodScaleRef.current + current) / 2;
        } else {
          const ratio = Math.sqrt(Math.max(0.2, (contentHeight - 2) / Math.max(1, height)));
          next = clamp(current * Math.min(0.985, ratio), 0.5, 1.3);
        }
      } else {
        lastGoodScaleRef.current = current;
        if (autoFit && height < contentHeight * 0.965) {
          if (firstBadScaleRef.current != null && firstBadScaleRef.current > current) {
            next = (current + firstBadScaleRef.current) / 2;
          } else {
            const ratio = (contentHeight * 0.985) / height;
            next = clamp(current * Math.min(1.05, ratio), 0.5, 1.3);
          }
        }
      }

      if (Math.abs(next - current) > 0.003) {
        attemptsRef.current += 1;
        scaleRef.current = next;
        setScale(next);
      }
    },
    [autoFit, contentHeight, dynamicMode, fitKey, footerGlyphGuard, onDynamicOverflow, page?.dynamicStartKey, pageIndex, zoomed],
  );

  const handleTextLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (guardKeyRef.current !== guardKey) return;
      const height = event.nativeEvent.layout.height;
      measuredTextHeightRef.current = { key: guardKey, height };
      applyMeasuredHeight(height);
    },
    [applyMeasuredHeight, guardKey],
  );
  useEffect(() => {
    // The native text height may remain unchanged when only its footer guard
    // changes. Recheck that same page against the newly guarded viewport.
    const measured = measuredTextHeightRef.current;
    if (footerGlyphGuard > 0 && measured?.key === guardKey) {
      applyMeasuredHeight(measured.height);
    }
  }, [footerGlyphGuard, guardKey]);

  const renderSegment = useCallback(
    (segment: MushafSegment, segmentIndex: number, totalSegments: number) => {
      const tokens = buildSegmentTokens(segment);
      const children: React.ReactNode[] = [];
      tokens.forEach((token, tokenIndex) => {
        if (tokenIndex > 0) {
          // Glue the ayah marker to its preceding word with a non-breaking
          // space so it never orphans on its own line; words after a marker
          // keep a single regular space.
          children.push(token.kind === 'marker' ? '\u00A0' : ' ');
        }
        if (token.kind === 'marker') {
          children.push(
            <Text
              key={`marker-${token.ayahNumber}`}
              style={[styles.marker, { color: palette.gold, fontSize: displayedFont * 0.84 }]}
            >
              {formatAyahMarker(token.ayahNumber, numeralStyle)}
            </Text>,
          );
        } else if (token.ornate) {
          children.push(
            <Text key={`ornate-${tokenIndex}`} style={{ color: palette.gold }}>
              {token.text}
            </Text>,
          );
        } else {
          children.push(token.text);
        }
      });

      const surah = segment.surah;
      return (
        <View
          key={`${surah.number}-${segmentIndex}`}
          style={segmentIndex < totalSegments - 1 ? { marginBottom: segmentGap } : undefined}
        >
          {segment.showsBanner ? (
            <Animated.View
              style={[
                styles.banner,
                {
                  height: bannerMetrics.height,
                  marginBottom: bannerMetrics.gap,
                  paddingVertical: bannerMetrics.padV,
                },
                bannerStyle,
              ]}
              accessibilityRole="header"
              accessibilityLabel={`سورة ${surah.name}، رقم ${formatNumber(
                surah.number,
                numeralStyle,
              )}، ${formatVerseCount(surah.verseCount, numeralStyle)}`}
            >
              {!compactHeader ? (
                <StarMark
                  size={clamp(Math.round(bannerMetrics.titleSize * 1.15), 14, 24)}
                  color={palette.bannerStar}
                  secondary={palette.bannerStarSecondary}
                  filledCenter={false}
                />
              ) : null}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit={compactHeader}
                minimumFontScale={0.75}
                allowFontScaling={false}
                style={[
                  styles.bannerTitle,
                  {
                    color: palette.bannerTitle,
                    fontSize: bannerMetrics.titleSize,
                    lineHeight: bannerMetrics.titleLineHeight,
                  },
                ]}
              >
                سورة {surah.name}
              </Text>
              {compactHeader && segment.showsBismillah ? (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  allowFontScaling={false}
                  style={[
                    styles.inlineBismillah,
                    {
                      color: palette.bannerMeta,
                      fontSize: bismillahMetrics.size,
                      lineHeight: bismillahMetrics.lineHeight,
                    },
                  ]}
                >
                  {cleanBismillahText}
                </Text>
              ) : null}
              {!compactHeader ? <View style={[styles.bannerDot, { backgroundColor: palette.bannerMeta }]} /> : null}
              {!compactHeader ? <Text
                numberOfLines={1}
                allowFontScaling={false}
                style={[
                  styles.bannerMeta,
                  {
                    color: palette.bannerMeta,
                    fontSize: bannerMetrics.metaSize,
                    lineHeight: bannerMetrics.metaLineHeight,
                  },
                ]}
              >
                رقم {formatNumber(surah.number, numeralStyle)} •{' '}
                {formatVerseCount(surah.verseCount, numeralStyle)}
              </Text> : null}
            </Animated.View>
          ) : null}

          {segment.showsBismillah && !compactHeader ? (
            <View
              style={[
                styles.bismillahRow,
                {
                  minHeight: bismillahMetrics.height,
                  marginBottom: bismillahMetrics.gap,
                  paddingVertical: bismillahMetrics.paddingVertical,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                allowFontScaling={false}
                style={[
                  styles.bismillahText,
                  {
                    color: palette.bismillah,
                    fontSize: bismillahMetrics.size,
                    lineHeight: bismillahMetrics.lineHeight,
                    includeFontPadding: true,
                  },
                ]}
              >
                {cleanBismillahText}
              </Text>
            </View>
          ) : null}

          <Animated.Text
            allowFontScaling={false}
            textBreakStrategy="simple"
            onTextLayout={(event) => handleNativeLines(event, segmentIndex === totalSegments - 1)}
            style={[
              styles.pageText,
              {
                fontSize: displayedFont,
                lineHeight,
                textAlign: effectiveTextAlign,
              },
              quranInkStyle,
            ]}
          >
            {children}
          </Animated.Text>
        </View>
      );
    },
    [
      bismillahMetrics,
      bannerMetrics,
      bannerStyle,
      cleanBismillahText,
      compactHeader,
      displayedFont,
      effectiveTextAlign,
      handleNativeLines,
      lineHeight,
      numeralStyle,
      palette,
      quranInkStyle,
      segmentGap,
    ],
  );

  if (!page) {
    return (
      <View
        style={[
          styles.page,
          {
            width: pageWidth,
            height: pageHeight,
            paddingTop: geometry.topPad,
            paddingBottom: geometry.bottomPad,
            paddingLeft: geometry.leftPad,
            paddingRight: geometry.rightPad,
          },
        ]}
      />
    );
  }

  // Dynamic pages show the first surah on the page; the standard Mushaf keeps
  // every surah name present on the printed page.
  const pageSurahLabel = page.mode === 'dynamic' ? [page.firstSurah.name] : page.surahNames;
  const metaSurahLabel =
    pageSurahLabel.length === 1
      ? `سورة ${pageSurahLabel[0]}`
      : pageSurahLabel.map((name) => `سورة ${name}`).join(' • ');
  const metaInfoLabel = `الجزء ${formatNumber(page.juz, numeralStyle)} • الحزب ${formatNumber(
    page.hizb,
    numeralStyle,
  )}`;

  return (
    <Animated.View
      style={[
        styles.page,
        pageSurfaceStyle,
        {
          width: pageWidth,
          height: pageHeight,
          paddingTop: geometry.topPad,
          paddingBottom: geometry.bottomPad,
          paddingLeft: geometry.leftPad,
          paddingRight: geometry.rightPad,
        },
      ]}
    >
      <View style={styles.pageInner}>
        <Animated.View
          style={[
            styles.frameOuter,
            outerFrameStyle,
          ]}
        >
          <Animated.View
            style={[
              styles.frameInner,
              {
                padding: geometry.framePad,
              },
              innerFrameStyle,
            ]}
          >
            <View
              style={[
                styles.metaRow,
                {
                  height: geometry.metaHeight,
                  paddingHorizontal: geometry.textPadX,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
                allowFontScaling={false}
                style={[styles.metaSurah, { color: palette.outerFrame }]}
              >
                {metaSurahLabel}
              </Text>
              <Text
                numberOfLines={1}
                allowFontScaling={false}
                style={[styles.metaInfo, { color: palette.gold }]}
              >
                {metaInfoLabel}
              </Text>
            </View>

            <View
              style={[styles.pageScroll, { paddingHorizontal: geometry.textPadX }]}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                const actualWidth = Math.max(80, width - geometry.textPadX * 2);
                if (height > 0 && (Math.abs(actualWidth - contentWidth) > 1 || Math.abs(height - viewportHeight) > 1)) {
                  setMeasuredViewport({ width: actualWidth, height });
                }
              }}
            >
              <Pressable
                onPress={onToggleOverlay}
                disabled={!onToggleOverlay}
                accessible={false}
                android_disableSound
                style={styles.pageTapArea}
              >
                <View
                  onLayout={handleTextLayout}
                  style={{
                    paddingTop: textClearance.top + (dynamicMode ? page.contentPadTop ?? 0 : 0),
                    paddingBottom:
                      textClearance.bottom + (dynamicMode ? page.contentPadBottom ?? 0 : 0),
                  }}
                >
                  {page.segments.map((segment, segmentIndex) =>
                    renderSegment(segment, segmentIndex, page.segments.length),
                  )}
                </View>
              </Pressable>
            </View>

            <View
              style={[styles.pageNumberBar, { height: geometry.pageNumberHeight }]}
              accessible
              accessibilityLabel={`الصفحة ${formatNumber(page.pageNumber, numeralStyle)}`}
            >
              <View style={[styles.pageNumberLine, { backgroundColor: palette.innerFrame }]} />
              <View
                style={[
                  styles.pageNumberPill,
                  { borderColor: palette.outerFrame, backgroundColor: palette.pageBg },
                ]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.pageNumberText, { color: palette.gold }]}
                >
                  {formatNumber(page.pageNumber, numeralStyle)}
                </Text>
              </View>
              <View style={[styles.pageNumberLine, { backgroundColor: palette.innerFrame }]} />
            </View>

            {isBookmarked ? (
              <View
                pointerEvents="none"
                style={[
                  styles.bookmarkRibbon,
                  {
                    height: geometry.metaHeight + 2,
                    backgroundColor: palette.innerFrame,
                  },
                ]}
              >
                <View style={[styles.bookmarkNotch, { borderTopColor: palette.pageBg }]} />
              </View>
            ) : null}
          </Animated.View>
        </Animated.View>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  page: {
    overflow: 'hidden',
  },
  pageInner: {
    flex: 1,
    width: '100%',
    maxWidth: MUSHAF_MAX_PAGE_WIDTH,
    alignSelf: 'center',
  },
  frameOuter: {
    flex: 1,
    borderWidth: MUSHAF_FRAME_OUTER_BORDER,
    borderRadius: 8,
    padding: MUSHAF_FRAME_OUTER_PAD,
  },
  frameInner: {
    flex: 1,
    borderWidth: MUSHAF_FRAME_INNER_BORDER,
    borderRadius: 5,
    overflow: 'hidden',
  },
  metaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 18,
    marginBottom: 2,
  },
  metaSurah: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
    includeFontPadding: false,
    flexShrink: 1,
  },
  metaInfo: {
    fontFamily: fontFamily.semibold,
    fontSize: 10.5,
    lineHeight: 15,
    writingDirection: 'rtl',
    includeFontPadding: false,
    flexShrink: 0,
    opacity: 0.95,
  },
  pageScroll: {
    flex: 1,
  },
  pageTapArea: {
    flexGrow: 1,
  },
  pageText: {
    fontFamily: fontFamily.quran,
    textAlign: 'justify',
    writingDirection: 'rtl',
    includeFontPadding: true,
    letterSpacing: 0,
  },
  marker: {
    fontFamily: fontFamily.quran,
    includeFontPadding: false,
    letterSpacing: 0,
  },
  banner: {
    width: '100%',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1.2,
    overflow: 'hidden',
  },
  bannerTitle: {
    fontFamily: fontFamily.bold,
    writingDirection: 'rtl',
    includeFontPadding: false,
    flexShrink: 1,
  },
  inlineBismillah: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    includeFontPadding: true,
    flex: 1,
    minWidth: 0,
  },
  bannerMeta: {
    fontFamily: fontFamily.semibold,
    writingDirection: 'rtl',
    includeFontPadding: false,
    flexShrink: 0,
  },
  bannerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    opacity: 0.8,
  },
  bismillahRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bismillahText: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    includeFontPadding: true,
    letterSpacing: 0,
    opacity: 1,
    width: '100%',
  },
  bookmarkRibbon: {
    position: 'absolute',
    top: 0,
    start: 8,
    width: 10,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  bookmarkNotch: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pageNumberBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  pageNumberLine: {
    flex: 1,
    maxWidth: 64,
    height: StyleSheet.hairlineWidth * 2,
    opacity: 0.5,
  },
  pageNumberPill: {
    minWidth: 34,
    height: 18,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumberText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 16,
    writingDirection: 'ltr',
    includeFontPadding: false,
  },
});
