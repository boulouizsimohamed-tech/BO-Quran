import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  FadeInDown,
  LinearTransition,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
} from 'react-native-reanimated';
import type { Surah } from '../types';
import { useSettings } from '../context/SettingsContext';
import {
  cardShadow,
  fontFamily,
  radius,
  spacing,
  useTheme,
  useThemeColor,
} from '../theme';
import { formatVerseCount } from '../utils/format';
import { PressableScale } from './PressableScale';
import { CalligraphicSurahName } from './CalligraphicSurahName';
import { ThemedText } from './ThemedText';

export interface SurahCardProps {
  surah: Surah;
  index: number;
  /** This surah is the one loaded in the audio player. */
  isActiveTrack: boolean;
  /** Audio for this surah is currently playing. */
  isPlayingTrack: boolean;
  /** Audio for this surah is loading or buffering. */
  isLoadingTrack: boolean;
  onOpen: (surahNumber: number) => void;
  onToggleAudio: (surahNumber: number) => void;
}

function SurahCardComponent({
  surah,
  index,
  isActiveTrack,
  isPlayingTrack,
  isLoadingTrack,
  onOpen,
  onToggleAudio,
}: SurahCardProps) {
  const { colors, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const { numeralStyle } = useSettings();
  const surface = useThemeColor('surface');
  const accentSoft = useThemeColor('accentSoft');
  const border = useThemeColor('border');
  const accent = useThemeColor('accent');

  const cardStyle = useAnimatedStyle(() => ({
    backgroundColor: isActiveTrack ? accentSoft.value : surface.value,
    borderColor: isActiveTrack ? accent.value : border.value,
  }));

  const playButtonStyle = useAnimatedStyle(() => ({
    backgroundColor: isPlayingTrack ? accent.value : accentSoft.value,
  }));

  // Stagger only the first visible batch; recycled rows appear without delay.
  const entering = FadeInDown.delay(index < 10 ? index * 45 : 0)
    .duration(380)
    .easing(Easing.out(Easing.cubic));

  const playIconColor = isPlayingTrack ? colors.onAccent : colors.accent;

  return (
    <Animated.View entering={entering} layout={LinearTransition.duration(220)}>
      <Animated.View style={[styles.card, cardShadow(isDark), cardStyle]}>
        <PressableScale
          style={styles.main}
          scaleTo={0.98}
          haptic="light"
          onPress={() => onOpen(surah.number)}
          accessibilityRole="button"
          accessibilityLabel={`سورة ${surah.name}، ${surah.revelationLabel}، ${formatVerseCount(surah.verseCount, numeralStyle)}`}
          accessibilityHint="اضغط لفتح السورة للقراءة"
        >
          <CalligraphicSurahName
            name={surah.name}
            tone={isActiveTrack ? 'accent' : 'gold'}
            width={Math.max(104, Math.min(122, windowWidth * 0.31))}
            height={60}
          />
          <View style={styles.info}>
            <ThemedText preset="subtitle" numberOfLines={1} style={styles.name}>
              {surah.name}
            </ThemedText>
            <View style={styles.metaRow}>
              <ThemedText color="gold" style={styles.revelation}>
                {surah.revelationLabel}
              </ThemedText>
              <View style={[styles.dot, { backgroundColor: colors.borderStrong }]} />
              <ThemedText color="textMuted" style={styles.verses}>
                {formatVerseCount(surah.verseCount, numeralStyle)}
              </ThemedText>
            </View>
          </View>
        </PressableScale>

        <PressableScale
          style={styles.playHit}
          scaleTo={0.86}
          haptic="light"
          onPress={() => onToggleAudio(surah.number)}
          accessibilityRole="button"
          accessibilityLabel={
            isPlayingTrack
              ? `إيقاف تلاوة سورة ${surah.name} مؤقتًا`
              : `تشغيل تلاوة سورة ${surah.name}`
          }
        >
          <Animated.View style={[styles.playButton, playButtonStyle]}>
            {isLoadingTrack ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Animated.View key={isPlayingTrack ? 'pause' : 'play'} entering={reducedMotion ? undefined : ZoomIn.duration(170)}>
                <Ionicons
                  name={isPlayingTrack ? 'pause' : 'play'}
                  size={19}
                  color={playIconColor}
                  style={isPlayingTrack ? undefined : styles.playGlyph}
                />
              </Animated.View>
            )}
          </Animated.View>
        </PressableScale>
      </Animated.View>
    </Animated.View>
  );
}

export const SurahCard = memo(SurahCardComponent);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  main: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  info: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  name: {
    fontFamily: fontFamily.semibold,
    fontSize: 18,
    lineHeight: 28,
  },
  metaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  revelation: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  verses: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 18,
  },
  playHit: {
    marginEnd: spacing.sm,
    borderRadius: radius.pill,
  },
  playButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: {
    marginLeft: 2,
  },
});
