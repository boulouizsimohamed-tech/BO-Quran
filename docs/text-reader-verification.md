# Local text reader

The image reader introduced by f4c77f2 has been removed without reverting the theme, player, updates, or other v1.0.3 work. No page image request or download gate remains. The existing bundled Quran JSON and 604-page verse map supply reading, bookmarks, and navigation. Font-size and alignment controls remain removed.

## Layout

ReadingScreen measures its actual root view. Each MushafPage measures the flex space between its header and separate footer, after safe-area and mini-player space is reserved. The page text uses natural Arabic shaping and right alignment with regular word spaces; markers remain joined to the preceding word by a non-breaking space.

The old correction loop used stale measurements and stopped after a fixed number of corrections. It also introduced a changing footer guard. The replacement measures candidate text blocks in an inaccessible sizing probe with the same native Text styles as the visible page. The visible text contains the entire page; it is never truncated, scrolled vertically, or clipped to resolve overflow. Native block height includes banners, basmala, font padding, and extra clearance for marks. Native line ascent/descent can increase the line height before a candidate is accepted. A bounded font search retains only verified fits; a small final line-spacing adjustment is measured again before use. Estimates only seed the search.

Measured fits are cached in memory by page, viewport, and numeral style. Local measurements never change the 604-page array, page index, FlatList key, or reading anchor. The list remounts for actual viewport changes (such as rotation), at the current page. Reading position commits after a swipe settles. Returning to a previously measured page reuses its fit.

## Completed checks

- `npx tsc --noEmit`
- `node scripts/check-reader-data.cjs`: all 604 page boundaries; all 6,236 verses exactly once in source order; normalized word text preserved; one marker per verse; every verse maps back to its containing page.
- Representative metadata pages: 1, 2, 8, 16, 151, 302, 303, 450, 603, 604. Shortest verse 2:1 is on page 2; longest verse 2:282 is on page 48.
- Image downloads, manifest, and source documentation removed. The exact old image directory is cleaned on reader entry. expo-file-system remains because APK updates still use it.
- No Android device was connected (`adb devices -l` returned an empty list). No Android visual checks have been completed and no APK has been built.

## Required phone checks

1. Open in airplane mode. Check pages 1, 2, 8, 16, 48, 151, 302, 303, 450, 603, 604 in portrait and landscape, in both themes. Inspect the first and final harakat, all line boundaries, basmala, surah banners, and footer clearance.
2. Swipe rapidly in both directions, stop midway then release, and rotate while near page 302. Confirm page and text stay stable after settling.
3. Jump by surah, page, and juz; save a bookmark, close/reopen offline, and check last read and bookmark destinations. Test an existing bookmark from an older build.
4. Start audio so the mini-player appears. Confirm the entire page refits above it and returns correctly after the player is dismissed.
5. Confirm there is no download prompt or font-size control, and previously downloaded image storage is reclaimed.

## Limits requiring visual review

Native measurements cannot prove every ink pixel's bounds on an untested Android renderer. A new viewport has a brief local fitting phase; it does not require the network. Fixed 604-page boundaries require smaller type in short landscape viewports. A modest bottom remainder can remain when the next font increment would add a full line; the renderer limits added leading rather than stretching word spaces to fill it.
