import React, { memo, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { Ayah } from '../types';
import {
  QURAN_LINE_HEIGHT_RATIO,
  radius,
  spacing,
  useThemeColor,
} from '../theme';
import { useSettings } from '../context/SettingsContext';
import { formatNumber } from '../utils/format';
import { PressableScale } from './PressableScale';

export interface AyahRowProps {
  ayah: Ayah;
  /** Current Quran font size in px. */
  fontSize: number;
  /** Highlighted after the reader taps the verse. */
  selected: boolean;
  /**
   * Renders the verse as a centred, ornate basmala. Used for Al-Fatiha's
   * first verse, which is itself the basmala.
   */
  ornate?: boolean;
  onPress: (ayahNumber: number) => void;
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/**
 * One verse of the mushaf.
 *
 *  - Amiri Quran typography with generous line-height (≈2x) so tashkeel never
 *    collides between lines
 *  - golden ornate verse marker ﴿١﴾ inline at the end of the verse
 *  - tapping plays a soft highlight pulse (shared-value driven) and the row
 *    springs slightly, while the selection stays softly tinted
 *  - colours follow the animated theme transition
 */
function AyahRowComponent({ ayah, fontSize, selected, ornate = false, onPress }: AyahRowProps) {
  const { numeralStyle } = useSettings();
  const textColor = useThemeColor('text');
  const goldColor = useThemeColor('gold');
  const highlightColor = useThemeColor('highlight');
  const highlightStrongColor = useThemeColor('highlightStrong');

  const selectedValue = useSharedValue(selected ? 1 : 0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (selected) {
      selectedValue.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) });
      pulse.value = 0;
      pulse.value = withSequence(
        withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 640, easing: Easing.out(Easing.cubic) }),
      );
    } else {
      selectedValue.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.quad) });
    }
  }, [pulse, selected, selectedValue]);

  const highlightStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(selectedValue.value, [0, 1], [TRANSPARENT, highlightColor.value]),
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    backgroundColor: highlightStrongColor.value,
  }));

  const textStyle = useAnimatedStyle(() => ({
    color: ornate ? goldColor.value : textColor.value,
    fontSize: ornate ? fontSize * 1.08 : fontSize,
    lineHeight: ornate
      ? fontSize * 1.08 * QURAN_LINE_HEIGHT_RATIO
      : fontSize * QURAN_LINE_HEIGHT_RATIO,
  }));

  const markerStyle = useAnimatedStyle(() => ({
    color: goldColor.value,
    fontSize: ornate ? fontSize * 0.86 : fontSize * 0.78,
  }));

  return (
    <PressableScale
      scaleTo={0.985}
      onPress={() => onPress(ayah.numberInSurah)}
      style={styles.pressable}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`الآية ${formatNumber(ayah.numberInSurah, numeralStyle)}: ${ayah.text}`}
      accessibilityHint={selected ? 'اضغط لإلغاء تحديد الآية' : 'اضغط لتحديد الآية'}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.tint, highlightStyle]}
      />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.tint, pulseStyle]}
      />
      <Animated.Text
        style={[ornate ? styles.ornateVerse : styles.verse, textStyle]}
        allowFontScaling={false}
        selectionColor="transparent"
      >
        {ayah.text}
        {' '}
        <Animated.Text style={[styles.marker, markerStyle]}>
          {`﴿${formatNumber(ayah.numberInSurah, numeralStyle)}﴾`}
        </Animated.Text>
      </Animated.Text>
    </PressableScale>
  );
}

export const AyahRow = memo(AyahRowComponent);

const styles = StyleSheet.create({
  pressable: {
    marginHorizontal: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.lg,
  },
  tint: {
    borderRadius: radius.lg,
  },
  verse: {
    fontFamily: 'AmiriQuran_400Regular',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  ornateVerse: {
    fontFamily: 'AmiriQuran_400Regular',
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingVertical: spacing.xs,
  },
  marker: {
    fontFamily: 'AmiriQuran_400Regular',
  },
});
