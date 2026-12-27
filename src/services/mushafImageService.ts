import { Image } from 'react-native';
import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';
import {
  MUSHAF_IMAGE_COMMIT,
  MUSHAF_IMAGE_MANIFEST,
  MUSHAF_IMAGE_TOTAL_BYTES,
} from '../data/mushafImageManifest';
export { MUSHAF_IMAGE_TOTAL_BYTES } from '../data/mushafImageManifest';

export const MUSHAF_IMAGE_COUNT = 604;
export const MUSHAF_IMAGE_STORAGE_MIB = (MUSHAF_IMAGE_TOTAL_BYTES / 1024 / 1024).toFixed(1);
const folder = new Directory(Paths.document, `mushaf-png-${MUSHAF_IMAGE_COMMIT.slice(0, 12)}`);
const source = `https://raw.githubusercontent.com/Miftah-Fentaw/Quran-Images/${MUSHAF_IMAGE_COMMIT}/png`;

export type ImageDownloadProgress = {
  completed: number;
  bytes: number;
  page: number;
  phase: 'checking' | 'downloading';
};

export function pageImageFile(page: number): File {
  return new File(folder, `${page}.png`);
}

function ensureFolder(): void {
  folder.create({ idempotent: true, intermediates: true });
}

// Git's blob digest pins both the bytes and their size to the reviewed commit.
// This small SHA-1 implementation avoids adding a native package to the APK.
function gitBlobSha1(bytes: Uint8Array): string {
  const header = `blob ${bytes.length}\0`;
  const length = header.length + bytes.length;
  const paddedLength = Math.ceil((length + 9) / 64) * 64;
  const message = new Uint8Array(paddedLength);
  for (let index = 0; index < header.length; index += 1) message[index] = header.charCodeAt(index);
  message.set(bytes, header.length);
  message[length] = 0x80;
  const bitLength = length * 8;
  const view = new DataView(message.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const words = new Int32Array(80);
  for (let block = 0; block < paddedLength; block += 64) {
    for (let i = 0; i < 16; i += 1) words[i] = view.getInt32(block + i * 4);
    for (let i = 16; i < 80; i += 1) {
      const value = words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16];
      words[i] = (value << 1) | (value >>> 31);
    }
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4;
    for (let i = 0; i < 80; i += 1) {
      let f: number; let k: number;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const rotate = (a << 5) | (a >>> 27);
      const next = (rotate + f + e + k + words[i]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = next;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  return [h0, h1, h2, h3, h4].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function decodeSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
}

async function validImage(page: number, file: File): Promise<boolean> {
  const expected = MUSHAF_IMAGE_MANIFEST[page - 1];
  if (!expected || !file.exists || file.size !== expected[0]) return false;
  try {
    const bytes = await file.bytes();
    if (bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) return false;
    if (gitBlobSha1(bytes) !== expected[1]) return false;
    const dimensions = await decodeSize(file.uri);
    return dimensions.width >= 400 && dimensions.width <= 600 &&
      dimensions.height >= 600 && dimensions.height <= 900;
  } catch {
    return false;
  }
}

export class MushafImageDownload {
  private cancelled = false;
  private task: DownloadTask | null = null;

  cancel(): void {
    this.cancelled = true;
    this.task?.cancel();
  }

  async run(onProgress: (progress: ImageDownloadProgress) => void): Promise<void> {
    ensureFolder();
    let completed = 0;
    let bytes = 0;
    const missing: number[] = [];
    for (let page = 1; page <= MUSHAF_IMAGE_COUNT; page += 1) {
      if (this.cancelled) throw new Error('أُلغي التنزيل. يمكنك المتابعة لاحقًا.');
      const file = pageImageFile(page);
      if (await validImage(page, file)) {
        completed += 1;
        bytes += MUSHAF_IMAGE_MANIFEST[page - 1][0];
      } else {
        if (file.exists) file.delete();
        missing.push(page);
      }
      onProgress({ completed, bytes, page, phase: 'checking' });
    }
    const remainingBytes = MUSHAF_IMAGE_TOTAL_BYTES - bytes;
    if (remainingBytes > 0 && Number.isFinite(Paths.availableDiskSpace) &&
      Paths.availableDiskSpace < remainingBytes + 2 * 1024 * 1024) {
      throw new Error(`لا توجد مساحة كافية للمصحف. حرّر نحو ${Math.ceil((remainingBytes + 2 * 1024 * 1024) / 1024 / 1024)} ميغابايت ثم أعد المحاولة.`);
    }
    for (const page of missing) {
      if (this.cancelled) throw new Error('أُلغي التنزيل. يمكنك المتابعة لاحقًا.');
      const destination = new File(folder, `${page}.part`);
      if (destination.exists) destination.delete();
      this.task = File.createDownloadTask(`${source}/${page}.png`, destination, {
        onProgress: ({ bytesWritten }) => onProgress({
          completed, bytes: bytes + Math.min(bytesWritten, MUSHAF_IMAGE_MANIFEST[page - 1][0]),
          page, phase: 'downloading',
        }),
      });
      try {
        const result = await this.task.downloadAsync();
        if (this.cancelled) throw new Error('أُلغي التنزيل. يمكنك المتابعة لاحقًا.');
        if (!result || !(await validImage(page, destination))) {
          throw new Error(`تعذّر التحقق من صورة الصفحة ${page}. أعد المحاولة.`);
        }
        destination.move(pageImageFile(page));
        completed += 1;
        bytes += MUSHAF_IMAGE_MANIFEST[page - 1][0];
        onProgress({ completed, bytes, page, phase: 'downloading' });
      } catch (error) {
        if (destination.exists) destination.delete();
        if (this.cancelled) throw new Error('أُلغي التنزيل. يمكنك المتابعة لاحقًا.');
        if (error instanceof Error && error.message.includes('التحقق')) throw error;
        throw new Error(`تعذّر تنزيل الصفحة ${page}. تحقّق من الاتصال بالإنترنت والمساحة المتاحة ثم أعد المحاولة.`);
      } finally {
        this.task.release();
        this.task = null;
      }
    }
    if (completed !== MUSHAF_IMAGE_COUNT) throw new Error('بعض صفحات المصحف غير متاحة. أعد المحاولة.');
  }
}
