import React, { useEffect } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTheme, useThemeColor } from '../theme';

export interface SkeletonProps {
  width: DimensionValue;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Shimmering placeholder block. Colours follow the active theme. */
export function Skeleton({ width, height, borderRadius = 14, style }: SkeletonProps) {
  const { width: screenWidth } = useWindowDimensions();
  const { isDark } = useTheme();
  const baseColor = useThemeColor('surfaceAlt');
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
      -1,
      false,
    );
  }, [progress]);

  const containerStyle = useAnimatedStyle(() => ({
    backgroundColor: baseColor.value,
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [-screenWidth * 0.55, screenWidth * 0.55]) },
    ],
  }));

  return (
    <Animated.View
      style={[{ width, height, borderRadius, overflow: 'hidden' }, containerStyle, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
        <LinearGradient
          colors={[
            'transparent',
            isDark ? 'rgba(255, 255, 255, 0.075)' : 'rgba(255, 255, 255, 0.9)',
            'transparent',
          ]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </Animated.View>
  );
}

/** Skeleton mirroring the home screen layout while quran.json is being prepared. */
export function HomeSkeleton() {
  return (
    <View style={styles.wrapper} pointerEvents="none">
      <Skeleton width={150} height={32} borderRadius={10} />
      <Skeleton width={220} height={14} borderRadius={7} style={styles.titleSub} />
      <Skeleton width="100%" height={52} borderRadius={18} style={styles.search} />
      <Skeleton width="100%" height={138} borderRadius={24} style={styles.lastRead} />

      <View style={styles.sectionRow}>
        <Skeleton width={110} height={22} borderRadius={8} />
        <Skeleton width={72} height={24} borderRadius={12} />
      </View>

      {[0, 1, 2, 3, 4].map((item) => (
        <View key={item} style={styles.card}>
          <Skeleton width={46} height={46} borderRadius={16} />
          <View style={styles.cardInfo}>
            <Skeleton width={item % 2 === 0 ? 120 : 96} height={18} borderRadius={7} />
            <Skeleton width={150} height={12} borderRadius={6} style={styles.cardMeta} />
          </View>
          <Skeleton width={38} height={38} borderRadius={19} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  titleSub: {
    marginTop: 10,
  },
  search: {
    marginTop: 20,
  },
  lastRead: {
    marginTop: 16,
  },
  sectionRow: {
    marginTop: 26,
    marginBottom: 14,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    height: 80,
    borderRadius: 18,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 12,
    gap: 12,
  },
  cardInfo: {
    flex: 1,
    alignItems: 'flex-end',
  },
  cardMeta: {
    marginTop: 8,
  },
});
