# Text reader verification

## Implementation

`MushafPage` uses the fixed rows from the matched official Hafs Unicode 3.0 package. No approximate word-width pagination or iterative font search is used by the active reader. Native Text measures the shaped width, height, ascent, and descent of each predefined row once at a reference font size; metrics are cached by edition, font, and page. The actual header/footer-free viewport, safe areas, and mini-player reservation determine the displayed size. Exact-mode rows use equal vertical slots with ordinary word spaces and centered alignment. Heading and Bismillah rows are included in the same composition.

The actual rendering is checked for unexpected wrapping/height overflow. If the fixed layout would need a font below 18 dp or native checks report overflow, the page uses a labeled vertical-scroll fallback at 18 dp. It keeps the complete canonical page and its fixed row sequence, permits wrapping within a row, and keeps the footer outside the scroll area. Font controls remain removed. This fallback is intentional for small/short viewports rather than silently hiding text or making it unreadably small.

There is a brief local measurement phase on an uncached page, with complete readable text available and no loading indicator. Native font metrics are not proof of every ink pixel's bounds on every Android renderer; screenshots remain necessary.

Page/verse identities are independent of measurement. The pager is not repaginated by Text callbacks. The existing ReadingScreen measured viewport, swipe settling, safe areas, audio reserve, rotation positioning, bookmarks, and verse anchors are retained. Only neighboring pages mount. Theme/player/update features are preserved.

## Completed validation

- Official source ZIP SHA-256 equals the published checksum.
- Importer compares every one of the 83,867 text/marker tokens in the DOCX with official JSON and checks all 6,236 verse page/line bounds.
- `node scripts/check-reader-data.cjs`: 604 pages; 114 surahs; all 6,236 verses exactly once and in order; exact normalized token content; one marker per verse; correct page mappings; exact line and verse string hashes; 114 headings; 112 Bismillah rows; all official line bounds; stale bookmark hint handling; juz/hizb page navigation; bundled font SHA-256.
- Font cmap inspection found coverage for all 83 distinct codepoints used by the Quran, headings, Bismillah, and end markers.
- `npx tsc --noEmit` passed.
- No connected Android device (`adb devices -l` empty), and no configured emulator was listed. No Android screenshots, portrait/landscape visual checks, fast-swipe tests, or offline phone tests have been completed. No APK was built.

## Phone checks still required

1. In airplane mode, open pages 1, 8, 16, 48, 100, 200, 302, 400, 500, 603, 604 in both themes. Check every row, final haraka, marker, footer, surah heading and Bismillah. Page 48 contains the longest verse; page 2 includes a one-word verse.
2. Rotate each representative page. Check fixed-row mode where readable and the labeled scroll fallback on short landscape viewports. Confirm all content can be read and nothing lies under the footer or mini-player.
3. Swipe rapidly both ways, interrupt swipes, rotate, jump by surah/page/juz, and check the settled page number. Reopen an old bookmark affected by the 25 changed edition boundaries and confirm it still opens its verse's page.
4. Restart offline and check last-read/bookmark destinations. Start/pause audio and verify mini-player clearance. Confirm no download prompt or font-size control appears.
5. Open Settings source credit and embedded font license offline. The external source link alone requires connectivity.
