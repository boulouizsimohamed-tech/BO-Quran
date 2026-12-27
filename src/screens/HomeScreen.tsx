import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioState } from '../context/AudioContext';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  fontFamily,
  layout,
  radius,
  spacing,
  useTheme,
  useThemeColor,
} from '../theme';
import type { Surah } from '../types';
import { clamp, formatNumber, normalizeArabic, toWesternDigits } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { HomeHeader } from '../components/HomeHeader';
import { HomeSkeleton } from '../components/Skeleton';
import { PressableScale } from '../components/PressableScale';
import { StarMark } from '../components/Ornament';
import { SurahCard } from '../components/SurahCard';
import { ThemedText } from '../components/ThemedText';

export interface HomeScreenProps {
  /** Opens the mushaf at the given surah (and optional verse / saved page). */
  onOpenSurah: (surahNumber: number, startAyah?: number, startPageIndex?: number) => void;
  /** Opens the reciter picker bottom sheet (owned by the navigator). */
  onOpenReciters: () => void;
  /** Opens the settings screen. */
  onOpenSettings: () => void;
}

const EMPTY_SURAHS: Surah[] = [];

/* -------------------------------------------------------------------------- */
/*  Top bar: brand, reciter pill, theme toggle                                */
/* -------------------------------------------------------------------------- */

interface HomeTopBarProps {
  onOpenReciters: () => void;
  onOpenSettings: () => void;
}

