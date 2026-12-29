# Premium reader update — v1.0.4

## Reader changes

- The existing reader menu's إعدادات الشاشة page now has brightness and paper-warmth sliders, System/Light/Dark theme choices, and toggles for side elements, status bar, bottom controls, and an optional next-page button. No font size, page length, or letter-colouring controls were introduced.
- Reader display preferences use a separate local AsyncStorage key, `sakinah:v1:reader-display`. Slider previews apply live; release commits the value. Theme preference remains in the original theme key and supports legacy light/dark values plus system following. Bookmark and last-read keys are unchanged.
- Brightness uses only Expo's activity-scoped override. It captures the previous activity brightness state, restores that state on reader exit/backgrounding, and reapplies the saved reader value on returning. Following system brightness is restored as following system, rather than a stale numeric value. Global system brightness/mode APIs and WRITE_SETTINGS requests are never used. The UI enforces a safe 5% native minimum and reports unsupported/restricted APIs.
- Warmth affects the reading background only. Its default 50% stop exactly matches the previous parchment/dark-paper colours. Text ink, font family, glyph styles, and measurements are not tinted or changed.
- Android system-bar controls use expo-status-bar and expo-navigation-bar. Reader-scoped components relinquish their overrides on unmount. Gesture navigation policies can keep OS elements visible. Essential navigation, page information, bookmarks, and swiping remain reachable.

## Portrait protection

The portrait font calculation, font family/style, frame padding/border width, header/footer heights, equal row slots, word composition, and native metric cache remain unchanged. Automated source comparisons against the pre-update Git HEAD verify those sizing/style expressions. Default system-bar visibility and warmth preserve the prior geometry/colour. Explicit system-bar visibility changes can naturally change available height.

Four small SVG corner motifs occupy only the existing 1–8 dp frame gutter; the Quran content begins beyond that gutter. Their parent is absolute and noninteractive. They do not enter measurement, reserve width, or move the final line. The side-elements toggle removes ornaments/ribbon/border ink without changing border width or text padding.

## Landscape

Landscape has a distinct width/native-line-metric profile of 28–40 dp, independent of available height. It scrolls vertically inside the same canonical page and permits natural wrapping within the existing source rows when necessary. There is no border ink, corner ornament, bookmark ribbon, or decorative heading background. The fixed page footer stays outside scrolling content, and the existing mini-player reservation remains active.

Approximate top source-row positions are remembered in memory per page. Scroll restoration waits for all row positions, regardless of the order of native layout/content-size events. Rotation and system-bar viewport changes preserve the canonical page; returning to a scrollable layout restores the remembered row where feasible. This is not an exact word-selection anchor and is not persisted as a scroll offset after application restart.

## Verification completed

- npx tsc --noEmit.
- node scripts/check-reader-data.cjs: all 604 pages, 114 surahs, 6,236 verses and 83,867 tokens, exact source strings and line/page bounds, verse markers/headings/Bismillah, bookmarks/navigation mappings, bundled Quran-font checksum. Samples include pages 1, 3, 5, 8, 16, 48, 100, 302, 400, 603, 604.
- node scripts/check-surah-ui-bookmarks.cjs: avatar IDs, supplied artwork hashes, ten-bookmark capacity, names, migration and storage failure/recovery checks.
- node scripts/check-reader-display.cjs: preferences, landscape readability limits, unchanged portrait sizing/styles, portrait-only noninteractive ornaments, legacy/system theme storage, and mocked brightness lifecycle including background/resume, manual/system restoration and unavailable APIs.
- Expo public config resolves version 1.0.4 and applicationId com.boulouiz.boquran. Dependencies were installed with expo install: expo-brightness ~58.0.3 and expo-navigation-bar ~58.0.4.
- The Quran JSON, canonical page/line mappings, matched font, and text data utilities have no diff from the previous commit.
- ADB lists no Android device. No configured emulator was available. Android screenshots, system-control behaviour, swipe/rotation visuals, and an actual installation over the existing app remain unverified.

## Android checks required

1. Compare portrait pages 1, 3, 5, 8, 16, 48, 100, 302, 400, 603, 604 with the previous version in both themes. Inspect every edge/haraka and the footer. Toggle side elements and confirm no text movement.
2. Rotate to landscape: check larger text, complete vertical scrolling, source-row order, no decorative borders/backgrounds, and safe footer/mini-player clearance. Scroll midway, rotate twice and check page/row continuity.
3. Exercise both sliders and all three theme choices. Leave the reader and background the app to confirm brightness restoration. Restart offline to check persisted preferences.
4. Toggle status/navigation/bottom controls and next-page button. Check gesture navigation and Android Back remain usable. Swipe rapidly, open a Surah, navigate by Juz/bookmark, and play audio.
5. Install the new APK over the existing installation without uninstalling. Verify bookmarks, Last Read, display preferences, and audio remain available. Do not clear app data.

