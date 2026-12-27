import React, { type ReactNode } from 'react';
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  type AnimatedStyle,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { triggerHaptic, type HapticKind } from '../utils/haptics';

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  /** Scale applied while the finger is down (default 0.96). */
  scaleTo?: number;
  /** Optional haptic fired on press. */
  haptic?: HapticKind | false;
  style?: StyleProp<AnimatedStyle<ViewStyle>>;
  children?: ReactNode;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const PRESS_IN_SPRING = { damping: 15, stiffness: 320, mass: 0.5 } as const;
const PRESS_OUT_SPRING = { damping: 13, stiffness: 260, mass: 0.55 } as const;

/**
 * Pressable with a micro-scale spring feedback. Used for every tappable
 * surface (cards, icon buttons, play/pause, verse navigation...).
 */
export function PressableScale({
  scaleTo = 0.96,
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  style,
  children,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = (event: GestureResponderEvent) => {
    scale.value = withSpring(scaleTo, PRESS_IN_SPRING);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    scale.value = withSpring(1, PRESS_OUT_SPRING);
    onPressOut?.(event);
  };

  const handlePress = (event: GestureResponderEvent) => {
    if (haptic) triggerHaptic(haptic);
    onPress?.(event);
  };

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={[style, animatedStyle]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
