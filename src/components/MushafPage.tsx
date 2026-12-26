import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { QURAN_FONT_SIZE, fontFamily } from '../theme';
import type { NumeralStyle } from '../types';
import { clamp, formatNumber, formatVerseCount } from '../utils/format';
import {
  buildSegmentTokens,
  fitMushafPage,
  formatAyahMarker,
  getBannerMetrics,
  getBismillahMetrics,
  getSegmentGap,
  getTextMetrics,
  type MushafPageContent,
  type MushafSegment,
} from '../utils/mushaf';
import { StarMark } from './Ornament';

/* -------------------------------------------------------------------------- */
/*  Page geometry constants (shared with the reader's layout math)            */
/* -------------------------------------------------------------------------- */

export const MUSHAF_PAGE_NUMBER_HEIGHT = 30;
export const MUSHAF_PAGE_TOP_PAD = 6;
export const MUSHAF_FRAME_OUTER_BORDER = 1.5;
export const MUSHAF_FRAME_OUTER_PAD = 3;
export const MUSHAF_FRAME_INNER_BORDER = 1;
export const MUSHAF_MAX_PAGE_WIDTH = 760;

export interface MushafPageGeometry {
  leftPad: number;
  rightPad: number;
  framePad: number;
  innerWidth: number;
  innerHeight: number;
  bottomPad: number;
  bottomEdge?: number;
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
      bismillah: '#E7C66A',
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
    bismillah: '#8A6524',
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

export interface MushafPageItemProps {
  page: MushafPageContent | null;
  pageIndex: number;
  pageWidth: number;
  pageHeight: number;
  geometry: MushafPageGeometry;
  palette: MushafPalette;
  bismillahText: string;
  numeralStyle: NumeralStyle;
  /** Global reader font-size setting (>= default switches to zoomed text mode). */
  fontSize: number;
  isBookmarked: boolean;
}

/**
 * One full Mushaf page, rendered inside the horizontal pager:
 *  - thin double emerald/gold frame around the parchment/deep page
 *  - inline surah banner (name, order number, ayah count) + basmala whenever a
 *    surah starts, including mid-page
 *  - continuous justified Uthmani text with golden verse markers
 *  - fitted automatically to fill the viewport (A+ zooms and enables scroll)
 *  - centered page number in the bottom bar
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
  fontSize,
  isBookmarked,
}: MushafPageItemProps) {
  const contentWidth = geometry.innerWidth;
  const contentHeight = geometry.innerHeight;

  const fit = useMemo(() => {
    if (!page) {
      return { fontSize: 18, lineHeight: 18 * 2.02, estimatedHeight: 0, lineCount: 0 };
    }
    return fitMushafPage(page, contentWidth, contentHeight);
  }, [contentHeight, contentWidth, page]);

  const zoomFactor = fontSize / QURAN_FONT_SIZE.default;
  const zoomed = zoomFactor > 1.001;

  const [shrink, setShrink] = useState(1);
  const [overflowing, setOverflowing] = useState(false);
  const attemptsRef = useRef(0);

  const fitKey = `${pageIndex}:${Math.round(contentWidth)}:${Math.round(contentHeight)}:${fontSize}:${numeralStyle}`;
  useEffect(() => {
    attemptsRef.current = 0;
    setShrink(1);
    setOverflowing(false);
  }, [fitKey]);

  const baseFont = fit.fontSize;
  const displayedFont = baseFont * zoomFactor * (zoomed ? 1 : shrink);

  const bannerMetrics = useMemo(() => getBannerMetrics(displayedFont), [displayedFont]);
  const bismillahMetrics = useMemo(() => getBismillahMetrics(displayedFont), [displayedFont]);
  const segmentGap = useMemo(() => getSegmentGap(displayedFont), [displayedFont]);
  const { lineHeight } = useMemo(() => getTextMetrics(displayedFont), [displayedFont]);

  const handleContentSizeChange = useCallback(
    (_width: number, height: number) => {
      const over = height > contentHeight + 1.5;
      setOverflowing((previous) => (previous === over ? previous : over));
      if (!zoomed && over && attemptsRef.current < 5) {
        const ratio = Math.sqrt(Math.max(0.2, (contentHeight - 2) / Math.max(1, height)));
        attemptsRef.current += 1;
        setShrink((previous) => clamp(previous * Math.min(0.985, ratio), 0.5, 1));
      }
    },
    [contentHeight, zoomed],
  );

  const renderSegment = useCallback(
    (segment: MushafSegment, segmentIndex: number, totalSegments: number) => {
      const tokens = buildSegmentTokens(segment);
      const children: React.ReactNode[] = [];
      tokens.forEach((token, tokenIndex) => {
        if (tokenIndex > 0) children.push(' ');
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
            <View
              style={[
                styles.banner,
                {
                  height: bannerMetrics.height,
                  marginBottom: bannerMetrics.gap,
                  paddingVertical: bannerMetrics.padV,
                  backgroundColor: palette.bannerBg,
                  borderColor: palette.bannerBorder,
                },
              ]}
              accessibilityRole="header"
              accessibilityLabel={`سورة ${surah.name}، رقم ${formatNumber(
                surah.number,
                numeralStyle,
              )}، ${formatVerseCount(surah.verseCount, numeralStyle)}`}
            >
              <StarMark
                size={clamp(Math.round(bannerMetrics.titleSize * 1.15), 14, 24)}
                color={palette.bannerStar}
                secondary={palette.bannerStarSecondary}
                filledCenter={false}
              />
              <Text
                numberOfLines={1}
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
              <View style={[styles.bannerDot, { backgroundColor: palette.bannerMeta }]} />
              <Text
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
              </Text>
            </View>
          ) : null}

          {segment.showsBismillah ? (
            <View
              style={[
                styles.bismillahRow,
                { height: bismillahMetrics.height, marginBottom: bismillahMetrics.gap },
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
                  },
                ]}
              >
                {bismillahText}
              </Text>
            </View>
          ) : null}

          <Text
            allowFontScaling={false}
            style={[
              styles.pageText,
              {
                color: palette.text,
                fontSize: displayedFont,
                lineHeight,
              },
              Platform.OS === 'android' ? styles.pageTextAndroid : null,
            ]}
          >
            {children}
          </Text>
        </View>
      );
    },
    [
      bismillahMetrics,
      bannerMetrics,
      bismillahText,
      displayedFont,
      lineHeight,
      numeralStyle,
      palette,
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
            paddingLeft: geometry.leftPad,
            paddingRight: geometry.rightPad,
            paddingBottom: geometry.bottomPad,
            paddingTop: MUSHAF_PAGE_TOP_PAD,
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.page,
        {
          width: pageWidth,
          height: pageHeight,
          paddingTop: MUSHAF_PAGE_TOP_PAD,
          paddingBottom: geometry.bottomPad,
          paddingLeft: geometry.leftPad,
          paddingRight: geometry.rightPad,
        },
      ]}
    >
      <View style={styles.pageInner}>
        <View
          style={[
            styles.frameOuter,
            {
              borderColor: palette.outerFrame,
              backgroundColor: palette.pageBg,
            },
          ]}
        >
          <View
            style={[
              styles.frameInner,
              {
                borderColor: palette.innerFrame,
                padding: geometry.framePad,
                backgroundColor: palette.pageBg,
              },
            ]}
          >
            <ScrollView
              style={styles.pageScroll}
              contentContainerStyle={styles.pageScrollContent}
              showsVerticalScrollIndicator={false}
              bounces={false}
              overScrollMode="never"
              scrollEnabled={zoomed || overflowing}
              onContentSizeChange={handleContentSizeChange}
            >
              <View>
                {page.segments.map((segment, segmentIndex) =>
                  renderSegment(segment, segmentIndex, page.segments.length),
                )}
              </View>
            </ScrollView>

            {isBookmarked ? (
              <View
                pointerEvents="none"
                style={[styles.bookmarkRibbon, { backgroundColor: palette.innerFrame }]}
              >
                <View style={[styles.bookmarkNotch, { borderTopColor: palette.pageBg }]} />
              </View>
            ) : null}
          </View>
        </View>

        <View
          style={styles.pageNumberBar}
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
      </View>
    </View>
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
  pageScroll: {
    flex: 1,
  },
  pageScrollContent: {
    flexGrow: 0,
  },
  pageText: {
    fontFamily: fontFamily.quran,
    textAlign: 'justify',
    writingDirection: 'rtl',
    includeFontPadding: false,
  },
  pageTextAndroid: {
    textBreakStrategy: 'balanced',
  },
  marker: {
    fontFamily: fontFamily.quran,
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
    includeFontPadding: false,
    width: '100%',
  },
  bookmarkRibbon: {
    position: 'absolute',
    top: 0,
    start: 10,
    width: 12,
    height: 28,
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
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pageNumberBar: {
    height: MUSHAF_PAGE_NUMBER_HEIGHT,
    marginTop: 2,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 6,
  },
  pageNumberLine: {
    flex: 1,
    maxWidth: 72,
    height: StyleSheet.hairlineWidth * 2,
    opacity: 0.55,
  },
  pageNumberPill: {
    minWidth: 38,
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumberText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
    writingDirection: 'ltr',
    includeFontPadding: false,
  },
});
