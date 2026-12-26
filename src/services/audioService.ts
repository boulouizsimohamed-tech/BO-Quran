import {
  createAudioPlaylist,
  setAudioModeAsync,
  type AudioLockScreenOptions,
  type AudioMetadata,
  type AudioPlaylist,
  type AudioSource,
} from 'expo-audio';
import { Asset } from 'expo-asset';
import type { Reciter } from '../types';
import { padSurahNumber } from '../utils/format';

export const MIN_SURAH_NUMBER = 1;
export const MAX_SURAH_NUMBER = 114;

/* -------------------------------------------------------------------------- */
/*  Errors                                                                    */
/* -------------------------------------------------------------------------- */

export type AudioErrorCode = 'UNAVAILABLE' | 'MODE' | 'LOAD' | 'PLAY' | 'PAUSE' | 'SEEK';

export class AudioUnavailableError extends Error {
  readonly code = 'UNAVAILABLE' as const;
  readonly reciterName: string;
  readonly surahNumber: number;

  constructor(reciterName: string, surahNumber: number, message?: string) {
    super(message ?? `Surah ${surahNumber} is not available for reciter "${reciterName}".`);
    this.name = 'AudioUnavailableError';
    this.reciterName = reciterName;
    this.surahNumber = surahNumber;
  }
}

export class AudioPlaybackError extends Error {
  readonly code: AudioErrorCode;
  readonly cause?: unknown;

  constructor(code: AudioErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'AudioPlaybackError';
    this.code = code;
    this.cause = cause;
  }
}

/* -------------------------------------------------------------------------- */
/*  URL building & queue helpers                                              */
/* -------------------------------------------------------------------------- */

export function isValidSurahNumber(surahNumber: number): boolean {
  return (
    Number.isInteger(surahNumber) &&
    surahNumber >= MIN_SURAH_NUMBER &&
    surahNumber <= MAX_SURAH_NUMBER
  );
}

/** 1 -> "001.mp3", 114 -> "114.mp3" */
export function formatSurahAudioFile(surahNumber: number): string {
  return `${padSurahNumber(surahNumber)}.mp3`;
}

/**
 * Builds the streaming URL: `<moshaf server><zero-padded surah number>.mp3`.
 * Throws `AudioUnavailableError` when the selected reciter does not cover it.
 */
export function buildSurahAudioUrl(reciter: Reciter, surahNumber: number): string {
  if (!isValidSurahNumber(surahNumber)) {
    throw new AudioUnavailableError(reciter.name, surahNumber, `Invalid surah number: ${surahNumber}`);
  }
  if (!reciter.serverUrl || !/^https?:\/\//.test(reciter.serverUrl)) {
    throw new AudioUnavailableError(reciter.name, surahNumber);
  }
  if (!reciter.surahIds.includes(surahNumber)) {
    throw new AudioUnavailableError(reciter.name, surahNumber);
  }

  const base = reciter.serverUrl.endsWith('/') ? reciter.serverUrl : `${reciter.serverUrl}/`;
  return `${base}${formatSurahAudioFile(surahNumber)}`;
}

/** Next surah after `current` that exists on the reciter's server. */
export function findNextAvailableSurah(reciter: Reciter, current: number): number | null {
  for (const candidate of reciter.surahIds) {
    if (candidate > current) return candidate;
  }
  return null;
}

/** Previous surah before `current` that exists on the reciter's server. */
export function findPreviousAvailableSurah(reciter: Reciter, current: number): number | null {
  for (let index = reciter.surahIds.length - 1; index >= 0; index -= 1) {
    const candidate = reciter.surahIds[index];
    if (candidate < current) return candidate;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  User-facing error messages (Arabic)                                       */
/* -------------------------------------------------------------------------- */

export function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; code?: unknown };
    if (typeof record.message === 'string' && record.message.length > 0) {
      return typeof record.code === 'number' || typeof record.code === 'string'
        ? `${record.message} (code ${String(record.code)})`
        : record.message;
    }
  }
  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown audio error';
  }
}

export function toUserAudioError(error: unknown): string {
  if (error instanceof AudioUnavailableError) {
    return 'هذه السورة غير متوفرة بصوت القارئ المحدد. اختر قارئًا آخر ثم أعد المحاولة.';
  }

  if (error instanceof AudioPlaybackError) {
    switch (error.code) {
      case 'MODE':
        return 'تعذّر تهيئة المشغّل الصوتي على هذا الجهاز.';
      case 'LOAD': {
        const raw = error.message.toLowerCase();
        const looksLikeNetwork =
          /network|timeout|timed out|failed to connect|unable to connect|connection|unknown host|unable to resolve|offline|load failed|source error|http/.test(
            raw,
          );
        return looksLikeNetwork
          ? 'تعذّر الاتصال بخادم التلاوة. تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.'
          : 'تعذّر تحميل التلاوة. تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.';
      }
      case 'PLAY':
        return 'تعذّر تشغيل التلاوة. أعد المحاولة.';
      case 'PAUSE':
        return 'تعذّر إيقاف التلاوة مؤقتًا. أعد المحاولة.';
      case 'SEEK':
        return 'تعذّر الانتقال إلى هذا الموضع من التلاوة.';
      case 'UNAVAILABLE':
        return 'التلاوة غير متاحة حاليًا.';
      default:
        return 'حدث خطأ أثناء تشغيل التلاوة. أعد المحاولة.';
    }
  }

  return 'حدث خطأ أثناء تشغيل التلاوة. تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.';
}

