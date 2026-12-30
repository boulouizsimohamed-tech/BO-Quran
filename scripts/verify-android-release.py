"""Verify this local 1.1.4 APK without accessing private signing credentials."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APK = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'releases/v1.1.4/BO-Quran-v1.1.4.apk'
OUT = APK.parent
SDK = Path(os.environ.get('ANDROID_HOME', str(Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk')))
TOOLS = SDK / 'build-tools/37.0.0'
CERT = '6047e17ee0a667a1bfc7170a8a81cfb9ead9bf3bc0546be06085e522171c11f5'


def run(*args):
    result = subprocess.run([str(x) for x in args], capture_output=True, text=True, encoding='utf-8', errors='replace')
    if result.returncode:
        raise RuntimeError(f'{Path(str(args[0])).name} verification failed: {result.stderr}')
    return result.stdout


def sha(data):
    return hashlib.sha256(data).hexdigest()


def certificate(output):
    return re.search(r'certificate SHA-256 digest:\s*([0-9a-f]+)', output, re.I).group(1).lower()


signature = run(TOOLS / 'apksigner.bat', 'verify', '--verbose', '--print-certs', APK)
baseline = ROOT / 'releases/v1.0.4/BO-Quran-v1.0.4.apk'
baseline_signature = run(TOOLS / 'apksigner.bat', 'verify', '--verbose', '--print-certs', baseline)
assert certificate(signature) == certificate(baseline_signature) == CERT, 'Signing certificate mismatch'
assert sha(baseline.read_bytes()) == '61cee68d3db6f724d057f383963848453baa4d08c4ddd17b74d29337b849db20'
badging = run(TOOLS / 'aapt.exe', 'dump', 'badging', APK)
assert "package: name='com.boulouiz.boquran' versionCode='10' versionName='1.1.4'" in badging
assert 'application-debuggable' not in badging, 'Debuggable APK is not a release artifact'
assert "native-code: 'arm64-v8a'" in badging
assert "sdkVersion:'24'" in badging
assert "targetSdkVersion:'36'" in badging

with zipfile.ZipFile(APK) as archive:
    assert archive.testzip() is None, 'Corrupt APK ZIP entry'
    assert not any(name.lower().endswith(('.jks', '.keystore', 'credentials.json')) for name in archive.namelist())
    bundle = archive.read('assets/index.android.bundle')
    assert bundle[:8].hex() == 'c61fbc03c103191f', 'Expected release Hermes bytecode'
    generated = ROOT / 'android/app/build/generated/assets/react/release/index.android.bundle'
    assert generated.read_bytes() == bundle, 'APK does not contain the current Gradle-generated bundle'
    quran = json.loads((ROOT / 'assets/quran.json').read_text(encoding='utf-8'))
    verses = [ayah['text'] for surah in quran['surahs'] for ayah in surah['ayahs']]
    assert len(verses) == 6236
    assert all(text.encode('utf-16le') in bundle or text.encode('utf-8') in bundle for text in verses), 'Missing Quran string'
    metadata = json.loads((ROOT / 'src/data/mushafLines.json').read_text(encoding='utf-8'))
    for value in [metadata['edition'], metadata['lineTextSha256'], metadata['verseTextSha256']]:
        assert value.encode() in bundle, 'Missing official layout identity/hash'

    # Native resource shrinking may rename files; compare contents, not names.
    resource_hashes = {}
    for entry in archive.infolist():
        if entry.filename.startswith(('res/', 'assets/')) and entry.file_size < 5_000_000:
            resource_hashes[sha(archive.read(entry))] = entry.filename
    resources = {}
    for relative in ['assets/fonts/kfgqpc-hafs-v3.ttf', 'assets/sakina_makkiya.png', 'assets/sakina_madaniya.png']:
        digest = sha((ROOT / relative).read_bytes())
        if digest in resource_hashes:
            resources[relative] = {'apkEntry': resource_hashes[digest], 'sha256': digest, 'comparison': 'identical file bytes'}
        else:
            # AAPT may discard invisible RGB under fully transparent pixels.
            # Require identical alpha and exact rendering on black AND white.
            assert relative.endswith('.png'), f'Missing or changed bundled resource: {relative}'
            from PIL import Image
            reference = Image.open(ROOT / relative).convert('RGBA')
            def rendered_hashes(image):
                return [sha(image.getchannel('A').tobytes())] + [
                    sha(Image.alpha_composite(Image.new('RGBA', image.size, background), image).tobytes())
                    for background in [(0, 0, 0, 255), (255, 255, 255, 255)]
                ]
            pixel_hashes = rendered_hashes(reference)
            match = None
            for entry in archive.infolist():
                if not entry.filename.endswith('.png'):
                    continue
                with Image.open(io.BytesIO(archive.read(entry))) as image:
                    if image.size == reference.size and rendered_hashes(image.convert('RGBA')) == pixel_hashes:
                        match = entry.filename
                        break
            assert match, f'Missing or changed artwork pixels: {relative}'
            resources[relative] = {'apkEntry': match, 'sourceSha256': digest, 'alphaAndBlackWhitePixelSha256': pixel_hashes, 'comparison': 'identical alpha; identical rendered pixels over black and white'}
    local_font_paths = sorted(name for name in archive.namelist() if name.lower().endswith(('.ttf', '.otf')))
    assert len(local_font_paths) >= 4, 'Expected additional local Arabic/UI fonts'

    config_candidates = [name for name in archive.namelist() if name.startswith('assets/') and 'app.config' in name]
    configs = [json.loads(archive.read(name)) for name in config_candidates]
    assert any(config.get('version') == '1.1.4' and config.get('android', {}).get('versionCode') == 10 for config in configs), 'Bundled Expo config version mismatch'

source_map = json.loads((ROOT / 'android/app/build/generated/sourcemaps/react/release/index.android.bundle.map').read_text(encoding='utf-8'))
compiled_sources = dict(zip(source_map['sources'], source_map['sourcesContent']))
source_checks = {}
for relative in ['src/components/LandscapeReadingList.tsx', 'src/utils/landscapeNavigation.ts', 'src/screens/ReadingScreen.tsx', 'src/components/MushafPage.tsx', 'src/components/ReaderMenuSheet.tsx', 'src/data/mushafMeta.ts']:
    source = (ROOT / relative).read_text(encoding='utf-8').replace('\r\n', '\n')
    assert compiled_sources['/' + relative].replace('\r\n', '\n') == source, f'Stale compiled source: {relative}'
    source_checks[relative] = sha(source.encode())

digest = sha(APK.read_bytes())
report = {
    'apk': str(APK), 'versionName': '1.1.4', 'versionCode': 10,
    'applicationId': 'com.boulouiz.boquran', 'bytes': APK.stat().st_size,
    'MiB': round(APK.stat().st_size / 1048576, 2), 'sha256': digest,
    'signatureValid': True, 'certificateMatchesPublishedRelease': True,
    'signingCertificateSha256': CERT, 'debuggable': False,
    'architecture': 'arm64-v8a', 'minSdk': 24, 'targetSdk': 36,
    'currentGeneratedBundleMatchesApk': True, 'hermesBundleSha256': sha(bundle),
    'quranVerseStringsPresent': 6236, 'officialLayoutIdentityPresent': True,
    'resources': resources, 'localFonts': local_font_paths,
    'compiledSourceSha256': source_checks,
    'deviceUpgradeTested': False, 'androidVisualTestsCompleted': False,
    'published': False, 'updateActivated': False,
}
OUT.mkdir(exist_ok=True, parents=True)
(OUT / 'apk-verification.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
(OUT / 'SIGNING-VERIFICATION.txt').write_text('v1.1.4 APK\n' + signature + '\nv1.0.4 published baseline APK\n' + baseline_signature, encoding='utf-8')
(OUT / 'SHA256SUMS.txt').write_text(f'{digest}  {APK.name}\n', encoding='utf-8')
print(json.dumps({key: report[key] for key in ['versionName', 'versionCode', 'bytes', 'MiB', 'sha256', 'certificateMatchesPublishedRelease']}, indent=2))
