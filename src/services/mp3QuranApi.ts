import fallbackRecitersJson from '../../assets/fallback-reciters.json';
import type { Reciter } from '../types';
import { isReciter } from './storageService';

export const RECITERS_ENDPOINT = 'https://www.mp3quran.net/api/v3/reciters?language=ar';
export const DEFAULT_RECITER_ID = 123; // مشاري العفاسي — حفص عن عاصم، مرتل
export const DEFAULT_RECITERS_TIMEOUT_MS = 12_000;

/* -------------------------------------------------------------------------- */
/*  Raw API shapes (defensive: every field is optional)                       */
/* -------------------------------------------------------------------------- */

interface Mp3QuranMoshafDto {
  id?: number;
  name?: string;
  server?: string;
  surah_total?: number;
  surah_list?: string;
  rewaya_id?: number;
  moshaf_type?: number;
}

interface Mp3QuranReciterDto {
  id?: number;
  name?: string;
  letter?: string;
  moshaf?: Mp3QuranMoshafDto[];
}

interface Mp3QuranRecitersResponse {
  reciters?: Mp3QuranReciterDto[];
}

interface MoshafCandidate {
  moshaf: Mp3QuranMoshafDto;
  index: number;
  serverUrl: string;
  surahIds: number[];
  surahCount: number;
}

/* -------------------------------------------------------------------------- */
/*  Errors                                                                    */
/* -------------------------------------------------------------------------- */

export type ReciterApiErrorCode = 'TIMEOUT' | 'NETWORK' | 'HTTP' | 'PARSE' | 'EMPTY' | 'ABORTED';

