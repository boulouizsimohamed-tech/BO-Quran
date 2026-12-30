# BO-Quran v1.1.4 — Local Windows release build

**Result: successful, signed APK built locally and verified.** No EAS Cloud build quota was used. Nothing was published to GitHub, pushed, or activated in the update checker.

## Artifact

| Item | Verified value |
| --- | --- |
| File | `D:\BO-Quran\releases\v1.1.4\BO-Quran-v1.1.4.apk` |
| Package | `com.boulouiz.boquran` |
| versionName / versionCode | `1.1.4` / `10` |
| Gradle variant | `release` |
| Size | **39,531,872 bytes**, 39.53 MB, **37.70 MiB** |
| APK SHA-256 | `ab3bc38ce58fe0250513cfab1c013cfee4f753115443693b7facafebdd5deab0` |
| Signer certificate SHA-256 | `6047e17ee0a667a1bfc7170a8a81cfb9ead9bf3bc0546be06085e522171c11f5` |
| Certificate matches published v1.0.4 | **Yes**, both APKs independently verified with apksigner |
| Debuggable | **No** |
| Device support | Existing arm64-v8a release configuration; Android API 24+, target API 36 |
| Actual Android installation / upgrade | **Not tested: no connected device** |

The APK is 9,192 bytes larger than the published v1.0.4 baseline. The original APK's SHA-256 was checked against GitHub's published asset digest before the certificate comparison.

## Existing toolchain used

- Windows 11, Node.js **24.13.1**, npm **11.8.0**.
- Oracle JDK **17.0.21.1**, `C:\Program Files\Java\jdk-17.0.21.1`.
- Existing Android SDK: `C:\Users\pc\AppData\Local\Android\Sdk`.
- Compile SDK **37**, target SDK **36**, build-tools **37.0.0**.
- NDK **27.1.12297006**, CMake **3.22.1**.
- Existing Gradle wrapper **9.4.1**, Android Gradle Plugin **9.2.1**, Kotlin plugin **2.2.10** (the Expo build reports this resolved plugin version over its 2.2.0 catalog entry).
- Installed Expo **58.1.5**, React Native **0.88.2**.
- Existing Gradle cache `D:\Gradle` and existing Windows short native staging path `D:/b` reused.

The build used the SDK/Gradle command line; installing or reinstalling Android Studio was unnecessary. No extra SDK, NDK, or Gradle version was installed.

## Native project preparation and signing

The existing native directory was inspected before any changes. It still had versionName 1.0.0, versionCode 1, debug signing for the release variant, and an older generated manifest/ProGuard configuration. Its native source/configuration was backed up to `.local-build/android-before-v1.1.4.zip` with signing files excluded.

Ran `npx expo prebuild --platform android --no-install`, without `--clean`. Expo refreshed its generated Android output. Comparing against the backup showed no Kotlin application-source changes. Preserved the existing `D:/b` Windows path-length workaround, native custom keep rules, package ID, and other existing configuration. Prebuild's incidental npm start-script edits were restored. The refreshed native output now matches app.json's current version, Android installation/brightness permissions, autolinking, and Lottie keep rules.

