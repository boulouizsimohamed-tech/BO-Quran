import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { Easing, SlideInLeft, SlideOutLeft } from 'react-native-reanimated';
import { FullPlayerModal } from '../components/FullPlayerModal';
import { MiniPlayer } from '../components/MiniPlayer';
import { ReciterSheet } from '../components/ReciterSheet';
import { useAudioState } from '../context/AudioContext';
import { HomeScreen } from '../screens/HomeScreen';
import { ReadingScreen } from '../screens/ReadingScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import type { Route } from '../types';

/** RTL: forward navigation enters from the left and leaves to the left. */
const READER_ENTERING = SlideInLeft.duration(330).easing(Easing.out(Easing.cubic));
const READER_EXITING = SlideOutLeft.duration(260).easing(Easing.in(Easing.cubic));

// The reader only depends on route props (and its own contexts), so it does
// not need to re-render whenever audio playback state changes.
const MemoizedReadingScreen = memo(ReadingScreen);

/**
 * Lightweight app navigator.
 *
 *  - HomeScreen stays mounted (search text and scroll position survive).
 *  - ReadingScreen is layered on top with a horizontal RTL slide.
 *  - The floating mini player, full-screen player and reciter sheet live at
 *    the root so they stay reachable from both screens.
 *  - If audio auto-advances to the next surah while the reader is viewing the
 *    surah that just finished, the reader follows along.
 */
export function AppNavigator() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [reciterSheetOpen, setReciterSheetOpen] = useState(false);
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);

  const sessionCounterRef = useRef(0);

  const { currentSurahNumber, next, previous } = useAudioState();

  /* ------------------------------ Navigation ---------------------------- */
  const goHome = useCallback(() => {
    setRoute((current) => (current.name === 'home' ? current : { name: 'home' }));
  }, []);

  const openSurah = useCallback(
    (surahNumber: number, startAyah = 1, startPageIndex?: number) => {
      sessionCounterRef.current += 1;
      setRoute({
        name: 'reading',
        surahNumber,
        startAyah: Math.max(1, Math.round(startAyah)),
        startPageIndex:
          startPageIndex != null && Number.isFinite(startPageIndex)
            ? Math.max(0, Math.round(startPageIndex))
            : undefined,
        sessionId: sessionCounterRef.current,
      });
    },
    [],
  );

  const openSettings = useCallback(() => {
    setRoute((current) => (current.name === 'settings' ? current : { name: 'settings' }));
  }, []);

  /* --------------------- Follow audio to the next surah ----------------- */
  const previousAudioSurahRef = useRef<number | null>(currentSurahNumber);

  useEffect(() => {
    const previousSurah = previousAudioSurahRef.current;
    previousAudioSurahRef.current = currentSurahNumber;

    if (
      previousSurah == null ||
      currentSurahNumber == null ||
      previousSurah === currentSurahNumber
    ) {
      return;
    }

    // Only follow when the reader is (or was, before unmounting) showing the
    // surah that just ended. Playing something else from home must not hijack
    // the reader.
    setRoute((current) => {
      if (current.name !== 'reading' || current.surahNumber !== previousSurah) {
        return current;
      }
      return { ...current, surahNumber: currentSurahNumber, startAyah: 1, startPageIndex: undefined };
    });
  }, [currentSurahNumber]);

  /* ------------------------------ Android back -------------------------- */
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route.name === 'settings' || route.name === 'reading') {
        goHome();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [goHome, route.name]);

  /* -------------------------------- Sheet ------------------------------- */
  const openReciterSheet = useCallback(() => setReciterSheetOpen(true), []);
  const closeReciterSheet = useCallback(() => setReciterSheetOpen(false), []);
  const openFullPlayer = useCallback(() => setFullPlayerOpen(true), []);
  const closeFullPlayer = useCallback(() => setFullPlayerOpen(false), []);

  const openRecitersFromPlayer = useCallback(() => {
    setFullPlayerOpen(false);
    setReciterSheetOpen(true);
  }, []);

  const readSurahFromPlayer = useCallback(
    (surahNumber: number) => {
      setFullPlayerOpen(false);
      openSurah(surahNumber, 1);
    },
    [openSurah],
  );

  const overlayActive = route.name !== 'home';

  return (
    <View style={styles.root}>
      <View
        style={styles.homeLayer}
        pointerEvents={overlayActive ? 'none' : 'auto'}
        accessibilityElementsHidden={overlayActive}
        importantForAccessibility={overlayActive ? 'no-hide-descendants' : 'auto'}
      >
        <HomeScreen
          onOpenSurah={openSurah}
          onOpenReciters={openReciterSheet}
          onOpenSettings={openSettings}
        />
      </View>

      {route.name === 'reading' ? (
        <Animated.View
          key={route.sessionId}
          entering={READER_ENTERING}
          exiting={READER_EXITING}
          style={styles.readerOverlay}
        >
          <MemoizedReadingScreen
            surahNumber={route.surahNumber}
            startAyah={route.startAyah}
            startPageIndex={route.startPageIndex}
            onBack={goHome}
            onOpenPlayer={openFullPlayer}
          />
        </Animated.View>
      ) : null}

      {route.name === 'settings' ? (
        <Animated.View
          key="settings"
          entering={READER_ENTERING}
          exiting={READER_EXITING}
          style={styles.readerOverlay}
        >
          <SettingsScreen onBack={goHome} />
        </Animated.View>
      ) : null}

      <MiniPlayer onOpen={openFullPlayer} onNext={next} onPrevious={previous} />

      <FullPlayerModal
        visible={fullPlayerOpen}
        onClose={closeFullPlayer}
        onNext={next}
        onPrevious={previous}
        onOpenReciters={openRecitersFromPlayer}
        onReadSurah={readSurahFromPlayer}
      />

      <ReciterSheet visible={reciterSheetOpen} onClose={closeReciterSheet} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  homeLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  readerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
});
