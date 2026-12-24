import React from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { fontFamily, radius, spacing, useTheme, useThemeColor } from '../theme';
import { PressableScale } from './PressableScale';

export interface SearchBarProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  onClear?: () => void;
}

/**
 * RTL rounded search field with animated surface colours and a clear button.
 */
export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  autoFocus = false,
  style,
  onClear,
}: SearchBarProps) {
  const { colors } = useTheme();
  const surface = useThemeColor('surface');
  const border = useThemeColor('border');

  const containerStyle = useAnimatedStyle(() => ({
    backgroundColor: surface.value,
    borderColor: border.value,
  }));

  const handleClear = () => {
    onChangeText('');
    onClear?.();
  };

  return (
    <Animated.View style={[styles.container, containerStyle, style]}>
      <Ionicons name="search-outline" size={19} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        accessibilityLabel={accessibilityLabel}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        underlineColorAndroid="transparent"
        style={[styles.input, { color: colors.text }]}
      />
      {value.length > 0 ? (
        <PressableScale
          onPress={handleClear}
          scaleTo={0.85}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="مسح البحث"
        >
          <Ionicons name="close-circle" size={19} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: fontFamily.medium,
    fontSize: 15,
    textAlign: 'right',
    writingDirection: 'rtl',
    paddingVertical: 0,
  },
});
