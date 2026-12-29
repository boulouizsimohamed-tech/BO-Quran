import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../context/SettingsContext';
import {
  TAFSIR_SOURCE_LABEL,
  TafsirError,
  getPageTafsir,
  type TafsirEntry,
} from '../services/tafsirService';
import { fontFamily, radius, spacing, useTheme } from '../theme';
import { formatNumber } from '../utils/format';
import type { MushafPageContent } from '../utils/mushaf';
import { OrnamentDivider } from './Ornament';
import { PressableScale } from './PressableScale';
import { ThemedText } from './ThemedText';

export interface TafsirModalProps {
  visible: boolean;
  onClose: () => void;
  /** The Mushaf page currently being read. */
  page: MushafPageContent | null;
}

type LoadStatus = 'idle' | 'loading' | 'success' | 'error';

const FALLBACK_ERROR = 'تعذّر تحميل التفسير. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.';
const OFFLINE_HINT =
  'يتطلب تحميل التفسير اتصالاً بالإنترنت لأول مرة، ثم تُحفظ الصفحات التي فتحتها لتقرأها دون اتصال.';

/** Identifies the exact page contents shown (pagination mode + verse range). */
function getPageIdentity(page: MushafPageContent | null): string | null {
  if (!page) return null;
  const lastSegment = page.segments[page.segments.length - 1];
  const lastSlice = lastSegment?.ayahs[lastSegment.ayahs.length - 1];
  const lastSurah = lastSegment?.surah.number ?? page.firstSurah.number;
  const lastAyah = lastSlice?.ayahNumber ?? page.firstAyah;
  return `${page.mode ?? 'mushaf'}:${page.pageNumber}:${page.firstSurah.number}:${page.firstAyah}:${lastSurah}:${lastAyah}`;
}

/**
 * Full-screen Tafsir Al-Muyassar reader for the current Mushaf page.
 *
 *  - Loads every ayah's tafsir from a free public API and caches the page in
 *    AsyncStorage, so revisited pages work offline.
 *  - Shows a graceful Arabic offline/error state with a retry button.
 *  - Uthmani ayah text is rendered with the Quran font and a decorative ayah
 *    medallion; tafsir paragraphs have generous line spacing.
 */
