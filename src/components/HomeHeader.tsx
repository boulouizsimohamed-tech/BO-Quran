import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle } from 'react-native-reanimated';
import type { LastRead, ReadingBookmark, Surah } from '../types';
import { useSettings } from '../context/SettingsContext';
import { fontFamily, layout, radius, spacing, useThemeColor } from '../theme';
import { formatNumber } from '../utils/format';
import { LastReadCard } from './LastReadCard';
import { SearchBar } from './SearchBar';
import { ThemedText } from './ThemedText';

export interface HomeHeaderProps {
  query: string;
  onChangeQuery: (value: string) => void;
  lastRead: LastRead | null;
  /** Saved bookmark ribbon for the current page, when present. */
  bookmark?: ReadingBookmark | null;
  /** Surah owning the bookmark (for its name and verse count). */
  bookmarkSurah?: Surah;
  /** Surah to resume (bookmarked surah, last read, or Al-Fatiha on first launch). */
  resumeSurah: Surah;
  onResume: () => void;
  /** Number of surahs matching the current search. */
  resultCount: number;
  /** Hide the hero card while searching so results stay close to the field. */
  showLastRead: boolean;
}

/**
 * Scrollable header of the home list: greeting, search, "last read" card and
 * the section heading. Kept as a stable component so the search input never
 * remounts (and never loses focus) while typing.
 */
export function HomeHeader({
  query,
  onChangeQuery,
  lastRead,
  bookmark = null,
  bookmarkSurah,
  resumeSurah,
  onResume,
  resultCount,
  showLastRead,
}: HomeHeaderProps) {
  const surfaceAlt = useThemeColor('surfaceAlt');
  const countStyle = useAnimatedStyle(() => ({ backgroundColor: surfaceAlt.value }));
  const { numeralStyle } = useSettings();
  const searching = query.trim().length > 0;

  return (
    <View style={styles.container}>
      <Animated.View
        entering={FadeInDown.delay(40).duration(420).easing(Easing.out(Easing.cubic))}
      >
        <ThemedText preset="display" style={styles.title}>
          القرآن الكريم
        </ThemedText>
        <ThemedText color="textMuted" style={styles.subtitle}>
          اقرأ واستمع وتدبّر… على سكينة
        </ThemedText>
      </Animated.View>

      <SearchBar
        value={query}
        onChangeText={onChangeQuery}
        placeholder="ابحث عن سورة بالاسم أو الرقم…"
        accessibilityLabel="البحث عن سورة"
        style={styles.search}
      />

      {showLastRead ? (
        <LastReadCard
          surah={resumeSurah}
          lastRead={lastRead}
          bookmark={bookmark}
          bookmarkedSurah={bookmarkSurah}
          onResume={onResume}
        />
      ) : null}

      <View style={styles.sectionRow}>
        <ThemedText preset="subtitle" style={styles.sectionTitle}>
          {searching ? 'نتائج البحث' : 'سور القرآن الكريم'}
        </ThemedText>
        <Animated.View style={[styles.countPill, countStyle]}>
          <ThemedText color="textMuted" style={styles.countText}>
            {searching
              ? `${formatNumber(resultCount, numeralStyle)} سورة`
              : `${formatNumber(114, numeralStyle)} سورة`}
          </ThemedText>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
  },
  title: {
    fontFamily: fontFamily.extrabold,
    fontSize: 28,
    lineHeight: 42,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 13.5,
    lineHeight: 22,
    marginTop: 2,
  },
  search: {
    marginTop: spacing.lg,
  },
  sectionRow: {
    marginTop: spacing['2xl'],
    marginBottom: spacing.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 28,
  },
  countPill: {
    paddingHorizontal: spacing.md,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
  },
});
