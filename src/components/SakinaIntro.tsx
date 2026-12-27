import React, {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LottieView from 'lottie-react-native';

const source = require('../../assets/intro/Sakina.json');
export const SAKINA_INTRO_BACKGROUND = '#063D38';
const INTRO_TIMEOUT_MS = 3200;
const LAYOUT_FALLBACK_MS = 600;

/** Runs once per cold launch; later renders go straight to the app. */
let alreadyShown = false;

type Props = {
  children: ReactNode;
  /** Called once the background is laid out. Use this to hide the native splash. */
  onFirstLayout?: () => void;
  /** Called when the intro overlay has fully finished or failed. */
  onFinish?: () => void;
  /** Use only for brief local initialization. The overlay has a safety timeout. */
  ready?: boolean;
};

interface LottieBoundaryProps {
  children?: ReactNode;
  onFailure: () => void;
}

class LottieBoundary extends Component<LottieBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFailure();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface IntroBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  onError: () => void;
}

class IntroBoundary extends Component<IntroBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SakinaIntroInner({
  children,
  ready = true,
  onFirstLayout,
  onFinish,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const safeWidth = Math.max(0, width - insets.left - insets.right);
  const safeHeight = Math.max(0, height - insets.top - insets.bottom);
  const edge = Math.max(
    120,
    Math.min(safeWidth * 0.925, safeHeight * 0.925, 456),
  );

  const [visible, setVisible] = useState(() => !alreadyShown);
  const [laidOut, setLaidOut] = useState(false);
  const [reduce, setReduce] = useState<boolean | null>(null);
  const [ended, setEnded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const exit = useRef(new Animated.Value(0)).current;
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const onFirstLayoutRef = useRef(onFirstLayout);
  const onFinishRef = useRef(onFinish);
  onFirstLayoutRef.current = onFirstLayout;
  onFinishRef.current = onFinish;

  const notifyFirstLayout = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setLaidOut(true);
    try {
      onFirstLayoutRef.current?.();
    } catch (error) {
      console.warn('[SakinaIntro] onFirstLayout failed', error);
    }
  }, []);

  const finishOnce = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    try {
      onFinishRef.current?.();
    } catch (error) {
      console.warn('[SakinaIntro] onFinish failed', error);
    }
  }, []);

  const done = useCallback(() => setEnded(true), []);
  const fail = useCallback(() => setFailed(true), []);
  const handleLayout = useCallback(() => {
    notifyFirstLayout();
  }, [notifyFirstLayout]);

  // If this is not a cold launch, skip the overlay and tell the shell it is done.
  useEffect(() => {
    if (!visible) finishOnce();
  }, [finishOnce, visible]);

  useEffect(() => {
    if (!visible) return undefined;
    let live = true;
    const resolve = (value: boolean) => {
      if (live) setReduce(value);
    };
    try {
      void AccessibilityInfo.isReduceMotionEnabled().then(resolve, () => resolve(true));
    } catch {
      resolve(true);
    }

    let change: { remove?: () => void } | null = null;
    try {
      change = AccessibilityInfo.addEventListener('reduceMotionChanged', resolve);
    } catch {
      change = null;
    }

    const timeout = setTimeout(() => {
      setTimedOut(true);
      notifyFirstLayout();
    }, INTRO_TIMEOUT_MS);
    const layoutFallback = setTimeout(() => {
      notifyFirstLayout();
    }, LAYOUT_FALLBACK_MS);

    return () => {
      live = false;
      clearTimeout(timeout);
      clearTimeout(layoutFallback);
      try {
        change?.remove?.();
      } catch {
        // Never let an accessibility listener break startup teardown.
      }
    };
  }, [notifyFirstLayout, visible]);

  const dismiss = timedOut || (ready && (ended || reduce === true || failed));

  useEffect(() => {
    if (!visible || !laidOut || !dismiss) return undefined;
    let cancelled = false;
    const close = () => {
      if (cancelled) return;
      alreadyShown = true;
      setVisible(false);
      finishOnce();
    };

    if (reduce !== false) {
      close();
      return undefined;
    }

    const animation = Animated.timing(exit, {
      toValue: 1,
      duration: 250,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) close();
    });
    // Failsafe in case the native animation callback is dropped.
    const closeFallback = setTimeout(close, 420);

    return () => {
      cancelled = true;
      clearTimeout(closeFallback);
      animation.stop();
    };
  }, [dismiss, exit, finishOnce, laidOut, reduce, visible]);

  const showAnimation = laidOut && reduce === false && !failed;

  return (
    <View style={styles.root} onLayout={handleLayout}>
      <View
        style={styles.content}
        pointerEvents={visible ? 'none' : 'auto'}
        accessibilityElementsHidden={visible}
        importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {visible ? (
        <View
          style={styles.overlay}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Animated.View
            style={[
              styles.backdrop,
              {
                opacity: exit.interpolate({
                  inputRange: [0, 0.16, 1],
                  outputRange: [1, 1, 0],
                }),
              },
            ]}
          />
          {showAnimation ? (
            <Animated.View
              style={{
                width: edge,
                height: edge,
                opacity: exit.interpolate({
                  inputRange: [0, 0.6, 1],
                  outputRange: [1, 0, 0],
                }),
                transform: [
                  {
                    scale: exit.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.05],
                    }),
                  },
                ],
              }}
            >
              <LottieBoundary onFailure={fail}>
                <LottieView
                  source={source}
                  style={styles.content}
                  autoPlay
                  loop={false}
                  resizeMode="contain"
                  onAnimationFinish={done}
                  onAnimationFailure={fail}
                />
              </LottieBoundary>
            </Animated.View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function SakinaIntro(props: Props) {
  const handleError = () => {
    try {
      props.onFirstLayout?.();
    } catch {
      // Splash helper is already safe; ignore any extra failure.
    }
    try {
      props.onFinish?.();
    } catch {
      // Never let intro failure bookkeeping block the app.
    }
  };

  return (
    <IntroBoundary
      fallback={<View style={styles.root}>{props.children}</View>}
      onError={handleError}
    >
      <SakinaIntroInner {...props} />
    </IntroBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SAKINA_INTRO_BACKGROUND },
  content: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10,
    elevation: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: SAKINA_INTRO_BACKGROUND,
  },
});
