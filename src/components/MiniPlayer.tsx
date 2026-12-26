import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioState } from '../context/AudioContext';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  cardShadow,
  darkColors,
  fontFamily,
  layout,
  lightColors,
  radius,
  useTheme,
} from '../theme';
import { findNextAvailableSurah, findPreviousAvailableSurah } from '../services/audioService';
import {
  formatPlaybackRate,
  formatSleepRemaining,
} from '../utils/audioUi';
import { formatNumber } from '../utils/format';
import { AudioWave } from './AudioWave';
import { PlayerProgressBar } from './PlayerProgressBar';
import { PressableScale } from './PressableScale';
import { SeekBar } from './SeekBar';
import { ThemedText } from './ThemedText';

export interface MiniPlayerProps {
  /** Opens the full-screen player. */
  onOpen: () => void;
  /** Skips to the next available surah (RTL: to the left). */
  onNext: () => void;
  /** Skips to the previous available surah (RTL: to the right). */
  onPrevious: () => void;
}

const GLASS_LIGHT = 'rgba(255, 255, 255, 0.78)';
const GLASS_DARK = 'rgba(15, 25, 45, 0.80)';

const SHOW_SPRING = { damping: 20, stiffness: 180, mass: 0.85 } as const;
const HIDE_SPRING = { damping: 22, stiffness: 210, mass: 0.8 } as const;

const HIDDEN_OFFSET = 180;

/**
 * Floating mini audio player. Appears above the home list, settings and the
 * Mushaf reader whenever a surah is loaded (playing, paused or loading) and
 * closes only when the user dismisses playback.
 *
 *  - portrait: info + transport controls on top, compact draggable seek bar below
 *  - landscape: everything on one compact row so the reader keeps its height
 *
 * It only consumes the low-frequency audio state context; the compact seek bar
 * subscribes to position updates on its own.
 */
