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
import type {
  AudioStatus,
  PlaybackRate,
  Reciter,
  RepeatMode,
  SleepTimerOption,
} from '../types';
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

export interface SleepTimerState {
  option: SleepTimerOption;
  /** Wall-clock timestamp when a minute-based timer fires (null otherwise). */
  endsAt: number | null;
  /** Milliseconds left for a minute-based timer (null when not a countdown). */
  remainingMillis: number | null;
}

export interface AudioStateValue {
  status: AudioStatus;
  currentSurahNumber: number | null;
  /** Arabic, user-facing error message when `status === 'error'`. */
  error: string | null;
  /** True while the player is buffering (includes mid-stream stalls). */
  isBuffering: boolean;
  /** Selected playback speed (0.75x – 2x). */
  playbackRate: PlaybackRate;
  setPlaybackRate: (rate: PlaybackRate) => void;
  /** What happens when the current surah finishes. */
  repeatMode: RepeatMode;
  setRepeatMode: (mode: RepeatMode) => void;
  /** Active sleep timer (off, minutes countdown, or end of surah). */
  sleepTimer: SleepTimerState;
  setSleepTimer: (option: SleepTimerOption) => void;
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
  /** Jumps relative to the current position (e.g. ±10s), clamped to the surah. */
  seekBy: (deltaMillis: number) => Promise<void>;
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

const SLEEP_OFF: SleepTimerState = {
  option: 'off',
  endsAt: null,
  remainingMillis: null,
};

const PLAYBACK_RATES: readonly PlaybackRate[] = [0.75, 1, 1.25, 1.5, 2];

/** How close to the end of a surah counts as a natural finish (ms). */
const NATURAL_FINISH_MARGIN_MS = 1500;
/** Window during which stale status snapshots from a rolled-back advance are ignored. */
const ROLLBACK_WINDOW_MS = 2000;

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
  const [playbackRate, setPlaybackRateState] = useState<PlaybackRate>(1);
  const [repeatMode, setRepeatModeState] = useState<RepeatMode>('auto');
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerState>(SLEEP_OFF);

  /* ------------------------------- Refs -------------------------------- */
  const sessionRef = useRef<AudioPlaylistSession | null>(null);
  const playbackRateRef = useRef<PlaybackRate>(1);
  const repeatModeRef = useRef<RepeatMode>('auto');
  const sleepOptionRef = useRef<SleepTimerOption>('off');
  const sleepEndsAtRef = useRef<number | null>(null);
  const sleepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rollbackRef = useRef<{ surahNumber: number; until: number } | null>(null);
  const manualTrackChangeAtRef = useRef(0);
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

  /* --------------------------- Playback options ------------------------- */
  const clearSleepInterval = useCallback(() => {
    if (sleepIntervalRef.current != null) {
      clearInterval(sleepIntervalRef.current);
      sleepIntervalRef.current = null;
    }
  }, []);