export function TafsirModal({ visible, onClose, page }: TafsirModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors } = useTheme();
  const { numeralStyle } = useSettings();

  const [status, setStatus] = useState<LoadStatus>('idle');
  const [entries, setEntries] = useState<TafsirEntry[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resultKey, setResultKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadForPage = useCallback((target: MushafPageContent) => {
    const requestId = requestIdRef.current + 1;
    const targetKey = getPageIdentity(target);
    requestIdRef.current = requestId;
    setStatus('loading');
    setErrorMessage(null);
    setEntries([]);
    setFromCache(false);
    setResultKey(null);
    setErrorKey(null);

    getPageTafsir(target)
      .then((result) => {
        if (requestIdRef.current !== requestId) return;
        setEntries(result.entries);
        setFromCache(result.fromCache);
        setResultKey(targetKey);
        setStatus('success');
      })
      .catch((error: unknown) => {
        if (requestIdRef.current !== requestId) return;
        const message = error instanceof TafsirError ? error.message : FALLBACK_ERROR;
        setEntries([]);
        setFromCache(false);
        setErrorMessage(message);
        setErrorKey(targetKey);
        setStatus('error');
      });
  }, []);

  const pageIdentity = getPageIdentity(page);

  useEffect(() => {
    if (!visible) {
      // Invalidate any in-flight request when the modal is dismissed.
      requestIdRef.current += 1;
      return;
    }
    if (!page) {
      requestIdRef.current += 1;
      setEntries([]);
      setFromCache(false);
      setResultKey(null);
      setErrorMessage('لا تتوفر صفحة لعرض تفسيرها.');
      setErrorKey(null);
      setStatus('error');
      return;
    }
    loadForPage(page);
  }, [loadForPage, page, visible]);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
    },
    [],
  );

  const handleRetry = useCallback(() => {
    if (!page) return;
    loadForPage(page);
  }, [loadForPage, page]);

  const landscape = windowWidth > windowHeight;
  const ayahFontSize = landscape ? 20 : 22;
  const ayahLineHeight = Math.round(ayahFontSize * 2.05);

  const showSuccess = status === 'success' && pageIdentity != null && resultKey === pageIdentity;
  const showError =
    status === 'error' &&
    (pageIdentity == null ? errorKey == null : errorKey === pageIdentity);

  const surahNames = page?.surahNames.join(' • ') ?? '';
  const standardPageNote =
    page?.mode === 'dynamic' && page.standardPageNumber != null
      ? ` • ص. مصحف ${formatNumber(page.standardPageNumber, numeralStyle)}`
      : '';
  const subtitle =
    page != null
      ? `${surahNames ? `سورة ${surahNames} • ` : ''}الصفحة ${formatNumber(
          page.pageNumber,
          numeralStyle,
        )}${standardPageNote}`
      : TAFSIR_SOURCE_LABEL;

  const renderEntry = useCallback(
    ({ item }: ListRenderItemInfo<TafsirEntry>) => (
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.cardTop}>
          <View style={styles.cardTitleWrap}>
            <ThemedText numberOfLines={1} style={styles.surahName}>
              سورة {item.surahName}
            </ThemedText>
            <ThemedText color="textMuted" style={styles.ayahLabel}>
              الآية {formatNumber(item.ayahNumber, numeralStyle)}
            </ThemedText>
          </View>
          <View
            style={[
              styles.ayahMedallion,
              { backgroundColor: colors.goldSoft, borderColor: colors.gold },
            ]}
          >
            <ThemedText color="gold" style={styles.ayahMedallionText}>
              {formatNumber(item.ayahNumber, numeralStyle)}
            </ThemedText>
          </View>
        </View>

        <View
          style={[
            styles.ayahBox,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text
            allowFontScaling={false}
            style={[
              styles.ayahText,
              {
                color: colors.text,
                fontSize: ayahFontSize,
                lineHeight: ayahLineHeight,
              },
            ]}
          >
            {item.ayahText}
          </Text>
        </View>

        <View style={styles.cardDivider}>
          <View style={[styles.cardDividerLine, { backgroundColor: colors.border }]} />
          <View style={[styles.cardDividerDot, { backgroundColor: colors.gold }]} />
          <View style={[styles.cardDividerLine, { backgroundColor: colors.border }]} />
        </View>

        <Text style={[styles.tafsirText, { color: colors.textSecondary }]}>
          {item.tafsir}
        </Text>
      </View>
    ),
    [ayahFontSize, ayahLineHeight, colors, numeralStyle],
  );

  const keyExtractor = useCallback(
    (item: TafsirEntry) => `${item.surahNumber}:${item.ayahNumber}`,
    [],
  );

  const listHeader = useCallback(() => {
    if (!showSuccess || !page) return null;
    return (
      <View style={styles.listHeader}>
        <View
          style={[
            styles.sourcePill,
            { backgroundColor: colors.accentSoft, borderColor: colors.accent },
          ]}
        >
          <Ionicons name="document-text-outline" size={14} color={colors.accent} />
          <ThemedText color="accent" style={styles.sourcePillText}>
            {TAFSIR_SOURCE_LABEL}
          </ThemedText>
        </View>
        <View
          style={[
            styles.countPill,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <ThemedText color="textSecondary" style={styles.countPillText}>
            {formatNumber(entries.length, numeralStyle)} آية في الصفحة{' '}
            {formatNumber(page.pageNumber, numeralStyle)}
          </ThemedText>
        </View>
        {fromCache ? (
          <View
            style={[
              styles.cachePill,
              { backgroundColor: colors.goldSoft, borderColor: colors.gold },
            ]}
          >
            <Ionicons name="cloud-offline-outline" size={13} color={colors.gold} />
            <ThemedText color="gold" style={styles.cachePillText}>
              محفوظ للقراءة دون اتصال
            </ThemedText>
          </View>
        ) : null}
      </View>
    );
  }, [
    colors,
    entries.length,
    fromCache,
    numeralStyle,
    page,
    showSuccess,
  ]);

  const listFooter = useCallback(() => {
    if (!showSuccess) return null;
    return (
      <View style={styles.listFooter}>
        <OrnamentDivider width={180} color={colors.gold} />
        <ThemedText color="textMuted" align="center" style={styles.footerText}>
          انتهى تفسير هذه الصفحة
        </ThemedText>
      </View>
    );
  }, [colors.gold, showSuccess]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={onClose}
    >
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top + 8,
              paddingLeft: insets.left + spacing.lg,
              paddingRight: insets.right + spacing.lg,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <View style={styles.headerTitleRow}>
            <View
              style={[
                styles.headerIcon,
                { backgroundColor: colors.accentSoft, borderColor: colors.gold },
              ]}
            >
              <Ionicons name="document-text-outline" size={18} color={colors.accent} />
            </View>
            <View style={styles.headerText}>
              <ThemedText numberOfLines={1} style={styles.title}>
                {TAFSIR_SOURCE_LABEL}
              </ThemedText>
              <ThemedText color="textMuted" numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </ThemedText>
            </View>
          </View>
          <PressableScale
            onPress={onClose}
            scaleTo={0.86}
            haptic="light"
            style={[styles.closeButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق التفسير"
          >
            <Ionicons name="close" size={21} color={colors.text} />
          </PressableScale>
        </View>

        {/* Body */}
        {showSuccess ? (
          <FlatList
            key={`tafsir-${pageIdentity ?? 'none'}`}
            data={entries}
            keyExtractor={keyExtractor}
            renderItem={renderEntry}
            ListHeaderComponent={listHeader}
            ListFooterComponent={listFooter}
            contentContainerStyle={[
              styles.listContent,
              {
                paddingLeft: insets.left + spacing.lg,
                paddingRight: insets.right + spacing.lg,
                paddingBottom: Math.max(insets.bottom, 16) + spacing['2xl'],
              },
            ]}
            showsVerticalScrollIndicator={false}
            initialNumToRender={5}
            maxToRenderPerBatch={5}
            windowSize={7}
            ListEmptyComponent={
              <View style={styles.centered}>
                <Ionicons name="document-text-outline" size={30} color={colors.textMuted} />
                <ThemedText color="textMuted" align="center" style={styles.stateText}>
                  لا تتوفر آيات لهذه الصفحة.
                </ThemedText>
              </View>
            }
          />
        ) : showError ? (
          <View
            style={[
              styles.centered,
              {
                paddingHorizontal: Math.max(insets.left, insets.right) + spacing['2xl'],
                paddingBottom: insets.bottom + spacing['2xl'],
              },
            ]}
          >
            <View
              style={[
                styles.errorIcon,
                { backgroundColor: colors.errorSoft, borderColor: colors.error },
              ]}
            >
              <Ionicons name="cloud-offline-outline" size={30} color={colors.error} />
            </View>
            <ThemedText align="center" style={styles.errorTitle}>
              التفسير غير متاح حاليًا
            </ThemedText>
            <ThemedText color="textSecondary" align="center" style={styles.errorMessage}>
              {errorMessage ?? FALLBACK_ERROR}
            </ThemedText>
            <ThemedText color="textMuted" align="center" style={styles.errorHint}>
              {OFFLINE_HINT}
            </ThemedText>
            <PressableScale
              onPress={handleRetry}
              scaleTo={0.96}
              haptic="medium"
              style={[styles.retryButton, { backgroundColor: colors.accent }]}
              accessibilityRole="button"
              accessibilityLabel="إعادة محاولة تحميل التفسير"
            >
              <Ionicons name="refresh" size={18} color={colors.onAccent} />
              <ThemedText style={[styles.retryText, { color: colors.onAccent }]}>
                إعادة المحاولة
              </ThemedText>
            </PressableScale>
          </View>
        ) : (
          <View style={styles.centered}>
            <View
              style={[
                styles.loadingIcon,
                { backgroundColor: colors.accentSoft, borderColor: colors.gold },
              ]}
            >
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
            <ThemedText color="textSecondary" align="center" style={styles.stateText}>
              جارٍ تحميل التفسير…
            </ThemedText>
            <ThemedText color="textMuted" align="center" style={styles.loadingHint}>
              {OFFLINE_HINT}
            </ThemedText>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
  },
  headerTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  listContent: {
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  listHeader: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  sourcePill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  sourcePillText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  countPill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  countPillText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    writingDirection: 'rtl',
  },
  cachePill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  cachePillText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11,
    lineHeight: 17,
    writingDirection: 'rtl',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTop: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  surahName: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  ayahLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  ayahMedallion: {
    minWidth: 38,
    height: 38,
    paddingHorizontal: 8,
    borderRadius: 19,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ayahMedallionText: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  ayahBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ayahText: {
    fontFamily: fontFamily.mushaf,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  cardDivider: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  cardDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth * 2,
    opacity: 0.8,
  },
  cardDividerDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    transform: [{ rotate: '45deg' }],
  },
  tafsirText: {
    fontFamily: fontFamily.regular,
    fontSize: 14.5,
    lineHeight: 29,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  listFooter: {
    alignItems: 'center',
    gap: 4,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  footerText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing['2xl'],
    paddingVertical: spacing['2xl'],
  },
  loadingIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateText: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 23,
    writingDirection: 'rtl',
  },
  loadingHint: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 20,
    writingDirection: 'rtl',
    maxWidth: 320,
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  errorTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 27,
    writingDirection: 'rtl',
  },
  errorMessage: {
    fontFamily: fontFamily.medium,
    fontSize: 13.5,
    lineHeight: 24,
    writingDirection: 'rtl',
    maxWidth: 340,
  },
  errorHint: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 20,
    writingDirection: 'rtl',
    maxWidth: 330,
  },
  retryButton: {
    marginTop: spacing.sm,
    height: 46,
    paddingHorizontal: 22,
    borderRadius: radius.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  retryText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 22,
    writingDirection: 'rtl',
  },
});
