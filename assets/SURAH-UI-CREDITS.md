# Surah UI assets

## Surah name fonts v4 — QUL Quranic Universal Library

Resource and attribution: https://qul.tarteel.ai/resources/font/surah-name-fonts-v4
Licence: CC BY 4.0, confirmed on the resource licence tab:
https://qul.tarteel.ai/resources/font/surah-name-fonts-v4?tab=licence
Full licence: https://creativecommons.org/licenses/by/4.0/
QUL, by Tarteel and contributors, identifies the lettering as following the King Fahd Complex printed Madinah Mushaf surah-name calligraphy.

Publicly documented preview font URL:
https://static-cdn.tarteel.ai/qul/fonts/surah-names/v4/surah-name-v4.ttf
Downloaded font SHA-256: 026cfe8ac461531a7b1c8e4edd05ce3343f09e9c73447ff14c6bc93f3193d661
The resource's published MD5 is for its ZIP download, not this raw preview TTF.

Changes by BO-Quran: the 114 named GSUB ligatures surah001 through surah114 were converted to SVG paths, the vertical coordinate system was inverted for SVG, and bounding boxes include a small internal margin. No Surah glyph is missing; Al-Fatiha has its original asset. The font is not required at runtime. Numeric chapter IDs select the paths. The existing Amiri font supplies an exceptional fallback if a future asset is absent.

The source and licence are credited in Settings. The derivative vector paths remain under CC BY 4.0; no additional restrictions are applied.

## User-supplied Makki/Madani artwork

sakina_makkiya.png and sakina_madaniya.png were supplied by the user for this app and copied byte-for-byte. No crop, recolouring, background replacement, or regenerated artwork was applied. Classification comes from the unchanged bundled surah metadata. Permission to use these supplied assets in this project comes from the user's request; no claim is made about third-party provenance beyond that.

## Reading bookmark reference

The bookmark panel adapts the user's supplied ReadingBookmark.tsx visual concept: gold ribbon, dark navy card, teal accents and spring reveal. The new persistence and management implementation supports ten independent entries.