No local release key was found in the inspected project/user signing locations. Used the official [EAS credentials download workflow](https://docs.expo.dev/app-signing/syncing-credentials/): Android → preview → credentials.json → Download credentials from EAS. Retrieved the existing key only; no new release keystore was generated. Its certificate matched the published v1.0.4 certificate before compilation.

Moved the release key and credential JSON outside the repository into a private user signing directory. Windows ACL inheritance is disabled on that directory; only the current user and SYSTEM have access. Passwords were not printed or passed as command-line arguments. The build helper supplies them to Gradle through temporary process environment variables and restores that environment afterward. No private credentials are in the release folder or APK.

`scripts/android-release-signing.gradle` explicitly sets release signing to the original key and disables debugging. It fails if the required signing environment is absent; it never silently signs release with the debug key.

## Build and verification

Executed from the repository:

```powershell
.\scripts\build-android-local.ps1
python scripts/verify-android-release.py
```

The build helper runs the requested native command from `android`:

```powershell
.\gradlew.bat :app:assembleRelease --no-daemon --console=plain
```

The successful Gradle run completed in **9m 54s**, with **610 tasks: 361 executed, 249 up-to-date**. R8 minification and resource shrinking remained enabled. It produced `android/app/build/outputs/apk/release/app-release.apk`, copied to the release path above.

An initial relative logging-path failure left a detached first build. A concurrent retry then encountered a conflict extracting Expo native libraries. Stopped only the detached build and its children, preserved the failure log, and retried once with a single build and an absolute log path. The subsequent build succeeded. No Quran data, app functionality, or dependency versions were changed to address this.

Verification performed on the final copied APK:

- `apksigner verify --verbose --print-certs`: valid signature; certificate exactly matches the v1.0.4 baseline. Both use the same package ID, and 10 is higher than 8.
- `aapt dump badging`: correct package/version, non-debuggable APK, API levels, arm64-v8a architecture. The bundled Expo app.config also reports 1.1.4 (10).
- ZIP integrity check: all entries valid; no keystore or credentials JSON bundled.
- APK Hermes bundle is byte-for-byte identical to the just-generated release bundle.
- All **6,236 original verse strings** are present in that bundle. The official layout edition, line-text hash, and verse-text hash are present.
- The bundled KFGQPC Hafs font matches the local font's SHA-256 exactly; **29 local font files** are present.
- Both Makki/Madani illustrations have identical alpha and identical rendered pixels over black and white. AAPT changed PNG encoding/invisible color values under transparency, so comparing PNG file bytes alone would be misleading.
- Source-map content for the landscape component, row-anchor utility, ReadingScreen, portrait MushafPage renderer, ReaderMenuSheet, and Mushaf metadata matches the current source exactly. The existing v1.0.4 portrait regression comparison also passed.

Saved public verification evidence:

- `apk-verification.json`: artifact identity, size, checksum, certificate, resource checks, compiled-source hashes, test limitations.
- `SIGNING-VERIFICATION.txt`: apksigner results for the new and baseline APKs; public certificate data only.
- `SHA256SUMS.txt`: APK checksum.
- `release-draft.json`: unpublished release metadata with the verified local artifact details.
- `RELEASE-NOTES.ar.md`: Arabic release notes.

## Data and automated checks

All passed during this local build task:

```text
npx tsc --noEmit
node scripts/check-reader-data.cjs
node scripts/check-surah-ui-bookmarks.cjs
node scripts/check-reader-display.cjs
node scripts/check-landscape-navigation.cjs
git diff --check
```

The full audit covers 604 pages, 114 surahs, 6,236 ordered verses and page/line mappings, 83,867 ordered tokens, official heading/basmala counts, text/layout hashes, and font hash. It includes representative pages throughout the Mushaf and unusually long/short verses. Bookmark persistence/migration simulations cover all ten slots. Landscape tests check all verse-row anchors and variable native-frame navigation simulations. Portrait source and page-list comparisons against v1.0.4 pass.

The King Fahd Complex Hafs Unicode 3.0 text, canonical page/line data, reader functionality, local fonts, artwork, user-storage keys, and dependencies were preserved. Essential reading remains fully bundled/offline. No application TypeScript/TSX was modified during the local-build task.

## Version reconciliation for later cloud builds

Remote EAS versioning was queried and remains **9** from the earlier rejected cloud submission. The local build did not invoke EAS Build and did not read or overwrite native versionCode from that remote counter. Both the final Android manifest and Expo config are verified as **10**.

Before a future EAS Cloud build, use the official `eas build:version:set` workflow for Android/preview to set the remote counter to **at least 10** (or the latest higher code if another build occurred). Then preview's existing autoIncrement should produce **11 or higher**. Do not let it increment the stale remote 9 to 10 and reuse this artifact's versionCode. No remote counter, release, or update notification was changed by the local build.

## Remaining runtime checks and warnings

`adb devices -l` returned no devices, and `emulator -list-avds` returned no configured emulator. **No installation, in-place update, screenshots, gesture tests, or Android offline reopening were performed.** Same-certificate/package and increasing-version checks support update compatibility; actual retention of installed bookmarks/history/settings still needs the in-place device test.

Before publication, install this APK over v1.0.4 without uninstalling, and verify all ten bookmarks, last read, display settings, landscape forward/backward scrolling including distant jumps/upward prepends, rotation, mini-player clearance, light/dark themes, portrait parity, and airplane-mode reopening. Specific page/boundary checks are in `IMPLEMENTATION-AND-TESTING.md`.

Gradle emitted existing dependency/legacy-API deprecation warnings, including APIs to be removed in Gradle/AGP 10, and the resolved Kotlin catalog warning. These did not fail the Gradle 9.4.1 release build or release lint. Keep the verified toolchain for reproduction until those upstream plugins are updated. Visual smoothness, Arabic glyph clearance on actual devices, and runtime behavior remain unverified.

## Build-related files changed in this task

- `.gitignore`, `.easignore`: exclude private `.local-build` diagnostics/backups. Existing credential patterns remain excluded.
- `scripts/build-android-local.ps1`: local environment setup, private-key loading, native version guard, Gradle invocation, environment cleanup.
- `scripts/android-release-signing.gradle`: environment-only release signing, no debug fallback.
- `scripts/verify-android-release.py`: APK/signature/version/resource/source audit; uses the existing Pillow installation for PNG comparison (no app dependency).
- Ignored/generated native files: `android/build.gradle`, `android/app/build.gradle`, `android/app/proguard-rules.pro`, `android/app/src/main/AndroidManifest.xml`, `android/local.properties`, generated resources/autolinking/build output.
- Release APK, checksum, verification files, draft metadata, and reports under `releases/v1.1.4`.

Native Android files remain ignored as before. If prebuild is run again, reapply the local signing-script hook and preserved short CMake staging setting before running the helper; the helper refuses to build if that signing hook is absent. No existing uncommitted reader changes were discarded.