function HomeTopBar({ onOpenReciters, onOpenSettings }: HomeTopBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();
  const { reciter, isRecitersLoading } = useSettings();

  const iconRotation = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const topSurface = useThemeColor('surface');
  const topBorder = useThemeColor('border');
  const buttonSurfaceStyle = useAnimatedStyle(() => ({
    backgroundColor: topSurface.value,
    borderColor: topBorder.value,
  }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${iconRotation.value}deg` }],
  }));

  const handleToggleTheme = (event: { nativeEvent: { pageX: number; pageY: number } }) => {
    if (!reducedMotion) {
      iconRotation.value = withTiming(iconRotation.value + 180, {
        duration: 460,
        easing: Easing.inOut(Easing.cubic),
      });
    }
    toggleTheme({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  };

  return (
    <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.brand}>
        <StarMark size={30} />
        <View style={styles.brandText}>
          <ThemedText style={styles.brandName}>سَكِينَة</ThemedText>
          <ThemedText color="textMuted" style={styles.brandTagline}>
            طمأنينة تتلى
          </ThemedText>
        </View>
      </View>

      <View style={styles.topActions}>
        <PressableScale
          onPress={onOpenReciters}
          scaleTo={0.96}
          haptic="light"
          style={[
            styles.reciterPill,
            buttonSurfaceStyle,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`القارئ الحالي: ${reciter.name}. اضغط لتغيير القارئ`}
        >
          {isRecitersLoading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons name="mic-outline" size={15} color={colors.accent} />
          )}
          <ThemedText numberOfLines={1} style={styles.reciterPillText}>
            {reciter.name}
          </ThemedText>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </PressableScale>

        <PressableScale
          onPress={handleToggleTheme}
          scaleTo={0.86}
          style={[
            styles.iconButton,
            buttonSurfaceStyle,
          ]}
          accessibilityRole="button"
          accessibilityLabel={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
        >
          <Animated.View style={iconStyle}>
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={19}
              color={isDark ? colors.gold : colors.accent}
            />
          </Animated.View>
        </PressableScale>

        <PressableScale
          onPress={onOpenSettings}
          scaleTo={0.86}
          haptic="light"
          style={[
            styles.iconButton,
            buttonSurfaceStyle,
          ]}
          accessibilityRole="button"
          accessibilityLabel="فتح الإعدادات"
        >
          <Ionicons name="settings-outline" size={18} color={colors.textSecondary} />
        </PressableScale>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Home screen                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Surah index: searchable, animated list of the 114 surahs with a "continue
 * reading" hero card, a reciter selector and a theme toggle.
 */
export function HomeScreen({
  onOpenSurah,
  onOpenReciters,
  onOpenSettings,
}: HomeScreenProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { status, data, error, reload } = useQuran();
  const { lastRead, bookmark, numeralStyle } = useSettings();
  const audio = useAudioState();

  const compactLandscape = windowWidth > windowHeight;
  const listBottomPadding =
    insets.bottom +
    layout.miniPlayerOffset +
    (compactLandscape ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) +
    36;

  const [query, setQuery] = useState('');

  const background = useThemeColor('background');
  const rootStyle = useAnimatedStyle(() => ({
    backgroundColor: background.value,
  }));

  const surahs = data?.surahs ?? EMPTY_SURAHS;

  const filteredSurahs = useMemo(() => {
    const normalizedQuery = normalizeArabic(toWesternDigits(query));
    if (!normalizedQuery) return surahs;

    return surahs.filter((surah) => {
      if (normalizeArabic(surah.name).includes(normalizedQuery)) return true;
      if (surah.englishName.toLowerCase().includes(normalizedQuery)) return true;
      // Numeric search: "2" or "٢" narrows down by surah number.
      if (/^[0-9]+$/.test(normalizedQuery) && String(surah.number).startsWith(normalizedQuery)) {
        return true;
      }
      return false;
    });
  }, [query, surahs]);

  const searching = query.trim().length > 0;

  const bookmarkedSurah =
    bookmark != null ? surahs[bookmark.surahNumber - 1] : undefined;
  const resumeSurah =
    bookmarkedSurah ?? surahs[(lastRead?.surahNumber ?? 1) - 1] ?? surahs[0];
  const resumeAyah =
    bookmark != null && bookmarkedSurah
      ? clamp(bookmark.ayahNumber, 1, bookmarkedSurah.verseCount)
      : lastRead && resumeSurah
        ? clamp(lastRead.ayahNumber, 1, resumeSurah.verseCount)
        : 1;

  const handleResume = useCallback(() => {
    if (!resumeSurah) return;
    triggerHaptic('light');
    if (bookmark && bookmarkedSurah) {
      onOpenSurah(
        bookmarkedSurah.number,
        clamp(bookmark.ayahNumber, 1, bookmarkedSurah.verseCount),
        bookmark.pageIndex,
      );
      return;
    }
    onOpenSurah(resumeSurah.number, resumeAyah);
  }, [bookmark, bookmarkedSurah, onOpenSurah, resumeAyah, resumeSurah]);

  const handleOpenCard = useCallback(
    (surahNumber: number) => {
      onOpenSurah(surahNumber, 1);
    },
    [onOpenSurah],
  );

  const handleToggleAudio = useCallback(
    (surahNumber: number) => {
      const isSameTrack = audio.currentSurahNumber === surahNumber;
      if (isSameTrack && audio.status !== 'idle' && audio.status !== 'error') {
        void audio.togglePlayPause();
        return;
      }
      // New track (or retry after an error): start streaming from the beginning.
      void audio.playSurah(surahNumber, { forceReload: isSameTrack });
    },
    [audio],
  );

  const renderSurah = useCallback(
    ({ item }: ListRenderItemInfo<Surah>) => {
      const isActive = audio.currentSurahNumber === item.number;
      const isPlaying =
        isActive && audio.status === 'playing' && !audio.isBuffering;
      const isLoading =
        isActive &&
        (audio.status === 'loading' || (audio.status === 'playing' && audio.isBuffering));

      return (
        <View style={styles.listColumn}>
          <SurahCard
            surah={item}
            index={item.number - 1}
            isActiveTrack={isActive && audio.status !== 'idle'}
            isPlayingTrack={isPlaying}
            isLoadingTrack={isLoading}
            onOpen={handleOpenCard}
            onToggleAudio={handleToggleAudio}
          />
        </View>
      );
    },
    [audio.currentSurahNumber, audio.isBuffering, audio.status, handleOpenCard, handleToggleAudio],
  );

  const handleClearSearch = useCallback(() => setQuery(''), []);

  return (
    <Animated.View
      style={[
        styles.root,
        rootStyle,
        { paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      <HomeTopBar onOpenReciters={onOpenReciters} onOpenSettings={onOpenSettings} />

      {status === 'loading' ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.skeletonScroll}
          pointerEvents="none"
        >
          <HomeSkeleton />
        </ScrollView>
      ) : status === 'error' || !data ? (
        <Animated.View
          entering={FadeInDown.duration(360).easing(Easing.out(Easing.cubic))}
          style={styles.stateBox}
        >
          <View style={[styles.stateIcon, { backgroundColor: colors.errorSoft }]}>
            <Ionicons name="cloud-offline-outline" size={32} color={colors.error} />
          </View>
          <ThemedText preset="title" align="center" style={styles.stateTitle}>
            تعذّر تحميل المصحف
          </ThemedText>
          <ThemedText color="textMuted" align="center" style={styles.stateText}>
            {error ?? 'حدث خطأ غير متوقع أثناء قراءة نص القرآن من الملف المرفق.'}
          </ThemedText>
          <PressableScale
            onPress={reload}
            scaleTo={0.95}
            haptic="light"
            style={[styles.stateButton, { backgroundColor: colors.accent }]}
            accessibilityRole="button"
            accessibilityLabel="إعادة محاولة تحميل المصحف"
          >
            <Ionicons name="refresh" size={17} color={colors.onAccent} />
            <ThemedText style={[styles.stateButtonText, { color: colors.onAccent }]}>
              إعادة المحاولة
            </ThemedText>
          </PressableScale>
        </Animated.View>
      ) : (
        <FlatList
          data={filteredSurahs}
          keyExtractor={(item) => String(item.number)}
          renderItem={renderSurah}
          ListHeaderComponent={
            <HomeHeader
              query={query}
              onChangeQuery={setQuery}
              lastRead={lastRead}
              bookmark={bookmark}
              bookmarkSurah={bookmarkedSurah}
              resumeSurah={resumeSurah}
              onResume={handleResume}
              resultCount={filteredSurahs.length}
              showLastRead={!searching}
            />
          }
          ListEmptyComponent={
            <Animated.View entering={FadeInDown.duration(300)} style={styles.stateBox}>
              <View style={[styles.stateIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="search-outline" size={30} color={colors.accent} />
              </View>
              <ThemedText preset="title" align="center" style={styles.stateTitle}>
                لا توجد سورة مطابقة
              </ThemedText>
              <ThemedText color="textMuted" align="center" style={styles.stateText}>
                جرّب البحث باسم السورة أو برقمها، مثل «الكهف» أو «
                {formatNumber(18, numeralStyle)}»
              </ThemedText>
              <PressableScale
                onPress={handleClearSearch}
                scaleTo={0.95}
                haptic="light"
                style={[styles.stateButton, { backgroundColor: colors.accent }]}
                accessibilityRole="button"
                accessibilityLabel="مسح البحث"
              >
                <Ionicons name="close-circle" size={17} color={colors.onAccent} />
                <ThemedText style={[styles.stateButtonText, { color: colors.onAccent }]}>
                  مسح البحث
                </ThemedText>
              </PressableScale>
            </Animated.View>
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: listBottomPadding },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={40}
          windowSize={9}
          removeClippedSubviews={false}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  brand: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm + 2,
    flexShrink: 0,
  },
  brandText: {
    alignItems: 'flex-end',
  },
  brandName: {
    fontFamily: fontFamily.extrabold,
    fontSize: 20,
    lineHeight: 28,
  },
  brandTagline: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    marginTop: -2,
  },
  topActions: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  reciterPill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 152,
    flexShrink: 1,
    minWidth: 0,
  },
  reciterPillText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
    flexShrink: 1,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  skeletonScroll: {
    paddingBottom: 120,
  },
  listContent: {
    paddingTop: spacing.xs,
    flexGrow: 1,
  },
  listColumn: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing['3xl'],
    paddingVertical: spacing['4xl'],
  },
  stateIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  stateTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 19,
    lineHeight: 30,
  },
  stateText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 22,
    marginTop: spacing.xs,
    maxWidth: 300,
  },
  stateButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    marginTop: spacing.xl,
  },
  stateButtonText: {
    fontFamily: fontFamily.bold,
    fontSize: 13.5,
    lineHeight: 22,
    textAlign: 'center',
  },
});
