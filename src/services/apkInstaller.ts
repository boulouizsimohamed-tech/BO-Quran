import { Platform } from 'react-native';
import { DownloadTask, File, FileMode, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import type { UpdateApkAsset } from './updateService';

export function createApkDownload(
  asset: UpdateApkAsset,
  version: string,
  onProgress: (written: number, total: number) => void,
): { task: DownloadTask; destination: File } {
  if (Platform.OS !== 'android') throw new Error('التثبيت المباشر متاح على أندرويد فقط.');
  const url = new URL(asset.downloadUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || !/\.apk$/i.test(asset.name)) {
    throw new Error('رابط ملف APK غير صالح. افتح صفحة الإصدار للتحقق من الملف.');
  }
  const destination = new File(Paths.cache, `BO-Quran-${version.replace(/[^0-9A-Za-z.-]/g, '')}.apk`);
  if (destination.exists) destination.delete();
  return {
    destination,
    task: File.createDownloadTask(asset.downloadUrl, destination, {
      onProgress: ({ bytesWritten, totalBytes }) => onProgress(bytesWritten, totalBytes || asset.size),
    }),
  };
}

export function validateDownloadedApk(file: File, asset: UpdateApkAsset): void {
  if (!file.exists || file.size < 1_000_000) throw new Error('ملف APK غير مكتمل أو غير متاح. أعد المحاولة.');
  if (asset.size > 0 && file.size !== asset.size) throw new Error('حجم ملف APK لا يطابق ملف الإصدار. أعد التحميل.');
  const handle = file.open(FileMode.ReadOnly);
  try {
    const header = handle.readBytesSync(4);
    if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 0x03 || header[3] !== 0x04) {
      throw new Error('الملف المُحمّل ليس APK صالحاً. أعد التحميل.');
    }
  } finally {
    handle.close();
  }
}

export async function openAndroidInstaller(file: File): Promise<void> {
  if (Platform.OS !== 'android') throw new Error('التثبيت المباشر متاح على أندرويد فقط.');
  const uri = file.contentUri;
  if (!uri?.startsWith('content://')) throw new Error('تعذّر مشاركة ملف APK مع مثبّت أندرويد.');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: 'application/vnd.android.package-archive',
    flags: 1 | 0x10000000, // GRANT_READ_URI_PERMISSION | NEW_TASK
  });
}

export async function openInstallPermissionSettings(): Promise<void> {
  await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
    data: 'package:com.boulouiz.boquran',
  });
}
