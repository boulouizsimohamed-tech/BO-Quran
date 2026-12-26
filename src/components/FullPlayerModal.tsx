import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { clamp, toArabicDigits } from '../utils/format';
import { AudioWave } from './AudioWave';
import { OrnamentDivider, StarMark } from './Ornament';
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
}

/**
 * Full-screen listening experience: an ornate medallion with a slowly
 * rotating dashed ring while reciting, the surah and reciter names, a smooth
 * RTL seek bar, and large transport controls.
 */
export function FullPlayerModal({ visible, onClose, onNext, onPrevious }: FullPlayerModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isDark, progress } = useTheme();
  const audio = useAudioState();
  const { reciter } = useSettings();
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
      ? clamp(Math.min(windowHeight * 0.56, windowWidth * 0.28), 120, 210)
      : clamp(Math.min(windowHeight * 0.27, windowWidth * 0.56), 136, 244),
  );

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
            paddingTop: insets.top + 6,
            paddingBottom: Math.max(insets.bottom, 14) + 6,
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
                  <ThemedText color="gold" style={styles.discLabel}>
                    سورة
                  </ThemedText>
                  <ThemedText
                    color="accent"
                    align="center"
                    style={[
                      styles.discNumber,
                      {
                        fontSize: Math.round(medallionSize * 0.2),
                        lineHeight: Math.round(medallionSize * 0.3),
                      },
                    ]}
                  >
                    {toArabicDigits(surahNumber)}
                  </ThemedText>
                  <OrnamentDivider color={colors.gold} width={64} />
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
                  size={landscape ? 21 : 24}
                  color={colors.text}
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
                    size={landscape ? 27 : 32}
                    color={colors.onAccent}
                    style={playIcon === 'play' ? styles.mainPlayGlyph : undefined}
                  />
                )}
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
                  size={landscape ? 21 : 24}
                  color={colors.text}
                />
              </PressableScale>
            </View>
            </View>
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
    height: 46,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    width: 40,
  },
  body: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: spacing['2xl'],
    justifyContent: 'center',
  },
  bodyLandscape: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 820,
    gap: spacing['3xl'],
    paddingHorizontal: spacing['2xl'],
  },
  medallionArea: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  medallionAreaLandscape: {
    marginBottom: 0,
  },
  details: {
    width: '100%',
  },
  detailsLandscape: {
    flex: 1,
    maxWidth: 400,
    minWidth: 0,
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
  discLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    letterSpacing: 0.4,
  },
  discNumber: {
    fontFamily: fontFamily.extrabold,
    includeFontPadding: false,
  },
  infoBlock: {
    alignItems: 'center',
  },
  surahName: {
    fontFamily: fontFamily.bold,
    fontSize: 26,
    lineHeight: 40,
  },
  surahNameLandscape: {
    fontSize: 22,
    lineHeight: 34,
  },
  reciterRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
    maxWidth: '100%',
  },
  reciterName: {
    fontFamily: fontFamily.medium,
    fontSize: 13.5,
    lineHeight: 22,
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
    gap: 10,
    minHeight: 28,
    marginTop: spacing.md,
  },
  statusRowLandscape: {
    marginTop: spacing.sm,
  },
  statusText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 22,
  },
  errorBox: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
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
    marginTop: spacing.xs,
  },
  seekWrapLandscape: {
    marginTop: 0,
  },
  controls: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    marginTop: spacing.md,
  },
  controlsLandscape: {
    gap: 22,
    marginTop: spacing.sm,
  },
  skipButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButtonLandscape: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  mainButton: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainButtonLandscape: {
    width: 62,
    height: 62,
    borderRadius: 31,
  },
  mainPlayGlyph: {
    marginLeft: 4,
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
