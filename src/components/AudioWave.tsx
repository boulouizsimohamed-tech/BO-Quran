import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export interface AudioWaveProps {
  /** True while audio is actively playing. */
  active: boolean;
  color: string;
  bars?: number;
  height?: number;
  barWidth?: number;
  gap?: number;
}

const IDLE_LEVEL = 0.3;

interface BarProps {
  index: number;
  active: boolean;
  color: string;
  height: number;
  barWidth: number;
}

function EqualizerBar({ index, active, color, height, barWidth }: BarProps) {
  const level = useSharedValue(IDLE_LEVEL);

  useEffect(() => {
    if (active) {
      const peak = 0.62 + ((index * 37) % 34) / 100; // 0.62 .. 0.95
      const trough = 0.26 + ((index * 19) % 22) / 100; // 0.26 .. 0.47
      const duration = 380 + (index % 3) * 120;

      level.value = withDelay(
        index * 85,
        withRepeat(
          withSequence(
            withTiming(peak, { duration, easing: Easing.inOut(Easing.quad) }),
            withTiming(trough, { duration: duration * 0.9, easing: Easing.inOut(Easing.quad) }),
          ),
          -1,
          true,
        ),
      );
    } else {
      level.value = withSpring(IDLE_LEVEL, { damping: 16, stiffness: 170 });
    }

    return () => {
      cancelAnimation(level);
    };
  }, [active, index, level]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: Math.max(barWidth, height * level.value),
  }));

  return (
    <Animated.View
      style={[
        {
          width: barWidth,
          borderRadius: barWidth,
          backgroundColor: color,
          opacity: active ? 1 : 0.55,
        },
        animatedStyle,
      ]}
    />
  );
}

/**
 * Minimalist animated equalizer shown inside the mini player and full player.
 * Bars breathe softly while playing and rest when paused.
 */
export function AudioWave({
  active,
  color,
  bars = 4,
  height = 20,
  barWidth = 3,
  gap = 3,
}: AudioWaveProps) {
  return (
    <View
      style={{
        height,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap,
      }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: bars }, (_, index) => (
        <EqualizerBar
          key={index}
          index={index}
          active={active}
          color={color}
          height={height}
          barWidth={barWidth}
        />
      ))}
    </View>
  );
}
