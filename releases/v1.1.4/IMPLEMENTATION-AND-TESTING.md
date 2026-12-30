# BO-Quran v1.1.4 — Seamless Landscape Reading

**A signed v1.1.4 (10) APK has now been built and verified locally on Windows.** See [LOCAL-BUILD-REPORT.md](LOCAL-BUILD-REPORT.md) for the artifact, checksum, toolchain, signing comparison, and actual test limits. The earlier EAS Cloud submission was rejected for free-plan quota; the local Gradle build did not consume cloud quota. No billing plan was changed, release published, GitHub push performed, or update activated.

## Reader changes

Previously, the reader used an inverted horizontal paged FlatList in both orientations, and each landscape page contained its own vertical ScrollView. This made continuous reading require two different gestures and two scrolling owners. Landscape also used page-local font measurement/restoration.

Landscape now uses one vertical virtualized FlatList. Each cell is a canonical page containing the same local, official source rows. Cell heights follow native Text layout: there is no fixed page-height clipping, inner ScrollView, horizontal pager, page snapping, footer overlay, decorative border, or scroll-help message. The existing Uthmani glyph renderer and locally bundled font are reused. A single readable font profile is selected for the usable viewport width and stays constant between pages. Native text can wrap long source rows without truncation. No words, marks, or source rows are rearranged or removed.

For a distant navigation target, the requested page starts the list. Its native cell and row offsets provide the initial position; no average page-height calculation is used. Earlier pages are prepended in batches of 12 with stable canonical keys and React Native's maintainVisibleContentPosition; later pages are already available in canonical order. Rendering remains virtualized (three-cell batches, nine-viewport window), including when all 604 page references have become available. Earlier-page prepending preserves the visible item instead of deliberately snapping to a page. This native behavior requires a physical Android check.

Surah, juz, hizb, and legacy verse bookmarks target their source row, including the heading/basmala for a surah start. Page bookmarks target the page's start. Rows can contain more than one verse, so this is a source-row anchor, not exact ayah highlighting. Reading-row references survive orientation changes within the reader; persisted last-read storage retains its existing canonical verse/page granularity. The list does not remount when the visible page changes. Explicit jumps and viewport-width changes start a new positioning session. Leaving portrait cancels outstanding portrait swipe settling, and obsolete portrait viewability events are ignored in landscape.

Portrait's MushafPage renderer, font fitting, styles, ornaments, and horizontal FlatList JSX are identical to v1.0.4. The only change inside MushafPage is exporting the existing RowText function for reuse. Portrait menu destinations retain their previous page-based behavior. Display settings, artwork, calligraphy, audio, theme, storage keys, migration, and all ten bookmark slots remain in place.

## Changed files

- `src/components/LandscapeReadingList.tsx`: continuous native vertical list, natural-height sections, measured anchor restoration, incremental prepending, existing warmth/theme treatment.
- `src/utils/landscapeNavigation.ts`: source-row lookup and native-frame anchor helpers.
- `src/screens/ReadingScreen.tsx`: landscape-only list branch, navigation/rotation anchors, isolation from portrait swipe callbacks.
- `src/components/MushafPage.tsx`: export the existing glyph renderer; portrait composition unchanged.
- `src/components/ReaderMenuSheet.tsx`: optional landscape verse destinations for surah/juz/hizb; existing portrait fallback retained.
- `scripts/check-landscape-navigation.cjs`: complete verse/source-row checks, native-frame simulations, prepend sequence checks, and v1.0.4 portrait regression comparisons.
- `app.json`, `package.json`, `package-lock.json`, `src/services/updateService.ts`: version 1.1.4; Android versionCode 10, verified in the local APK. Only the app's two lockfile version fields changed; dependency versions are unchanged.
- `releases/v1.1.4/`: APK, Arabic release notes, version/build metadata, signature verification, checksum, implementation report, and local build report.
- `scripts/build-android-local.ps1`, `scripts/android-release-signing.gradle`, `scripts/verify-android-release.py`, `.gitignore`, `.easignore`: local signing/build/verification support and private build-folder exclusions. Native generated configuration changes are detailed in the local build report.

## Verification performed

All of these passed locally:

```
npx tsc --noEmit
node scripts/check-reader-data.cjs
node scripts/check-surah-ui-bookmarks.cjs
node scripts/check-reader-display.cjs
node scripts/check-landscape-navigation.cjs
git diff --check
```

