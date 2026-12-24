import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAudioProgress } from '../context/AudioContext';
import { useTheme } from '../theme';
import { clamp } from '../utils/format';

export interface PlayerProgressBarProps {
  /** Bar thickness in px. */
  height?: number;
  /** Fill colour (defaults to the theme accent). */
  color?: string;
  /** Track colour (defaults to the theme border). */
  trackColor?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Thin, non-interactive progress bar for the mini player. It subscribes only
 * to the high-frequency audio progress context, so the rest of the mini player
 * never re-renders on position ticks. The fill starts at the right (RTL).
 */
export function PlayerProgressBar({
  height = 3,
  color,
  trackColor,
  style,
}: PlayerProgressBarProps) {
  const { positionMillis, durationMillis } = useAudioProgress();
  const { colors } = useTheme();
  const progress = useSharedValue(0);

  const target = durationMillis > 0 ? clamp(positionMillis / durationMillis, 0, 1) : 0;

  useEffect(() => {
    progress.value = withTiming(target, {
      duration: target === 0 ? 160 : 260,
      easing: Easing.linear,
    });
  }, [progress, target]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  return (
    <View
      style={[
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor ?? colors.border,
          overflow: 'hidden',
        },
        style,
      ]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          styles.fill,
          { borderRadius: height / 2, backgroundColor: color ?? colors.accent },
          fillStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
  },
});
