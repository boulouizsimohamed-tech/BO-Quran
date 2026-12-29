# Quran source and edition

The reader uses **Hafs an Asim, Kufan verse numbering, 114 surahs / 6,236 verses**, in the **King Fahd Complex Hafs Unicode 3.0, 604-page edition**. This is not a claim to reproduce QCF V2 page artwork.

## Official matched package

- Platform: https://qurancomplex.gov.sa/quran-developer-platform
- Archive: https://qurancomplex.gov.sa/files/quran-data-hafs-3.0.zip
- Published and verified SHA-256: `6d4b6b2b6a290bda1d8e3179bc6aab7d49f6faedd3f2d31f7d589d5e6e99f8f4`
- Text and verse page/line/juz metadata: `kfgqpc_hafs_v30-data/kfgqpc_hafs_v30.json` inside the archive.
- Font: `kfgqpc_hafs_v30-font/kfgqpc_hafs_v30.ttf`, bundled unchanged (301,204 bytes).
- Explicit line composition: `kfgqpc_hafs_v30-font/kfgqpc_hafs_v30.docx`. Its 603 explicit page breaks and line breaks define exactly 604 pages: 8 rows on pages 1–2, 15 on pages 3–604. The PDF in that same package also has 604 pages.

The importer verifies all 83,867 tokens against JSON, in order, and all 6,236 verse page/line bounds against the DOCX. The app bundles compact token ranges for each row, retaining heading and Bismillah strings exactly. No text is reconstructed from PDF extraction or screenshots.

## Existing data and navigation

The previous Quran JSON came from `api.quran.com/api/v4/quran/verses/uthmani`, identified itself as Uthmani/Kufan, and contained the same Hafs verse sequence. It was replaced with the official paired Unicode text to avoid mixing its orthography with a different font/edition. Surah metadata and verse identities remain intact. All old and new surah verse counts match.

The official edition differs from the old map on these 25 first-verse boundaries: 121, 122, 123, 145, 532, 533, 534, 565, 568, 570, 576, 584, 586, 588, 589, 590, 592, 593, 594, 595, 596, 597, 598, 599, 600. The entire page map now comes from the official edition. Existing bookmarks/last-read positions resolve by verse; a stale page hint cannot override that verse. Juz starts come from official verse metadata. Existing hizb division verse keys are retained and remapped into the new page edition; the package does not independently specify hizb fields.

## Alternatives evaluated

- https://api-docs.quran.foundation/docs/tutorials/fonts/page-layout/
- https://api-docs.quran.foundation/docs/tutorials/fonts/font-rendering/
- https://api-docs.quran.foundation/docs/tutorials/faq/

QCF V2 uses page-specific glyph fonts and its own positioned words/heading slots. QPC Hafs uses Unicode and a compatible single font. Quran Foundation bundling and offline data have account, attribution, and storage conditions; no Foundation font or new API snapshot was incorporated. The official Complex package supplies a matched local alternative, so no Developer Console credentials or runtime refresh API is needed. Tanzil was not substituted for or mixed with the official text; JSON/DOCX agreement is the validation reference here.

## Rights and attribution

The official platform offers its Unicode packages for application development. The paired font's embedded EULA explicitly grants free use, copying, and distribution subject to its conditions, including restrictions on selling/modifying the font. Its copyright and full EULA are preserved in `assets/fonts/KFGQPC-LICENSE.txt` and embedded in the app's expandable Settings license. The font has not been subsetted, edited, or re-encoded. This is not an open-source relicensing of the font. The app credits the Complex and links its source platform. See also the official font page: https://qurancomplex.gov.sa/fonts/hafs

## Regeneration

Download the official archive during development, then run:

```powershell
python scripts/import-qpc-hafs.py "$env:TEMP/bo-qpc-hafs-3.zip"
node scripts/check-reader-data.cjs
npx tsc --noEmit
```

The importer rejects a mismatched archive hash or inconsistent line/verse data. `build-data.mjs` retains this imported Quran snapshot when refreshing reciters instead of replacing it with another edition. All essential reading assets are bundled and do not perform network requests.
