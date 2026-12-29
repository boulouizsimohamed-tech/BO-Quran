import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** All ink stays in the existing 1–8 dp frame gutter, outside Quran rows. */
export const ReaderOrnaments = memo(function ReaderOrnaments({ gold, emerald }: { gold: string; emerald: string }) {
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {[0, 1, 2, 3].map((corner) => <Svg key={corner} width={8} height={21} viewBox="0 0 8 21"
      style={{ position: 'absolute', ...(corner % 2 ? { right: 0 } : { left: 0 }),
        ...(corner > 1 ? { bottom: 0 } : { top: 0 }),
        transform: [{ scaleX: corner % 2 ? -1 : 1 }, { scaleY: corner > 1 ? -1 : 1 }] }}>
      <Path d="M1 20 V4 Q1 1 4 1 H8 M3 15 V5 Q3 3 5 3 H8" stroke={gold} strokeWidth={0.7} fill="none" opacity={0.9} />
      <Path d="M4 7 Q7 8 4 11 Q1 9 4 7Z M4 13 L6 15 L4 17 L2 15Z" stroke={gold} fill={emerald} strokeWidth={0.5} opacity={0.85} />
    </Svg>)}
  </View>;
});
