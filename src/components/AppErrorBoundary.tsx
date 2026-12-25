import React, { Component, useEffect, type ErrorInfo, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { hideSplashSafely } from '../utils/splash';

interface AppErrorBoundaryState {
  error: Error | null;
}

interface ErrorFallbackProps {
  error: Error;
  onRetry: () => void;
}

/**
 * Last-resort fallback rendered when React cannot render the app. It avoids
 * every custom provider/font/theme so it can still paint over the native splash.
 */
function ErrorFallback({ error, onRetry }: ErrorFallbackProps) {
  useEffect(() => {
    void hideSplashSafely();
  }, []);

  const details = error.message?.trim();

  return (
    <View style={styles.container} accessibilityRole="alert">
      <Text style={styles.title}>تعذّر تشغيل التطبيق</Text>
      <Text style={styles.message}>
        حدث خطأ غير متوقّع أثناء بدء التشغيل. جرّب إعادة المحاولة، وإن استمرّت المشكلة فأعد تثبيت
        التطبيق.
      </Text>
      {details ? (
        <View style={styles.detailsBox}>
          <Text style={styles.detailsLabel}>تفاصيل الخطأ</Text>
          <Text style={styles.details} selectable>
            {details}
          </Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonText}>إعادة المحاولة</Text>
      </Pressable>
    </View>
  );
}

/**
 * Root React error boundary. Catches JavaScript render/lifecycle failures in
 * the app tree and reports them on screen instead of silently closing.
 *
 * Note: native crashes that happen before React starts (for example a broken
 * native shared library) cannot be caught by this — or any — JS boundary.
 */
export class AppErrorBoundary extends Component<PropsWithChildren, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary] Unhandled render error', error, info.componentStack);
    void hideSplashSafely();
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <ErrorFallback error={error} onRetry={this.handleRetry} />;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 48,
    backgroundColor: '#063D38',
  },
  title: {
    color: '#FFFDF7',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    writingDirection: 'rtl',
    marginBottom: 14,
  },
  message: {
    color: 'rgba(255, 253, 247, 0.88)',
    fontSize: 16,
    lineHeight: 26,
    textAlign: 'center',
    writingDirection: 'rtl',
    maxWidth: 420,
    marginBottom: 20,
  },
  detailsBox: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 253, 247, 0.24)',
    marginBottom: 22,
  },
  detailsLabel: {
    color: '#F1D9A0',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
    writingDirection: 'rtl',
    marginBottom: 6,
  },
  details: {
    color: 'rgba(255, 253, 247, 0.86)',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'left',
  },
  button: {
    minWidth: 160,
    borderRadius: 999,
    paddingHorizontal: 26,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#F1D9A0',
  },
  buttonPressed: {
    opacity: 0.72,
  },
  buttonText: {
    color: '#063D38',
    fontSize: 16,
    fontWeight: '800',
    writingDirection: 'rtl',
  },
});
