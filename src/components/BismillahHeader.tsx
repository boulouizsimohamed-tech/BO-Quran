import React from 'react';
import { StyleSheet, View } from 'react-native';
import { fontFamily, spacing, useTheme } from '../theme';
import { clamp } from '../utils/format';
import { OrnamentDivider } from './Ornament';
import { ThemedText } from './ThemedText';

export interface BismillahHeaderProps {
  /** Uthmani basmala text (from the Quran data). */
  text: string;
  /** Current Quran font size; the basmala scales with it. */
  fontSize: number;
}

/**
 * Ornate, minimalist basmala rendered at the top of every surah except
 * At-Tawbah. (Al-Fatiha's basmala is its first verse and is rendered by the
 * reader as an ornate, numbered verse instead — no duplication.)
 */
export function BismillahHeader({ text, fontSize }: BismillahHeaderProps) {
  const { colors } = useTheme();
  const textSize = clamp(fontSize * 1.05, 28, 38);

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="header"
      accessibilityLabel="بسم الله الرحمن الرحيم"
    >
      <OrnamentDivider color={colors.gold} width={220} />
      <ThemedText
        color="gold"
        style={[
          styles.text,
          {
            fontSize: textSize,
            lineHeight: textSize * 2,
          },
        ]}
      >
        {text}
      </ThemedText>
      <OrnamentDivider color={colors.gold} width={132} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    paddingHorizontal: spacing.lg,
  },
  text: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
});
