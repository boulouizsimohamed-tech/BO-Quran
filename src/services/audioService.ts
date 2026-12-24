import {
  Audio,
  InterruptionModeAndroid,
  InterruptionModeIOS,
  type AVPlaybackStatus,
  type AVPlaybackStatusSuccess,
} from 'expo-av';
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

/**
 * Configures the shared audio session once: plays in silent mode (iOS),
 * keeps playing in background, and pauses respectfully when other apps take
 * over the audio focus.
 */
export function configureAudioMode(): Promise<void> {
  if (!audioModePromise) {
    audioModePromise = Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
    }).catch((error: unknown) => {
      audioModePromise = null;
      throw new AudioPlaybackError('MODE', extractErrorMessage(error), error);
    });
  }
  return audioModePromise;
}

/* -------------------------------------------------------------------------- */
/*  Low-level sound operations                                                */
/* -------------------------------------------------------------------------- */

export function isPlaybackLoaded(status: AVPlaybackStatus): status is AVPlaybackStatusSuccess {
  return status.isLoaded;
}

export interface CreateSurahSoundOptions {
  autoPlay: boolean;
  positionMillis?: number;
  onStatus: (status: AVPlaybackStatus) => void;
}

/**
 * Creates a streaming `Audio.Sound` for a surah URL.
 * Always rejects with `AudioPlaybackError('LOAD')`.
 */
export async function createSurahSoundAsync(
  url: string,
  options: CreateSurahSoundOptions,
): Promise<{ sound: Audio.Sound; status: AVPlaybackStatus }> {
  try {
    await configureAudioMode();
  } catch (error) {
    // Audio mode is a nicety (silent-mode / background behaviour); never block playback on it.
    console.warn('[audioService] Audio mode configuration failed', error);
  }

  try {
    const result = await Audio.Sound.createAsync(
      { uri: url },
      {
        shouldPlay: options.autoPlay,
        positionMillis: Math.max(0, Math.floor(options.positionMillis ?? 0)),
        progressUpdateIntervalMillis: 200,
        rate: 1.0,
        shouldCorrectPitch: true,
        volume: 1.0,
      },
      options.onStatus,
    );
    return { sound: result.sound, status: result.status };
  } catch (error) {
    throw new AudioPlaybackError('LOAD', extractErrorMessage(error), error);
  }
}

/** Detaches listeners and unloads the sound. Never throws. */
export async function safeUnloadSound(sound: Audio.Sound | null): Promise<void> {
  if (!sound) return;
  try {
    sound.setOnPlaybackStatusUpdate(null);
  } catch {
    // ignore: the native object may already be released
  }
  try {
    await sound.unloadAsync();
  } catch {
    // ignore: unloading an already unloaded sound is harmless
  }
}

export async function playSound(sound: Audio.Sound): Promise<void> {
  try {
    await sound.playAsync();
  } catch (error) {
    throw new AudioPlaybackError('PLAY', extractErrorMessage(error), error);
  }
}

export async function pauseSound(sound: Audio.Sound): Promise<void> {
  try {
    await sound.pauseAsync();
  } catch (error) {
    throw new AudioPlaybackError('PAUSE', extractErrorMessage(error), error);
  }
}

export async function seekSound(sound: Audio.Sound, positionMillis: number): Promise<void> {
  try {
    await sound.setPositionAsync(Math.max(0, Math.floor(positionMillis)));
  } catch (error) {
    throw new AudioPlaybackError('SEEK', extractErrorMessage(error), error);
  }
}
