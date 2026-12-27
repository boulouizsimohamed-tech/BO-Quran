# Mushaf PNG source review

- Source: https://github.com/Miftah-Fentaw/Quran-Images
- Pinned commit: `cca352724b9f29e326e077ce142172ddd9006368`
- Download path: `png/{1..604}.png` at that commit, with no zero padding.
- The pinned Git tree contains exactly 604 numbered PNG files, with no missing page. Their combined file size is 33,289,099 bytes (31.8 MiB). All 604 files in the pinned source archive were decoded successfully with Pillow. The app stores them in `Paths.document` and checks each file against its pinned Git blob SHA-1 and native image decoder before opening the reader.
- Inspected sample pages 1, 2, 8, 16, and 604. Their dimensions are 442×645, 442×645, 490×792, 485×802, and 492×807. Pages 1 and 2 include their own ornamental frames. The other samples show the expected 604-page Madani sequence: page 8 starts Al-Baqarah 2:49, page 16 starts 2:102, and page 604 includes surahs 112–114. The images show no printed page number; the app's page indicator appears only when reading controls are opened.
- The repository's LICENSE is MIT, copyright 2026 Miftah Fentaw. Its README attributes the PNGs to https://github.com/GovarJabbar/Quran-PNG, which does not contain a license. That upstream repository credits https://github.com/quran/quran.com-images, whose README identifies the King Fahd Quran Complex as owner of the page/font artwork. The downstream MIT notice does not by itself establish a redistribution license for that artwork. **Image publication rights remain unconfirmed. Obtain permission or authoritative licensing evidence before releasing an APK that downloads these pages.**
- Source attribution appears in the reader's download screen and display settings. The PNGs are downloaded at runtime and are not bundled into the APK.

The source README contains examples for a differently named repository (`Quran_webp`), so the implementation uses the verified `Quran-Images` tree and commit directly.
