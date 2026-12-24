import React from 'react';
import type { TextProps } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import { darkColors, lightColors, textPresets, useTheme, type TextPreset } from '../theme';
import type { ColorKey } from '../types';

export interface ThemedTextProps extends TextProps {
  /** Semantic colour token (animates with the theme). */
  color?: ColorKey;
  /** Typography preset. */
  preset?: TextPreset;
  /** Override alignment (useful for centred labels and numbers). */
  align?: 'right' | 'center' | 'left';
}

/**
 * Text primitive whose colour interpolates smoothly when switching themes.
 */
export function ThemedText({
  color = 'text',
  preset = 'body',
  align,
  style,
  ...rest
}: ThemedTextProps) {
  const { progress } = useTheme();
  const animatedColor = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [lightColors[color], darkColors[color]]),
  }));

  const alignStyle =
    align === 'center'
      ? { textAlign: 'center' as const }
      : align === 'left'
        ? { textAlign: 'left' as const, writingDirection: 'ltr' as const }
        : null;

  return (
    <Animated.Text
      {...rest}
      style={[textPresets[preset], alignStyle, style, animatedColor]}
    />
  );
}