## Release preparation

The inspected published GitHub release is v1.0.3, versionCode 2. Existing EAS builds had already advanced the remote counter to 6. The preview profile uses remote versioning, autoIncrement and APK output. The first submission (code 7) was cancelled to correct an event-order edge case before delivery. Its replacement is v1.0.4, code 8, using the same existing remote keystore; no signing credentials were generated or downloaded.

The applicationId and EAS project remain unchanged. Existing generated/ignored android files contain stale local version metadata and are excluded from EAS upload, so the managed Expo/EAS configuration controls this release. .easignore also excludes local downloaded APKs and verification artifacts.

The published v1.0.3 APK's public certificate SHA-256 is `6047e17ee0a667a1bfc7170a8a81cfb9ead9bf3bc0546be06085e522171c11f5`. The completed new APK must match this certificate and use a higher versionCode before update compatibility is reported as verified.

Arabic notes and an unpublished release metadata draft are under releases/v1.0.4. The existing update checker still reads GitHub Releases; no release, push, update endpoint, or update notification has been activated. An EAS internal APK build is authorized; publishing is separate.

## Completed APK verification

- EAS build: 3c7bf0e0-2cf4-4c39-817e-9a042d9b45d3 (FINISHED).
- Download: https://expo.dev/artifacts/eas/dq182fxWgeP8C8uGLeQ-ddHQd6Z6TD8scOYVJvtrvwU.apk
- Local copy: releases/v1.0.4/BO-Quran-v1.0.4.apk.
- Verified Android manifest: versionName 1.0.4, versionCode 8, applicationId com.boulouiz.boquran, arm64-v8a.
- Actual size: 39,522,680 bytes / 37.69 MiB.
- APK SHA-256: 61cee68d3db6f724d057f383963848453baa4d08c4ddd17b74d29337b849db20.
- apksigner verify succeeds (APK Signature Scheme v2). Certificate SHA-256 exactly matches the published v1.0.3 APK: 6047e17ee0a667a1bfc7170a8a81cfb9ead9bf3bc0546be06085e522171c11f5.
- The APK contains the reader-display/page-turn settings and both native display modules in its shipped bundle. The Quran font inside res/f1.ttf exactly matches the original local font hash.
- The Expo brightness plugin contributes WRITE_SETTINGS to the manifest; the reader does not request that special access or call system-wide brightness APIs. Only activity brightness is overridden and restored.
- Signing/package/version checks support an in-place update over the published APK. Actual installation and preservation of device data during upgrade were not tested because no device was connected.
- EAS metadata lists expiry 2027-01-12; retain the local copy for long-term access. Release metadata is an unpublished draft and the GitHub updater endpoint remains unchanged.
- EAS uploaded the working tree, not only the old HEAD commit. The artifact bundle was inspected for the new settings, native module references, and unchanged font. EAS's gitCommitHash records the prior HEAD because the release build was submitted from the uncommitted working tree. The subsequent source commit preserves that implementation.

## Files modified

- App.tsx
- README.md
- app.json
- package-lock.json
- package.json
- scripts/check-reader-data.cjs
- src/components/MushafPage.tsx
- src/components/ReaderMenuSheet.tsx
- src/screens/ReadingScreen.tsx
- src/screens/SettingsScreen.tsx
- src/services/storageService.ts
- src/services/updateService.ts
- src/theme/ThemeProvider.tsx
- src/types/theme.ts

## Files added

- .easignore
- releases/v1.0.4/RELEASE-NOTES.ar.md
- releases/v1.0.4/apk-verification.json
- releases/v1.0.4/eas-build-finished.json
- releases/v1.0.4/eas-submission.json
- releases/v1.0.4/expo-config.json
- releases/v1.0.4/release-draft.json
- scripts/check-reader-display.cjs
- src/components/ReaderDisplaySettings.tsx
- src/components/ReaderOrnaments.tsx
- src/context/ReaderDisplayContext.tsx
- src/hooks/useReaderBrightness.ts
- src/utils/readerDisplay.ts
- docs/premium-reader-v1.0.4.md

Downloaded APK files are intentionally ignored by Git and omitted from the added-file list. No source files were removed.
