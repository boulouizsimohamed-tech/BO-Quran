import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus as ExpoAudioStatus,
} from 'expo-audio';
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

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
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
        const looksLikeNetwork = /network|timeout|timed out|failed to connect|unknown host|unable to resolve|offline|load failed/.test(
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

/** Playback status emitted by `expo-audio` for an `AudioPlayer`. */
export type PlaybackStatus = ExpoAudioStatus;

/**
 * Configures the shared audio session once: plays in silent mode (iOS),
 * keeps playing in background, and pauses respectfully when other apps take
 * over the audio focus.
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
/*  Streaming player lifecycle                                                */
/* -------------------------------------------------------------------------- */

export interface SurahPlayerHandle {
  /** Requests playback. Async failures surface through the status listener. */
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(positionMillis: number): Promise<void>;
  /** Detaches listeners and releases the native player. Never throws. */
  dispose(): void;
}

export interface CreateSurahPlayerOptions {
  autoPlay: boolean;
  positionMillis?: number;
  onStatus: (status: PlaybackStatus) => void;
}

export interface CreatedSurahPlayer {
  player: SurahPlayerHandle;
  status: PlaybackStatus;
}

function toPlaybackError(code: AudioErrorCode, error: unknown): AudioPlaybackError {
  return error instanceof AudioPlaybackError
    ? error
    : new AudioPlaybackError(code, extractErrorMessage(error), error);
}

/**
 * Creates a streaming `expo-audio` player for a surah URL.
 * Always rejects with `AudioPlaybackError` when the player cannot be created.
 */
export async function createSurahPlayerAsync(
  url: string,
  options: CreateSurahPlayerOptions,
): Promise<CreatedSurahPlayer> {
  try {
    await configureAudioMode();
  } catch (error) {
    // Audio mode is a nicety (silent-mode / background behaviour); never block playback on it.
    console.warn('[audioService] Audio mode configuration failed', error);
  }

  let nativePlayer: AudioPlayer | null = null;
  let subscription: { remove(): void } | null = null;
  let disposed = false;

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;

    try {
      subscription?.remove();
    } catch (error) {
      console.warn('[audioService] Failed to remove playback listener', error);
    }
    subscription = null;

    const player = nativePlayer;
    nativePlayer = null;
    if (!player) return;

    try {
      // `release()` detaches the native SharedObject and frees the ExoPlayer /
      // AVPlayer; `remove()` alone only detaches it from the module registry.
      player.release();
    } catch (error) {
      console.warn('[audioService] Failed to release audio player', error);
    }
  };

  const requirePlayer = (code: AudioErrorCode): AudioPlayer => {
    if (disposed || !nativePlayer) {
      throw new AudioPlaybackError(code, 'The audio player has already been released.');
    }
    return nativePlayer;
  };

  try {
    const player = createAudioPlayer({ uri: url }, { updateInterval: 200 });
    nativePlayer = player;

    player.volume = 1.0;
    player.shouldCorrectPitch = true;

    subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (disposed) return;
      try {
        options.onStatus(status);
      } catch (error) {
        console.error('[audioService] Playback status handler failed', error);
      }
    });

    const startSeconds = Math.max(0, Math.floor(options.positionMillis ?? 0)) / 1000;
    if (startSeconds > 0) {
      await player.seekTo(startSeconds);
    }
    if (options.autoPlay) {
      player.play();
    }

    const handle: SurahPlayerHandle = {
      async play(): Promise<void> {
        try {
          requirePlayer('PLAY').play();
        } catch (error) {
          throw toPlaybackError('PLAY', error);
        }
      },
      async pause(): Promise<void> {
        try {
          requirePlayer('PAUSE').pause();
        } catch (error) {
          throw toPlaybackError('PAUSE', error);
        }
      },
      async seekTo(positionMillis: number): Promise<void> {
        const seconds = Math.max(0, Math.floor(positionMillis)) / 1000;
        try {
          await requirePlayer('SEEK').seekTo(seconds);
        } catch (error) {
          throw toPlaybackError('SEEK', error);
        }
      },
      dispose,
    };

    return { player: handle, status: player.currentStatus };
  } catch (error) {
    dispose();
    throw toPlaybackError('LOAD', error);
  }
}
