/**
 * A reciter paired with the best available moshaf (audio edition).
 *
 * mp3quran exposes several moshafs per reciter (different narrations or
 * styles). For a calm reading/listening experience we pick the murattal Hafs
 * edition with the highest surah coverage whenever it exists.
 */
export interface Reciter {
  /** mp3quran reciter id (stable, used as the unique key). */
  id: number;
  name: string;
  moshafId: number;
  moshafName: string;
  /** Base URL ending with a slash, e.g. https://cdn.mp3quran.net/audio/.../r1/ */
  serverUrl: string;
  surahCount: number;
  /** Sorted list of surah numbers available on this server. */
  surahIds: number[];
}

export type ReciterSource = 'network' | 'cache' | 'fallback';

export interface ReciterCache {
  reciters: Reciter[];
  savedAt: number;
}

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

/** What happens when a surah finishes. */
export type RepeatMode = 'auto' | 'repeat-one' | 'stop';

/** Available playback speeds for the recitation. */
export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5 | 2;

/** Sleep timer choice: off, a number of minutes, or the end of the surah. */
export type SleepTimerOption = 'off' | 10 | 15 | 30 | 45 | 60 | 'end-of-surah';
