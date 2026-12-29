import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type TextLayoutEvent } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { fontFamily, useTheme } from '../theme';
import type { NumeralStyle } from '../types';
import { formatNumber } from '../utils/format';
import { buildSegmentTokens, fitMushafPage, formatAyahMarker, normalizeAyahText, type MushafPageContent } from '../utils/mushaf';
import { BISMILLAH_TEXT } from '../services/quranService';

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
}

interface Fit { font: number; leading: number }
// Cache only measurements, never text or page position. Returning to a measured
// page does not restart fitting. Width/height keys keep rotation independent.
const fitCache = new Map<string, Fit>();
const MAX_CACHE = 1200;
const HEIGHT_TOLERANCE = 1;

/** Identical content is used by the visible page and its native sizing probe. */
function PageText({ page, fit, numeralStyle, palette, onHeight, onLines }: {
  page: MushafPageContent; fit: Fit; numeralStyle: NumeralStyle; palette: MushafPalette;
  onHeight?: (height: number) => void;
  onLines?: (index: number, event: TextLayoutEvent) => void;
}) {
  const { font, leading } = fit;
  return <View onLayout={onHeight ? (event) => onHeight(event.nativeEvent.layout.height) : undefined}
    style={{ paddingVertical: Math.max(3, font * 0.22) }}>
    {page.segments.map((segment, index) => <View key={segment.surah.number}
      style={{ marginBottom: index < page.segments.length - 1 ? font * 0.18 : 0 }}>
      {segment.showsBanner ? <View style={[styles.banner, { backgroundColor: palette.bannerBg, paddingVertical: font * 0.12, marginBottom: font * 0.12 }]}>
        <Text allowFontScaling={false} style={{ fontFamily: fontFamily.bold, color: palette.bannerTitle, textAlign: 'center', writingDirection: 'rtl', fontSize: Math.max(8, font * 0.65), includeFontPadding: true }}>سورة {segment.surah.name}</Text>
      </View> : null}
      {segment.showsBismillah ? <Text allowFontScaling={false} style={{
        fontFamily: fontFamily.quran, color: palette.bismillah, fontSize: font * 0.82,
        lineHeight: font * 0.82 * leading, includeFontPadding: true, textAlign: 'center',
        writingDirection: 'rtl', paddingVertical: font * 0.1,
      }}>{normalizeAyahText(BISMILLAH_TEXT)}</Text> : null}
      <Text allowFontScaling={false} textBreakStrategy="simple" android_hyphenationFrequency="none"
        onTextLayout={onLines ? (event) => onLines(index, event) : undefined}
        style={[styles.quran, { color: palette.text, fontSize: font, lineHeight: font * leading,
          paddingTop: font * 0.12, paddingBottom: font * 0.18 }]}>
        {buildSegmentTokens(segment).map((token, tokenIndex) => <React.Fragment key={tokenIndex}>
          {tokenIndex > 0 ? token.kind === 'marker' ? '\u00a0' : ' ' : ''}
          {token.kind === 'marker' ? <Text style={{ color: palette.gold }}>{formatAyahMarker(token.ayahNumber, numeralStyle)}</Text>
            : token.ornate ? <Text style={{ color: palette.gold }}>{token.text}</Text> : token.text}
        </React.Fragment>)}
      </Text>
    </View>)}
  </View>;
}

/**
 * Probe a candidate with Android's actual shaping and layout. The committed
 * page stays visible while this separate, inaccessible measurement is made;
 * overflow is resolved by font fitting, never by hiding/truncating page words.
 */
function NativeProbe({ page, fit, numeralStyle, palette, onMeasure }: {
  page: MushafPageContent; fit: Fit; numeralStyle: NumeralStyle; palette: MushafPalette;
  onMeasure: (height: number, requiredLeading: number, lineCount: number) => void;
}) {
  const heightRef = useRef<number | null>(null);
  const linesRef = useRef(new Map<number, number>());
  const countRef = useRef(new Map<number, number>());
  const frameRef = useRef<number | null>(null);
  const sent = useRef(false);
  const schedule = useCallback(() => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      if (sent.current || heightRef.current == null || linesRef.current.size !== page.segments.length) return;
      sent.current = true;
      onMeasure(heightRef.current, Math.max(1.8, ...linesRef.current.values()),
        [...countRef.current.values()].reduce((sum, count) => sum + count, 0));
    });
  }, [page, onMeasure]);
  useEffect(() => () => { if (frameRef.current != null) cancelAnimationFrame(frameRef.current); }, []);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.probe}>
    <PageText page={page} fit={fit} numeralStyle={numeralStyle} palette={palette}
      onHeight={(height) => { heightRef.current = height; schedule(); }}
      onLines={(index, event) => {
        // Native ascent/descent can exceed the requested line height for Quran
        // combining marks. Increase clearance before accepting this candidate.
        const extent = Math.max(0, ...event.nativeEvent.lines.map((line) => Math.abs(line.ascender) + Math.abs(line.descender)));
        linesRef.current.set(index, (extent + 2) / fit.font);
        countRef.current.set(index, event.nativeEvent.lines.length);
        schedule();
      }} />
  </View>;
}