/* -------------------------------------------------------------------------- */
/*  Audio mode                                                                */
/* -------------------------------------------------------------------------- */

let audioModePromise: Promise<void> | null = null;

/**
 * Configures the shared audio session once: plays in silent mode (iOS),
 * keeps playing in background, and pauses respectfully when other apps take
 * over the audio focus. `doNotMix` is required for lock-screen controls.
 */
export function configureAudioMode(): Promise<void> {
  if (!audioModePromise) {
    audioModePromise = setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
      shouldRouteThroughEarpiece: false,
    }).catch((error: unknown) => {
      audioModePromise = null;
      throw new AudioPlaybackError('MODE', extractErrorMessage(error), error);
    });
  }
  return audioModePromise;
}

/* -------------------------------------------------------------------------- */
/*  Lock-screen artwork                                                       */
/* -------------------------------------------------------------------------- */

const APP_ICON_MODULE = require('../../assets/icon.png') as number;
/** Hosted copy of the app icon for standalone builds where bundled resources have no file URL. */
const REMOTE_APP_ICON_URL =
  'https://raw.githubusercontent.com/boulouizsimohamed-tech/BO-Quran/main/assets/icon.png';

let artworkUrlPromise: Promise<string | undefined> | null = null;

/**
 * Resolves an artwork URL the native media service can open with `URL.openConnection()`.
 * In development the bundled icon is downloaded to a real `file://` cache path; in a
 * standalone build the resource name has no usable scheme, so the hosted icon is used.
 */
export function resolveLockScreenArtworkUrl(): Promise<string | undefined> {
  if (!artworkUrlPromise) {
    artworkUrlPromise = (async () => {
      try {
        const asset = Asset.fromModule(APP_ICON_MODULE);
        if (!asset.downloaded) {
          await asset.downloadAsync();
        }
        const candidate = asset.localUri ?? asset.uri;
        if (
          typeof candidate === 'string' &&
          /^(file|https?):\/\//.test(candidate) &&
          !candidate.startsWith('file:///android_res/')
        ) {
          return candidate;
        }
      } catch (error) {
        console.warn('[audioService] Unable to resolve the local app icon file', error);
      }
      return REMOTE_APP_ICON_URL;
    })();
  }
  return artworkUrlPromise;
}

/* -------------------------------------------------------------------------- */
/*  Playlist session                                                          */
/* -------------------------------------------------------------------------- */

/** Status emitted by `expo-audio` for an `AudioPlaylist` (plus native error payloads). */
export interface PlaylistPlaybackStatus {
  currentIndex: number;
  trackCount: number;
  currentTime: number;
  duration: number;
  playing: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  didJustFinish: boolean;
  error?: unknown;
  /** Surah mapped from `currentIndex`, or null when the index is unknown. */
  surahNumber: number | null;
}

export interface AudioPlaylistSessionOptions {
  reciter: Reciter;
  /** Surah to start on (must be available for the reciter). */
  surahNumber: number;
  autoPlay: boolean;
  positionMillis?: number;
  /** Initial playback speed (1 = normal). */
  playbackRate?: number;
  /** Initial loop mode ('single' repeats the current surah). */
  loop?: 'none' | 'single';
  /** Lock-screen metadata for a given surah (artwork is attached by the session). */
  getMetadata: (surahNumber: number) => AudioMetadata;
  onStatus: (status: PlaylistPlaybackStatus) => void;
  /** Fired when playback moves to another surah (manual skip or auto-advance). */
  onTrackChanged?: (surahNumber: number, previousSurahNumber: number | null) => void;
}

export interface AudioPlaylistSession {
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(positionMillis: number): Promise<void>;
  /** Changes the playback speed of the current playlist (0.1–2.0). */
  setPlaybackRate(rate: number): void;
  /** Sets native repeat behaviour for the current surah. */
  setLoopMode(mode: 'none' | 'single'): void;
  /** Selects an available surah in the playlist; returns false when unavailable. */
  selectSurah(surahNumber: number, options?: { autoPlay?: boolean }): boolean;
  getCurrentSurahNumber(): number | null;
  getStatus(): PlaylistPlaybackStatus;
  /** Stops playback, clears lock-screen controls and releases all native resources. */
  dispose(): void;
}