The integrity audit verifies all 604 pages, 114 surahs, 6,236 verse/page/line mappings, 83,867 ordered tokens, 114 headings, 112 basmalas, official line/verse hashes, and the bundled font hash. It covers unusually short verses and 2:282 (128 words, page 48), plus representative pages 1, 2, 8, 16, 48, 100, 200, 302, 400, 500, 603, and 604.

The new tests validate all 6,236 verse-row targets, all surah headings, 30 juz and 60 hizb starts, variable measured-cell/row offset restoration across 604 pages, and prepend ranges from every possible starting page with no repeated/reordered canonical page references. These are data tests and native-frame simulations, not actual gestures. Existing bookmark tests exercise all ten slots, persistence/restart simulations, migration, stale hints, and storage errors. Portrait source is compared against commit `8a6adb6` (v1.0.4).

The Quran JSON, page/line metadata, font, storage service, and bookmark repository are unchanged. No dependencies were added. Essential reading content remains bundled and requires no network request. Offline reopening, visual shaping, momentum, and orientation behavior have not been tested on Android.

`adb devices -l` found no device, and `emulator -list-avds` found no configured emulator. **No Android screenshots, touch tests, installation, or in-place upgrade test were performed.**

## Build, version, and signing status

- Version name **1.1.4**, versionCode **10**, package **com.boulouiz.boquran**, tag **v1.1.4**, title **BO-Quran v1.1.4 — Seamless Landscape Reading**.
- The signed APK is `BO-Quran-v1.1.4.apk` in this directory: **39,531,872 bytes (37.70 MiB)**.
- APK SHA-256: `ab3bc38ce58fe0250513cfab1c013cfee4f753115443693b7facafebdd5deab0`.
- apksigner verifies the APK and confirms the same certificate as published v1.0.4: `6047e17ee0a667a1bfc7170a8a81cfb9ead9bf3bc0546be06085e522171c11f5`.
- The native Gradle release build succeeded locally on Windows; it used the existing SDK and original EAS keystore, retrieved through the official credentials workflow. No EAS Cloud build was requested for the local build.
- EAS remote counter remains **9**. The local native build used **10** independently. Before a future cloud build, reconcile the remote counter to at least **10**, then preview autoIncrement should produce **11** or higher. Do not reuse code 10 for another published artifact.
- Full commands, native configuration changes, artifact resource verification, and build warnings are in [LOCAL-BUILD-REPORT.md](LOCAL-BUILD-REPORT.md).
- In-place update, screenshots, gestures, and runtime behavior still require a phone. No GitHub release or update notification has been activated.

## Required Android checks before publication

1. Install the new signed APK over v1.0.4 without uninstalling. Confirm all ten bookmarks, theme/display settings, and last-read position survive.
2. In landscape, scroll both directions across 1→2, 7→8→9, 15→16→17, 47→48→49, 301→302→303, 399→400→401, and 603→604. Check harakat, markers, final lines, long/short verses, no duplicate text, and no clipping. Confirm no horizontal turn is needed and the old hint/borders are absent.
3. Fling rapidly and drag slowly across many boundaries. Jump to page 500 or 604, then scroll upward enough to trigger repeated earlier-page prepends. Check preserved position, no shaking/snapping, temporary blank cells, or loading indicators. Fast-fling performance and native prepend anchoring remain unverified.
4. Jump through surah, juz, hizb, page, page bookmark, and migrated verse bookmark destinations; include surahs beginning partway down a page (e.g. 113/114). Verify the source row/heading is visible and metadata follows the page at the top of the viewport.
5. Rotate mid-row, at a page boundary, while momentum is settling, and with the mini-player visible. Confirm the same canonical page/source row is restored as space permits; portrait retains its original page view. Anchoring is row-based and can be clamped near the end of the final page.
6. Check both themes, maximum/minimum warmth, system bars shown/hidden, and audio play/pause with mini-player clearance. Confirm portrait font, margins, ornaments, settings, artwork, and swipe navigation match v1.0.4.
7. Force-close and reopen in airplane mode. Open a distant surah, resume last read, and open bookmarks without downloads. Last-read persistence remains the existing verse/page anchor, not an exact scroll-pixel position.

On narrow landscape/split-screen widths, source lines may wrap to preserve readable Arabic and complete text. This is intentional and is not pixel-perfect printed-page reproduction. Actual shaping, diacritic clearance, native anchor behavior, and smoothness still require phone verification.
