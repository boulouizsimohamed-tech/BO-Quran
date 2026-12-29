import { validBookmarkEntries, type ReadingBookmarkEntry } from '../utils/readingBookmarks';

export const BOOKMARKS_KEY = 'sakinah:v2:reading-bookmarks';
const LEGACY_KEY = 'sakinah:v1:bookmark';
interface Storage { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<unknown> }

/** Keep the old key as a recovery copy. A committed v2 envelope takes precedence. */
export function createBookmarkRepository(storage: Storage) {
  let loading: Promise<ReadingBookmarkEntry[]> | null = null;
  const read = async (): Promise<ReadingBookmarkEntry[]> => {
    const current = await storage.getItem(BOOKMARKS_KEY);
    if (current !== null) {
      const parsed: unknown = JSON.parse(current);
      if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || parsed.version !== 2 ||
        !('items' in parsed) || !validBookmarkEntries(parsed.items)) throw new Error('تعذّر قراءة العلامات المحفوظة. أعد المحاولة؛ لم يتم تغيير بياناتك.');
      return parsed.items;
    }
    const old = await storage.getItem(LEGACY_KEY);
    if (old === null) return [];
    const legacy = JSON.parse(old);
    const item: ReadingBookmarkEntry = {
      kind: 'verse', id: 'legacy-single-bookmark', slot: 1, name: 'علامة 1',
      surahNumber: legacy.surahNumber, ayahNumber: legacy.ayahNumber,
      pageNumber: legacy.pageNumber, createdAt: legacy.updatedAt, updatedAt: legacy.updatedAt,
    };
    if (!validBookmarkEntries([item])) throw new Error('تعذّر استيراد علامة القراءة القديمة. بياناتك الأصلية محفوظة.');
    await storage.setItem(BOOKMARKS_KEY, JSON.stringify({ version: 2, items: [item] }));
    return [item];
  };
  return {
    load(): Promise<ReadingBookmarkEntry[]> {
      // Coalesce provider/StrictMode hydration so an older migration cannot
      // finish later and overwrite edits made after a second hydration.
      if (!loading) loading = read().finally(() => { loading = null; });
      return loading;
    },
    async save(items: ReadingBookmarkEntry[]): Promise<void> {
      if (!validBookmarkEntries(items)) throw new Error('بيانات العلامات غير صالحة.');
      await storage.setItem(BOOKMARKS_KEY, JSON.stringify({ version: 2, items }));
    },
  };
}