function FittedText({ page, width, height, numeralStyle, palette }: {
  page: MushafPageContent; width: number; height: number; numeralStyle: NumeralStyle; palette: MushafPalette;
}) {
  const cacheKey = `${page.pageIndex}:${width.toFixed(1)}:${height.toFixed(1)}:${numeralStyle}`;
  const cached = fitCache.get(cacheKey);
  const seed = useMemo(() => Math.min(52, fitMushafPage(page, width, height).fontSize), [page, width, height]);
  const [candidate, setCandidate] = useState<Fit>(cached ?? { font: seed, leading: 1.8 });
  const [visible, setVisible] = useState<Fit>(cached ?? { font: 6, leading: 2.2 });
  const [done, setDone] = useState(!!cached);
  const bounds = useRef({ good: 0, bad: 72, best: null as Fit | null, step: 0, spacing: false });
  const onMeasure = useCallback((measured: number, requiredLeading: number, lineCount: number) => {
    if (done) return;
    if (requiredLeading > candidate.leading + 0.015) {
      setCandidate({ ...candidate, leading: requiredLeading });
      return;
    }
    const state = bounds.current;
    const fits = measured <= height - HEIGHT_TOLERANCE;
    const finish = (fit: Fit) => {
      fitCache.set(cacheKey, fit);
      if (fitCache.size > MAX_CACHE) fitCache.delete(fitCache.keys().next().value!);
      setVisible(fit);
      setDone(true);
    };
    if (state.spacing && state.best) {
      finish(fits ? candidate : state.best);
      return;
    }
    if (fits) {
      if (!state.best) setVisible(candidate);
      state.good = candidate.font; state.best = candidate;
    }
    else state.bad = candidate.font;
    // Width estimates only seed this search. Every accepted font has been
    // measured by native Text inside the actual header/footer-free viewport.
    if ((state.bad - state.good <= 0.12 || state.step >= 16) && state.best) {
      // A wrap changes height by a whole line. Use only modest extra leading
      // to balance that remainder, then validate it natively once more.
      if (fits && lineCount > 0) {
        const extra = Math.min(0.12, Math.max(0, (height - measured - 2) / (lineCount * candidate.font)));
        if (extra > 0.015) {
          state.spacing = true;
          setCandidate({ ...candidate, leading: candidate.leading + extra });
          return;
        }
      }
      finish(state.best);
      return;
    }
    state.step += 1;
    const next = state.good === 0 ? candidate.font / 2 : (state.good + state.bad) / 2;
    setCandidate({ font: next, leading: candidate.leading });
  }, [cacheKey, candidate, done, height]);
  return <View style={styles.fitted}>
    <PageText page={page} fit={visible} numeralStyle={numeralStyle} palette={palette} />
    {!done ? <NativeProbe key={`${candidate.font}:${candidate.leading}`} page={page} fit={candidate}
      numeralStyle={numeralStyle} palette={palette} onMeasure={onMeasure} /> : null}
  </View>;
}

/** Fixed 604-page local text; measurement is isolated from pager state. */
export const MushafPageItem = memo(function MushafPageItem({ page, pageWidth, pageHeight, insets, numeralStyle, isBookmarked, onToggleOverlay }: PageProps) {
  const { isDark } = useTheme();
  const palette = getMushafPalette(isDark);
  const [box, setBox] = useState({ width: 0, height: 0 });
  return <View style={{ width: pageWidth, height: pageHeight, backgroundColor: palette.pageBg,
    paddingTop: insets.top + 3, paddingBottom: insets.bottom + 3,
    paddingLeft: insets.left + 5, paddingRight: insets.right + 5 }}>
    <View style={[styles.frame, { borderColor: palette.outerFrame }]}>
      <View style={styles.meta}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.metaText, { color: palette.text, flex: 1 }]}>سورة {page.firstSurah.name}</Text>
        <Text allowFontScaling={false} style={[styles.metaText, { color: palette.gold }]}>الجزء {formatNumber(page.juz, numeralStyle)}</Text>
        {isBookmarked ? <Text style={{ color: palette.gold }}>◆</Text> : null}
      </View>
      <Pressable onPress={onToggleOverlay} accessible={false} style={styles.viewport}
        onLayout={({ nativeEvent: { layout } }) => setBox((old) =>
          Math.abs(old.width - layout.width) < 0.5 && Math.abs(old.height - layout.height) < 0.5 ? old : { width: layout.width, height: layout.height })}>
        {box.width > 0 && box.height > 0 ? <FittedText
          key={`${page.pageIndex}:${box.width.toFixed(1)}:${box.height.toFixed(1)}:${numeralStyle}`}
          page={page} width={box.width} height={box.height} numeralStyle={numeralStyle} palette={palette} /> : null}
      </Pressable>
      <View style={[styles.footer, { borderTopColor: palette.innerFrame }]}>
        <Text allowFontScaling={false} style={[styles.metaText, { color: palette.gold }]}>{formatNumber(page.pageNumber, numeralStyle)}</Text>
      </View>
    </View>
  </View>;
});

const styles = StyleSheet.create({
  frame: { flex: 1, borderWidth: 1, borderRadius: 6, paddingHorizontal: 9 },
  meta: { height: 24, flexShrink: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  metaText: { fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 18, writingDirection: 'rtl' },
  viewport: { flex: 1, minHeight: 0 },
  fitted: { flex: 1 },
  probe: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  banner: { borderRadius: 10 },
  quran: { fontFamily: fontFamily.quran, textAlign: 'right', writingDirection: 'rtl', includeFontPadding: true, letterSpacing: 0 },
  footer: { height: 24, flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
