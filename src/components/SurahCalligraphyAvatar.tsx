import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import calligraphy from '../data/surahCalligraphy.json';
import { fontFamily, useTheme } from '../theme';

interface Props { surahId: number; name: string; size?: number }
/** Local QUL v4 calligraphy, indexed by chapter ID; never name matching. */
export const SurahCalligraphyAvatar = memo(function SurahCalligraphyAvatar({ surahId, name, size = 72 }: Props) {
  const { colors, isDark } = useTheme();
  const artwork = (calligraphy as Record<string, { viewBox: string; path: string }>)[String(surahId)];
  return <View accessible accessibilityRole="image" accessibilityLabel={`سورة ${name}`}
    style={[styles.circle, { width: size, height: size, borderRadius: size / 2,
      borderColor: colors.gold, backgroundColor: isDark ? '#102B30' : '#16483F' }]}>
    {artwork ? <Svg accessible={false} width={size * 0.78} height={size * 0.58}
      viewBox={artwork.viewBox} preserveAspectRatio="xMidYMid meet">
      <Path d={artwork.path} fill={isDark ? '#F2D887' : '#F8E3A0'} />
    </Svg> : <Text allowFontScaling={false} style={{ fontFamily: fontFamily.quran,
      fontSize: size * 0.23, color: isDark ? '#F2D887' : '#F8E3A0', textAlign: 'center', width: size * 0.8 }}>{name}</Text>}
  </View>;
});
const styles = StyleSheet.create({ circle: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexShrink: 0 } });
