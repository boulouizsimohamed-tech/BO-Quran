import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fontFamily } from '../theme';

interface Props {
  name: string;
  color: string;
  size?: number;
  disc?: boolean;
}

/** Offline ornamental chapter name using the already bundled Amiri Quran font. */
export function CalligraphicSurahName({ name, color, size = 52, disc = false }: Props) {
  return (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: color,
          paddingHorizontal: disc ? size * 0.08 : 3,
        },
      ]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`سورة ${name}`}
    >
      <Text
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.52}
        allowFontScaling={false}
        style={[
          styles.name,
          {
            color,
            fontSize: disc ? size * 0.155 : size * 0.24,
            lineHeight: disc ? size * 0.28 : size * 0.36,
          },
        ]}
      >
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  name: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    includeFontPadding: true,
    width: '100%',
  },
});
