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
import { useSettings } from './SettingsContext';
import {
  AudioPlaybackError,
  buildSurahAudioUrl,
  configureAudioMode,
  createSurahPlayerAsync,
  findNextAvailableSurah,
  findPreviousAvailableSurah,
  isValidSurahNumber,
  toUserAudioError,
  type PlaybackStatus,
  type SurahPlayerHandle,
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

function secondsToMillis(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0;
}

export function AudioProvider({ children }: PropsWithChildren) {
  const { reciter } = useSettings();

  const [state, setState] = useState<InternalState>(INITIAL_STATE);
  const [progress, setProgress] = useState<AudioProgressValue>({
    positionMillis: 0,
    durationMillis: 0,
  });

  /* ------------------------------- Refs -------------------------------- */
  const playerRef = useRef<SurahPlayerHandle | null>(null);
  const loadIdRef = useRef(0);
  const statusRef = useRef<AudioStatus>('idle');
  const errorRef = useRef<string | null>(null);
  const currentSurahRef = useRef<number | null>(null);
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const bufferingRef = useRef(false);
  const finishHandledTokenRef = useRef<number | null>(null);
  const reciterRef = useRef<Reciter>(reciter);
  const previousReciterIdRef = useRef<number | null>(null);
  const loadSurahRef = useRef<(surahNumber: number, options?: LoadSurahOptions) => Promise<void>>(
    async () => undefined,
  );

  /* --------------------------- State commiters -------------------------- */
  const commitStatus = useCallback((next: AudioStatus, error: string | null = null) => {
    statusRef.current = next;
    errorRef.current = error;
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

  /* ------------------------------ Failures ------------------------------ */
  const fail = useCallback(
    (token: number, error: unknown) => {
      if (token !== loadIdRef.current) return;
      console.warn('[AudioProvider] Playback error', error);
      bufferingRef.current = false;
      setState((prev) => ({ ...prev, isBuffering: false }));
      commitStatus('error', toUserAudioError(error));
    },
    [commitStatus],
  );

  /* ------------------------ Playback status handler --------------------- */
  const handleStatus = useCallback(
    (token: number, status: PlaybackStatus, autoPlay: boolean) => {
      if (token !== loadIdRef.current) return;
      // Errors are terminal for this load; stale or later updates must not overwrite them.
      if (statusRef.current === 'error') return;

      if (status.error) {
        fail(token, new AudioPlaybackError('LOAD', status.error));
        return;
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
        if (finishHandledTokenRef.current === token) return;
        finishHandledTokenRef.current = token;
        commitBuffering(false);

        const finishedSurah = currentSurahRef.current;
        const nextSurah =
          finishedSurah != null ? findNextAvailableSurah(reciterRef.current, finishedSurah) : null;

        if (nextSurah != null) {
          // Seamless continuation: move on to the next surah automatically.
          void loadSurahRef.current(nextSurah, { autoPlay: true });
        } else {
          // End of the available mushaf — rest at the end of the last surah.
          commitStatus('paused');
        }
        return;
      }

      if (status.playing) {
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
    [commitBuffering, commitProgress, commitStatus, fail],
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
      finishHandledTokenRef.current = null;
      bufferingRef.current = false;
      statusRef.current = 'loading';
      errorRef.current = null;
      setState({ status: 'loading', currentSurahNumber: surahNumber, error: null, isBuffering: false });
      setProgress({ positionMillis: startAt, durationMillis: 0 });

      // Release the previous stream before creating the next one.
      const previousPlayer = playerRef.current;
      playerRef.current = null;
      previousPlayer?.dispose();

      let url: string;
      try {
        url = buildSurahAudioUrl(activeReciter, surahNumber);
      } catch (error) {
        fail(token, error);
        return;
      }

      let result: { player: SurahPlayerHandle; status: PlaybackStatus };
      try {
        result = await createSurahPlayerAsync(url, {
          autoPlay,
          positionMillis: startAt,
          onStatus: (status) => handleStatus(token, status, autoPlay),
        });
      } catch (error) {
        fail(token, error);
        return;
      }

      // A newer load (or unmount) superseded this request while it was in flight.
      if (token !== loadIdRef.current) {
        result.player.dispose();
        return;
      }

      playerRef.current = result.player;

      // The player may have emitted status updates while it was being created, or
      // `currentStatus` may already be settled (e.g. a cached/offline source).
      handleStatus(token, result.status, autoPlay);
    },
    [fail, handleStatus],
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
    const player = playerRef.current;
    if (!player) {
      const surah = currentSurahRef.current;
      if (surah != null) await loadSurahRef.current(surah, { autoPlay: true });
      return;
    }

    const surah = currentSurahRef.current;
    const atEnd =
      durationRef.current > 0 && positionRef.current >= durationRef.current - 250;
    if (surah != null && atEnd) {
      await loadSurahRef.current(surah, { autoPlay: true });
      return;
    }

    const token = loadIdRef.current;
    commitStatus('playing');
    try {
      await player.play();
    } catch (error) {
      fail(token, error);
    }
  }, [commitStatus, fail]);

  const pause = useCallback(async () => {
    const player = playerRef.current;
    if (!player) return;
    const token = loadIdRef.current;
    commitStatus('paused');
    try {
      await player.pause();
    } catch (error) {
      fail(token, error);
    }
  }, [commitStatus, fail]);

  const playSurah = useCallback(
    async (surahNumber: number, options: PlaySurahOptions = {}) => {
      if (!isValidSurahNumber(surahNumber)) return;

      const currentStatus = statusRef.current;
      const sameLoadedTrack =
        currentSurahRef.current === surahNumber &&
        playerRef.current !== null &&
        currentStatus !== 'error' &&
        currentStatus !== 'idle';

      if (sameLoadedTrack && !options.forceReload && options.positionMillis == null) {
        if (currentStatus === 'paused') await resume();
        return;
      }

      await loadSurah(surahNumber, {
        autoPlay: options.autoPlay ?? true,
        positionMillis: options.positionMillis ?? 0,
      });
    },
    [loadSurah, resume],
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
      const player = playerRef.current;
      const status = statusRef.current;
      if (!player || status === 'idle' || status === 'loading' || status === 'error') return;

      const duration = durationRef.current;
      const max = duration > 0 ? duration : positionRef.current;
      const target = clamp(Math.round(millis), 0, max);
      if (target === positionRef.current) return;

      const token = loadIdRef.current;
      commitProgress(target);
      try {
        await player.seekTo(target);
      } catch (error) {
        fail(token, error);
      }
    },
    [commitProgress, fail],
  );

  const goToAdjacent = useCallback((direction: 1 | -1): number | null => {
    const current = currentSurahRef.current;
    if (current == null) return null;

    const activeReciter = reciterRef.current;
    const target =
      direction === 1
        ? findNextAvailableSurah(activeReciter, current)
        : findPreviousAvailableSurah(activeReciter, current);
    if (target == null) return null;

    void loadSurahRef.current(target, { autoPlay: true });
    return target;
  }, []);

  const next = useCallback(() => goToAdjacent(1), [goToAdjacent]);
  const previous = useCallback(() => goToAdjacent(-1), [goToAdjacent]);

  /* --------------------- React to reciter selection --------------------- */
  useEffect(() => {
    reciterRef.current = reciter;

    const previousId = previousReciterIdRef.current;
    previousReciterIdRef.current = reciter.id;
    if (previousId === reciter.id) return;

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
      const player = playerRef.current;
      playerRef.current = null;
      player?.dispose();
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
    }),
    [state, playSurah, togglePlayPause, retry, next, previous, seekTo],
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
