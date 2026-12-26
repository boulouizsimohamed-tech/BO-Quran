import type { NumeralStyle, PlaybackRate, RepeatMode, SleepTimerOption } from '../types';
import { formatNumber, formatTime } from './format';

export const PLAYBACK_RATE_OPTIONS: readonly PlaybackRate[] = [0.75, 1, 1.25, 1.5, 2];

export interface RepeatModeOption {
  mode: RepeatMode;
  label: string;
  hint: string;
}

export const REPEAT_MODE_OPTIONS: readonly RepeatModeOption[] = [
  { mode: 'auto', label: 'متابعة تلقائية', hint: 'الانتقال إلى السورة التالية تلقائيًا' },
  { mode: 'repeat-one', label: 'تكرار السورة', hint: 'إعادة السورة الحالية عند انتهائها' },
  { mode: 'stop', label: 'إيقاف بعد السورة', hint: 'التوقف عند نهاية السورة الحالية' },
];

export const SLEEP_TIMER_OPTIONS: readonly SleepTimerOption[] = [
  'off',
  10,
  15,
  30,
  45,
  60,
  'end-of-surah',
];

/** "0.75x" / "١.٢٥x" in the active numeral style. */
export function formatPlaybackRate(rate: PlaybackRate, numeralStyle: NumeralStyle): string {
  return `${formatNumber(String(rate), numeralStyle)}x`;
}

/** Label for a sleep timer pill. */
export function formatSleepOptionLabel(
  option: SleepTimerOption,
  numeralStyle: NumeralStyle,
): string {
  if (option === 'off') return 'إيقاف';
  if (option === 'end-of-surah') return 'نهاية السورة';
  return `${formatNumber(option, numeralStyle)} د`;
}

/** Live countdown badge text (e.g. "٠٩:٤٢"). */
export function formatSleepRemaining(
  remainingMillis: number | null,
  numeralStyle: NumeralStyle,
): string {
  const safe = Math.max(0, remainingMillis ?? 0);
  const roundedUp = Math.ceil(safe / 1000) * 1000;
  return formatTime(roundedUp, numeralStyle);
}

export function repeatModeLabel(mode: RepeatMode): string {
  return REPEAT_MODE_OPTIONS.find((option) => option.mode === mode)?.label ?? 'متابعة تلقائية';
}
