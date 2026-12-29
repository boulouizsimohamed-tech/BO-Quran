"""Convert the published QUL v4 font to local bounded SVG paths.
Development only: python -m pip install fonttools
Usage: python scripts/import-surah-calligraphy.py path/to/surah-name-v4.ttf
Source: https://static-cdn.tarteel.ai/qul/fonts/surah-names/v4/surah-name-v4.ttf
Licence: https://qul.tarteel.ai/resources/font/surah-name-fonts-v4?tab=licence
"""
import hashlib, json, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
assert hashlib.sha256(source.read_bytes()).hexdigest() == '026cfe8ac461531a7b1c8e4edd05ce3343f09e9c73447ff14c6bc93f3193d661'
font = TTFont(source)
reverse = {glyph: codepoint for codepoint, glyph in font.getBestCmap().items()}
ligatures = {}
for lookup in font['GSUB'].table.LookupList.Lookup:
    for table in lookup.SubTable:
        for first, entries in getattr(table, 'ligatures', {}).items():
            for entry in entries:
                try: text = ''.join(chr(reverse[glyph]) for glyph in [first] + entry.Component)
                except KeyError: continue
                if text.startswith('surah'): ligatures[text] = entry.LigGlyph
glyphs = font.getGlyphSet()
result = {}
for chapter in range(1, 115):
    name = ligatures[f'surah{chapter:03}']
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
    bounds = BoundsPen(glyphs)
    glyphs[name].draw(bounds)
    x0, y0, x1, y1 = bounds.bounds
    assert x1 > x0 and y1 > y0
    result[str(chapter)] = {'viewBox': f'{x0-8:g} {-y1-8:g} {x1-x0+16:g} {y1-y0+16:g}', 'path': pen.getCommands()}
assert len(result) == len({row['path'] for row in result.values()}) == 114
(root / 'src/data/surahCalligraphy.json').write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
print('Converted all 114 verified surahNNN ligatures, including Al-Fatiha.')
