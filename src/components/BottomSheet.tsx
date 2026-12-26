import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darkColors, layout, lightColors, radius, useTheme } from '../theme';

export interface BottomSheetProps extends PropsWithChildren {
  visible: boolean;
  /** Called after the sheet has animated away (backdrop, drag, back button...). */
  onClose: () => void;
  /**
   * Sheet body height in px, excluding the bottom safe-area inset.
   * Defaults to 82% of the window height.
   */
  height?: number;
  /** Called after the sheet has animated away, even when closed via `visible`. */
  onAfterClose?: () => void;
}

const OPEN_SPRING = { damping: 24, stiffness: 190, mass: 0.9 } as const;
const CLOSE_SPRING = { damping: 26, stiffness: 220, mass: 0.85 } as const;
const SNAP_SPRING = { damping: 22, stiffness: 230, mass: 0.8 } as const;

/**
 * Minimal, gesture-driven bottom sheet built on React Native Modal,
 * Reanimated and Gesture Handler:
 *  - slides in with a soft spring, backdrop fades in
 *  - drag the handle down to dismiss (springs back if released early)
 *  - backdrop tap / Android back button animate out before calling onClose
 *  - sheet surface colour interpolates with theme changes
 */
export function BottomSheet({ visible, onClose, height, onAfterClose, children }: BottomSheetProps) {
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { progress, isDark } = useTheme();

  const [rendered, setRendered] = useState<boolean>(visible);
  const renderedRef = useRef<boolean>(visible);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onAfterCloseRef = useRef(onAfterClose);
  onAfterCloseRef.current = onAfterClose;

  const bodyHeight = height ?? Math.round(windowHeight * 0.82);
  const totalHeight = bodyHeight + insets.bottom;
  const sheetWidth = Math.min(
    Math.max(280, windowWidth - insets.left - insets.right - 16),
    layout.sheetMaxWidth,
  );

  const translateY = useSharedValue(1200);
  const backdropOpacity = useSharedValue(0);
  const dragStart = useSharedValue(0);

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors.surface, darkColors.surface],
    ),
    borderColor: interpolateColor(progress.value, [0, 1], [lightColors.border, darkColors.border]),
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  /* --------------------------- Open / close flow -------------------------- */
  const dismiss = useCallback((notifyParent: boolean) => {
    closingRef.current = false;
    renderedRef.current = false;
    setRendered(false);
    onAfterCloseRef.current?.();
    if (notifyParent) onCloseRef.current();
  }, []);

  const animateClose = useCallback(
    (notifyParent: boolean) => {
      if (closingRef.current) return;
      closingRef.current = true;
      backdropOpacity.value = withTiming(0, { duration: 190, easing: Easing.in(Easing.quad) });
      translateY.value = withSpring(totalHeight, CLOSE_SPRING, (finished) => {
        if (finished) runOnJS(dismiss)(notifyParent);
      });
    },
    [backdropOpacity, dismiss, totalHeight, translateY],
  );

  // React to the controlled `visible` prop.
  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      renderedRef.current = true;
      setRendered(true);
    } else if (renderedRef.current) {
      animateClose(false);
    }
  }, [visible, animateClose]);

  // Slide in whenever the modal actually mounts.
  useEffect(() => {
    if (!rendered) return undefined;

    translateY.value = totalHeight;
    backdropOpacity.value = 0;
    const frame = requestAnimationFrame(() => {
      translateY.value = withSpring(0, OPEN_SPRING);
      backdropOpacity.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    });
    return () => cancelAnimationFrame(frame);
    // Only when the sheet becomes rendered; size changes must not replay the entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered]);

  const requestClose = useCallback(() => {
    animateClose(true);
  }, [animateClose]);

  /* ------------------------------ Drag handle ----------------------------- */
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          'worklet';
          dragStart.value = translateY.value;
        })
        .onUpdate((event) => {
          'worklet';
          const raw = dragStart.value + event.translationY;
          if (raw < 0) {
            // Rubber-band when pulling above the open position.
            translateY.value = raw * 0.12;
          } else {
            translateY.value = Math.min(raw, totalHeight);
          }
          const fraction = Math.min(Math.max(translateY.value / totalHeight, 0), 1);
          backdropOpacity.value = 1 - fraction * 0.75;
        })
        .onEnd((event) => {
          'worklet';
          const shouldClose = event.translationY > totalHeight * 0.2 || event.velocityY > 950;
          if (shouldClose) {
            backdropOpacity.value = withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) });
            translateY.value = withSpring(totalHeight, CLOSE_SPRING, (finished) => {
              if (finished) runOnJS(dismiss)(true);
            });
          } else {
            translateY.value = withSpring(0, SNAP_SPRING);
            backdropOpacity.value = withTiming(1, { duration: 170 });
          }
        }),
    [backdropOpacity, dismiss, dragStart, totalHeight, translateY],
  );

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={requestClose}
      hardwareAccelerated
    >
      <GestureHandlerRootView style={styles.root}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDark ? 'rgba(2, 6, 23, 0.74)' : 'rgba(15, 23, 42, 0.5)' },
            backdropAnimatedStyle,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={requestClose}
            accessibilityRole="button"
            accessibilityLabel="إغلاق النافذة"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              width: sheetWidth,
              height: totalHeight,
              paddingBottom: insets.bottom,
            },
            sheetAnimatedStyle,
          ]}
          accessibilityViewIsModal
        >
          <GestureDetector gesture={panGesture}>
            <View style={styles.handleZone} accessible={false}>
              <View style={[styles.handle, { backgroundColor: isDark ? '#3A4C6E' : '#CFC7BA' }]} />
            </View>
          </GestureDetector>

          <View style={styles.content}>{children}</View>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    borderTopLeftRadius: radius['2xl'] + 2,
    borderTopRightRadius: radius['2xl'] + 2,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOpacity: 0.28,
        shadowRadius: 28,
        shadowOffset: { width: 0, height: -10 },
      },
      android: {
        elevation: 28,
      },
      default: {
        shadowColor: '#000000',
        shadowOpacity: 0.25,
        shadowRadius: 28,
        shadowOffset: { width: 0, height: -10 },
      },
    }),
  },
  handleZone: {
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
  },
  handle: {
    width: 42,
    height: 5,
    borderRadius: 3,
  },
  content: {
    flex: 1,
  },
});
