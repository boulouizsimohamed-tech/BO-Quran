import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { fontFamily, useThemeColor } from '../theme';

interface Props {
  name: string;
  width: number;
  height: number;
  tone?: 'gold' | 'accent';
}

/** Offline ornamental chapter name using the already bundled Amiri Quran font. */
export function CalligraphicSurahName({ name, width, height, tone = 'gold' }: Props) {
  const gold = useThemeColor('gold');
  const goldSoft = useThemeColor('goldSoft');
  const accent = useThemeColor('accent');
  const accentSoft = useThemeColor('accentSoft');
  const inkStyle = useAnimatedStyle(() => ({ color: tone === 'accent' ? accent.value : gold.value }));
  const markStyle = useAnimatedStyle(() => ({ backgroundColor: tone === 'accent' ? accent.value : gold.value }));
  const frameStyle = useAnimatedStyle(() => ({
    borderColor: tone === 'accent' ? accent.value : gold.value,
    backgroundColor: tone === 'accent' ? accentSoft.value : goldSoft.value,
  }));
  return (
    <Animated.View
      style={[
        styles.frame,
        frameStyle,
        {
          width,
          height,
          borderRadius: Math.min(20, height / 2),
          paddingHorizontal: 9,
        },
      ]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`سورة ${name}`}
    >
      <Animated.View pointerEvents="none" style={[styles.endMark, markStyle, { left: 4 }]} />
      <Animated.Text
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        allowFontScaling={false}
        style={[
          styles.name,
          {
            fontSize: height >= 64 ? 21 : 18,
            lineHeight: height >= 64 ? 30 : 26,
          },
          inkStyle,
        ]}
      >
        {name}
      </Animated.Text>
      <Animated.View pointerEvents="none" style={[styles.endMark, markStyle, { right: 4 }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  endMark: {
    position: 'absolute',
    top: '50%',
    width: 2,
    height: 12,
    marginTop: -6,
    borderRadius: 1,
    opacity: 0.7,
  },
  name: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    includeFontPadding: true,
    width: '100%',
  },
});