export class ReciterApiError extends Error {
  readonly code: ReciterApiErrorCode;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(code: ReciterApiErrorCode, message: string, cause?: unknown, status?: number) {
    super(message);
    this.name = 'ReciterApiError';
    this.code = code;
    this.cause = cause;
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/*  Pure mapping helpers                                                      */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeServerUrl(server: string): string {
  const trimmed = server.trim();
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

/** Parses "1,2,3,…,114" into a sorted, de-duplicated list of valid surah numbers. */
export function parseSurahList(rawList: string | undefined): number[] {
  if (!rawList) return [];
  const unique = new Set<number>();
  for (const part of rawList.split(',')) {
    const value = Number.parseInt(part.trim(), 10);
    if (Number.isInteger(value) && value >= 1 && value <= 114) unique.add(value);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Picks the most suitable moshaf for a reciter:
 * complete mushaf first, then murattal, then Hafs, then the largest coverage.
 */
export function pickBestMoshaf(moshafs: Mp3QuranMoshafDto[] | undefined): MoshafCandidate | null {
  if (!Array.isArray(moshafs)) return null;

  const candidates: MoshafCandidate[] = [];
  moshafs.forEach((moshaf, index) => {
    const server = typeof moshaf.server === 'string' ? normalizeServerUrl(moshaf.server) : '';
    const surahIds = parseSurahList(moshaf.surah_list);
    if (/^https?:\/\//.test(server) && surahIds.length > 0) {
      candidates.push({
        moshaf,
        index,
        serverUrl: server,
        surahIds,
        surahCount: surahIds.length,
      });
    }
  });
  if (candidates.length === 0) return null;

  const score = (candidate: MoshafCandidate): number => {
    const name = typeof candidate.moshaf.name === 'string' ? candidate.moshaf.name : '';
    const isComplete = candidate.surahIds.length >= 114 ? 1 : 0;
    const isMurattal = /مرتل/.test(name) ? 1 : 0;
    const isHafs = /حفص/.test(name) ? 1 : 0;
    return isComplete * 1000 + isMurattal * 100 + isHafs * 10 + candidate.surahIds.length;
  };

  return candidates.sort((a, b) => score(b) - score(a) || a.index - b.index)[0];
}

/** Maps one raw reciter DTO to our domain model. Returns null when unusable. */
export function mapReciterDto(dto: Mp3QuranReciterDto): Reciter | null {
  if (typeof dto.id !== 'number' || !Number.isInteger(dto.id)) return null;
  if (typeof dto.name !== 'string' || dto.name.trim().length === 0) return null;

  const best = pickBestMoshaf(dto.moshaf);
  if (!best || typeof best.moshaf.id !== 'number') return null;

  const candidate: Reciter = {
    id: dto.id,
    name: dto.name.trim(),
    moshafId: best.moshaf.id,
    moshafName:
      typeof best.moshaf.name === 'string' && best.moshaf.name.trim().length > 0
        ? best.moshaf.name.trim()
        : 'حفص عن عاصم - مرتل',
    serverUrl: best.serverUrl,
    surahCount: best.surahCount,
    surahIds: best.surahIds,
  };

  return isReciter(candidate) ? candidate : null;
}

/** Validates and normalises the API payload into a sorted, de-duplicated list. */
export function parseRecitersResponse(payload: unknown): Reciter[] {
  if (!isRecord(payload) || !Array.isArray((payload as Mp3QuranRecitersResponse).reciters)) {
    return [];
  }

  const rawReciters = (payload as Mp3QuranRecitersResponse).reciters ?? [];
  const byId = new Map<number, Reciter>();

  for (const raw of rawReciters) {
    if (!isRecord(raw)) continue;
    const mapped = mapReciterDto(raw as Mp3QuranReciterDto);
    if (mapped && !byId.has(mapped.id)) byId.set(mapped.id, mapped);
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

/* -------------------------------------------------------------------------- */
/*  Network                                                                   */
/* -------------------------------------------------------------------------- */

export interface FetchRecitersOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Fetches the reciter catalogue from mp3quran.
 * Always rejects with a typed `ReciterApiError`.
 */
export async function fetchRecitersFromApi(options: FetchRecitersOptions = {}): Promise<Reciter[]> {
  const { timeoutMs = DEFAULT_RECITERS_TIMEOUT_MS, signal } = options;
  const controller = new AbortController();
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const handleExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', handleExternalAbort);
  }

  try {
    let response: Response;
    try {
      response = await fetch(RECITERS_ENDPOINT, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        throw new ReciterApiError('TIMEOUT', 'انتهت مهلة الاتصال بخدمة القرّاء.', error);
      }
      if (signal?.aborted) {
        throw new ReciterApiError('ABORTED', 'تم إلغاء طلب قائمة القرّاء.', error);
      }
      throw new ReciterApiError('NETWORK', 'تعذّر الاتصال بالإنترنت.', error);
    }

    if (!response.ok) {
      throw new ReciterApiError(
        'HTTP',
        `استجابة غير متوقعة من خدمة القرّاء (${response.status}).`,
        undefined,
        response.status,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      throw new ReciterApiError('PARSE', 'تعذّر قراءة بيانات القرّاء.', error);
    }

    const reciters = parseRecitersResponse(payload);
    if (reciters.length === 0) {
      throw new ReciterApiError('EMPTY', 'لم تُرجع الخدمة أي قارئ.');
    }
    return reciters;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleExternalAbort);
  }
}

/* -------------------------------------------------------------------------- */
/*  Fallback catalogue (bundled, always available offline)                    */
/* -------------------------------------------------------------------------- */

let fallbackCache: Reciter[] | null = null;

/** Curated reciters bundled with the app for offline / failed requests. */
export function getFallbackReciters(): Reciter[] {
  if (fallbackCache) return fallbackCache;

  const raw: unknown = fallbackRecitersJson;
  const list = Array.isArray(raw) ? raw.filter(isReciter).map((reciter) => ({ ...reciter })) : [];
  fallbackCache = list;
  return fallbackCache;
}

/** Picks the preferred reciter, falling back to the first complete reciter. */
export function getDefaultReciter(
  reciters: Reciter[],
  preferredId: number = DEFAULT_RECITER_ID,
): Reciter {
  if (reciters.length === 0) {
    throw new Error('Cannot pick a default reciter from an empty list.');
  }
  return (
    reciters.find((reciter) => reciter.id === preferredId) ??
    reciters.find((reciter) => reciter.surahIds.length >= 114) ??
    reciters[0]
  );
}

/** Human-friendly Arabic message for a reciter catalogue failure. */
export function describeRecitersError(error: unknown): string {
  if (error instanceof ReciterApiError) {
    switch (error.code) {
      case 'TIMEOUT':
        return 'انتهت مهلة الاتصال. تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.';
      case 'NETWORK':
        return 'تعذّر الاتصال بالإنترنت. يتم عرض قائمة القرّاء المحفوظة.';
      case 'HTTP':
        return 'خدمة القرّاء غير متاحة حاليًا. يتم عرض قائمة القرّاء المحفوظة.';
      case 'PARSE':
      case 'EMPTY':
        return 'تعذّر تحديث قائمة القرّاء. يتم عرض القائمة المحفوظة.';
      case 'ABORTED':
        return '';
      default:
        return 'تعذّر تحديث قائمة القرّاء.';
    }
  }
  return 'تعذّر تحديث قائمة القرّاء.';
}
