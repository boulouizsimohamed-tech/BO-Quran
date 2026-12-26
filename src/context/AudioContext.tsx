import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import type { AudioStatus, Reciter } from '../types';
import { useQuran } from './QuranContext';
import { useSettings } from './SettingsContext';
import {
  AudioPlaybackError,
  buildSurahAudioUrl,
  configureAudioMode,
  createAudioPlaylistSessionAsync,
  findNextAvailableSurah,
  findPreviousAvailableSurah,
  isValidSurahNumber,
  toUserAudioError,
  type AudioPlaylistSession,
  type PlaylistPlaybackStatus,
} from '../services/audioService';
import { clamp } from '../utils/format';

export interface PlaySurahOptions {
  autoPlay?: boolean;
  positionMillis?: number;
  forceReload?: boolean;
}

export interface AudioStateValue {
  status: AudioStatus;
  currentSurahNumber: number | null;
  /** Arabic, user-facing error message when `status === 'error'`. */
  error: string | null;
  /** True while the player is buffering (includes mid-stream stalls). */
  isBuffering: boolean;
  /**
   * Starts streaming a surah with the selected reciter. If that surah is
   * already loaded, it resumes when paused instead of restarting.
   */
  playSurah: (surahNumber: number, options?: PlaySurahOptions) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  /** Retries loading the current surah after an error. */
  retry: () => Promise<void>;
  /** Moves to the next available surah. Returns the target number, or null. */
  next: () => number | null;
  /** Moves to the previous available surah. Returns the target number, or null. */
  previous: () => number | null;
  seekTo: (positionMillis: number) => Promise<void>;
  /** Stops playback, clears lock-screen controls and hides the mini player. */
  dismiss: () => void;
}

export interface AudioProgressValue {
  positionMillis: number;
  durationMillis: number;
}

export type AudioContextValue = AudioStateValue & AudioProgressValue;

const AudioStateContext = createContext<AudioStateValue | null>(null);
const AudioProgressContext = createContext<AudioProgressValue | null>(null);

interface LoadSurahOptions {
  autoPlay?: boolean;
  positionMillis?: number;
  reciter?: Reciter;
}

interface InternalState {
  status: AudioStatus;
  currentSurahNumber: number | null;
  error: string | null;
  isBuffering: boolean;
}

const INITIAL_STATE: InternalState = {
  status: 'idle',
  currentSurahNumber: null,
  error: null,
  isBuffering: false,
};

const INITIAL_PROGRESS: AudioProgressValue = {
  positionMillis: 0,
  durationMillis: 0,
};

function secondsToMillis(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;
}

function reciterSessionKey(reciter: Reciter): string {
  return `${reciter.id}:${reciter.moshafId}`;
}