export function MiniPlayer({ onOpen, onNext, onPrevious }: MiniPlayerProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isDark, progress } = useTheme();
  const audio = useAudioState();
  const { reciter, numeralStyle } = useSettings();
  const { data } = useQuran();

  const compact = windowWidth > windowHeight;
  const surahNumber = audio.currentSurahNumber;
  const status = audio.status;
  const visible = surahNumber != null && status !== 'idle';
  const surah = surahNumber != null && data ? data.surahs[surahNumber - 1] : undefined;

  const isPlaying = status === 'playing';
  const isActivelyPlaying = isPlaying && !audio.isBuffering;
  const isLoading = status === 'loading' || (isPlaying && audio.isBuffering);
  const isError = status === 'error';
  const seekDisabled = isLoading || isError;

  const sleepActive = audio.sleepTimer.option !== 'off';
  const sleepBadgeLabel =
    audio.sleepTimer.option === 'end-of-surah'
      ? 'نهاية'
      : formatSleepRemaining(audio.sleepTimer.remainingMillis, numeralStyle);
  const rateBadgeLabel =
    audio.playbackRate !== 1 ? formatPlaybackRate(audio.playbackRate, numeralStyle) : null;
  const showRepeatBadge = audio.repeatMode !== 'auto' && !compact;

  const canGoPrevious =
    surahNumber != null && findPreviousAvailableSurah(reciter, surahNumber) != null;
  const canGoNext = surahNumber != null && findNextAvailableSurah(reciter, surahNumber) != null;

  /* --------------------------- Visibility ---------------------------- */
  const reveal = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    reveal.value = withSpring(visible ? 1 : 0, visible ? SHOW_SPRING : HIDE_SPRING);
  }, [reveal, visible]);

  const revealStyle = useAnimatedStyle(() => ({
    opacity: interpolate(reveal.value, [0, 0.6, 1], [0, 0.85, 1], 'clamp'),
    transform: [{ translateY: interpolate(reveal.value, [0, 1], [HIDDEN_OFFSET, 0]) }],
  }));

  const cardStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [GLASS_LIGHT, GLASS_DARK]),
    borderColor: interpolateColor(progress.value, [0, 1], [lightColors.border, darkColors.border]),
  }));

  const handlePlayPause = () => {
    void audio.togglePlayPause();
  };

  const handleDismiss = () => {
    audio.dismiss();
  };

  let playIcon: 'pause' | 'play' | 'refresh' = 'play';
  if (isPlaying) playIcon = 'pause';
  else if (isError) playIcon = 'refresh';

  const infoBlock = (
    <PressableScale
      onPress={onOpen}
      scaleTo={0.985}
      haptic="light"
      style={[styles.info, compact && styles.infoCompact]}
      accessibilityRole="button"
      accessibilityLabel={`فتح المشغّل الكامل${surah ? ` — سورة ${surah.name}` : ''} للقارئ ${reciter.name}`}
    >
      <View
        style={[
          styles.cover,
          compact && styles.coverCompact,
          { backgroundColor: colors.accentSoft },
        ]}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : isPlaying ? (
          <AudioWave
            active={isActivelyPlaying}
            color={colors.accent}
            bars={4}
            height={compact ? 16 : 20}
            barWidth={3}
            gap={3}
          />
        ) : isError ? (
          <Ionicons name="cloud-offline-outline" size={compact ? 17 : 19} color={colors.error} />
        ) : (
          <Ionicons name="headset-outline" size={compact ? 17 : 19} color={colors.accent} />
        )}
      </View>

      <View style={styles.textBlock}>
        <ThemedText numberOfLines={1} style={[styles.surahName, compact && styles.surahNameCompact]}>
          {surah ? surah.name : 'سورة'}
        </ThemedText>
        <View style={styles.subtitleRow}>
          <ThemedText
            color={isError ? 'error' : 'textMuted'}
            numberOfLines={1}
            style={[styles.subtitle, compact && styles.subtitleCompact]}
          >
            {isError ? 'تعذّر التشغيل — أعد المحاولة' : reciter.name}
          </ThemedText>
          {sleepActive ? (
            <View
              style={[
                styles.miniBadge,
                { backgroundColor: colors.goldSoft, borderColor: colors.gold },
              ]}
              accessibilityLabel={
                audio.sleepTimer.option === 'end-of-surah'
                  ? 'مؤقّت النوم حتى نهاية السورة'
                  : `مؤقّت النوم ${sleepBadgeLabel}`
              }
            >
              <Ionicons name="timer-outline" size={9} color={colors.gold} />
              <ThemedText
                color="gold"
                style={[styles.miniBadgeText, compact && styles.miniBadgeTextCompact]}
              >
                {sleepBadgeLabel}
              </ThemedText>
            </View>
          ) : null}
          {rateBadgeLabel ? (
            <View
              style={[
                styles.miniBadge,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
              accessibilityLabel={`سرعة التلاوة ${rateBadgeLabel}`}
            >
              <ThemedText
                color="accent"
                style={[styles.miniBadgeText, compact && styles.miniBadgeTextCompact]}
              >
                {rateBadgeLabel}
              </ThemedText>
            </View>
          ) : null}
          {showRepeatBadge ? (
            <View
              style={[
                styles.miniBadge,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
              accessibilityLabel={
                audio.repeatMode === 'repeat-one' ? 'تكرار السورة' : 'إيقاف بعد السورة'
              }
            >
              <Ionicons
                name={audio.repeatMode === 'repeat-one' ? 'repeat' : 'stop-circle-outline'}
                size={10}
                color={colors.accent}
              />
            </View>
          ) : null}
        </View>
      </View>
    </PressableScale>
  );

  const transportControls = (
    <>
      <PressableScale
        onPress={onPrevious}
        disabled={!canGoPrevious}
        scaleTo={0.84}
        haptic="light"
        hitSlop={6}
        style={[styles.skipButton, compact && styles.skipButtonCompact, { opacity: canGoPrevious ? 1 : 0.28 }]}
        accessibilityRole="button"
        accessibilityLabel="السورة السابقة"
        accessibilityState={{ disabled: !canGoPrevious }}
      >
        {/* RTL: "previous" points to the right. */}
        <Ionicons
          name="play-skip-forward"
          size={compact ? 15 : 17}
          color={colors.textSecondary}
        />
      </PressableScale>

      <PressableScale
        onPress={() => void audio.seekBy(-10_000)}
        disabled={seekDisabled}
        scaleTo={0.84}
        haptic="light"
        hitSlop={5}
        style={[
          styles.seekByButton,
          compact && styles.seekByButtonCompact,
          { opacity: seekDisabled ? 0.3 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`إرجاع ${formatNumber(10, numeralStyle)} ثوانٍ`}
        accessibilityState={{ disabled: seekDisabled }}
      >
        <MaterialCommunityIcons
          name="rewind-10"
          size={compact ? 19 : 21}
          color={colors.accent}
        />
      </PressableScale>

      <PressableScale
        onPress={handlePlayPause}
        disabled={status === 'loading'}
        scaleTo={0.88}
        haptic="medium"
        style={[
          styles.playButton,
          compact && styles.playButtonCompact,
          { backgroundColor: colors.accent },
        ]}
        accessibilityRole="button"
        accessibilityLabel={
          isPlaying ? 'إيقاف التلاوة مؤقتًا' : isError ? 'إعادة محاولة التشغيل' : 'متابعة التلاوة'
        }
      >
        {status === 'loading' ? (
          <ActivityIndicator size="small" color={colors.onAccent} />
        ) : (
          <Ionicons
            name={playIcon}
            size={isError ? (compact ? 16 : 18) : compact ? 18 : 20}
            color={colors.onAccent}
            style={playIcon === 'play' ? styles.playGlyph : undefined}
          />
        )}
      </PressableScale>

      <PressableScale
        onPress={() => void audio.seekBy(10_000)}
        disabled={seekDisabled}
        scaleTo={0.84}
        haptic="light"
        hitSlop={5}
        style={[
          styles.seekByButton,
          compact && styles.seekByButtonCompact,
          { opacity: seekDisabled ? 0.3 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`تقديم ${formatNumber(10, numeralStyle)} ثوانٍ`}
        accessibilityState={{ disabled: seekDisabled }}
      >
        <MaterialCommunityIcons
          name="fast-forward-10"
          size={compact ? 19 : 21}
          color={colors.accent}
        />
      </PressableScale>

      <PressableScale
        onPress={onNext}
        disabled={!canGoNext}
        scaleTo={0.84}
        haptic="light"
        hitSlop={6}
        style={[styles.skipButton, compact && styles.skipButtonCompact, { opacity: canGoNext ? 1 : 0.28 }]}
        accessibilityRole="button"
        accessibilityLabel="السورة التالية"
        accessibilityState={{ disabled: !canGoNext }}
      >
        {/* RTL: "next" points to the left. */}
        <Ionicons name="play-skip-back" size={compact ? 17 : 19} color={colors.textSecondary} />
      </PressableScale>
    </>
  );

  const dismissButton = (
    <PressableScale
      onPress={handleDismiss}
      scaleTo={0.84}
      haptic="light"
      hitSlop={6}
      style={[styles.closeButton, compact && styles.closeButtonCompact]}
      accessibilityRole="button"
      accessibilityLabel="إغلاق المشغّل وإيقاف التلاوة"
    >
      <Ionicons name="close" size={compact ? 17 : 19} color={colors.textMuted} />
    </PressableScale>
  );

  const seekBar = (
    <SeekBar
      compact
      disabled={status === 'loading' || status === 'idle' || isError}
    />
  );

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.positioner,
        {
          bottom: insets.bottom + layout.miniPlayerOffset,
          paddingLeft: Math.max(insets.left, 10),
          paddingRight: Math.max(insets.right, 10),
        },
        revealStyle,
      ]}
    >
      <View style={[styles.chromeWrap, { maxWidth: compact ? 760 : 620 }]}>
        <View style={[styles.shadowWrap, cardShadow(isDark)]}>
          <Animated.View style={[styles.card, cardStyle]}>
            <BlurView
              tint={isDark ? 'dark' : 'light'}
              intensity={Platform.OS === 'ios' ? 55 : 38}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={styles.blur}
              pointerEvents="none"
            />

            {/* Thin progress bar pinned to the top edge of the card. */}
            <PlayerProgressBar
              height={2.5}
              color={colors.accent}
              trackColor="transparent"
              style={styles.progress}
            />

            {compact ? (
              <View style={styles.rowCompact}>
                {infoBlock}
                {transportControls}
                <View style={styles.seekCompact}>{seekBar}</View>
                {dismissButton}
              </View>
            ) : (
              <>
                <View style={styles.row}>
                  {infoBlock}
                  {transportControls}
                  {dismissButton}
                </View>
                <View style={styles.seekRow}>{seekBar}</View>
              </>
            )}
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  positioner: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 40,
  },
  chromeWrap: {
    width: '100%',
  },
  shadowWrap: {
    borderRadius: radius.xl + 2,
  },
  card: {
    borderRadius: radius.xl + 2,
    borderWidth: 1,
    overflow: 'hidden',
  },
  blur: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.xl + 2,
  },
  progress: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 4,
    minHeight: 54,
    gap: 2,
  },
  rowCompact: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: layout.miniPlayerCompactHeight,
    gap: 1,
  },
  info: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingVertical: 2,
    minWidth: 0,
  },
  infoCompact: {
    flex: 1.1,
    gap: 7,
    paddingHorizontal: 2,
  },
  cover: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  coverCompact: {
    width: 34,
    height: 34,
    borderRadius: 12,
  },
  textBlock: {
    flex: 1,
    alignItems: 'flex-end',
    minWidth: 0,
  },
  surahName: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'right',
  },
  surahNameCompact: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  subtitleRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    minWidth: 0,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'right',
    flexShrink: 1,
  },
  subtitleCompact: {
    fontSize: 10.5,
    lineHeight: 15,
  },
  miniBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 2,
    height: 17,
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    borderWidth: 0.8,
    flexShrink: 0,
  },
  miniBadgeText: {
    fontFamily: fontFamily.semibold,
    fontSize: 9.5,
    lineHeight: 13,
    writingDirection: 'rtl',
  },
  miniBadgeTextCompact: {
    fontSize: 9,
    lineHeight: 12,
  },
  skipButton: {
    width: 29,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  skipButtonCompact: {
    width: 24,
    height: 34,
  },
  seekByButton: {
    width: 29,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  seekByButtonCompact: {
    width: 24,
    height: 34,
  },
  playButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 1,
    flexShrink: 0,
  },
  playButtonCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginHorizontal: 1,
  },
  closeButton: {
    width: 27,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  closeButtonCompact: {
    width: 23,
    height: 32,
  },
  playGlyph: {
    marginLeft: 2,
  },
  seekRow: {
    paddingHorizontal: 12,
    paddingBottom: 6,
    marginTop: -4,
  },
  seekCompact: {
    flex: 1.2,
    minWidth: 96,
    maxWidth: 300,
    marginHorizontal: 4,
  },
});
