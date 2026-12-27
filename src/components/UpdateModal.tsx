import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../context/SettingsContext';
import { createApkDownload, openAndroidInstaller, openInstallPermissionSettings, validateDownloadedApk } from '../services/apkInstaller';
import type { DownloadTask, File } from 'expo-file-system';
import type { UpdateInfo } from '../services/updateService';
import { fontFamily, radius, spacing, useTheme } from '../theme';
import type { NumeralStyle } from '../types';
import { formatNumber } from '../utils/format';
import { PressableScale } from './PressableScale';
import { ThemedText } from './ThemedText';

export interface UpdateModalProps {
  visible: boolean;
  update: UpdateInfo | null;
  currentVersion: string;
  onClose: () => void;
}

function cleanTag(version: string): string {
  return version.trim().replace(/^[vV]\s*/, '');
}

function formatApkSize(size: number, numeralStyle: NumeralStyle): string | null {
  if (!Number.isFinite(size) || size <= 0) return null;
  const megabytes = size / (1024 * 1024);
  return `${formatNumber(megabytes.toFixed(1), numeralStyle)} ميجابايت`;
}

function formatReleaseDate(value: string | null, numeralStyle: NumeralStyle): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (part: number) => String(part).padStart(2, '0');
  const formatted = `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
  return formatNumber(formatted, numeralStyle);
}

/**
 * Emerald/gold RTL update dialog shared by the Settings manual check and the
 * silent startup check. Adapts to Landscape with a compact two-column action row.
 */
export function UpdateModal({
  visible,
  update,
  currentVersion,
  onClose,
}: UpdateModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors } = useTheme();
  const { numeralStyle } = useSettings();
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'downloading' | 'ready' | 'installing' | 'error'>('idle');
  const [progress, setProgress] = useState({ written: 0, total: 0 });
  const [downloadError, setDownloadError] = useState('');
  const taskRef = useRef<DownloadTask | null>(null);
  const fileRef = useRef<File | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => () => {
    cancelledRef.current = true;
    taskRef.current?.cancel();
  }, []);
  useEffect(() => {
    fileRef.current = null;
    setDownloadStatus('idle');
    setDownloadError('');
  }, [update?.version]);

  const compact = windowWidth > windowHeight || windowHeight < 600;
  const maxCardHeight = Math.max(200, windowHeight - insets.top - insets.bottom - 24);
  // Conservative fixed height of the non-notes sections (header, versions,
  // wrapped meta, title, actions, later link, gaps + padding) so the notes
  // panel gets whatever vertical room remains and never clips the buttons.
  // The notes ScrollView also has flexShrink: 1 as a last-resort safety net.
  const notesCap = compact ? Math.max(84, Math.min(220, maxCardHeight - 300)) : 220;
  const notesMaxHeight = compact
    ? Math.max(12, Math.min(notesCap, maxCardHeight - 270))
    : Math.max(48, Math.min(notesCap, maxCardHeight - 390));
  const currentTag = cleanTag(currentVersion);
  const newTag = update ? cleanTag(update.version) : '';
  const sizeLabel = update?.apk ? formatApkSize(update.apk.size, numeralStyle) : null;
  const dateLabel = update ? formatReleaseDate(update.publishedAt, numeralStyle) : null;

  const openUrl = useCallback((url: string) => {
    void Linking.openURL(url).catch((error: unknown) => {
      console.warn('[UpdateModal] Unable to open link', error);
    });
  }, []);

  const handleLater = useCallback(() => {
    cancelledRef.current = true;
    taskRef.current?.cancel();
    taskRef.current = null;
    fileRef.current = null;
    setDownloadStatus('idle');
    setDownloadError('');
    onClose();
  }, [onClose]);

  const handleDownload = useCallback(async () => {
    if (!update?.apk || Platform.OS !== 'android' || downloadStatus === 'downloading') return;
    cancelledRef.current = false;
    setDownloadError('');
    fileRef.current = null;
    setProgress({ written: 0, total: update.apk.size });
    setDownloadStatus('downloading');
    let destination: File | null = null;
    try {
      const download = createApkDownload(update.apk, update.version, (written, total) => {
        if (!cancelledRef.current) setProgress({ written, total });
      });
      destination = download.destination;
      taskRef.current = download.task;
      const file = await download.task.downloadAsync();
      if (cancelledRef.current || !file) return;
      validateDownloadedApk(file, update.apk);
      fileRef.current = file;
      setDownloadStatus('ready');
      try {
        await openAndroidInstaller(file);
      } catch {
        if (!cancelledRef.current) {
          setDownloadError('تعذّر فتح مثبّت أندرويد. اسمح بالتثبيت من هذا المصدر ثم أعد المحاولة.');
          setDownloadStatus('error');
        }
      }
    } catch (error) {
      if (cancelledRef.current) return;
      if (destination?.exists && !fileRef.current) destination.delete();
      setDownloadError(error instanceof Error ? error.message : 'تعذّر تحميل أو فتح ملف التحديث.');
      setDownloadStatus('error');
    } finally {
      taskRef.current = null;
    }
  }, [downloadStatus, update]);

  const handleInstall = useCallback(async () => {
    if (!fileRef.current) return;
    setDownloadStatus('installing');
    try {
      await openAndroidInstaller(fileRef.current);
      setDownloadStatus('ready');
    } catch {
      setDownloadError('تعذّر فتح مثبّت أندرويد. اسمح بتثبيت التطبيقات من هذا المصدر ثم أعد المحاولة.');
      setDownloadStatus('error');
    }
  }, []);

  const handleCancelDownload = useCallback(() => {
    cancelledRef.current = true;
    taskRef.current?.cancel();
    taskRef.current = null;
    setDownloadStatus('idle');
    setProgress({ written: 0, total: 0 });
  }, []);

  const handleOpenGithub = useCallback(() => {
    if (!update) return;
    openUrl(update.htmlUrl);
  }, [openUrl, update]);

  const modalVisible = visible && update != null;

  return (
    <Modal
      visible={modalVisible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={() => {
        void handleLater();
      }}
    >
      <View
        style={[
          styles.overlay,
          {
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 12,
            paddingLeft: insets.left + 14,
            paddingRight: insets.right + 14,
          },
        ]}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          onPress={() => {
            void handleLater();
          }}
          accessibilityRole="button"
          accessibilityLabel="إغلاق نافذة التحديث"
        />
        {update ? (
          <View
            style={[
              styles.card,
              compact ? styles.cardCompact : null,
              {
                maxWidth: compact ? 620 : 480,
                maxHeight: maxCardHeight,
                backgroundColor: colors.backgroundElevated,
                borderColor: colors.border,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.headerRow}>
              <View
                style={[
                  styles.headerIcon,
                  compact ? styles.headerIconCompact : null,
                  { backgroundColor: colors.goldSoft, borderColor: colors.gold },
                ]}
              >
                <Ionicons
                  name="cloud-download-outline"
                  size={compact ? 18 : 20}
                  color={colors.gold}
                />
              </View>
              <View style={styles.headerText}>
                <ThemedText style={[styles.title, compact ? styles.titleCompact : null]}>
                  يتوفر تحديث جديد
                </ThemedText>
                {!compact ? (
                  <ThemedText color="textMuted" numberOfLines={1} style={styles.subtitle}>
                    BO Quran • تحديث من GitHub Releases
                  </ThemedText>
                ) : null}
              </View>
              <PressableScale
                onPress={() => {
                  void handleLater();
                }}
                scaleTo={0.86}
                haptic="light"
                style={[
                  styles.closeButton,
                  compact ? styles.closeButtonCompact : null,
                  { backgroundColor: colors.surfaceAlt },
                ]}
                accessibilityRole="button"
                accessibilityLabel="إغلاق نافذة التحديث"
              >
                <Ionicons name="close" size={compact ? 17 : 19} color={colors.text} />
              </PressableScale>
            </View>

            {/* Version transition */}
            <View style={styles.versionRow}>
              <View
                style={[
                  styles.versionPill,
                  compact ? styles.versionPillCompact : null,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.versionLabel,
                    compact ? styles.versionLabelCompact : null,
                    { color: colors.textMuted },
                  ]}
                >
                  الحالي
                </Text>
                <Text
                  style={[
                    styles.versionValue,
                    compact ? styles.versionValueCompact : null,
                    { color: colors.text },
                  ]}
                >
                  v{currentTag}
                </Text>
              </View>
              <Ionicons name="arrow-back" size={compact ? 16 : 18} color={colors.gold} />
              <View
                style={[
                  styles.versionPill,
                  compact ? styles.versionPillCompact : null,
                  { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                ]}
              >
                <Text
                  style={[
                    styles.versionLabel,
                    compact ? styles.versionLabelCompact : null,
                    { color: colors.accent },
                  ]}
                >
                  الجديد
                </Text>
                <Text
                  style={[
                    styles.versionValue,
                    compact ? styles.versionValueCompact : null,
                    { color: colors.accent },
                  ]}
                >
                  v{newTag}
                </Text>
              </View>
            </View>

            {/* Meta: APK size / release date */}
            {sizeLabel || dateLabel ? (
              <View style={styles.metaRow}>
                {sizeLabel ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="cube-outline" size={13} color={colors.textMuted} />
                    <Text style={[styles.metaText, { color: colors.textMuted }]}>
                      حجم الملف: {sizeLabel}
                    </Text>
                  </View>
                ) : null}
                {dateLabel ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                    <Text style={[styles.metaText, { color: colors.textMuted }]}>
                      تاريخ الإصدار: {dateLabel}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Release title + scrollable notes */}
            <Text
              numberOfLines={compact ? 1 : 2}
              style={[
                styles.releaseTitle,
                compact ? styles.releaseTitleCompact : null,
                { color: colors.text },
              ]}
            >
              {update.title}
            </Text>
            <ScrollView
              style={[
                styles.notesScroll,
                {
                  maxHeight: notesMaxHeight,
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                },
              ]}
              contentContainerStyle={[
                styles.notesContent,
                compact ? styles.notesContentCompact : null,
              ]}
              showsVerticalScrollIndicator
              nestedScrollEnabled
              bounces={false}
            >
              <Text
                style={[
                  styles.notesText,
                  compact ? styles.notesTextCompact : null,
                  { color: colors.textSecondary },
                ]}
              >
                {update.notes || 'لا توجد ملاحظات إصدار لهذا التحديث.'}
              </Text>
            </ScrollView>

            {downloadStatus === 'downloading' ? (
              <View style={{ width: '100%', gap: 5 }}>
                <ThemedText color="textSecondary" style={styles.metaText}>
                  جارٍ التحميل: {progress.total > 0 ? `${formatNumber(Math.min(100, Math.round(progress.written / progress.total * 100)), numeralStyle)}٪` : formatApkSize(progress.written, numeralStyle) ?? '…'}
                </ThemedText>
                <View style={{ height: 5, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
                  <View style={{ height: 5, width: `${progress.total > 0 ? Math.min(100, progress.written / progress.total * 100) : 3}%`, backgroundColor: colors.accent }} />
                </View>
              </View>
            ) : null}
            {downloadError ? <ThemedText color="error" style={styles.metaText}>{downloadError}</ThemedText> : null}
            {!update.apk ? <ThemedText color="error" style={styles.metaText}>لا يحتوي هذا الإصدار على ملف APK. تحقّق من صفحة الإصدار.</ThemedText> : null}

            {/* Actions */}
            <View style={[styles.actions, compact ? styles.actionsRow : null]}>
              <PressableScale
                onPress={() => {
                  if (downloadStatus === 'downloading') handleCancelDownload();
                  else if (downloadStatus === 'ready' || (downloadStatus === 'error' && fileRef.current?.exists)) void handleInstall();
                  else void handleDownload();
                }}
                disabled={!update.apk || Platform.OS !== 'android'}
                scaleTo={0.97}
                haptic="light"
                style={[
                  styles.primaryButton,
                  compact ? styles.actionFlex : null,
                  compact ? styles.primaryButtonCompact : null,
                  { backgroundColor: colors.accent },
                ]}
                accessibilityRole="button"
                accessibilityLabel={downloadStatus === 'downloading' ? 'إلغاء التحميل' : downloadStatus === 'ready' ? 'فتح مثبّت أندرويد' : 'تحميل التحديث'}
              >
                <Ionicons
                  name="download-outline"
                  size={compact ? 16 : 18}
                  color={colors.onAccent}
                />
                <Text style={[styles.primaryText, { color: colors.onAccent }]}>
                  {downloadStatus === 'downloading' ? 'إلغاء التحميل' : downloadStatus === 'ready' ? 'فتح المثبّت' : downloadStatus === 'error' && fileRef.current?.exists ? 'إعادة فتح المثبّت' : update.apk ? 'تحميل التحديث' : 'ملف APK غير متاح'}
                </Text>
              </PressableScale>

              {downloadStatus === 'error' && fileRef.current?.exists ? (
                <PressableScale onPress={() => void openInstallPermissionSettings()} style={styles.secondaryButton} accessibilityRole="button" accessibilityLabel="إعدادات إذن تثبيت التطبيقات">
                  <ThemedText color="accent">إذن التثبيت</ThemedText>
                </PressableScale>
              ) : null}

              <PressableScale
                onPress={handleOpenGithub}
                scaleTo={0.97}
                haptic="light"
                style={[
                  styles.secondaryButton,
                  compact ? styles.actionFlex : null,
                  compact ? styles.secondaryButtonCompact : null,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.borderStrong,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="عرض التحديث على GitHub"
              >
                <Ionicons
                  name="logo-github"
                  size={compact ? 15 : 17}
                  color={colors.accent}
                />
                <Text style={[styles.secondaryText, { color: colors.accent }]}>
                  عرض على GitHub
                </Text>
              </PressableScale>
            </View>

            <PressableScale
              onPress={() => {
                void handleLater();
              }}
              scaleTo={0.97}
              haptic="light"
              style={[styles.laterButton, compact ? styles.laterButtonCompact : null]}
              accessibilityRole="button"
              accessibilityLabel="تأجيل التحديث"
            >
              <ThemedText color="textMuted" style={styles.laterText}>
                لاحقاً
              </ThemedText>
            </PressableScale>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    borderRadius: radius['2xl'],
    borderWidth: 1,
    padding: spacing.lg,
    gap: 10,
    overflow: 'hidden',
  },
  cardCompact: {
    padding: 10,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerIconCompact: {
    width: 32,
    height: 32,
    borderRadius: 11,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 26,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  titleCompact: {
    fontSize: 15,
    lineHeight: 22,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  closeButtonCompact: {
    width: 30,
    height: 30,
    borderRadius: 10,
  },
  versionRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  versionPill: {
    flex: 1,
    maxWidth: 160,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  versionPillCompact: {
    borderRadius: radius.md,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  versionLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    writingDirection: 'rtl',
  },
  versionLabelCompact: {
    fontSize: 10,
    lineHeight: 14,
  },
  versionValue: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.3,
    writingDirection: 'ltr',
  },
  versionValueCompact: {
    fontSize: 15,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  metaItem: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    writingDirection: 'rtl',
  },
  releaseTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 13.5,
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  releaseTitleCompact: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  notesScroll: {
    borderRadius: radius.lg,
    borderWidth: 1,
    flexShrink: 1,
  },
  notesContent: {
    padding: 10,
  },
  notesContentCompact: {
    padding: 8,
  },
  notesText: {
    fontFamily: fontFamily.regular,
    fontSize: 12.5,
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  notesTextCompact: {
    fontSize: 12,
    lineHeight: 19,
  },
  actions: {
    gap: 8,
  },
  actionsRow: {
    flexDirection: 'row-reverse',
  },
  actionFlex: {
    flex: 1,
  },
  primaryButton: {
    height: 46,
    borderRadius: radius.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonCompact: {
    height: 38,
    gap: 6,
  },
  primaryText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 22,
    writingDirection: 'rtl',
  },
  secondaryButton: {
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButtonCompact: {
    height: 38,
    gap: 6,
  },
  secondaryText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
  laterButton: {
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterButtonCompact: {
    height: 28,
  },
  laterText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
});