export function AudioProvider({ children }: PropsWithChildren) {
  const { reciter } = useSettings();
  const { data: quranData } = useQuran();

  const [state, setState] = useState<InternalState>(INITIAL_STATE);
  const [progress, setProgress] = useState<AudioProgressValue>(INITIAL_PROGRESS);

  /* ------------------------------- Refs -------------------------------- */
  const sessionRef = useRef<AudioPlaylistSession | null>(null);
  const sessionReciterKeyRef = useRef<string | null>(null);
  const loadIdRef = useRef(0);
  const statusRef = useRef<AudioStatus>('idle');
  const currentSurahRef = useRef<number | null>(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const bufferingRef = useRef(false);
  const endedRef = useRef(false);
  const reciterRef = useRef<Reciter>(reciter);
  const quranDataRef = useRef(quranData);
  quranDataRef.current = quranData;
  const previousReciterKeyRef = useRef<string | null>(null);
  const loadSurahRef = useRef<(surahNumber: number, options?: LoadSurahOptions) => Promise<void>>(
    async () => undefined,
  );

  /* --------------------------- State commiters -------------------------- */
  const commitStatus = useCallback((next: AudioStatus, error: string | null = null) => {
    statusRef.current = next;
    setState((prev) =>
      prev.status === next && prev.error === error ? prev : { ...prev, status: next, error },
    );
  }, []);

  const commitBuffering = useCallback((value: boolean) => {
    if (bufferingRef.current === value) return;
    bufferingRef.current = value;
    setState((prev) => (prev.isBuffering === value ? prev : { ...prev, isBuffering: value }));
  }, []);

  const commitProgress = useCallback((positionMillis: number, durationMillis?: number) => {
    positionRef.current = positionMillis;
    if (durationMillis !== undefined) durationRef.current = durationMillis;
    const duration = durationRef.current;
    setProgress((prev) =>
      prev.positionMillis === positionMillis && prev.durationMillis === duration
        ? prev
        : { positionMillis, durationMillis: duration },
    );
  }, []);

  const commitSurah = useCallback((surahNumber: number) => {
    currentSurahRef.current = surahNumber;
    positionRef.current = 0;
    durationRef.current = 0;
    bufferingRef.current = false;
    endedRef.current = false;
    setState((prev) =>
      prev.currentSurahNumber === surahNumber ? prev : { ...prev, currentSurahNumber: surahNumber },
    );
    setProgress((prev) =>
      prev.positionMillis === 0 && prev.durationMillis === 0
        ? prev
        : { positionMillis: 0, durationMillis: 0 },
    );
  }, []);

  /* ------------------------------ Metadata ------------------------------ */
  const buildMetadata = useCallback(
    (surahNumber: number, reciterName: string): { title: string; artist: string; albumTitle: string } => {
      const surah = quranDataRef.current?.surahs[surahNumber - 1];
      return {
        title: surah ? `سورة ${surah.name}` : `سورة ${surahNumber}`,
        artist: reciterName,
        albumTitle: 'BO Quran',
      };
    },
    [],
  );

  /* ------------------------------ Failures ------------------------------ */
  const fail = useCallback(
    (token: number, error: unknown) => {
      if (token !== loadIdRef.current) return;
      console.warn('[AudioProvider] Playback error', error);
      bufferingRef.current = false;
      endedRef.current = false;
      statusRef.current = 'error';
      const session = sessionRef.current;
      sessionRef.current = null;
      sessionReciterKeyRef.current = null;
      session?.dispose();
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: toUserAudioError(error),
        isBuffering: false,
      }));
    },
    [],
  );

  /* ------------------------ Playback status handler --------------------- */
  const handleStatus = useCallback(
    (token: number, status: PlaylistPlaybackStatus, autoPlay: boolean) => {
      if (token !== loadIdRef.current) return;
      // Errors are terminal for this load; stale or later updates must not overwrite them.
      if (statusRef.current === 'error') return;

      if (status.error) {
        fail(token, new AudioPlaybackError('LOAD', JSON.stringify(status.error)));
        return;
      }

      // A track change can be observed before or without the dedicated trackChanged event.
      if (
        status.surahNumber != null &&
        status.surahNumber !== currentSurahRef.current &&
        (status.playing ||
          status.isLoaded ||
          status.isBuffering ||
          status.currentTime > 0 ||
          status.didJustFinish)
      ) {
        commitSurah(status.surahNumber);
      }

      const positionMillis = secondsToMillis(status.currentTime);
      const durationMillis = secondsToMillis(status.duration);
      if (status.isLoaded || positionMillis > 0) {
        commitProgress(positionMillis, durationMillis > 0 ? durationMillis : undefined);
      } else if (durationMillis > 0) {
        // Keep a requested start position until the player reports a real one.
        commitProgress(positionRef.current, durationMillis);
      }
      commitBuffering(Boolean(status.isBuffering));

      if (status.didJustFinish) {
        endedRef.current = true;
        commitBuffering(false);
        if (statusRef.current !== 'idle') {
          commitStatus('paused');
        }
        return;
      }

      if (status.playing) {
        endedRef.current = false;
        if (statusRef.current !== 'playing') commitStatus('playing');
        return;
      }

      if (statusRef.current === 'loading') {
        // A non-autoplay player loads in the background and rests paused once ready.
        if (!autoPlay && status.isLoaded) commitStatus('paused');
        return;
      }

      // Mid-stream buffering while playing: keep "playing" so the UI shows a spinner.
      if (statusRef.current === 'playing' && status.isBuffering) return;

      if (statusRef.current === 'playing') {
        commitStatus('paused');
      }
    },
    [commitBuffering, commitProgress, commitStatus, commitSurah, fail],
  );

  /* ------------------------------ Loading ------------------------------- */
  const loadSurah = useCallback(
    async (surahNumber: number, options: LoadSurahOptions = {}): Promise<void> => {
      if (!isValidSurahNumber(surahNumber)) return;

      const activeReciter = options.reciter ?? reciterRef.current;
      const autoPlay = options.autoPlay ?? true;
      const startAt = Math.max(0, Math.round(options.positionMillis ?? 0));
      const token = ++loadIdRef.current;

      currentSurahRef.current = surahNumber;
      positionRef.current = startAt;
      durationRef.current = 0;
      endedRef.current = false;
      bufferingRef.current = false;
      statusRef.current = 'loading';
      setState({ status: 'loading', currentSurahNumber: surahNumber, error: null, isBuffering: false });
      setProgress({ positionMillis: startAt, durationMillis: 0 });

      // Release the previous playlist before creating the next one.
      const previousSession = sessionRef.current;
      sessionRef.current = null;
      sessionReciterKeyRef.current = null;
      previousSession?.dispose();

      try {
        const result = await createAudioPlaylistSessionAsync({
          reciter: activeReciter,
          surahNumber,
          autoPlay,
          positionMillis: startAt,
          getMetadata: (targetSurah) => buildMetadata(targetSurah, activeReciter.name),
          onStatus: (status) => handleStatus(token, status, autoPlay),
          onTrackChanged: (nextSurah) => {
            if (token !== loadIdRef.current) return;
            if (statusRef.current === 'error' || statusRef.current === 'idle') return;
            if (currentSurahRef.current !== nextSurah) commitSurah(nextSurah);
          },
        });

        // A newer load (or unmount) superseded this request while it was in flight.
        if (token !== loadIdRef.current || (statusRef.current as AudioStatus) === 'error') {
          result.session.dispose();
          return;
        }

        sessionRef.current = result.session;
        sessionReciterKeyRef.current = reciterSessionKey(activeReciter);

        // Surface the starting snapshot (the playlist may already be ready).
        handleStatus(token, result.status, autoPlay);
      } catch (error) {
        fail(token, error);
      }
    },
    [buildMetadata, fail, handleStatus, commitSurah],
  );

  useEffect(() => {
    loadSurahRef.current = loadSurah;
  }, [loadSurah]);

  // Warm up the shared audio session once on mount. Failure is non-fatal:
  // playback still uses the platform defaults and surfaces any real error later.
  useEffect(() => {
    configureAudioMode().catch((error: unknown) => {
      console.warn('[AudioProvider] Audio mode initialization failed', error);
    });
  }, []);

  /* ------------------------------ Controls ------------------------------ */
  const resume = useCallback(async () => {
    const session = sessionRef.current;
    const surah = currentSurahRef.current;

    if (!session) {
      if (surah != null) await loadSurahRef.current(surah, { autoPlay: true });
      return;
    }
    if (surah == null) return;

    const atEnd =
      endedRef.current ||
      (durationRef.current > 0 && positionRef.current >= durationRef.current - 250);
    if (atEnd) {
      await loadSurahRef.current(surah, { autoPlay: true });
      return;
    }

    const token = loadIdRef.current;
    commitStatus('playing');
    try {
      await session.play();
    } catch (error) {
      fail(token, error);
    }
  }, [commitStatus, fail]);

  const pause = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    const token = loadIdRef.current;
    commitStatus('paused');
    try {
      await session.pause();
    } catch (error) {
      fail(token, error);
    }
  }, [commitStatus, fail]);

  const playSurah = useCallback(
    async (surahNumber: number, options: PlaySurahOptions = {}) => {
      if (!isValidSurahNumber(surahNumber)) return;

      const activeReciter = reciterRef.current;
      const activeKey = reciterSessionKey(activeReciter);
      const currentStatus = statusRef.current;
      const session = sessionRef.current;
      const sessionReady =
        session != null &&
        sessionReciterKeyRef.current === activeKey &&
        currentStatus !== 'error' &&
        currentStatus !== 'idle';

      if (sessionReady && currentSurahRef.current === surahNumber && !options.forceReload) {
        if (options.positionMillis != null) {
          const token = loadIdRef.current;
          const target = Math.max(0, Math.round(options.positionMillis));
          const duration = durationRef.current;
          commitProgress(clamp(target, 0, duration > 0 ? duration : target));
          endedRef.current = false;
          try {
            await session.seekTo(target);
            if (options.autoPlay ?? true) await resume();
          } catch (error) {
            fail(token, error);
          }
          return;
        }
        if (currentStatus === 'paused') await resume();
        return;
      }

      // Fast path: switch to another surah inside the existing playlist, keeping the
      // lock-screen session and its metadata alive instead of rebuilding it.
      if (sessionReady && !options.forceReload && options.positionMillis == null) {
        try {
          buildSurahAudioUrl(activeReciter, surahNumber);
        } catch (error) {
          fail(loadIdRef.current, error);
          return;
        }
        try {
          const selected = session.selectSurah(surahNumber, {
            autoPlay: options.autoPlay ?? true,
          });
          if (selected) return;
        } catch (error) {
          fail(loadIdRef.current, error);
          return;
        }
      }

      await loadSurah(surahNumber, {
        autoPlay: options.autoPlay ?? true,
        positionMillis: options.positionMillis ?? 0,
      });
    },
    [commitProgress, fail, loadSurah, resume],
  );

  const retry = useCallback(async () => {
    const surah = currentSurahRef.current;
    if (surah == null) return;
    await loadSurahRef.current(surah, { autoPlay: true });
  }, []);

  const togglePlayPause = useCallback(async () => {
    const status = statusRef.current;
    if (status === 'idle' || status === 'loading') return;
    if (status === 'error') {
      const surah = currentSurahRef.current;
      if (surah != null) await loadSurahRef.current(surah, { autoPlay: true });
      return;
    }
    if (status === 'playing') {
      await pause();
    } else {
      await resume();
    }
  }, [pause, resume]);

  const seekTo = useCallback(
    async (millis: number) => {
      const session = sessionRef.current;
      const status = statusRef.current;
      if (!session || status === 'idle' || status === 'loading' || status === 'error') return;

      const duration = durationRef.current;
      const max = duration > 0 ? duration : positionRef.current;
      const target = clamp(Math.round(millis), 0, max);
      if (target === positionRef.current) return;

      const token = loadIdRef.current;
      endedRef.current = false;
      commitProgress(target);
      try {
        await session.seekTo(target);
      } catch (error) {
        fail(token, error);
      }
    },
    [commitProgress, fail],
  );

  const goToAdjacent = useCallback(
    (direction: 1 | -1): number | null => {
      const current = currentSurahRef.current;
      if (current == null) return null;

      const activeReciter = reciterRef.current;
      const target =
        direction === 1
          ? findNextAvailableSurah(activeReciter, current)
          : findPreviousAvailableSurah(activeReciter, current);
      if (target == null) return null;

      void playSurah(target, { autoPlay: true });
      return target;
    },
    [playSurah],
  );

  const next = useCallback(() => goToAdjacent(1), [goToAdjacent]);
  const previous = useCallback(() => goToAdjacent(-1), [goToAdjacent]);

  const dismiss = useCallback(() => {
    loadIdRef.current += 1;
    const session = sessionRef.current;
    sessionRef.current = null;
    sessionReciterKeyRef.current = null;
    session?.dispose();

    currentSurahRef.current = null;
    positionRef.current = 0;
    durationRef.current = 0;
    bufferingRef.current = false;
    endedRef.current = false;
    statusRef.current = 'idle';
    setState(INITIAL_STATE);
    setProgress(INITIAL_PROGRESS);
  }, []);

  /* --------------------- React to reciter selection --------------------- */
  useEffect(() => {
    reciterRef.current = reciter;

    const nextKey = reciterSessionKey(reciter);
    const previousKey = previousReciterKeyRef.current;
    previousReciterKeyRef.current = nextKey;
    if (previousKey === nextKey) return;

    const surah = currentSurahRef.current;
    const status = statusRef.current;
    if (surah == null || status === 'idle') return;

    // Keep playing (or staying paused) from the same position with the new voice.
    const shouldAutoPlay = status === 'playing' || status === 'loading';
    void loadSurahRef.current(surah, {
      autoPlay: shouldAutoPlay,
      positionMillis: positionRef.current,
      reciter,
    });
  }, [reciter]);

  /* ------------------------------- Cleanup ------------------------------ */
  useEffect(() => {
    return () => {
      loadIdRef.current += 1;
      const session = sessionRef.current;
      sessionRef.current = null;
      sessionReciterKeyRef.current = null;
      session?.dispose();
    };
  }, []);

  /* ------------------------------- Contexts ----------------------------- */
  const stateValue = useMemo<AudioStateValue>(
    () => ({
      status: state.status,
      currentSurahNumber: state.currentSurahNumber,
      error: state.error,
      isBuffering: state.isBuffering,
      playSurah,
      togglePlayPause,
      retry,
      next,
      previous,
      seekTo,
      dismiss,
    }),
    [state, playSurah, togglePlayPause, retry, next, previous, seekTo, dismiss],
  );

  const progressValue = useMemo<AudioProgressValue>(() => progress, [progress]);

  return (
    <AudioStateContext.Provider value={stateValue}>
      <AudioProgressContext.Provider value={progressValue}>{children}</AudioProgressContext.Provider>
    </AudioStateContext.Provider>
  );
}

/** Playback state + stable actions. Does not re-render on position ticks. */
export function useAudioState(): AudioStateValue {
  const context = useContext(AudioStateContext);
  if (!context) throw new Error('useAudioState must be used inside <AudioProvider>.');
  return context;
}

/** High-frequency position/duration updates (≈5 times per second while playing). */
export function useAudioProgress(): AudioProgressValue {
  const context = useContext(AudioProgressContext);
  if (!context) throw new Error('useAudioProgress must be used inside <AudioProvider>.');
  return context;
}

/** Convenience hook combining state, actions and progress. */
export function useAudio(): AudioContextValue {
  return { ...useAudioState(), ...useAudioProgress() };
}
