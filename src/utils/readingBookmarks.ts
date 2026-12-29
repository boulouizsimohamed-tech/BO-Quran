import quran from '../../assets/quran.json';
import { getPageIndexForVerse } from './mushaf';

export const MAX_READING_BOOKMARKS = 10;
export type BookmarkLocation = { surahNumber: number; pageNumber: number } &
  ({ kind: 'page' } | { kind: 'verse'; ayahNumber: number });
export type ReadingBookmarkEntry = BookmarkLocation & {
  id: string; slot: number; name: string; createdAt: number; updatedAt: number;
};

export function bookmarkPageIndex(location: BookmarkLocation): number {
  return location.kind === 'verse' ? getPageIndexForVerse(location.surahNumber, location.ayahNumber) : location.pageNumber - 1;
}

export function validBookmarkLocation(value: unknown): value is BookmarkLocation {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!Number.isInteger(v.surahNumber) || Number(v.surahNumber) < 1 || Number(v.surahNumber) > 114 ||
    !Number.isInteger(v.pageNumber) || Number(v.pageNumber) < 1 || Number(v.pageNumber) > 604) return false;
  return v.kind === 'page' ? v.ayahNumber === undefined : v.kind === 'verse' && Number.isInteger(v.ayahNumber) &&
    Number(v.ayahNumber) >= 1 && Number(v.ayahNumber) <= quran.surahs[Number(v.surahNumber)-1].verseCount;
}

function checkedName(name: string, slot: number, items: readonly ReadingBookmarkEntry[], id?: string): string {
  const clean = name.trim() || `علامة ${slot}`;
  const reserved = /^علامة\s+([0-9]+)$/.exec(clean);
  if (clean.length > 60 || (reserved && Number(reserved[1]) !== slot) ||
    items.some((item) => item.id !== id && item.name === clean)) {
    throw new Error('اختر اسماً مختلفاً لا يتجاوز ٦٠ حرفاً. الأسماء «علامة 1» إلى «علامة 10» مخصصة لأرقام الخانات.');
  }
  return clean;
}

let sequence = 0;
export function createReadingBookmark(items: readonly ReadingBookmarkEntry[], location: BookmarkLocation, name = '', now = Date.now()): ReadingBookmarkEntry[] {
  if (items.length >= MAX_READING_BOOKMARKS) throw new Error('وصلت إلى الحد الأقصى: ١٠ علامات. احذف علامة أو حدّث موضع علامة موجودة.');
  if (!validBookmarkLocation(location)) throw new Error('موضع القراءة غير صالح.');
  const slot = Array.from({ length: 10 }, (_, i) => i + 1).find((n) => !items.some((item) => item.slot === n))!;
  let id: string;
  do { id = `reading-${now.toString(36)}-${(++sequence).toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
  while (items.some((item) => item.id === id));
  return [...items, { ...location, id, slot, name: checkedName(name, slot, items), createdAt: now, updatedAt: now }];
}

export function renameReadingBookmark(items: readonly ReadingBookmarkEntry[], id: string, name: string, now = Date.now()): ReadingBookmarkEntry[] {
  const current = items.find((item) => item.id === id);
  if (!current) throw new Error('هذه العلامة لم تعد موجودة.');
  const next = checkedName(name, current.slot, items, id);
  return items.map((item) => item.id === id ? { ...item, name: next, updatedAt: now } : item);
}

export function moveReadingBookmark(items: readonly ReadingBookmarkEntry[], id: string, location: BookmarkLocation, now = Date.now()): ReadingBookmarkEntry[] {
  if (!validBookmarkLocation(location)) throw new Error('موضع القراءة غير صالح.');
  if (!items.some((item) => item.id === id)) throw new Error('هذه العلامة لم تعد موجودة.');
  return items.map((item) => item.id === id ? { ...location, id: item.id, slot: item.slot, name: item.name, createdAt: item.createdAt, updatedAt: now } : item);
}

export function deleteReadingBookmark(items: readonly ReadingBookmarkEntry[], id: string): ReadingBookmarkEntry[] {
  return items.filter((item) => item.id !== id);
}

export function validBookmarkEntries(value: unknown): value is ReadingBookmarkEntry[] {
  if (!Array.isArray(value) || value.length > 10) return false;
  return value.every((item) => item && typeof item === 'object' && typeof item.id === 'string' && !!item.id &&
    Number.isInteger(item.slot) && item.slot >= 1 && item.slot <= 10 &&
    typeof item.name === 'string' && item.name.trim().length > 0 && item.name.length <= 60 &&
    Number.isFinite(item.createdAt) && Number.isFinite(item.updatedAt) && validBookmarkLocation(item)) &&
    new Set(value.map((item) => item.id)).size === value.length && new Set(value.map((item) => item.slot)).size === value.length;
}
