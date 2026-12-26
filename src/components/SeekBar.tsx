import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useAudioProgress, useAudioState } from '../context/AudioContext';
import { useSettings } from '../context/SettingsContext';
import { fontFamily, radius, spacing, useTheme } from '../theme';
import { clamp, formatNumber, formatTime } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { ThemedText } from './ThemedText';

export interface SeekBarProps {
  /** Disables interaction while the stream is loading or in an error state. */
  disabled?: boolean;
  /** Tighter touch area and smaller time labels for the mini player. */
  compact?: boolean;
}

const THUMB_SIZE = 18;
const TRACK_HEIGHT = 6;
const SKIP_STEP_MS = 10_000;

/**
 * Smooth, RTL-aware audio scrubber.
 *
 *  - the track fills from the right toward the left
 *  - the whole bar is a pan surface: tap anywhere to jump, or drag the thumb
 *  - all drag math runs on the UI thread; only the commit crosses to JS
 *  - while dragging, the elapsed label previews the target second without
 *    forcing React re-renders faster than once per second
 *  - accessible as an adjustable control (increment / decrement ±10s)
 */
export function SeekBar({ disabled = false, compact = false }: SeekBarProps) {
  const { colors } = useTheme();
  const { numeralStyle } = useSettings();
  const { positionMillis, durationMillis } = useAudioProgress();
  const { seekTo } = useAudioState();

  const [trackWidth, setTrackWidth] = useState(0);
  const [previewSeconds, setPreviewSeconds] = useState<number | null>(null);

  const progress = useSharedValue(0); // committed ratio 0..1
  const ratioSV = useSharedValue(0); // latest context ratio (for cancel)
  const dragRatioSV = useSharedValue(0);
  const dragStartSV = useSharedValue(0);
  const dragging = useSharedValue(0);
  const thumbScale = useSharedValue(1);
  const widthSV = useSharedValue(0);
  const durationSV = useSharedValue(0);
  const lastPreviewSecond = useSharedValue(-1);
  const isSeekingRef = useRef(false);

  const duration = durationMillis > 0 ? durationMillis : 0;
  const ratio = duration > 0 ? clamp(positionMillis / duration, 0, 1) : 0;

  useEffect(() => {
    durationSV.value = duration;
    widthSV.value = trackWidth;
  }, [duration, durationSV, trackWidth, widthSV]);

  // Follow actual playback unless the user is scrubbing.
  useEffect(() => {
    ratioSV.value = ratio;
    if (isSeekingRef.current) return;
    progress.value = withTiming(ratio, {
      duration: duration > 0 ? 230 : 140,
      easing: Easing.linear,
    });
  }, [duration, progress, ratio, ratioSV]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  }, []);

  /* ----------------------------- JS callbacks ---------------------------- */
  const markSeeking = useCallback(() => {
    isSeekingRef.current = true;
  }, []);

  const commitSeek = useCallback(
    (targetRatio: number) => {
      isSeekingRef.current = false;
      lastPreviewSecond.value = -1;
      setPreviewSeconds(null);
      const total = durationSV.value;
      if (total <= 0) {
        progress.value = withTiming(ratioSV.value, { duration: 160 });
        return;
      }
      const nextRatio = clamp(targetRatio, 0, 1);
      progress.value = nextRatio;
      triggerHaptic('light');
      void seekTo(nextRatio * total);
    },
    [durationSV, lastPreviewSecond, progress, ratioSV, seekTo],
  );

  const cancelSeeking = useCallback(() => {
    isSeekingRef.current = false;
    lastPreviewSecond.value = -1;
    setPreviewSeconds(null);
    progress.value = withTiming(ratioSV.value, { duration: 180, easing: Easing.out(Easing.quad) });
  }, [lastPreviewSecond, progress, ratioSV]);

  /* ------------------------------- Gesture ------------------------------- */
  const seekable = !disabled && duration > 0 && trackWidth > 0;

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(seekable)
        .minDistance(0)
        .onBegin((event) => {
          'worklet';
          const width = widthSV.value;
          if (width <= 0) return;
          // RTL: the start of the track is on the right edge.
          const startRatio = Math.min(Math.max((width - event.x) / width, 0), 1);
          dragStartSV.value = startRatio;
          dragRatioSV.value = startRatio;
          dragging.value = 1;
          thumbScale.value = withTiming(1.22, { duration: 120, easing: Easing.out(Easing.quad) });
          runOnJS(markSeeking)();
          const total = durationSV.value;
          if (total > 0) {
            const second = Math.floor((startRatio * total) / 1000);
            lastPreviewSecond.value = second;
            runOnJS(setPreviewSeconds)(second);
          }
        })
        .onUpdate((event) => {
          'worklet';
          const width = widthSV.value;
          if (width <= 0) return;
          // Dragging left (negative translationX) advances playback.
          const nextRatio = Math.min(
            Math.max(dragStartSV.value - event.translationX / width, 0),
            1,
          );
          dragRatioSV.value = nextRatio;
          const total = durationSV.value;
          if (total > 0) {
            const second = Math.floor((nextRatio * total) / 1000);
            if (second !== lastPreviewSecond.value) {
              lastPreviewSecond.value = second;
              runOnJS(setPreviewSeconds)(second);
            }
          }
        })
        .onEnd((_event, success) => {
          'worklet';
          if (success) {
            // Update the displayed ratio immediately so releasing the thumb
            // never flashes back to the previous position.
            progress.value = dragRatioSV.value;
            runOnJS(commitSeek)(dragRatioSV.value);
          } else {
            runOnJS(cancelSeeking)();
          }
        })
        .onFinalize(() => {
          'worklet';
          dragging.value = 0;
          thumbScale.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) });
        }),
    [
      cancelSeeking,
      commitSeek,
      dragRatioSV,
      dragStartSV,
      dragging,
      durationSV,
      lastPreviewSecond,
      markSeeking,
      progress,
      seekable,
      thumbScale,
      widthSV,
    ],
  );

  /* --------------------------- Animated styles --------------------------- */
  const fillStyle = useAnimatedStyle(() => {
    const value = dragging.value === 1 ? dragRatioSV.value : progress.value;
    return { width: value * widthSV.value };
  });

  const thumbStyle = useAnimatedStyle(() => {
    const value = dragging.value === 1 ? dragRatioSV.value : progress.value;
    const translateX = (1 - value) * widthSV.value - THUMB_SIZE / 2;
    return { transform: [{ translateX }, { scale: thumbScale.value }] };
  });

  /* ------------------------------ Rendering ------------------------------ */
  const displayMillis =
    previewSeconds != null ? previewSeconds * 1000 : positionMillis;
  const showThumb = trackWidth > 0;

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (!seekable) return;
    const delta = event.nativeEvent.actionName === 'increment' ? SKIP_STEP_MS : -SKIP_STEP_MS;
    const target = clamp(positionMillis + delta, 0, duration);
    triggerHaptic('light');
    void seekTo(target);
  };

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View
          style={[styles.touchArea, compact && styles.touchAreaCompact]}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="شريط التقدّم في التلاوة"
          accessibilityValue={{
            min: 0,
            max: duration || 0,
            now: Math.min(positionMillis, duration || positionMillis),
            text: `${formatTime(displayMillis, numeralStyle)} من ${formatTime(
              duration,
              numeralStyle,
            )}`,
          }}
          accessibilityActions={[
            {
              name: 'increment',
              label: `تقديم ${formatNumber(10, numeralStyle)} ثوانٍ`,
            },
            {
              name: 'decrement',
              label: `إرجاع ${formatNumber(10, numeralStyle)} ثوانٍ`,
            },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
        >
          <View style={styles.track} onLayout={handleLayout}>
            <View style={[styles.trackBackground, { backgroundColor: colors.border }]} />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.fill,
                { backgroundColor: disabled ? colors.textMuted : colors.accent },
                fillStyle,
              ]}
            />
            {showThumb ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.thumb,
                  {
                    backgroundColor: disabled ? colors.textMuted : colors.accent,
                    borderColor: colors.surface,
                  },
                  thumbStyle,
                ]}
              />
            ) : null}
          </View>
        </View>
      </GestureDetector>

      <View style={[styles.labels, compact && styles.labelsCompact]}>
        <ThemedText
          color="textSecondary"
          style={[styles.time, compact && styles.timeCompact]}
        >
          {formatTime(displayMillis, numeralStyle)}
        </ThemedText>
        <ThemedText color="textMuted" style={[styles.time, compact && styles.timeCompact]}>
          {formatTime(duration, numeralStyle)}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  touchArea: {
    paddingVertical: 14,
    justifyContent: 'center',
  },
  touchAreaCompact: {
    paddingVertical: 9,
  },
  track: {
    height: TRACK_HEIGHT,
    width: '100%',
    justifyContent: 'center',
  },
  trackBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: TRACK_HEIGHT / 2,
    opacity: 0.85,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    borderRadius: TRACK_HEIGHT / 2,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: (TRACK_HEIGHT - THUMB_SIZE) / 2,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  labels: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -4,
    paddingHorizontal: 2,
  },
  labelsCompact: {
    marginTop: -2,
    paddingHorizontal: 0,
  },
  time: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    letterSpacing: 0.3,
    writingDirection: 'ltr',
  },
  timeCompact: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 0.2,
  },
});
