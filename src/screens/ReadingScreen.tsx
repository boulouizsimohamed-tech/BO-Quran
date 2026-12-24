import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type ListViewToken,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AyahRow } from '../components/AyahRow';
import { BismillahHeader } from '../components/BismillahHeader';
import { OrnamentDivider, SurahBadge } from '../components/Ornament';
import { PressableScale } from '../components/PressableScale';
import { ThemedText } from '../components/ThemedText';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  fontFamily,
  radius,
  spacing,
  useTheme,
  useThemeColor,
} from '../theme';
import type { Ayah } from '../types';
import {
  clamp,
  formatVerseCount,
  toArabicDigits,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

export interface ReadingScreenProps {
  surahNumber: number;
  /** Verse to bring into view when the surah opens (1 = beginning). */
  startAyah: number;
  /** Returns to the surah index. */
  onBack: () => void;
  /** Shared value (0 visible → 1 hidden) driven by scroll to tuck chrome away. */
  chromeHidden: SharedValue<number>;
}

const HEADER_BAR_HEIGHT = 56;
const SAVE_DEBOUNCE_MS = 320;
const MAX_SCROLL_RETRIES = 5;

interface PendingPosition {
  surahNumber: number;
  ayahNumber: number;
}

/**
 * Mushaf reading screen.
 *
 *  - continuous, distraction-free verses in Amiri Quran with ornate markers
 *  - ornate basmala opener for every surah except At-Tawbah (and Al-Fatiha,
 *    whose basmala is its first verse rendered as an ornate verse)
 *  - tapping a verse highlights it with a soft pulse
 *  - scrolling down tucks the header (and the mini player) away; scrolling up
 *    or reaching the top brings them back
 *  - A− / A+ font-size controls
 *  - remembers the last visible verse (debounced) and resumes there
 */
export function ReadingScreen({
  surahNumber,
  startAyah,
  onBack,
  chromeHidden,
}: ReadingScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { data, bismillahText } = useQuran();
  const {
    fontSize,
    canIncreaseFont,
    canDecreaseFont,
    increaseFontSize,
    decreaseFontSize,
    setLastRead,
  } = useSettings();

  const surah = data?.surahs[surahNumber - 1];
  const verseCount = surah?.verseCount ?? 0;
  const initialAyah = surah ? clamp(Math.round(startAyah) || 1, 1, surah.verseCount) : 1;

  const headerHeight = insets.top + HEADER_BAR_HEIGHT;
  const background = useThemeColor('background');
  const border = useThemeColor('border');

  /* ------------------------------- Refs -------------------------------- */
  const listRef = useRef<FlatList<Ayah>>(null);
  const lastOffsetRef = useRef(0);
  const chromeHiddenRef = useRef(0);
  const programmaticUntilRef = useRef(0);
  const scrollRetryRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const surahNumberRef = useRef(surahNumber);
  surahNumberRef.current = surahNumber;
  const verseCountRef = useRef(verseCount);
  verseCountRef.current = verseCount;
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
      const entry: PendingPosition = { surahNumber: surahNumberRef.current, ayahNumber };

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

      pendingSaveRef.current = entry;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        flushPending();
      }, SAVE_DEBOUNCE_MS);
    },
    [flushPending],
  );

  const recordPositionRef = useRef(recordPosition);
  recordPositionRef.current = recordPosition;

  /* ---------------------------- Chrome hiding --------------------------- */
  const setChromeHidden = useCallback(
    (hidden: boolean) => {
      const next = hidden ? 1 : 0;
      if (chromeHiddenRef.current === next) return;
      chromeHiddenRef.current = next;
      chromeHidden.value = withTiming(next, {
        duration: hidden ? 190 : 240,
        easing: hidden ? Easing.out(Easing.quad) : Easing.out(Easing.cubic),
      });
    },
    [chromeHidden],
  );

  /* --------------------------- Surah lifecycle -------------------------- */
  useEffect(() => {
    if (!surah) return;

    // Persist any pending verse from the previous surah, then mark this one
    // as the last-read surah right away (so the home card updates instantly).
    flushPending();
    recordPosition(initialAyah, true);

    scrollRetryRef.current = 0;
    lastOffsetRef.current = 0;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    chromeHiddenRef.current = 0;
    chromeHidden.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.quad) });
    // `initialAyah` intentionally belongs to the surah change only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surahNumber, surah]);

  // Bring the requested verse into view after the list has mounted/laid out.
  useEffect(() => {
    if (!surah || initialAyah <= 1) return undefined;

    const timer = setTimeout(() => {
      const list = listRef.current;
      if (!list) return;
      programmaticUntilRef.current = Date.now() + 520;
      // `viewOffset` pulls the target up so it lands just below the floating header.
      list.scrollToIndex({
        index: initialAyah - 1,
        animated: false,
        viewPosition: 0,
        viewOffset: headerHeight + spacing.sm,
      });
    }, 150);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surahNumber, surah]);

  // Flush the debounced position and restore chrome when leaving the reader.
  useEffect(
    () => () => {
      flushPending();
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      chromeHidden.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) });
    },
    [chromeHidden, flushPending],
  );

  /* ----------------------------- Scrolling ------------------------------ */
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      const previous = lastOffsetRef.current;
      lastOffsetRef.current = y;

      // Ignore the programmatic jump to the resumed verse.
      if (Date.now() < programmaticUntilRef.current) return;

      if (y <= 16) {
        setChromeHidden(false);
        return;
      }

      const delta = y - previous;
      if (delta > 10) setChromeHidden(true);
      else if (delta < -10) setChromeHidden(false);
    },
    [setChromeHidden],
  );

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number }) => {
      if (scrollRetryRef.current >= MAX_SCROLL_RETRIES) return;
      scrollRetryRef.current += 1;

      const list = listRef.current;
      if (!list) return;

      const maxIndex = Math.max(0, verseCountRef.current - 1);
      const index = clamp(info.index, 0, maxIndex);
      const estimatedOffset = Math.max(0, Math.round(info.averageItemLength * index));

      // Jump near the estimate so the target row enters the render window,
      // then retry the precise scrollToIndex on the next frame.
      programmaticUntilRef.current = Date.now() + 700;
      list.scrollToOffset({ offset: estimatedOffset, animated: false });

      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        programmaticUntilRef.current = Date.now() + 420;
        listRef.current?.scrollToIndex({
          index,
          animated: false,
          viewPosition: 0,
          viewOffset: headerHeight + spacing.sm,
        });
      }, 90);
    },
    [headerHeight],
  );

  /* --------------------------- Verse tracking --------------------------- */
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 35, minimumViewTime: 80 }).current;

  const onViewableItemsChanged = useRef(
    (info: { viewableItems: ListViewToken[] }) => {
      const visible = info.viewableItems.filter(
        (token): token is ListViewToken & { item: Ayah } =>
          token.isViewable && token.item != null,
      );
      if (visible.length === 0) return;

      let first = visible[0];
      for (const token of visible) {
        if ((token.index ?? Number.MAX_SAFE_INTEGER) < (first.index ?? Number.MAX_SAFE_INTEGER)) {
          first = token;
        }
      }
      const ayahNumber = first.item.numberInSurah;
      recordPositionRef.current(ayahNumber, false);
    },
  ).current;

  /* ------------------------------ Selection ----------------------------- */
  const [selectedAyah, setSelectedAyah] = useState<number | null>(null);

  useEffect(() => {
    setSelectedAyah(null);
  }, [surahNumber]);

  const handleAyahPress = useCallback((ayahNumber: number) => {
    triggerHaptic('selection');
    setSelectedAyah((previous) => (previous === ayahNumber ? null : ayahNumber));
  }, []);

  /* ----------------------------- Animations ----------------------------- */
  const rootStyle = useAnimatedStyle(() => ({
    backgroundColor: background.value,
  }));

  const headerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(chromeHidden.value, [0, 1], [0, -(headerHeight + 6)]) },
    ],
    backgroundColor: background.value,
    borderBottomColor: border.value,
  }));

  /* ------------------------------ Rendering ----------------------------- */
  const listHeader = useMemo(() => {
    if (!surah) return undefined;
    const showsSeparateBismillah = surah.number !== 1 && surah.number !== 9;

    return (
      <View style={styles.listHeader}>
        <View style={styles.opener}>
          <SurahBadge number={surah.number} size={56} />
          <ThemedText style={styles.openerTitle}>سورة {surah.name}</ThemedText>
          <View style={styles.openerMetaRow}>
            <ThemedText color="gold" style={styles.openerMetaGold}>
              {surah.revelationLabel}
            </ThemedText>
            <View style={[styles.openerDot, { backgroundColor: colors.borderStrong }]} />
            <ThemedText color="textMuted" style={styles.openerMeta}>
              {formatVerseCount(surah.verseCount)}
            </ThemedText>
          </View>
        </View>

        {showsSeparateBismillah ? (
          <BismillahHeader text={bismillahText} fontSize={fontSize} />
        ) : (
          <View style={styles.ornamentOnly}>
            <OrnamentDivider color={colors.gold} width={220} />
          </View>
        )}
      </View>
    );
  }, [bismillahText, colors.borderStrong, colors.gold, fontSize, surah]);

  const listFooter = useMemo(() => {
    if (!surah) return undefined;
    return (
      <View style={[styles.footer, { paddingBottom: insets.bottom + 140 }]}>
        <OrnamentDivider color={colors.gold} width={200} />
        <ThemedText color="textMuted" align="center" style={styles.footerText}>
          تمّت سورة {surah.name}
        </ThemedText>
      </View>
    );
  }, [colors.gold, insets.bottom, surah]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Ayah>) => (
      <AyahRow
        ayah={item}
        fontSize={fontSize}
        selected={selectedAyah === item.numberInSurah}
        ornate={surahNumber === 1 && item.numberInSurah === 1}
        onPress={handleAyahPress}
      />
    ),
    [fontSize, handleAyahPress, selectedAyah, surahNumber],
  );

  const headerContent = surah ? (
    <View style={styles.headerBar}>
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

  return (
    <Animated.View style={[styles.root, rootStyle]}>
      {surah ? (
        <>
          <FlatList
            key={surah.number}
            ref={listRef}
            data={surah.ayahs}
            keyExtractor={(item) => String(item.numberInSurah)}
            renderItem={renderItem}
            ListHeaderComponent={listHeader}
            ListFooterComponent={listFooter}
            contentContainerStyle={{ paddingTop: headerHeight + spacing.xs }}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            updateCellsBatchingPeriod={50}
            windowSize={11}
            removeClippedSubviews={false}
          />

          <Animated.View
            style={[
              styles.header,
              { height: headerHeight, paddingTop: insets.top },
              headerStyle,
            ]}
          >
            {headerContent}
          </Animated.View>
        </>
      ) : (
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
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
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
    paddingHorizontal: spacing.md,
    gap: spacing.sm + 2,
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
  listHeader: {
    paddingBottom: spacing.sm,
  },
  opener: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  openerTitle: {
    fontFamily: fontFamily.extrabold,
    fontSize: 26,
    lineHeight: 44,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  openerMetaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
    marginTop: 1,
  },
  openerMetaGold: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
  },
  openerDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
  },
  openerMeta: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
  },
  ornamentOnly: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  footer: {
    alignItems: 'center',
    paddingTop: spacing['2xl'],
    gap: spacing.sm,
  },
  footerText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 22,
    letterSpacing: 0.2,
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
