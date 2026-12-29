# Surah avatars, supplied artwork, and ten bookmarks

## Implemented

- Home and the full player share SurahCalligraphyAvatar. Its circle uses a thin gold outline and teal/navy background. The calligraphy is bounded SVG paths, scaled proportionally with internal clearance. The surrounding player rings and their animation remain intact. Ordinary surah titles and metadata are unchanged.
- QUL Surah name fonts v4 is identified as CC BY 4.0 Confirmed on https://qul.tarteel.ai/resources/font/surah-name-fonts-v4?tab=licence. Its lettering follows the King Fahd Complex printed Madinah headings. The public preview TTF was downloaded from its documented CDN URL, SHA-256 026cfe8ac461531a7b1c8e4edd05ce3343f09e9c73447ff14c6bc93f3193d661. The site's published MD5 refers to the compressed ZIP, not the raw TTF. A font inspection verified all 114 named GSUB ligatures, including Al-Fatiha; they were converted to bounded SVG paths. The original font is not needed at runtime. No extra font or native dependency was added. Credit, licence link, and conversion notice are in Settings and assets/SURAH-UI-CREDITS.md.
- Both user-supplied PNGs were copied byte-for-byte and retain their RGBA transparency. They render with contain at 46 dp in a 48 dp touch target. Existing revelationPlace chooses the image, and the existing onToggleAudio handler still handles play/pause. The playback target is a sibling of the card's reading target, so it does not navigate to reading. Loading/pause feedback is retained.
- The user's ReadingBookmark.tsx design was adapted into a navy/gold/teal modal with a spring entrance, animated dismissal, reduced-motion support, safe-area/rotation sizing, keyboard handling, and a compact scrollable list. A small gold ribbon occupies the existing page header; it does not change text viewport measurements or cover Quran rows. The top toolbar and reader menu also open the manager.

## Storage and location semantics

The new AsyncStorage key is `sakinah:v2:reading-bookmarks`, containing `{version:2, items:[...]}`. Each entry has an immutable ID, an available slot 1–10, name, creation/update timestamps, surah number, contextual page number, and an explicit kind. A verse entry additionally has an ayah number and always resolves its page from that verse. A page entry has no ayah field and navigates by page.

The reader has no exact ayah selection, so new saves and explicit position updates are honestly page-level bookmarks. Existing verse anchors migrate as verse entries. Default names are `علامة 1` through `علامة 10`, based on the first available slot. Names are limited to 60 characters and must be unique; default slot names are reserved for their own slots. Rename and explicit move preserve ID/creation time. Delete and move require confirmation. A full collection disables creation and explains how to manage existing entries; the data model independently rejects an eleventh entry.

Migration reads the legacy `sakinah:v1:bookmark` once when no v2 envelope exists, persists one deterministic imported entry, and retains the old key as a recovery copy. Empty v2 collections take precedence, so deleted imported entries do not reappear. Read errors do not initialize over old data; the UI offers retry. Writes are serialized in SettingsContext and state changes only after persistence succeeds. Concurrent hydration reads are coalesced. Last Read remains independent. The existing Continue Reading card remains unchanged; its legacy bookmark display only receives real verse anchors, never fabricated ayah numbers for page bookmarks.

## Completed verification

- npx tsc --noEmit
- node scripts/check-surah-ui-bookmarks.cjs: capacity 1–10, rejecting 11 without changes, slot/name reuse, unique IDs, rename/move/delete, stable timestamps, verse/page distinction, current verse-to-page navigation, serialization/repository recreation, migration/no duplicate or resurrection, and read/write failure recovery. Also checks all 114 unique SVG IDs/bounds and asset hashes/classifications.
- node scripts/check-reader-data.cjs: all 604 pages, 114 surahs, 6,236 verses and 83,867 tokens, exact source line/verse hashes, headings/Bismillah, navigation, and font checksum.
- Git diff confirms the Quran JSON, page/line data, matched Quran font and line-fitting logic are unchanged. MushafPage changes only add the ribbon callback and header control.
- ADB reports no attached Android device. Actual Android light/dark, rotation, small-screen, touch, audio, and full application restart tests have not been performed. Repository recreation is an automated persistence simulation, not a device restart claim.

## Android checks still required

1. Inspect Home avatars for IDs 1, 2, 3, 17, 26, 37, and 114, and the player avatar/rings in both themes and orientations. Confirm long glyphs remain recognizable without clipping.
2. Tap Makki/Madani artwork to start and pause audio; tap the separate card text/avatar to read. Check both supplied illustrations and buffering feedback.
3. Open the ribbon on pages 8, 48, and 604. Save named/default bookmarks through slot 10; verify the full-limit message. Rename, explicitly move, cancel/confirm deletion, and reuse a freed slot. Check keyboard access to the first and last entries in landscape.
4. Restart the app offline and reopen bookmarks. Test a migrated old bookmark, a page bookmark, and a verse bookmark with an outdated contextual page number. Check Last Read separately.
5. Swipe/rotate with the manager closed, open it while audio is active, and check that Quran rows, footer, mini-player clearance, and small-screen scroll fallback remain intact. Test reduced motion and Android Back dismissal.

## Changed files

Added: assets/SURAH-UI-CREDITS.md; assets/sakina_madaniya.png; assets/sakina_makkiya.png; docs/surah-ui-bookmarks.md; scripts/check-surah-ui-bookmarks.cjs; scripts/import-surah-calligraphy.py; src/components/ReadingBookmark.tsx; src/components/SurahCalligraphyAvatar.tsx; src/data/surahCalligraphy.json; src/data/surahUiAssets.json; src/services/bookmarkRepository.ts; src/utils/readingBookmarks.ts.

Modified: src/components/FullPlayerModal.tsx; src/components/MushafPage.tsx; src/components/ReaderMenuSheet.tsx; src/components/SurahCard.tsx; src/context/SettingsContext.tsx; src/screens/ReadingScreen.tsx; src/screens/SettingsScreen.tsx; src/services/storageService.ts.

Removed: src/components/CalligraphicSurahName.tsx (the unused rectangular badge).

No APK was built or published. No version number was changed.