  const applyLoopToSession = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    // While an "end of surah" sleep timer is armed we let the track finish
    // naturally (even in repeat-one mode) so we can stop exactly at its end.
    const repeatSingle =
      repeatModeRef.current === 'repeat-one' && sleepOptionRef.current !== 'end-of-surah';
    try {
      session.setLoopMode(repeatSingle ? 'single' : 'none');
    } catch (error) {
      console.warn('[AudioProvider] Failed to apply loop mode', error);
    }
  }, []);

  const resetSleepTimerState = useCallback(
    (restoreLoop: boolean) => {
      clearSleepInterval();
      sleepOptionRef.current = 'off';
      sleepEndsAtRef.current = null;
      setSleepTimerState(SLEEP_OFF);
      if (restoreLoop) applyLoopToSession();
    },
    [applyLoopToSession, clearSleepInterval],
  );

  const isAtNaturalFinish = useCallback((): boolean => {
    const duration = durationRef.current;
    if (duration <= 0) return false;
    return positionRef.current >= Math.max(0, duration - NATURAL_FINISH_MARGIN_MS);
  }, []);

  const shouldStopAtNaturalFinish = useCallback((): boolean => {
    return repeatModeRef.current === 'stop' || sleepOptionRef.current === 'end-of-surah';
  }, []);

  /**
   * Stops on the surah that just finished: pauses the playlist, moves back to
   * the finished surah at its start (paused) and marks playback as ended so
   * pressing Play restarts that surah. Used by "stop after surah" and the
   * "end of surah" sleep timer, since ExoPlayer auto-advances playlists.
   */
  const rollbackNaturalFinish = useCallback(
    (finishedSurah: number): boolean => {
      const session = sessionRef.current;
      if (!session) return false;
      rollbackRef.current = {
        surahNumber: finishedSurah,
        until: Date.now() + ROLLBACK_WINDOW_MS,
      };
      commitSurah(finishedSurah);
      // commitSurah clears the ended flag, so mark it afterwards: pressing Play
      // must restart this surah from the beginning.
      endedRef.current = true;
      commitStatus('paused');
      commitBuffering(false);
      try {
        void session.pause().catch((error: unknown) => {
          console.warn('[AudioProvider] Failed to pause after surah end', error);
        });
      } catch (error) {
        console.warn('[AudioProvider] Failed to pause after surah end', error);
      }
      try {
        session.selectSurah(finishedSurah, { autoPlay: false });
      } catch (error) {
        console.warn('[AudioProvider] Failed to return to finished surah', error);
      }
      if (sleepOptionRef.current === 'end-of-surah') {
        resetSleepTimerState(true);
      }
      return true;
    },
    [commitBuffering, commitStatus, commitSurah, resetSleepTimerState],
  );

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

      // Ignore stale status snapshots from an auto-advanced track while we are
      // rolling playback back to the surah that just finished. The guard stays
      // active for the whole window, even after the finished surah reports in,
      // so a delayed snapshot of the advanced track can never undo the rollback.
      if (rollbackRef.current) {
        const rollback = rollbackRef.current;
        if (Date.now() >= rollback.until) {
          rollbackRef.current = null;
        } else if (status.surahNumber != null && status.surahNumber !== rollback.surahNumber) {
          return;
        }
      }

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
        const finishedSurah = currentSurahRef.current;
        const naturalAdvance =
          finishedSurah != null &&
          status.surahNumber > finishedSurah &&
          Date.now() - manualTrackChangeAtRef.current >= 1500 &&
          isAtNaturalFinish();
        if (naturalAdvance && shouldStopAtNaturalFinish()) {
          if (rollbackNaturalFinish(finishedSurah)) return;
        }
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
        if (sleepOptionRef.current === 'end-of-surah') {
          resetSleepTimerState(true);
        }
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
    [
      commitBuffering,
      commitProgress,
      commitStatus,
      commitSurah,
      fail,
      isAtNaturalFinish,
      resetSleepTimerState,
      rollbackNaturalFinish,
      shouldStopAtNaturalFinish,
    ],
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
      rollbackRef.current = null;
      statusRef.current = 'loading';
      setState({ status: 'loading', currentSurahNumber: surahNumber, error: null, isBuffering: false });
      setProgress({ positionMillis: startAt, durationMillis: 0 });

      // Release the previous playlist before creating the next one.
      const previousSession = sessionRef.current;
      sessionRef.current = null;
      sessionReciterKeyRef.current = null;
      previousSession?.dispose();

      try {
        const loopMode: 'none' | 'single' =
          repeatModeRef.current === 'repeat-one' && sleepOptionRef.current !== 'end-of-surah'
            ? 'single'
            : 'none';
        const result = await createAudioPlaylistSessionAsync({
          reciter: activeReciter,
          surahNumber,
          autoPlay,
          positionMillis: startAt,
          playbackRate: playbackRateRef.current,
          loop: loopMode,
          getMetadata: (targetSurah) => buildMetadata(targetSurah, activeReciter.name),
          onStatus: (status) => handleStatus(token, status, autoPlay),
          onTrackChanged: (nextSurah) => {
            if (token !== loadIdRef.current) return;
            if (statusRef.current === 'error' || statusRef.current === 'idle') return;
            if (rollbackRef.current) {
              const rollback = rollbackRef.current;
              if (Date.now() >= rollback.until) {
                rollbackRef.current = null;
              } else if (nextSurah !== rollback.surahNumber) {
                return;
              }
            }
            const previousSurah = currentSurahRef.current;
            if (previousSurah === nextSurah) return;

            const naturalAdvance =
              previousSurah != null &&
              nextSurah > previousSurah &&
              Date.now() - manualTrackChangeAtRef.current >= 1500 &&
              isAtNaturalFinish();
            if (naturalAdvance && shouldStopAtNaturalFinish()) {
              rollbackNaturalFinish(previousSurah);
              return;
            }
            commitSurah(nextSurah);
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
    [
      buildMetadata,
      fail,
      handleStatus,
      commitSurah,
      isAtNaturalFinish,
      rollbackNaturalFinish,
      shouldStopAtNaturalFinish,
    ],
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
          rollbackRef.current = null;
          manualTrackChangeAtRef.current = Date.now();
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

  const seekBy = useCallback(
    async (deltaMillis: number) => {
      if (!Number.isFinite(deltaMillis) || deltaMillis === 0) return;
      await seekTo(positionRef.current + deltaMillis);
    },
    [seekTo],
  );

  const setPlaybackRate = useCallback((rate: PlaybackRate) => {
    if (!PLAYBACK_RATES.includes(rate)) return;
    playbackRateRef.current = rate;
    setPlaybackRateState(rate);
    const session = sessionRef.current;
    if (!session) return;
    try {
      session.setPlaybackRate(rate);
    } catch (error) {
      console.warn('[AudioProvider] Failed to apply playback rate', error);
    }
  }, []);

  const setRepeatMode = useCallback(
    (mode: RepeatMode) => {
      if (mode !== 'auto' && mode !== 'repeat-one' && mode !== 'stop') return;
      repeatModeRef.current = mode;
      setRepeatModeState(mode);
      applyLoopToSession();
    },
    [applyLoopToSession],
  );

  const setSleepTimer = useCallback(
    (option: SleepTimerOption) => {
      clearSleepInterval();
      if (option === 'off') {
        resetSleepTimerState(true);
        return;
      }
      if (option === 'end-of-surah') {
        sleepOptionRef.current = 'end-of-surah';
        sleepEndsAtRef.current = null;
        setSleepTimerState({
          option: 'end-of-surah',
          endsAt: null,
          remainingMillis: null,
        });
        applyLoopToSession();
        return;
      }
      if (typeof option !== 'number') return;

      const endsAt = Date.now() + option * 60_000;
      sleepOptionRef.current = option;
      sleepEndsAtRef.current = endsAt;
      setSleepTimerState({
        option,
        endsAt,
        remainingMillis: option * 60_000,
      });
      // A minute timer leaves repeat-one active; only "end of surah" needs
      // the native loop temporarily disabled.
      applyLoopToSession();

      const tick = () => {
        const remaining = Math.max(0, endsAt - Date.now());
        if (remaining > 0) {
          setSleepTimerState((prev) =>
            prev.option === option && prev.endsAt === endsAt
              ? { ...prev, remainingMillis: remaining }
              : prev,
          );
          return;
        }
        if (sleepIntervalRef.current != null) {
          clearInterval(sleepIntervalRef.current);
          sleepIntervalRef.current = null;
        }
        if (sleepOptionRef.current !== option || sleepEndsAtRef.current !== endsAt) return;
        sleepOptionRef.current = 'off';
        sleepEndsAtRef.current = null;
        setSleepTimerState(SLEEP_OFF);
        if (statusRef.current === 'playing') {
          void pause();
        }
      };

      sleepIntervalRef.current = setInterval(tick, 500);
    },
    [applyLoopToSession, clearSleepInterval, pause, resetSleepTimerState],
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
    rollbackRef.current = null;
    statusRef.current = 'idle';
    resetSleepTimerState(false);
    setState(INITIAL_STATE);
    setProgress(INITIAL_PROGRESS);
  }, [resetSleepTimerState]);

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
      clearSleepInterval();
      const session = sessionRef.current;
      sessionRef.current = null;
      sessionReciterKeyRef.current = null;
      session?.dispose();
    };
  }, [clearSleepInterval]);

  /* ------------------------------- Contexts ----------------------------- */
  const stateValue = useMemo<AudioStateValue>(
    () => ({
      status: state.status,
      currentSurahNumber: state.currentSurahNumber,
      error: state.error,
      isBuffering: state.isBuffering,
      playbackRate,
      setPlaybackRate,
      repeatMode,
      setRepeatMode,
      sleepTimer,
      setSleepTimer,
      playSurah,
      togglePlayPause,
      retry,
      next,
      previous,
      seekTo,
      seekBy,
      dismiss,
    }),
    [
      state,
      playbackRate,
      setPlaybackRate,
      repeatMode,
      setRepeatMode,
      sleepTimer,
      setSleepTimer,
      playSurah,
      togglePlayPause,
      retry,
      next,
      previous,
      seekTo,
      seekBy,
      dismiss,
    ],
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
