import React, { memo } from 'react';
import { ActivityIndicator, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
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
import { SurahCalligraphyAvatar } from './SurahCalligraphyAvatar';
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

  // Stagger only the first visible batch; recycled rows appear without delay.
  const entering = FadeInDown.delay(index < 10 ? index * 45 : 0)
    .duration(380)
    .easing(Easing.out(Easing.cubic));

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
          <SurahCalligraphyAvatar surahId={surah.number} name={surah.name} size={windowWidth < 350 ? 68 : 72} />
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
          <View style={[styles.playButton, { borderColor: isActiveTrack ? colors.accent : 'transparent' }]}>
            <Image source={surah.revelationPlace === 'madinah'
              ? require('../../assets/sakina_madaniya.png') : require('../../assets/sakina_makkiya.png')}
              style={{ width: 46, height: 46 }} resizeMode="contain" accessible={false} />
            {isLoadingTrack ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.accent} />
              : isPlayingTrack ? <View style={{ position: 'absolute', bottom: 0, right: -2, backgroundColor: colors.accent, borderRadius: 8 }}>
                <Ionicons name="pause" size={13} color={colors.onAccent} />
              </View> : null}
          </View>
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
    marginEnd: spacing.xs,
    borderRadius: radius.pill,
  },
  playButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
