import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioState } from '../context/AudioContext';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  findNextAvailableSurah,
  findPreviousAvailableSurah,
} from '../services/audioService';
import {
  cardShadow,
  darkColors,
  fontFamily,
  lightColors,
  radius,
  spacing,
  useTheme,
} from '../theme';
import { clamp, formatNumber } from '../utils/format';
import {
  PLAYBACK_RATE_OPTIONS,
  REPEAT_MODE_OPTIONS,
  SLEEP_TIMER_OPTIONS,
  formatPlaybackRate,
  formatSleepOptionLabel,
  formatSleepRemaining,
} from '../utils/audioUi';
import { AudioWave } from './AudioWave';
import { StarMark } from './Ornament';
import { PressableScale } from './PressableScale';
import { SeekBar } from './SeekBar';
import { ThemedText } from './ThemedText';

export interface FullPlayerModalProps {
  visible: boolean;
  onClose: () => void;
  /** Skips to the next available surah (RTL: to the left). */
  onNext: () => void;
  /** Skips to the previous available surah (RTL: to the right). */
  onPrevious: () => void;
  /** Opens the reciter picker sheet. */
  onOpenReciters: () => void;
  /** Jumps to this surah in the Mushaf reader while audio keeps playing. */
  onReadSurah: (surahNumber: number) => void;
}

interface OptionChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  gold?: boolean;
  compact?: boolean;
}

