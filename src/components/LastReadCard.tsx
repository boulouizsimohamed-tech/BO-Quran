import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, FadeInDown } from 'react-native-reanimated';
import type { LastRead, ReadingBookmark, Surah } from '../types';
import { useSettings } from '../context/SettingsContext';
import { cardShadow, fontFamily, radius, spacing, useTheme } from '../theme';
import { clamp, formatNumber, formatVerseCount } from '../utils/format';
import { PressableScale } from './PressableScale';
import { StarMark } from './Ornament';

export interface LastReadCardProps {
  /** Fallback surah to resume (or Al-Fatiha when the user has not read anything yet). */
  surah: Surah;
  /** Null when this is the very first visit. */
  lastRead: LastRead | null;
  /** Explicit bookmark ribbon; takes priority and jumps to the exact saved page. */
  bookmark?: ReadingBookmark | null;
  /** Surah owning the bookmark. */
  bookmarkedSurah?: Surah;
  onResume: () => void;
}

const ON_EMERALD = '#FFFFFF';
const GOLD_LIGHT = '#F5DC9A';

/**
 * Hero "continue reading" card. Always emerald so it anchors the light and
 * dark themes alike; a geometric star watermark keeps it feeling crafted.
 */
export function LastReadCard({
  surah,
  lastRead,
  bookmark = null,
  bookmarkedSurah,
  onResume,
}: LastReadCardProps) {
  const { isDark } = useTheme();
  const { numeralStyle } = useSettings();

  const activeBookmark = bookmark && bookmarkedSurah ? bookmark : null;
  const displaySurah = activeBookmark && bookmarkedSurah ? bookmarkedSurah : surah;
  const bookmarkAyah = activeBookmark
    ? clamp(activeBookmark.ayahNumber, 1, displaySurah.verseCount)
    : 1;
  const hasResume = activeBookmark != null || lastRead != null;

  const label = hasResume ? 'متابعة القراءة' : 'ابدأ رحلتك مع القرآن';
  const buttonLabel = hasResume ? 'متابعة' : 'ابدأ الآن';
  const meta = activeBookmark
    ? `علامة التوقف • الصفحة ${formatNumber(
        activeBookmark.pageNumber,
        numeralStyle,
      )} • الآية ${formatNumber(bookmarkAyah, numeralStyle)} • ${displaySurah.revelationLabel}`
    : lastRead
      ? `الآية ${formatNumber(
          Math.min(lastRead.ayahNumber, surah.verseCount),
          numeralStyle,
        )} من ${formatNumber(surah.verseCount, numeralStyle)} • ${surah.revelationLabel}`
      : `${surah.revelationLabel} • ${formatVerseCount(surah.verseCount, numeralStyle)}`;

  const accessibilityLabel = activeBookmark
    ? `متابعة القراءة من علامة التوقف: سورة ${displaySurah.name}، الصفحة ${formatNumber(
        activeBookmark.pageNumber,
        numeralStyle,
      )}، الآية ${formatNumber(bookmarkAyah, numeralStyle)}`
    : lastRead
      ? `متابعة القراءة من سورة ${surah.name}، الآية ${formatNumber(
          lastRead.ayahNumber,
          numeralStyle,
        )}`
      : `ابدأ القراءة من سورة ${surah.name}`;

  const gradient = isDark
    ? (['#0F766E', '#0C5952', '#0B3F3C'] as const)
    : (['#119488', '#0F766E', '#0B5A54'] as const);

  return (
    <Animated.View
      entering={FadeInDown.delay(80).duration(480).easing(Easing.out(Easing.cubic))}
      style={[styles.wrapper, cardShadow(true)]}
    >
      <PressableScale
        scaleTo={0.98}
        haptic="light"
        onPress={onResume}
        style={styles.pressable}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        <LinearGradient
          colors={gradient}
          locations={[0, 0.55, 1]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.gradient}
        >
          {/* Decorative geometry */}
          <View style={styles.watermark} pointerEvents="none">
            <StarMark size={186} color="rgba(255,255,255,0.75)" secondary={GOLD_LIGHT} />
          </View>
          <View style={styles.glow} pointerEvents="none" />

          <View style={styles.labelRow}>
            <View
              style={[
                styles.labelPill,
                activeBookmark ? styles.labelPillBookmark : null,
              ]}
            >
              <Ionicons
                name={activeBookmark ? 'bookmark' : 'book-outline'}
                size={14}
                color={GOLD_LIGHT}
              />
              <Text style={styles.labelText}>{label}</Text>
            </View>
          </View>

          <Text style={styles.surahName} numberOfLines={1}>
            سورة {displaySurah.name}
          </Text>
          <Text style={styles.meta}>{meta}</Text>

          <View style={styles.footer}>
            <View style={styles.button}>
              <Text style={styles.buttonText}>{buttonLabel}</Text>
              <Ionicons name="arrow-back" size={16} color="#0B5F59" />
            </View>
            <Text style={styles.poetic}>﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾</Text>
          </View>
        </LinearGradient>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: radius['2xl'] + 2,
    marginTop: spacing.lg,
  },
  pressable: {
    borderRadius: radius['2xl'] + 2,
  },
  gradient: {
    borderRadius: radius['2xl'] + 2,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  watermark: {
    position: 'absolute',
    left: -38,
    top: -22,
    opacity: 0.15,
    transform: [{ rotate: '-8deg' }],
  },
  glow: {
    position: 'absolute',
    left: -60,
    bottom: -90,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(245, 220, 154, 0.10)',
  },
  labelRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
  },
  labelPill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(8, 47, 44, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(245, 220, 154, 0.28)',
  },
  labelPillBookmark: {
    backgroundColor: 'rgba(245, 220, 154, 0.18)',
    borderColor: 'rgba(245, 220, 154, 0.6)',
  },
  labelText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.92)',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  surahName: {
    fontFamily: fontFamily.extrabold,
    fontSize: 26,
    lineHeight: 42,
    color: ON_EMERALD,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: spacing.md,
  },
  meta: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: 2,
  },
  footer: {
    marginTop: spacing.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: spacing.lg,
    height: 40,
    borderRadius: radius.pill,
    shadowColor: '#04201E',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  buttonText: {
    fontFamily: fontFamily.bold,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#0B5F59',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  poetic: {
    flexShrink: 1,
    fontFamily: fontFamily.quran,
    fontSize: 15,
    lineHeight: 28,
    color: 'rgba(255, 255, 255, 0.62)',
    textAlign: 'left',
    writingDirection: 'rtl',
  },
});