export interface CreatedAudioPlaylistSession {
  session: AudioPlaylistSession;
  status: PlaylistPlaybackStatus;
}

interface PlaylistTrackList {
  surahNumbers: number[];
  sources: AudioSource[];
}

function buildPlaylistTrackList(reciter: Reciter): PlaylistTrackList {
  const surahNumbers: number[] = [];
  const sources: AudioSource[] = [];
  for (const surahNumber of reciter.surahIds) {
    try {
      sources.push({ uri: buildSurahAudioUrl(reciter, surahNumber) });
      surahNumbers.push(surahNumber);
    } catch (error) {
      console.warn(`[audioService] Skipping unavailable surah ${surahNumber}`, error);
    }
  }
  return { surahNumbers, sources };
}

const LOCK_SCREEN_OPTIONS: AudioLockScreenOptions = {
  showNextTrack: true,
  showPreviousTrack: true,
  showSeekForward: true,
  showSeekBackward: true,
  seekForwardIntervalSeconds: 10,
  seekBackwardIntervalSeconds: 10,
};

function toPlaybackError(code: AudioErrorCode, error: unknown): AudioPlaybackError {
  return error instanceof AudioPlaybackError
    ? error
    : new AudioPlaybackError(code, extractErrorMessage(error), error);
}

/**
 * Creates a native audio playlist containing every surah available for the
 * reciter. Using a playlist (instead of a single player) is what lets the
 * lock screen and notification expose working Next / Previous surah controls
 * and lets ExoPlayer advance to the following surah without reloading.
 */