function OptionChip({
  label,
  active,
  onPress,
  accessibilityLabel,
  gold = false,
  compact = false,
}: OptionChipProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.94}
      haptic="selection"
      style={[
        styles.chip,
        compact && styles.chipCompact,
        {
          backgroundColor: active ? (gold ? colors.goldSoft : colors.accentSoft) : colors.surfaceAlt,
          borderColor: active ? (gold ? colors.gold : colors.accent) : 'transparent',
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <ThemedText
        color={active ? (gold ? 'gold' : 'accent') : 'textSecondary'}
        style={[styles.chipText, compact && styles.chipTextCompact]}
      >
        {label}
      </ThemedText>
    </PressableScale>
  );
}

/**
 * Full-screen listening experience: an ornate medallion with a slowly
 * rotating dashed ring while reciting, the surah and reciter names, a smooth
 * RTL seek bar, and large transport controls.
 */
export function FullPlayerModal({
  visible,
  onClose,
  onNext,
  onPrevious,
  onOpenReciters,
  onReadSurah,
}: FullPlayerModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isDark, progress } = useTheme();
  const { reciter, numeralStyle } = useSettings();
  const audio = useAudioState();
  const { data } = useQuran();

  const surahNumber = audio.currentSurahNumber;
  const surah = surahNumber != null && data ? data.surahs[surahNumber - 1] : undefined;
  const status = audio.status;
  const isPlaying = status === 'playing';
  const isBuffering = isPlaying && audio.isBuffering;
  const isLoading = status === 'loading' || isBuffering;
  const isError = status === 'error';

  const canGoPrevious =
    surahNumber != null && findPreviousAvailableSurah(reciter, surahNumber) != null;
  const canGoNext = surahNumber != null && findNextAvailableSurah(reciter, surahNumber) != null;

  const landscape = windowWidth > windowHeight;
  const medallionSize = Math.round(
    landscape
      ? clamp(Math.min(windowHeight * 0.46, windowWidth * 0.24), 100, 180)
      : clamp(Math.min(windowHeight * 0.22, windowWidth * 0.5), 112, 190),
  );
  const seekDisabled = status === 'loading' || status === 'idle' || isError;
  const sleepActive = audio.sleepTimer.option !== 'off';

  /* ------------------------------ Animations ----------------------------- */
  const rotation = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (visible && isPlaying) {
      // Continue from the current angle so pausing/resuming never jumps.
      const start = rotation.value % 360;
      rotation.value = start;
      rotation.value = withRepeat(
        withTiming(start + 360, { duration: 22_000, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(rotation);
    }
    return () => {
      cancelAnimation(rotation);
    };
  }, [isPlaying, rotation, visible]);

  useEffect(() => {
    if (visible && isPlaying) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      );
    } else {
      pulse.value = withTiming(0, { duration: 280 });
    }
    return () => {
      cancelAnimation(pulse);
    };
  }, [isPlaying, pulse, visible]);

  const rootStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors.background, darkColors.background],
    ),
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], [0.3, 0.75]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 1.07]) }],
  }));

  const discStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors.surface, darkColors.surface],
    ),
    borderColor: interpolateColor(progress.value, [0, 1], [lightColors.border, darkColors.border]),
  }));

  /* ------------------------------- Content ------------------------------- */
  let statusLabel = 'جاهز للتشغيل';
  if (status === 'loading') statusLabel = 'جارٍ تحميل التلاوة…';
  else if (isBuffering) statusLabel = 'جارٍ التحميل…';
  else if (status === 'playing') statusLabel = 'تُتلى الآن';
  else if (status === 'paused') statusLabel = 'متوقف مؤقتًا';
  else if (status === 'error') statusLabel = 'تعذّر التشغيل';

  const playIcon: 'pause' | 'play' | 'refresh' = isPlaying
    ? 'pause'
    : isError
      ? 'refresh'
      : 'play';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={onClose}
    >
      <Animated.View
        style={[
          styles.root,
          rootStyle,
          {
            paddingTop: insets.top + 4,
            paddingBottom: Math.max(insets.bottom, 12) + 4,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.header}>
          <PressableScale
            onPress={onClose}
            scaleTo={0.88}
            haptic="light"
            style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق المشغّل"
          >
            <Ionicons name="chevron-down" size={22} color={colors.text} />
          </PressableScale>
          <ThemedText style={styles.headerTitle}>الاستماع</ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        {surah && surahNumber != null ? (
          <View style={[styles.body, landscape && styles.bodyLandscape]}>
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={[
                styles.bodyScrollContent,
                landscape && styles.bodyScrollContentLandscape,
              ]}
              showsVerticalScrollIndicator={false}
              bounces={false}
              overScrollMode="never"
            >
            {/* Ornate medallion */}
            <View style={[styles.medallionArea, landscape && styles.medallionAreaLandscape]}>
              <View
                style={{
                  width: medallionSize,
                  height: medallionSize,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.glow,
                    {
                      width: medallionSize * 0.88,
                      height: medallionSize * 0.88,
                      borderRadius: medallionSize * 0.44,
                      backgroundColor: colors.accentSoft,
                    },
                    glowStyle,
                  ]}
                />
                <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringStyle]}>
                  <Svg width={medallionSize} height={medallionSize} viewBox="0 0 240 240">
                    <Circle
                      cx={120}
                      cy={120}
                      r={113}
                      stroke={colors.gold}
                      strokeWidth={1.2}
                      strokeDasharray="1.6 7.4"
                      strokeLinecap="round"
                      fill="none"
                      opacity={0.9}
                    />
                    <Circle
                      cx={120}
                      cy={120}
                      r={105}
                      stroke={colors.gold}
                      strokeWidth={0.8}
                      fill="none"
                      opacity={0.32}
                    />
                  </Svg>
                </Animated.View>

                <Animated.View
                  style={[
                    styles.disc,
                    cardShadow(isDark),
                    {
                      width: medallionSize * 0.78,
                      height: medallionSize * 0.78,
                      borderRadius: (medallionSize * 0.78) / 2,
                    },
                    discStyle,
                  ]}
                >
                  <View style={styles.watermark} pointerEvents="none">
                    <StarMark
                      size={medallionSize * 0.5}
                      color={colors.gold}
                      secondary={colors.accent}
                      filledCenter={false}
                    />
                  </View>
                  <View style={[styles.discContent, { maxWidth: medallionSize * 0.66 }]}>
                    <ThemedText
                      color="accent"
                      align="center"
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.62}
                      allowFontScaling={false}
                      style={[
                        styles.discSurahName,
                        {
                          fontSize: clamp(Math.round(medallionSize * 0.105), 12, 21),
                          lineHeight: clamp(Math.round(medallionSize * 0.155), 18, 30),
                        },
                      ]}
                    >
                      سورة {surah.name}
                    </ThemedText>
                    <View
                      style={[
                        styles.discRule,
                        {
                          width: Math.round(medallionSize * 0.2),
                          backgroundColor: colors.gold,
                        },
                      ]}
                    />
                    <ThemedText
                      color="gold"
                      align="center"
                      allowFontScaling={false}
                      style={[
                        styles.discNumber,
                        {
                          fontSize: clamp(Math.round(medallionSize * 0.082), 10, 16),
                          lineHeight: clamp(Math.round(medallionSize * 0.115), 14, 22),
                        },
                      ]}
                    >
                      {formatNumber(surahNumber, numeralStyle)}
                    </ThemedText>
                  </View>
                </Animated.View>
              </View>
            </View>

            <View style={[styles.details, landscape && styles.detailsLandscape]}>
            {/* Surah + reciter */}
            <View style={styles.infoBlock}>
              <ThemedText
                align="center"
                numberOfLines={1}
                style={[styles.surahName, landscape && styles.surahNameLandscape]}
              >
                سورة {surah.name}
              </ThemedText>
              <View style={styles.reciterRow}>
                <Ionicons name="mic-outline" size={14} color={colors.textMuted} />
                <ThemedText
                  color="textSecondary"
                  numberOfLines={1}
                  style={styles.reciterName}
                >
                  {reciter.name}
                </ThemedText>
                <View style={[styles.dot, { backgroundColor: colors.borderStrong }]} />
                <ThemedText color="gold" style={styles.revelation}>
                  {surah.revelationLabel}
                </ThemedText>
              </View>
            </View>

            {/* Status or error */}
            {isError && audio.error ? (
              <Animated.View
                entering={FadeInDown.duration(260)}
                style={[
                  styles.errorBox,
                  landscape && styles.errorBoxLandscape,
                  { backgroundColor: colors.errorSoft, borderColor: colors.error },
                ]}
              >
                <Ionicons name="cloud-offline-outline" size={18} color={colors.error} />
                <ThemedText color="error" style={styles.errorText}>
                  {audio.error}
                </ThemedText>
                <PressableScale
                  onPress={() => void audio.retry()}
                  scaleTo={0.94}
                  haptic="light"
                  style={[styles.retryButton, { backgroundColor: colors.surface }]}
                  accessibilityRole="button"
                  accessibilityLabel="إعادة محاولة تشغيل التلاوة"
                >
                  <Ionicons name="refresh" size={13} color={colors.error} />
                  <ThemedText color="error" style={styles.retryText}>
                    إعادة المحاولة
                  </ThemedText>
                </PressableScale>
              </Animated.View>
            ) : (
              <View style={[styles.statusRow, landscape && styles.statusRowLandscape]}>
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <AudioWave
                    active={isPlaying && !isBuffering}
                    color={colors.accent}
                    bars={5}
                    height={22}
                    barWidth={3.5}
                    gap={4}
                  />
                )}
                <ThemedText
                  color={isPlaying ? 'accent' : 'textMuted'}
                  style={styles.statusText}
                >
                  {statusLabel}
                </ThemedText>
              </View>
            )}

            {/* Seek bar */}
            <View style={[styles.seekWrap, landscape && styles.seekWrapLandscape]}>
              <SeekBar
                compact={landscape}
                disabled={status === 'loading' || status === 'idle' || isError}
              />
            </View>

            {/* Transport controls */}
            <View style={[styles.controls, landscape && styles.controlsLandscape]}>
              <PressableScale
                onPress={onPrevious}
                disabled={!canGoPrevious}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.skipButton,
                  landscape && styles.skipButtonLandscape,
                  { backgroundColor: colors.surfaceAlt, opacity: canGoPrevious ? 1 : 0.3 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="السورة السابقة"
                accessibilityState={{ disabled: !canGoPrevious }}
              >
                {/* RTL: "previous" points to the right. */}
                <Ionicons
                  name="play-skip-forward"
                  size={landscape ? 19 : 21}
                  color={colors.text}
                />
              </PressableScale>

              <PressableScale
                onPress={() => void audio.seekBy(-10_000)}
                disabled={seekDisabled}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.seekButton,
                  landscape && styles.seekButtonLandscape,
                  { backgroundColor: colors.surfaceAlt, opacity: seekDisabled ? 0.35 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`إرجاع ${formatNumber(10, numeralStyle)} ثوانٍ`}
                accessibilityState={{ disabled: seekDisabled }}
              >
                <MaterialCommunityIcons
                  name="rewind-10"
                  size={landscape ? 23 : 25}
                  color={colors.accent}
                />
              </PressableScale>

              <PressableScale
                onPress={() => void audio.togglePlayPause()}
                disabled={status === 'loading'}
                scaleTo={0.9}
                haptic="medium"
                style={[
                  styles.mainButton,
                  landscape && styles.mainButtonLandscape,
                  cardShadow(isDark),
                  { backgroundColor: colors.accent },
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  isPlaying
                    ? 'إيقاف التلاوة مؤقتًا'
                    : isError
                      ? 'إعادة محاولة التشغيل'
                      : 'تشغيل التلاوة'
                }
              >
                {status === 'loading' ? (
                  <ActivityIndicator size="large" color={colors.onAccent} />
                ) : (
                  <Ionicons
                    name={playIcon}
                    size={landscape ? 25 : 29}
                    color={colors.onAccent}
                    style={playIcon === 'play' ? styles.mainPlayGlyph : undefined}
                  />
                )}
              </PressableScale>

              <PressableScale
                onPress={() => void audio.seekBy(10_000)}
                disabled={seekDisabled}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.seekButton,
                  landscape && styles.seekButtonLandscape,
                  { backgroundColor: colors.surfaceAlt, opacity: seekDisabled ? 0.35 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`تقديم ${formatNumber(10, numeralStyle)} ثوانٍ`}
                accessibilityState={{ disabled: seekDisabled }}
              >
                <MaterialCommunityIcons
                  name="fast-forward-10"
                  size={landscape ? 23 : 25}
                  color={colors.accent}
                />
              </PressableScale>

              <PressableScale
                onPress={onNext}
                disabled={!canGoNext}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.skipButton,
                  landscape && styles.skipButtonLandscape,
                  { backgroundColor: colors.surfaceAlt, opacity: canGoNext ? 1 : 0.3 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="السورة التالية"
                accessibilityState={{ disabled: !canGoNext }}
              >
                {/* RTL: "next" points to the left. */}
                <Ionicons
                  name="play-skip-back"
                  size={landscape ? 19 : 21}
                  color={colors.text}
                />
              </PressableScale>
            </View>

            {/* Playback options: speed, repeat mode, sleep timer, quick actions */}
            <View style={styles.options}>
              <View style={styles.optionGroup}>
                <View style={styles.optionHeader}>
                  <Ionicons name="speedometer-outline" size={13} color={colors.textMuted} />
                  <ThemedText color="textMuted" style={styles.optionLabel}>
                    سرعة التلاوة
                  </ThemedText>
                </View>
                <View style={styles.chipRow}>
                  {PLAYBACK_RATE_OPTIONS.map((rate) => {
                    const label = formatPlaybackRate(rate, numeralStyle);
                    return (
                      <OptionChip
                        key={rate}
                        label={label}
                        active={audio.playbackRate === rate}
                        onPress={() => audio.setPlaybackRate(rate)}
                        accessibilityLabel={`سرعة التلاوة ${label}`}
                      />
                    );
                  })}
                </View>
              </View>

              <View style={styles.optionGroup}>
                <View style={styles.optionHeader}>
                  <Ionicons name="repeat" size={13} color={colors.textMuted} />
                  <ThemedText color="textMuted" style={styles.optionLabel}>
                    عند انتهاء السورة
                  </ThemedText>
                </View>
                <View style={styles.chipRow}>
                  {REPEAT_MODE_OPTIONS.map((option) => (
                    <OptionChip
                      key={option.mode}
                      label={option.label}
                      active={audio.repeatMode === option.mode}
                      onPress={() => audio.setRepeatMode(option.mode)}
                      accessibilityLabel={`${option.label} — ${option.hint}`}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.optionGroup}>
                <View style={styles.optionHeader}>
                  <Ionicons name="bed-outline" size={13} color={colors.textMuted} />
                  <ThemedText color="textMuted" style={styles.optionLabel}>
                    مؤقّت النوم
                  </ThemedText>
                  {sleepActive ? (
                    <View
                      style={[
                        styles.countdownBadge,
                        { backgroundColor: colors.goldSoft, borderColor: colors.gold },
                      ]}
                      accessibilityRole="text"
                      accessibilityLabel={
                        audio.sleepTimer.option === 'end-of-surah'
                          ? 'مؤقّت النوم: حتى نهاية السورة'
                          : `الوقت المتبقي لمؤقّت النوم ${formatSleepRemaining(
                              audio.sleepTimer.remainingMillis,
                              numeralStyle,
                            )}`
                      }
                    >
                      <Ionicons name="timer-outline" size={11} color={colors.gold} />
                      <ThemedText color="gold" style={styles.countdownText}>
                        {audio.sleepTimer.option === 'end-of-surah'
                          ? 'نهاية السورة'
                          : formatSleepRemaining(audio.sleepTimer.remainingMillis, numeralStyle)}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
                <View style={styles.chipRow}>
                  {SLEEP_TIMER_OPTIONS.map((option) => {
                    const label = formatSleepOptionLabel(option, numeralStyle);
                    return (
                      <OptionChip
                        key={String(option)}
                        label={label}
                        active={audio.sleepTimer.option === option}
                        onPress={() => audio.setSleepTimer(option)}
                        accessibilityLabel={`مؤقّت النوم ${label}`}
                        gold
                        compact
                      />
                    );
                  })}
                </View>
              </View>

              <View style={styles.actionRow}>
                <PressableScale
                  onPress={onOpenReciters}
                  scaleTo={0.96}
                  haptic="light"
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`تغيير القارئ (الحالي ${reciter.name})`}
                >
                  <Ionicons name="mic-outline" size={16} color={colors.accent} />
                  <ThemedText style={styles.actionText}>تغيير القارئ</ThemedText>
                </PressableScale>

                <PressableScale
                  onPress={() => onReadSurah(surahNumber)}
                  scaleTo={0.96}
                  haptic="light"
                  style={[
                    styles.actionButton,
                    { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`قراءة سورة ${surah.name}`}
                >
                  <Ionicons name="book-outline" size={16} color={colors.accent} />
                  <ThemedText color="accent" style={styles.actionText}>
                    قراءة السورة
                  </ThemedText>
                </PressableScale>
              </View>
            </View>
            </View>
            </ScrollView>
          </View>
        ) : (
          <View style={styles.emptyState}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name="headset-outline" size={30} color={colors.textMuted} />
            </View>
            <ThemedText preset="subtitle" align="center" style={styles.emptyTitle}>
              لم تبدأ التلاوة بعد
            </ThemedText>
            <ThemedText color="textMuted" align="center" style={styles.emptyText}>
              اختر سورة من قائمة السور وابدأ الاستماع
            </ThemedText>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    height: 42,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 26,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 38,
  },
  body: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: spacing.xl,
  },
  bodyLandscape: {
    maxWidth: 900,
    paddingHorizontal: spacing.lg,
  },
  bodyScroll: {
    flex: 1,
    alignSelf: 'stretch',
  },
  bodyScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  bodyScrollContentLandscape: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingTop: 0,
    paddingBottom: spacing.xs,
  },
  medallionArea: {
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  medallionAreaLandscape: {
    marginBottom: 0,
    flexShrink: 0,
  },
  details: {
    width: '100%',
    alignSelf: 'stretch',
  },
  detailsLandscape: {
    flex: 1,
    maxWidth: 430,
    minWidth: 0,
    alignSelf: 'auto',
  },
  glow: {
    position: 'absolute',
  },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  watermark: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.14,
  },
  discContent: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  discSurahName: {
    fontFamily: fontFamily.bold,
    textAlign: 'center',
    writingDirection: 'rtl',
    includeFontPadding: false,
    flexShrink: 1,
  },
  discRule: {
    height: 1.5,
    borderRadius: 1,
    opacity: 0.7,
    marginVertical: 4,
  },
  discNumber: {
    fontFamily: fontFamily.bold,
    writingDirection: 'ltr',
    includeFontPadding: false,
    opacity: 0.9,
  },
  infoBlock: {
    alignItems: 'center',
  },
  surahName: {
    fontFamily: fontFamily.bold,
    fontSize: 23,
    lineHeight: 34,
  },
  surahNameLandscape: {
    fontSize: 20,
    lineHeight: 30,
  },
  reciterRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 0,
    maxWidth: '100%',
  },
  reciterName: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 20,
    flexShrink: 1,
  },
  dot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
  },
  revelation: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
  },
  statusRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 22,
    marginTop: spacing.xs,
  },
  statusRowLandscape: {
    marginTop: spacing.xs,
  },
  statusText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  errorBoxLandscape: {
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
  },
  errorText: {
    flex: 1,
    minWidth: 140,
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 19,
  },
  retryButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  retryText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
  },
  seekWrap: {
    marginTop: 0,
  },
  seekWrapLandscape: {
    marginTop: 0,
  },
  controls: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  controlsLandscape: {
    gap: 8,
    marginTop: spacing.xs,
  },
  skipButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButtonLandscape: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  seekButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekButtonLandscape: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  mainButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainButtonLandscape: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  mainPlayGlyph: {
    marginLeft: 4,
  },
  options: {
    marginTop: spacing.sm,
    gap: 8,
  },
  optionGroup: {
    gap: 3,
  },
  optionHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
  },
  optionLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 17,
  },
  chipRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCompact: {
    minHeight: 28,
    paddingHorizontal: 10,
  },
  chipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
  },
  chipTextCompact: {
    fontSize: 11,
    lineHeight: 16,
  },
  countdownBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    height: 22,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  countdownText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 16,
    writingDirection: 'rtl',
  },
  actionRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: radius.md,
    borderWidth: 1.2,
  },
  actionText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing['3xl'],
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 28,
  },
  emptyText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 22,
    marginTop: 4,
  },
});
