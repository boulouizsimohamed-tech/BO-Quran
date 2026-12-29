"""Import the matched official Hafs 3.0 text, font and explicit DOCX rows.
Usage: python scripts/import-qpc-hafs.py <official-quran-data-hafs-3.0.zip>
Download only from the URL below; the published SHA-256 is mandatory.
No runtime network access or third party Python packages are required.
"""
import hashlib
import json
import re
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://qurancomplex.gov.sa/files/quran-data-hafs-3.0.zip'
SHA = '6d4b6b2b6a290bda1d8e3179bc6aab7d49f6faedd3f2d31f7d589d5e6e99f8f4'
BASE = 'kfgqpc_hafs_v30/'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'

def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))

def main():
    archive = Path(sys.argv[1]).read_bytes()
    assert hashlib.sha256(archive).hexdigest() == SHA, 'Official archive checksum mismatch'
    with zipfile.ZipFile(BytesIO(archive)) as z:
        raw = z.read(BASE + 'kfgqpc_hafs_v30-data/kfgqpc_hafs_v30.json')
        verses = json.loads(raw.decode('utf-8-sig'))
        font = z.read(BASE + 'kfgqpc_hafs_v30-font/kfgqpc_hafs_v30.ttf')
        docx = z.read(BASE + 'kfgqpc_hafs_v30-font/kfgqpc_hafs_v30.docx')
    assert len(verses) == 6236
    with zipfile.ZipFile(BytesIO(docx)) as z:
        document = ET.fromstring(z.read('word/document.xml'))
    # Explicit breaks only; lastRenderedPageBreak is redundant Word metadata.
    pages, buffer = [[]], ''
    for paragraph in document.find(W + 'body').iter(W + 'p'):
        for node in paragraph.iter():
            if node.tag == W + 't':
                buffer += node.text or ''
            elif node.tag == W + 'br':
                if buffer.strip(): pages[-1].append(' '.join(buffer.split()))
                buffer = ''
                if node.get(W + 'type') == 'page': pages.append([])
        if buffer.strip(): pages[-1].append(' '.join(buffer.split()))
        buffer = ''
    assert len(pages) == 604
    assert [len(p) for p in pages] == [8, 8] + [15] * 602
    tokens = [(word, row) for row in verses for word in row['aya_text_unicode'].split()]
    cursor, chapter, basmalas, pending = 0, 0, 0, False
    rows, bounds = [], {}
    for page_no, page in enumerate(pages, 1):
        output = []
        for line_no, text in enumerate(page, 1):
            if text.startswith('سُورَةُ '):
                chapter += 1
                output.append([1, chapter, text])
                pending = chapter not in (1, 9)
                continue
            if pending:
                # The official pre-surah basmala can have contextual marks.
                assert re.sub(r'[^بسمٱاللهرحني]', '', text) == re.sub(r'[^بسمٱاللهرحني]', '', verses[0]['aya_text_unicode'].split(' ۝')[0])
                output.append([2, chapter, text])
                basmalas += 1
                pending = False
                continue
            start = cursor
            for word in text.split():
                expected, verse = tokens[cursor]
                assert word == expected, (page_no, line_no, cursor, word, expected)
                assert page_no == verse['page']
                assert verse['line_start'] <= line_no <= verse['line_end']
                key = (verse['sura_no'], verse['aya_no'])
                observed = bounds.setdefault(key, [page_no, line_no, line_no])
                observed[2] = line_no
                cursor += 1
            output.append([0, start, cursor])
        rows.append(output)
    assert cursor == len(tokens) and chapter == 114 and basmalas == 112
    for verse in verses:
        assert bounds[(verse['sura_no'], verse['aya_no'])] == [verse['page'], verse['line_start'], verse['line_end']]
    old = json.loads((ROOT / 'assets/quran.json').read_text(encoding='utf-8'))
    assert len(old['surahs']) == 114
    by_key = {(v['sura_no'], v['aya_no']): v for v in verses}
    boundaries = []
    for verse in verses:
        if not boundaries or boundaries[-1][0] != verse['page']:
            boundaries.append([verse['page'], verse['sura_no'] * 1000 + verse['aya_no']])
    meta = (ROOT / 'src/data/mushafMeta.ts').read_text(encoding='utf-8')
    old_starts = [int(v) for v in re.findall(r'\d+', meta.split('export const MUSHAF_PAGE_START_KEYS: readonly number[] = [')[1].split('];')[0])]
    differences = [p for p, key in boundaries if key != old_starts[p - 1]]
    assert differences in ([], [121,122,123,145,532,533,534,565,568,570,576,584,586,588,589,590,592,593,594,595,596,597,598,599,600]), differences
    old_hizbs = [int(v) for v in re.findall(r'\d+', meta.split('export const MUSHAF_PAGE_HIZB: readonly number[] = [')[1].split('];')[0])]
    previous_layout = ROOT / 'src/data/mushafLines.json'
    hizb_keys = json.loads(previous_layout.read_text(encoding='utf-8'))['hizbStartKeys'] if previous_layout.exists() else [old_starts[i] for i in range(604) if i == 0 or old_hizbs[i] != old_hizbs[i-1]]
    assert len(hizb_keys) == 60
    page_juz = [next(v['jozz'] for v in verses if v['page'] == p) for p in range(1, 605)]
    page_hizb = [sum(k <= key for k in hizb_keys) for _, key in boundaries]
    for surah in old['surahs']:
        assert len(surah['ayahs']) == sum(v['sura_no'] == surah['number'] for v in verses)
        for ayah in surah['ayahs']:
            v = by_key[(surah['number'], ayah['numberInSurah'])]
            text = re.sub(r'\s+۝[٠-٩]+$', '', v['aya_text_unicode'])
            assert text != v['aya_text_unicode'], 'Missing official verse marker'
            ayah['text'] = text
    old['source'] = URL + ' (KFGQPC Hafs an Asim 3.0, Kufan numbering; paired Unicode font and DOCX lines)'
    layout = {
        'edition': 'KFGQPC-Hafs-3.0', 'archiveUrl': URL, 'archiveSha256': SHA,
        'fontSha256': hashlib.sha256(font).hexdigest(),
        'officialJsonSha256': hashlib.sha256(raw).hexdigest(),
        'docxSha256': hashlib.sha256(docx).hexdigest(),
        'tokenCount': cursor, 'pages': rows, 'hizbStartKeys': hizb_keys,
        'lineTextSha256': hashlib.sha256(compact(pages).encode('utf-8')).hexdigest(),
        'verseTextSha256': hashlib.sha256(compact([v['aya_text_unicode'] for v in verses]).encode('utf-8')).hexdigest(),
        'verseBounds': [[v['page'], v['line_start'], v['line_end'], v['jozz']] for v in verses],
    }
    # Preserve the font bytes and its embedded license verbatim; never subset.
    tables = {font[o:o+4].decode(): struct.unpack_from('>II', font, o+8) for o in range(12, 12+16*struct.unpack_from('>H', font, 4)[0], 16)}
    off, _ = tables['name']; _, count, strings = struct.unpack_from('>HHH', font, off)
    notices = []
    for i in range(count):
        platform, _, _, ident, size, start = struct.unpack_from('>HHHHHH', font, off+6+12*i)
        if ident in (0, 13):
            text = font[off+strings+start:off+strings+start+size].decode('utf-16-be' if platform in (0, 3) else 'latin1')
            if text not in notices: notices.append(text)
    def array(name, values):
        return 'export const ' + name + ': readonly number[] = [\n' + ''.join('  ' + ', '.join(map(str, values[i:i+16])) + ',\n' for i in range(0,len(values),16)) + '];\n'
    metadata = '/** KFGQPC Hafs 3.0 Unicode edition, generated by scripts/import-qpc-hafs.py. */\nexport const MUSHAF_PAGE_COUNT = 604;\n'
    metadata += array('MUSHAF_PAGE_START_KEYS', [key for _, key in boundaries])
    metadata += array('MUSHAF_PAGE_JUZ', page_juz)
    metadata += array('MUSHAF_JUZ_START_KEYS', [next(v['sura_no'] * 1000 + v['aya_no'] for v in verses if v['jozz'] == j) for j in range(1, 31)])
    metadata += array('MUSHAF_HIZB_START_KEYS', hizb_keys)
    metadata += array('MUSHAF_PAGE_HIZB', page_hizb)
    (ROOT / 'src/data/mushafMeta.ts').write_text(metadata, encoding='utf-8')
    target = ROOT / 'assets/fonts'; target.mkdir(exist_ok=True)
    (target / 'kfgqpc-hafs-v3.ttf').write_bytes(font)
    license_text = '\n\n'.join(notices).replace('\r\n', '\n').replace('\r', '\n')
    (target / 'KFGQPC-LICENSE.txt').write_text(license_text, encoding='utf-8')
    (ROOT / 'src/data/quranFontLicense.ts').write_text('/** Embedded original font copyright and EULA. Generated; do not edit. */\nexport const QURAN_FONT_LICENSE = ' + compact(license_text) + ';\n', encoding='utf-8')
    (ROOT / 'assets/quran.json').write_text(compact(old), encoding='utf-8')
    (ROOT / 'src/data/mushafLines.json').write_text(compact(layout), encoding='utf-8')
    print(f'Imported: 604 pages, {chapter} surahs, {len(verses)} verses, {cursor} exact tokens, {basmalas} basmalas; all page/line bounds match.')

if __name__ == '__main__': main()