export async function createAudioPlaylistSessionAsync(
  options: AudioPlaylistSessionOptions,
): Promise<CreatedAudioPlaylistSession> {
  try {
    await configureAudioMode();
  } catch (error) {
    // Audio mode is a nicety (silent-mode / background behaviour); never block playback on it.
    console.warn('[audioService] Audio mode configuration failed', error);
  }

  const { reciter, surahNumber, autoPlay } = options;
  const { surahNumbers, sources } = buildPlaylistTrackList(reciter);
  const initialIndex = surahNumbers.indexOf(surahNumber);
  if (initialIndex < 0) {
    throw new AudioUnavailableError(reciter.name, surahNumber);
  }

  const artworkUrl = await resolveLockScreenArtworkUrl();

  let nativePlaylist: AudioPlaylist | null = null;
  let disposed = false;
  let currentSurahNumber: number | null = surahNumber;
  const subscriptions: { remove(): void }[] = [];

  const metadataFor = (targetSurah: number): AudioMetadata => {
    const base = options.getMetadata(targetSurah);
    return artworkUrl ? { ...base, artworkUrl } : base;
  };

  const buildStatus = (raw: unknown): PlaylistPlaybackStatus => {
    const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const index = typeof record.currentIndex === 'number' ? record.currentIndex : 0;
    return {
      currentIndex: index,
      trackCount:
        typeof record.trackCount === 'number' ? record.trackCount : surahNumbers.length,
      currentTime: typeof record.currentTime === 'number' ? record.currentTime : 0,
      duration: typeof record.duration === 'number' ? record.duration : 0,
      playing: Boolean(record.playing),
      isBuffering: Boolean(record.isBuffering),
      isLoaded: Boolean(record.isLoaded),
      didJustFinish: Boolean(record.didJustFinish),
      error: record.error,
      surahNumber: index >= 0 && index < surahNumbers.length ? surahNumbers[index] : null,
    };
  };

  const requirePlaylist = (code: AudioErrorCode): AudioPlaylist => {
    if (disposed || !nativePlaylist) {
      throw new AudioPlaybackError(code, 'The audio playlist has already been released.');
    }
    return nativePlaylist;
  };

  const updateMetadataFor = (targetSurah: number) => {
    if (!nativePlaylist) return;
    try {
      nativePlaylist.updateLockScreenMetadata(metadataFor(targetSurah));
    } catch (error) {
      console.warn('[audioService] Failed to update lock-screen metadata', error);
    }
  };

  const handleTrackChange = (nextSurah: number | null) => {
    if (disposed || nextSurah == null || nextSurah === currentSurahNumber) return;
    const previous = currentSurahNumber;
    currentSurahNumber = nextSurah;
    updateMetadataFor(nextSurah);
    try {
      options.onTrackChanged?.(nextSurah, previous);
    } catch (error) {
      console.error('[audioService] Track change handler failed', error);
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;

    for (const subscription of subscriptions.splice(0)) {
      try {
        subscription.remove();
      } catch (error) {
        console.warn('[audioService] Failed to remove playlist listener', error);
      }
    }

    const playlist = nativePlaylist;
    nativePlaylist = null;
    if (!playlist) return;

    // Clear lock-screen controls first so no stale notification remains.
    try {
      playlist.clearLockScreenControls();
    } catch (error) {
      console.warn('[audioService] Failed to clear lock-screen controls', error);
    }
    try {
      playlist.pause();
    } catch (error) {
      console.warn('[audioService] Failed to pause playlist while disposing', error);
    }
    try {
      playlist.destroy();
    } catch (error) {
      console.warn('[audioService] Failed to destroy audio playlist', error);
    }
    try {
      // Release the native SharedObject (releases the ExoPlayer + service binding).
      playlist.release();
    } catch (error) {
      console.warn('[audioService] Failed to release audio playlist', error);
    }
  };

  try {
    const initialLoop = options.loop ?? 'none';
    const playlist = createAudioPlaylist({ sources, updateInterval: 200, loop: initialLoop });
    nativePlaylist = playlist;

    playlist.volume = 1.0;
    playlist.loop = initialLoop;
    const initialRate = options.playbackRate ?? 1;
    if (Number.isFinite(initialRate) && initialRate > 0) {
      playlist.playbackRate = initialRate;
    }

    subscriptions.push(
      playlist.addListener('playlistStatusUpdate', (rawStatus) => {
        if (disposed) return;
        try {
          const status = buildStatus(rawStatus);
          // Keep the current surah in sync even if a track-changed event was coalesced.
          if (
            status.surahNumber != null &&
            status.surahNumber !== currentSurahNumber &&
            (status.playing ||
              status.isLoaded ||
              status.isBuffering ||
              status.currentTime > 0 ||
              status.didJustFinish)
          ) {
            handleTrackChange(status.surahNumber);
          }
          options.onStatus(status);
        } catch (error) {
          console.error('[audioService] Playlist status handler failed', error);
        }
      }),
    );

    subscriptions.push(
      playlist.addListener('trackChanged', (event) => {
        if (disposed) return;
        const index = event?.currentIndex;
        const nextSurah =
          typeof index === 'number' && index >= 0 && index < surahNumbers.length
            ? surahNumbers[index]
            : null;
        handleTrackChange(nextSurah);
      }),
    );

    // Expose play/pause, seek and next/previous surah on the lock screen / notification.
    playlist.setActiveForLockScreen(true, metadataFor(surahNumber), LOCK_SCREEN_OPTIONS);

    if (initialIndex !== 0) {
      playlist.skipTo(initialIndex);
    }
    const startSeconds = Math.max(0, Math.floor(options.positionMillis ?? 0)) / 1000;
    if (startSeconds > 0) {
      await playlist.seekTo(startSeconds);
    }
    if (autoPlay) {
      playlist.play();
    }

    const status = buildStatus(playlist.currentStatus);
    status.surahNumber = surahNumber;

    const session: AudioPlaylistSession = {
      async play(): Promise<void> {
        try {
          requirePlaylist('PLAY').play();
        } catch (error) {
          throw toPlaybackError('PLAY', error);
        }
      },
      async pause(): Promise<void> {
        try {
          requirePlaylist('PAUSE').pause();
        } catch (error) {
          throw toPlaybackError('PAUSE', error);
        }
      },
      async seekTo(positionMillis: number): Promise<void> {
        const seconds = Math.max(0, Math.floor(positionMillis)) / 1000;
        try {
          await requirePlaylist('SEEK').seekTo(seconds);
        } catch (error) {
          throw toPlaybackError('SEEK', error);
        }
      },
      setPlaybackRate(rate: number): void {
        try {
          requirePlaylist('PLAY').playbackRate = rate;
        } catch (error) {
          throw toPlaybackError('PLAY', error);
        }
      },
      setLoopMode(mode: 'none' | 'single'): void {
        try {
          requirePlaylist('PLAY').loop = mode;
        } catch (error) {
          throw toPlaybackError('PLAY', error);
        }
      },
      selectSurah(targetSurahNumber: number, selectOptions = {}): boolean {
        const targetIndex = surahNumbers.indexOf(targetSurahNumber);
        if (targetIndex < 0) return false;
        try {
          const active = requirePlaylist('LOAD');
          active.skipTo(targetIndex);
          if (selectOptions.autoPlay !== false) {
            active.play();
          }
          return true;
        } catch (error) {
          throw toPlaybackError('LOAD', error);
        }
      },
      getCurrentSurahNumber(): number | null {
        return currentSurahNumber;
      },
      getStatus(): PlaylistPlaybackStatus {
        return buildStatus(requirePlaylist('LOAD').currentStatus);
      },
      dispose,
    };

    return { session, status };
  } catch (error) {
    dispose();
    throw toPlaybackError('LOAD', error);
  }
}
