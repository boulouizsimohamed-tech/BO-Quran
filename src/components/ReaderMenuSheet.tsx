import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioState } from '../context/AudioContext';
import { useQuran } from '../context/QuranContext';
import { useSettings } from '../context/SettingsContext';
import {
  QURAN_FONT_SIZE,
  fontFamily,
  layout,
  radius,
  spacing,
  useTheme,
} from '../theme';
import type { MushafTextAlign, NumeralStyle, Surah, ThemeMode } from '../types';
import { REPEAT_MODE_OPTIONS } from '../utils/audioUi';
import {
  formatNumber,
  formatVerseCount,
  normalizeArabic,
  toWesternDigits,
} from '../utils/format';
import {
  MUSHAF_PAGE_COUNT,
  getHizbStartPageIndex,
  getJuzStartPageIndex,
  getMushafPageStartVerse,
  type MushafPageContent,
} from '../utils/mushaf';
import { BottomSheet } from './BottomSheet';
import { SurahBadge } from './Ornament';
import { PressableScale } from './PressableScale';
import { SearchBar } from './SearchBar';
import { ThemedText } from './ThemedText';

export interface ReaderMenuSheetProps {
  visible: boolean;
  onClose: () => void;
  page: MushafPageContent | null;
  isBookmarked: boolean;
  /** Total pages in the active pagination (604 in standard mode; dynamic otherwise). */
  pageCount: number;
  /** True when the reader is in dynamic reflow mode (font size ≠ default). */
  dynamicMode: boolean;
  /** Active-pagination page index containing the given verse. */
  resolveVersePageIndex: (surahNumber: number, ayahNumber: number) => number;
  /** Active-pagination page index for the first verse of a standard 604-page Mushaf page. */
  resolveMushafPageToActivePage: (mushafPageNumber: number) => number;
  /** Saves the bookmark on the page currently being read. */
  onSaveBookmark: () => void;
  /** Jumps to the saved bookmark (if any). */
  onGoToBookmark: () => void;
  /** Jumps the reader to a zero-based Mushaf page index. */
  onJumpToPage: (pageIndex: number) => void;
  /** Opens the page tafsir modal (called after the sheet closes). */
  onOpenTafsir: () => void;
  /** Opens the Dua Khatm Al-Quran modal (called after the sheet closes). */
  onOpenDua: () => void;
  /** Opens the full-screen audio player (called after the sheet closes). */
  onOpenPlayer: () => void;
}

type MenuView = 'main' | 'surahs' | 'pages' | 'hizbs' | 'juzs' | 'audio' | 'settings';

const PAGE_NUMBERS: readonly number[] = Array.from(
  { length: MUSHAF_PAGE_COUNT },
  (_, index) => index + 1,
);
const HIZB_NUMBERS: readonly number[] = Array.from({ length: 60 }, (_, index) => index + 1);
const JUZ_NUMBERS: readonly number[] = Array.from({ length: 30 }, (_, index) => index + 1);

const VIEW_TITLES: Record<MenuView, string> = {
  main: 'قائمة المصحف',
  surahs: 'السُّوَر',
  pages: 'الصفحات',
  hizbs: 'الأحزاب',
  juzs: 'الأجزاء',
  audio: 'اسمع وكرّر',
  settings: 'إعدادات الشاشة',
};

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
}> = [
  { mode: 'light', label: 'نهاري', icon: 'sunny-outline' },
  { mode: 'dark', label: 'ليلي', icon: 'moon-outline' },
];

const NUMERAL_OPTIONS: ReadonlyArray<{
  style: NumeralStyle;
  label: string;
  sample: string;
}> = [
  { style: 'eastern', label: 'هندية', sample: '١٢٣' },
  { style: 'western', label: 'غربية', sample: '123' },
];

const TEXT_ALIGN_OPTIONS: ReadonlyArray<{
  align: MushafTextAlign;
  label: string;
}> = [
  { align: 'justify', label: 'مضبوط' },
  { align: 'center', label: 'متوسّط' },
  { align: 'right', label: 'يمين' },
];

/* -------------------------------------------------------------------------- */
/*  Building blocks                                                           */
/* -------------------------------------------------------------------------- */

interface MenuRowProps {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  gold?: boolean;
  trailingIcon?: ComponentProps<typeof Ionicons>['name'];
  trailing?: ReactNode;
  accessibilityLabel?: string;
}

function MenuRow({
  icon,
  title,
  hint,
  onPress,
  disabled = false,
  gold = false,
  trailingIcon,
  trailing,
  accessibilityLabel,
}: MenuRowProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.985}
      haptic="selection"
      style={[
        styles.row,
        {
          backgroundColor: colors.surfaceAlt,
          borderColor: gold && !disabled ? colors.gold : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel ?? (hint ? `${title} — ${hint}` : title)}
    >
      <View
        style={[
          styles.rowIcon,
          { backgroundColor: gold ? colors.goldSoft : colors.accentSoft },
        ]}
      >
        <Ionicons name={icon} size={18} color={gold ? colors.gold : colors.accent} />
      </View>
      <View style={styles.rowText}>
        <ThemedText numberOfLines={1} style={styles.rowTitle}>
          {title}
        </ThemedText>
        {hint ? (
          <ThemedText color="textMuted" numberOfLines={1} style={styles.rowHint}>
            {hint}
          </ThemedText>
        ) : null}
      </View>
      {trailing ??
        (trailingIcon ? (
          <Ionicons name={trailingIcon} size={17} color={colors.textMuted} />
        ) : null)}
    </PressableScale>
  );
}

function GroupLabel({ title }: { title: string }) {
  return (
    <ThemedText color="textMuted" style={styles.groupLabel}>
      {title}
    </ThemedText>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reader menu sheet                                                         */
/* -------------------------------------------------------------------------- */

/**
 * RTL reader menu sheet (dark/light emerald-gold):
 *  - السُّوَر (jump to each surah's opening page, with search)
 *  - الصفحات (1–604 grid + quick page-number input accepting Arabic/Western digits)
 *  - الأحزاب (1–60) and الأجزاء (1–30)
 *  - bookmark save / jump, listen & repeat, tafsir, Dua Khatm, screen settings
 */
export function ReaderMenuSheet({
  visible,
  onClose,
  page,
  isBookmarked,
  pageCount,
  dynamicMode,
  resolveVersePageIndex,
  resolveMushafPageToActivePage,
  onSaveBookmark,
  onGoToBookmark,
  onJumpToPage,
  onOpenTafsir,
  onOpenDua,
  onOpenPlayer,
}: ReaderMenuSheetProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, mode, setThemeMode } = useTheme();
  const { data } = useQuran();
  const {
    fontSize,
    canIncreaseFont,
    canDecreaseFont,
    increaseFontSize,
    decreaseFontSize,
    resetFontSize,
    numeralStyle,
    setNumeralStyle,
    mushafTextAlign,
    setMushafTextAlign,
    bookmark,
    reciter,
  } = useSettings();
  const audio = useAudioState();

  const [view, setView] = useState<MenuView>('main');
  const [surahQuery, setSurahQuery] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [pageError, setPageError] = useState<string | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  // Every opening starts fresh on the main menu.
  useEffect(() => {
    if (!visible) return;
    setView('main');
    setSurahQuery('');
    setPageInput('');
    setPageError(null);
    pendingActionRef.current = null;
  }, [visible]);

  const requestClose = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const closeThen = useCallback(
    (action: () => void) => {
      pendingActionRef.current = action;
      onClose();
    },
    [onClose],
  );

  const handleAfterClose = useCallback(() => {
    Keyboard.dismiss();
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    action?.();
  }, []);

  const goBackToMain = useCallback(() => {
    Keyboard.dismiss();
    setView('main');
  }, []);

  const jumpAndClose = useCallback(
    (pageIndex: number) => {
      Keyboard.dismiss();
      onJumpToPage(pageIndex);
      onClose();
    },
    [onClose, onJumpToPage],
  );

  /* ----------------------------- Surah search ----------------------------- */
  const surahs = useMemo<Surah[]>(() => data?.surahs ?? [], [data]);
  const filteredSurahs = useMemo(() => {
    const raw = surahQuery.trim();
    if (!raw) return surahs;
    const normalized = normalizeArabic(raw);
    const western = toWesternDigits(raw);
    return surahs.filter(
      (surah) =>
        normalizeArabic(surah.name).includes(normalized) ||
        String(surah.number) === western ||
        formatNumber(surah.number, numeralStyle) === raw,
    );
  }, [numeralStyle, surahs, surahQuery]);

  /* ------------------------------ Page grid ------------------------------- */
  const landscape = windowWidth > windowHeight;
  const pageColumns =
    landscape ? 10 : windowWidth >= 600 ? 8 : windowWidth >= 400 ? 6 : 5;
  const gridGap = 6;
  const sheetWidth = Math.min(
    Math.max(280, windowWidth - insets.left - insets.right - 16),
    layout.sheetMaxWidth,
  );
  const pageCellWidth = Math.max(
    34,
    Math.floor(
      (sheetWidth - spacing.lg * 2 - gridGap * (pageColumns - 1)) / pageColumns,
    ),
  );

  const submitPageInput = useCallback(() => {
    const raw = toWesternDigits(pageInput.trim());
    if (!/^\d+$/.test(raw)) {
      setPageError(
        `أدخل رقم صفحة صحيحًا بين ${formatNumber(1, numeralStyle)} و ${formatNumber(
          MUSHAF_PAGE_COUNT,
          numeralStyle,
        )}.`,
      );
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 1 || value > MUSHAF_PAGE_COUNT) {
      setPageError(
        `رقم الصفحة يجب أن يكون بين ${formatNumber(1, numeralStyle)} و ${formatNumber(
          MUSHAF_PAGE_COUNT,
          numeralStyle,
        )}.`,
      );
      return;
    }
    setPageError(null);
    jumpAndClose(resolveMushafPageToActivePage(value));
  }, [jumpAndClose, numeralStyle, pageInput, resolveMushafPageToActivePage]);

  const handlePageInputChange = useCallback((text: string) => {
    setPageInput(text);
    setPageError(null);
  }, []);

  /* ---------------------------- Row renderers ----------------------------- */
  const renderSurahRow = useCallback(
    ({ item }: ListRenderItemInfo<Surah>) => {
      const activeIndex = resolveVersePageIndex(item.number, 1);
      const activePage = activeIndex + 1;
      return (
        <PressableScale
          onPress={() => jumpAndClose(activeIndex)}
          scaleTo={0.985}
          haptic="selection"
          style={[styles.listRow, { backgroundColor: colors.surfaceAlt }]}
          accessibilityRole="button"
          accessibilityLabel={`سورة ${item.name}، تبدأ من الصفحة ${formatNumber(
            activePage,
            numeralStyle,
          )}`}
        >
          <SurahBadge number={item.number} size={40} />
          <View style={styles.rowText}>
            <ThemedText numberOfLines={1} style={styles.rowTitle}>
              سورة {item.name}
            </ThemedText>
            <ThemedText color="textMuted" numberOfLines={1} style={styles.rowHint}>
              {formatVerseCount(item.verseCount, numeralStyle)} • {item.revelationLabel} • صفحة{' '}
              {formatNumber(activePage, numeralStyle)}
              {dynamicMode ? ` من ${formatNumber(pageCount, numeralStyle)}` : ''}
            </ThemedText>
          </View>
          <Ionicons name="chevron-back" size={17} color={colors.textMuted} />
        </PressableScale>
      );
    },
    [colors, dynamicMode, jumpAndClose, numeralStyle, pageCount, resolveVersePageIndex],
  );

  const resolveIndexStartPage = useCallback(
    (standardPageIndex: number) => {
      const startVerse = getMushafPageStartVerse(standardPageIndex);
      return resolveVersePageIndex(startVerse.surahNumber, startVerse.ayahNumber);
    },
    [resolveVersePageIndex],
  );

  const renderHizbRow = useCallback(
    ({ item }: ListRenderItemInfo<number>) => {
      const activeIndex = resolveIndexStartPage(getHizbStartPageIndex(item));
      const activePage = activeIndex + 1;
      return (
        <PressableScale
          onPress={() => jumpAndClose(activeIndex)}
          scaleTo={0.985}
          haptic="selection"
          style={[styles.listRow, { backgroundColor: colors.surfaceAlt }]}
          accessibilityRole="button"
          accessibilityLabel={`الحزب ${formatNumber(item, numeralStyle)}، يبدأ من الصفحة ${formatNumber(
            activePage,
            numeralStyle,
          )}`}
        >
          <View style={[styles.indexBadge, { backgroundColor: colors.accentSoft }]}>
            <ThemedText color="accent" style={styles.indexBadgeText}>
              {formatNumber(item, numeralStyle)}
            </ThemedText>
          </View>
          <View style={styles.rowText}>
            <ThemedText numberOfLines={1} style={styles.rowTitle}>
              الحزب {formatNumber(item, numeralStyle)}
            </ThemedText>
            <ThemedText color="textMuted" numberOfLines={1} style={styles.rowHint}>
              يبدأ من الصفحة {formatNumber(activePage, numeralStyle)}
            </ThemedText>
          </View>
          <Ionicons name="chevron-back" size={17} color={colors.textMuted} />
        </PressableScale>
      );
    },
    [colors, jumpAndClose, numeralStyle, resolveIndexStartPage],
  );

  const renderJuzRow = useCallback(
    ({ item }: ListRenderItemInfo<number>) => {
      const activeIndex = resolveIndexStartPage(getJuzStartPageIndex(item));
      const activePage = activeIndex + 1;
      return (
        <PressableScale
          onPress={() => jumpAndClose(activeIndex)}
          scaleTo={0.985}
          haptic="selection"
          style={[styles.listRow, { backgroundColor: colors.surfaceAlt }]}
          accessibilityRole="button"
          accessibilityLabel={`الجزء ${formatNumber(item, numeralStyle)}، يبدأ من الصفحة ${formatNumber(
            activePage,
            numeralStyle,
          )}`}
        >
          <View style={[styles.indexBadge, { backgroundColor: colors.goldSoft }]}>
            <ThemedText color="gold" style={styles.indexBadgeText}>
              {formatNumber(item, numeralStyle)}
            </ThemedText>
          </View>
          <View style={styles.rowText}>
            <ThemedText numberOfLines={1} style={styles.rowTitle}>
              الجزء {formatNumber(item, numeralStyle)}
            </ThemedText>
            <ThemedText color="textMuted" numberOfLines={1} style={styles.rowHint}>
              يبدأ من الصفحة {formatNumber(activePage, numeralStyle)}
            </ThemedText>
          </View>
          <Ionicons name="chevron-back" size={17} color={colors.textMuted} />
        </PressableScale>
      );
    },
    [colors, jumpAndClose, numeralStyle, resolveIndexStartPage],
  );

  const currentPageNumber = page?.pageNumber ?? 1;
  // Cell highlighted in the 1–604 grid: the standard Mushaf page that holds
  // the first verse of the active dynamic page.
  const currentStandardPage = page?.standardPageNumber ?? 1;
  const renderPageCell = useCallback(
    ({ item }: ListRenderItemInfo<number>) => {
      const active = item === currentStandardPage;
      return (
        <PressableScale
          onPress={() => jumpAndClose(resolveMushafPageToActivePage(item))}
          scaleTo={0.92}
          haptic="selection"
          style={[
            styles.pageCell,
            {
              width: pageCellWidth,
              backgroundColor: active ? colors.accent : colors.surfaceAlt,
              borderColor: active ? colors.accent : 'transparent',
            },
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          accessibilityLabel={`صفحة المصحف ${formatNumber(item, numeralStyle)}`}
        >
          <ThemedText
            style={[
              styles.pageCellText,
              { color: active ? colors.onAccent : colors.textSecondary },
            ]}
          >
            {formatNumber(item, numeralStyle)}
          </ThemedText>
        </PressableScale>
      );
    },
    [
      colors,
      currentStandardPage,
      jumpAndClose,
      numeralStyle,
      pageCellWidth,
      resolveMushafPageToActivePage,
    ],
  );

  /* ------------------------------- Audio copy ----------------------------- */
  const audioSurahNumber = page?.firstSurah.number ?? 1;
  const audioSurahName = page?.firstSurah.name ?? '';
  const sameAudioSurah =
    audio.currentSurahNumber === audioSurahNumber && audio.status !== 'idle';
  const audioLoading =
    audio.currentSurahNumber === audioSurahNumber && audio.status === 'loading';
  const audioPlaying = sameAudioSurah && audio.status === 'playing';
  const audioPaused = sameAudioSurah && audio.status === 'paused';
  const audioError = sameAudioSurah && audio.status === 'error';

  let audioStatusLabel = 'جاهزة للتشغيل';
  if (audioLoading) audioStatusLabel = 'جارٍ تحميل التلاوة…';
  else if (audioPlaying) audioStatusLabel = 'تُتلى الآن';
  else if (audioPaused) audioStatusLabel = 'متوقفة مؤقتًا';
  else if (audioError) audioStatusLabel = 'تعذّر التشغيل — تحقّق من الاتصال';

  let audioActionLabel = 'تشغيل السورة';
  let audioActionIcon: ComponentProps<typeof Ionicons>['name'] = 'play';
  if (audioPlaying) {
    audioActionLabel = 'إيقاف مؤقت';
    audioActionIcon = 'pause';
  } else if (audioPaused) {
    audioActionLabel = 'متابعة التلاوة';
    audioActionIcon = 'play';
  } else if (audioError) {
    audioActionLabel = 'إعادة المحاولة';
    audioActionIcon = 'refresh';
  }

  const handleAudioAction = () => {
    if (audioLoading) return;
    if (audioPlaying) {
      void audio.togglePlayPause();
      return;
    }
    void audio.playSurah(audioSurahNumber);
  };

  const audioRepeatHint =
    audio.repeatMode === 'repeat-one'
      ? 'تُعاد السورة نفسها تلقائيًا عند انتهائها.'
      : audio.repeatMode === 'stop'
        ? 'يتوقف التشغيل عند نهاية السورة الحالية.'
        : 'تنتقل التلاوة تلقائيًا إلى السورة التالية.';

  /* ------------------------------ Bookmark -------------------------------- */
  const bookmarkedSurahName =
    bookmark != null
      ? (surahs.find((item) => item.number === bookmark.surahNumber)?.name ?? '')
      : '';
  const bookmarkHint = bookmark
    ? `الانتقال إلى ${bookmarkedSurahName ? `سورة ${bookmarkedSurahName} • ` : ''}الآية ${formatNumber(
        bookmark.ayahNumber,
        numeralStyle,
      )}${dynamicMode ? ` • ص. مصحف ${formatNumber(bookmark.pageNumber, numeralStyle)}` : ''}`
    : 'لا توجد علامة محفوظة بعد';

  /* ------------------------------- Header --------------------------------- */
  const pageTitleSuffix = page ? ` • الصفحة ${formatNumber(currentPageNumber, numeralStyle)}` : '';
  let viewSubtitle = page?.surahNames.length
    ? `سورة ${page.surahNames[0]}${pageTitleSuffix}`
    : 'المصحف الشريف';
  if (view === 'surahs') {
    viewSubtitle = `${formatNumber(filteredSurahs.length, numeralStyle)} سورة`;
  } else if (view === 'pages') {
    viewSubtitle = dynamicMode
      ? `المصحف القياسي: ${formatNumber(1, numeralStyle)}–${formatNumber(
          MUSHAF_PAGE_COUNT,
          numeralStyle,
        )} • الحالي ${formatNumber(currentPageNumber, numeralStyle)} من ${formatNumber(
          pageCount,
          numeralStyle,
        )}`
      : `من ${formatNumber(1, numeralStyle)} إلى ${formatNumber(
          MUSHAF_PAGE_COUNT,
          numeralStyle,
        )}`;
  } else if (view === 'hizbs') {
    viewSubtitle = `${formatNumber(60, numeralStyle)} حزبًا`;
  } else if (view === 'juzs') {
    viewSubtitle = `${formatNumber(30, numeralStyle)} جزءًا`;
  } else if (view === 'audio') {
    viewSubtitle = `سورة ${audioSurahName}`;
  } else if (view === 'settings') {
    viewSubtitle = 'الوضع والأرقام وحجم الخط';
  }

  /* ------------------------------- Content -------------------------------- */
  const fontAtDefault = fontSize === QURAN_FONT_SIZE.default;
  const fontZoomed = fontSize > QURAN_FONT_SIZE.default;
  const pageCardBorder = pageError ? colors.error : colors.border;

  return (
    <BottomSheet
      visible={visible}
      onClose={requestClose}
      onAfterClose={handleAfterClose}
      height={Math.round(windowHeight * 0.86)}
    >
      <View style={styles.root}>
        {/* Sheet header */}
        <View style={styles.header}>
          {view === 'main' ? (
            <View
              style={[
                styles.headerBadge,
                { backgroundColor: colors.goldSoft, borderColor: colors.gold },
              ]}
            >
              <Ionicons name="book-outline" size={18} color={colors.gold} />
            </View>
          ) : (
            <PressableScale
              onPress={goBackToMain}
              scaleTo={0.86}
              haptic="light"
              style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
              accessibilityLabel="العودة إلى قائمة المصحف"
            >
              <Ionicons name="arrow-forward" size={19} color={colors.text} />
            </PressableScale>
          )}

          <View style={styles.headerText}>
            <ThemedText numberOfLines={1} style={styles.headerTitle}>
              {VIEW_TITLES[view]}
            </ThemedText>
            <ThemedText color="textMuted" numberOfLines={1} style={styles.headerSubtitle}>
              {viewSubtitle}
            </ThemedText>
          </View>

          <PressableScale
            onPress={requestClose}
            scaleTo={0.86}
            haptic="light"
            style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق القائمة"
          >
            <Ionicons name="close" size={19} color={colors.text} />
          </PressableScale>
        </View>

        {/* ----------------------------- Main menu --------------------------- */}
        {view === 'main' ? (
          <ScrollView
            style={styles.subview}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <GroupLabel title="التنقل والعلامات" />
            <MenuRow
              icon="library-outline"
              title="السُّوَر"
              hint="الانتقال إلى أول صفحة في أي سورة"
              onPress={() => setView('surahs')}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon="documents-outline"
              title="الصفحات"
              hint={
                dynamicMode
                  ? `فهرس صفحات المصحف القياسي (${formatNumber(
                      1,
                      numeralStyle,
                    )}–${formatNumber(
                      MUSHAF_PAGE_COUNT,
                      numeralStyle,
                    )}) — يُحوَّل إلى وضع إعادة التدفّق (${formatNumber(pageCount, numeralStyle)} صفحة)`
                  : `فهرس الصفحات (${formatNumber(1, numeralStyle)}–${formatNumber(
                      MUSHAF_PAGE_COUNT,
                      numeralStyle,
                    )}) أو انتقال برقم الصفحة`
              }
              onPress={() => setView('pages')}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon="layers-outline"
              title="الأحزاب"
              hint={`الانتقال إلى بداية الحزب (${formatNumber(1, numeralStyle)}–${formatNumber(
                60,
                numeralStyle,
              )})`}
              onPress={() => setView('hizbs')}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon="grid-outline"
              title="الأجزاء"
              hint={`الانتقال إلى بداية الجزء (${formatNumber(1, numeralStyle)}–${formatNumber(
                30,
                numeralStyle,
              )})`}
              onPress={() => setView('juzs')}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon={isBookmarked ? 'bookmark' : 'bookmark-outline'}
              title="حفظ علامة"
              hint={
                isBookmarked
                  ? `العلامة محفوظة على الصفحة ${formatNumber(
                      currentPageNumber,
                      numeralStyle,
                    )} — اضغط للتحديث`
                  : `حفظ العلامة على الصفحة ${formatNumber(currentPageNumber, numeralStyle)}`
              }
              onPress={() => {
                onSaveBookmark();
                requestClose();
              }}
              gold
              trailing={
                isBookmarked ? (
                  <View
                    style={[
                      styles.rowCheck,
                      { backgroundColor: colors.goldSoft, borderColor: colors.gold },
                    ]}
                  >
                    <Ionicons name="checkmark" size={14} color={colors.gold} />
                  </View>
                ) : undefined
              }
            />
            <MenuRow
              icon="locate-outline"
              title="انتقل للعلامة"
              hint={bookmarkHint}
              onPress={() => {
                onGoToBookmark();
                requestClose();
              }}
              disabled={!bookmark}
              trailingIcon={bookmark ? 'chevron-back' : undefined}
            />

            <GroupLabel title="الاستماع والتدبّر" />
            <MenuRow
              icon="headset-outline"
              title="اسمع وكرّر"
              hint={`تشغيل سورة ${audioSurahName} وتكرارها أو فتح المشغّل`}
              onPress={() => setView('audio')}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon="document-text-outline"
              title="التفسير"
              hint={`التفسير الميسّر لآيات الصفحة ${formatNumber(
                currentPageNumber,
                numeralStyle,
              )}`}
              onPress={() => closeThen(onOpenTafsir)}
              trailingIcon="chevron-back"
            />
            <MenuRow
              icon="heart-outline"
              title="دعاء الختم"
              hint="دعاء ختم القرآن الكريم — يعمل دون اتصال"
              onPress={() => closeThen(onOpenDua)}
              gold
              trailingIcon="chevron-back"
            />

            <GroupLabel title="العرض" />
            <MenuRow
              icon="options-outline"
              title="إعدادات الشاشة"
              hint="الوضع الليلي والنهاري، شكل الأرقام، وحجم الخط"
              onPress={() => setView('settings')}
              trailingIcon="chevron-back"
            />
          </ScrollView>
        ) : null}

        {/* ------------------------------ Surahs ----------------------------- */}
        {view === 'surahs' ? (
          <View style={styles.subview}>
            <View style={styles.searchWrap}>
              <SearchBar
                value={surahQuery}
                onChangeText={setSurahQuery}
                placeholder="ابحث باسم السورة أو رقمها"
                accessibilityLabel="البحث في السور"
              />
            </View>
            <FlatList
              key="surahs"
              data={filteredSurahs}
              keyExtractor={(item) => String(item.number)}
              renderItem={renderSurahRow}
              style={styles.flexList}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={14}
              windowSize={7}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Ionicons name="search-outline" size={26} color={colors.textMuted} />
                  <ThemedText color="textMuted" align="center" style={styles.emptyText}>
                    لا توجد سورة بهذا الاسم
                  </ThemedText>
                </View>
              }
            />
          </View>
        ) : null}

        {/* ------------------------------ Pages ------------------------------ */}
        {view === 'pages' ? (
          <View style={styles.subview}>
            <View
              style={[
                styles.pageJumpCard,
                { backgroundColor: colors.surfaceAlt, borderColor: pageCardBorder },
              ]}
            >
              <View style={styles.pageJumpHeader}>
                <Ionicons name="documents-outline" size={16} color={colors.accent} />
                <ThemedText style={styles.pageJumpTitle}>انتقال سريع برقم الصفحة</ThemedText>
              </View>
              <View style={styles.pageInputRow}>
                <TextInput
                  value={pageInput}
                  onChangeText={handlePageInputChange}
                  onSubmitEditing={submitPageInput}
                  placeholder={`${formatNumber(1, numeralStyle)} – ${formatNumber(
                    MUSHAF_PAGE_COUNT,
                    numeralStyle,
                  )}`}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  returnKeyType="go"
                  maxLength={8}
                  selectionColor={colors.accent}
                  underlineColorAndroid="transparent"
                  accessibilityLabel="رقم الصفحة"
                  style={[
                    styles.pageInput,
                    {
                      color: colors.text,
                      backgroundColor: colors.surface,
                      borderColor: pageError ? colors.error : colors.border,
                    },
                  ]}
                />
                <PressableScale
                  onPress={submitPageInput}
                  scaleTo={0.95}
                  haptic="selection"
                  style={[styles.pageGoButton, { backgroundColor: colors.accent }]}
                  accessibilityRole="button"
                  accessibilityLabel="الانتقال إلى الصفحة"
                >
                  <ThemedText style={[styles.pageGoText, { color: colors.onAccent }]}>
                    انتقال
                  </ThemedText>
                </PressableScale>
              </View>
              {pageError ? (
                <ThemedText color="error" style={styles.pageHint}>
                  {pageError}
                </ThemedText>
              ) : (
                <ThemedText color="textMuted" style={styles.pageHint}>
                  {dynamicMode
                    ? `أدخل رقم صفحة من المصحف القياسي (${formatNumber(
                        1,
                        numeralStyle,
                      )}–${formatNumber(
                        MUSHAF_PAGE_COUNT,
                        numeralStyle,
                      )})؛ سيُنقل إلى الصفحة الحالية التي تحتوي أول آية منها. يمكنك أيضًا اختيارها من الشبكة.`
                    : `يقبل الأرقام العربية أو الغربية، من ${formatNumber(
                        1,
                        numeralStyle,
                      )} إلى ${formatNumber(MUSHAF_PAGE_COUNT, numeralStyle)}.`}
                </ThemedText>
              )}
            </View>
            <FlatList
              key={`pages-${pageColumns}`}
              data={PAGE_NUMBERS}
              keyExtractor={(item) => String(item)}
              renderItem={renderPageCell}
              numColumns={pageColumns}
              style={styles.flexList}
              columnWrapperStyle={[styles.pageGridRow, { gap: gridGap }]}
              contentContainerStyle={[styles.pageGridContent, { gap: gridGap }]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={60}
              windowSize={9}
            />
          </View>
        ) : null}

        {/* ------------------------------ Hizbs ------------------------------ */}
        {view === 'hizbs' ? (
          <FlatList
            key="hizbs"
            data={HIZB_NUMBERS}
            keyExtractor={(item) => String(item)}
            renderItem={renderHizbRow}
            style={styles.subview}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            initialNumToRender={18}
            windowSize={7}
          />
        ) : null}

        {/* ------------------------------- Juzs ------------------------------ */}
        {view === 'juzs' ? (
          <FlatList
            key="juzs"
            data={JUZ_NUMBERS}
            keyExtractor={(item) => String(item)}
            renderItem={renderJuzRow}
            style={styles.subview}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            initialNumToRender={14}
            windowSize={7}
          />
        ) : null}

        {/* ------------------------------ Listen ----------------------------- */}
        {view === 'audio' ? (
          <ScrollView
            style={styles.subview}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View
              style={[
                styles.audioCard,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={[styles.audioIconCircle, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="headset-outline" size={24} color={colors.accent} />
              </View>
              <ThemedText align="center" style={styles.audioSurah}>
                سورة {audioSurahName}
              </ThemedText>
              <ThemedText
                color="textMuted"
                align="center"
                numberOfLines={1}
                style={styles.audioReciter}
              >
                القارئ {reciter.name}
              </ThemedText>
              <View style={styles.audioStatusRow}>
                {audioLoading ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor: audioPlaying
                          ? colors.accent
                          : audioError
                            ? colors.error
                            : colors.textMuted,
                      },
                    ]}
                  />
                )}
                <ThemedText
                  color={audioPlaying ? 'accent' : audioError ? 'error' : 'textMuted'}
                  style={styles.audioStatusText}
                >
                  {audioStatusLabel}
                </ThemedText>
              </View>
              <PressableScale
                onPress={handleAudioAction}
                disabled={audioLoading}
                scaleTo={0.97}
                haptic="medium"
                style={[
                  styles.audioPlayButton,
                  { backgroundColor: colors.accent, opacity: audioLoading ? 0.7 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={audioActionLabel}
                accessibilityState={{ disabled: audioLoading }}
              >
                {audioLoading ? (
                  <ActivityIndicator size="small" color={colors.onAccent} />
                ) : (
                  <Ionicons
                    name={audioActionIcon}
                    size={19}
                    color={colors.onAccent}
                    style={audioActionIcon === 'play' ? styles.playGlyph : undefined}
                  />
                )}
                <ThemedText style={[styles.audioPlayText, { color: colors.onAccent }]}>
                  {audioLoading ? 'جارٍ التحميل…' : audioActionLabel}
                </ThemedText>
              </PressableScale>
            </View>

            <GroupLabel title="التكرار" />
            <View
              style={[
                styles.audioRepeatCard,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={styles.chipRow}>
                {REPEAT_MODE_OPTIONS.map((option) => {
                  const selected = audio.repeatMode === option.mode;
                  const isRepeatOne = option.mode === 'repeat-one';
                  return (
                    <PressableScale
                      key={option.mode}
                      onPress={() => audio.setRepeatMode(option.mode)}
                      scaleTo={0.95}
                      haptic="selection"
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected
                            ? isRepeatOne
                              ? colors.goldSoft
                              : colors.accentSoft
                            : colors.surface,
                          borderColor: selected
                            ? isRepeatOne
                              ? colors.gold
                              : colors.accent
                            : colors.border,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${option.label} — ${option.hint}`}
                    >
                      <ThemedText
                        color={
                          selected ? (isRepeatOne ? 'gold' : 'accent') : 'textSecondary'
                        }
                        style={styles.chipText}
                      >
                        {option.label}
                      </ThemedText>
                    </PressableScale>
                  );
                })}
              </View>
              <ThemedText color="textMuted" style={styles.audioRepeatHint}>
                {audioRepeatHint}
              </ThemedText>
            </View>

            <PressableScale
              onPress={() => closeThen(onOpenPlayer)}
              scaleTo={0.97}
              haptic="light"
              style={[
                styles.secondaryAction,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel="فتح المشغّل الكامل"
            >
              <Ionicons name="expand-outline" size={17} color={colors.accent} />
              <ThemedText color="accent" style={styles.secondaryActionText}>
                فتح المشغّل الكامل
              </ThemedText>
            </PressableScale>
          </ScrollView>
        ) : null}

        {/* ----------------------------- Settings ---------------------------- */}
        {view === 'settings' ? (
          <ScrollView
            style={styles.subview}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <GroupLabel title="المظهر" />
            <View style={styles.themeRow}>
              {THEME_OPTIONS.map((option) => {
                const selected = mode === option.mode;
                return (
                  <PressableScale
                    key={option.mode}
                    onPress={(event) => {
                      const origin = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
                      setThemeMode(option.mode, origin);
                      onClose();
                    }}
                    scaleTo={0.96}
                    haptic="selection"
                    style={[
                      styles.themeOption,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceAlt,
                        borderColor: selected ? colors.accent : 'transparent',
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`الوضع ${option.label}`}
                  >
                    <Ionicons
                      name={option.icon}
                      size={18}
                      color={selected ? colors.accent : colors.textMuted}
                    />
                    <ThemedText
                      color={selected ? 'accent' : 'textSecondary'}
                      style={styles.themeOptionText}
                    >
                      {option.label}
                    </ThemedText>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={17}
                      color={selected ? colors.accent : colors.borderStrong}
                    />
                  </PressableScale>
                );
              })}
            </View>

            <GroupLabel title="شكل الأرقام" />
            <View style={styles.themeRow}>
              {NUMERAL_OPTIONS.map((option) => {
                const selected = numeralStyle === option.style;
                return (
                  <PressableScale
                    key={option.style}
                    onPress={() => setNumeralStyle(option.style)}
                    scaleTo={0.96}
                    haptic="selection"
                    style={[
                      styles.numeralOption,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceAlt,
                        borderColor: selected ? colors.accent : 'transparent',
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`شكل الأرقام ${option.label} (${option.sample})`}
                  >
                    <ThemedText color={selected ? 'accent' : 'textSecondary'} style={styles.numeralLabel}>
                      {option.label}
                    </ThemedText>
                    <ThemedText color={selected ? 'gold' : 'textMuted'} style={styles.numeralSample}>
                      {option.sample}
                    </ThemedText>
                  </PressableScale>
                );
              })}
            </View>

            <GroupLabel title="محاذاة النص" />
            <View style={styles.alignRow}>
              {TEXT_ALIGN_OPTIONS.map((option) => {
                const selected = mushafTextAlign === option.align;
                return (
                  <PressableScale
                    key={option.align}
                    onPress={() => setMushafTextAlign(option.align)}
                    scaleTo={0.96}
                    haptic="selection"
                    style={[
                      styles.alignOption,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceAlt,
                        borderColor: selected ? colors.accent : 'transparent',
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`محاذاة النص ${option.label}`}
                  >
                    <ThemedText
                      color={selected ? 'accent' : 'textSecondary'}
                      style={styles.alignOptionText}
                    >
                      {option.label}
                    </ThemedText>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={15}
                      color={selected ? colors.accent : colors.borderStrong}
                    />
                  </PressableScale>
                );
              })}
            </View>
            <ThemedText color="textMuted" style={styles.settingsHint}>
              «مضبوط» يساوي بين طرفي السطر، ويعود تلقائياً إلى «يمين» في الصفحات المتباعدة أو الخط الكبير. «يمين» يترك السطور بطبيعتها.
            </ThemedText>

            <GroupLabel title="حجم الخط" />
            <View
              style={[
                styles.fontCard,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={styles.fontControlsRow}>
                <PressableScale
                  onPress={increaseFontSize}
                  disabled={!canIncreaseFont}
                  scaleTo={0.88}
                  haptic="selection"
                  style={[
                    styles.fontButton,
                    { backgroundColor: colors.surface, opacity: canIncreaseFont ? 1 : 0.35 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="تكبير حجم خط المصحف"
                  accessibilityState={{ disabled: !canIncreaseFont }}
                >
                  <Text style={[styles.fontLetterLarge, { color: colors.accent }]}>أ</Text>
                  <Ionicons name="add" size={12} color={colors.accent} />
                </PressableScale>

                <View style={[styles.fontValuePill, { backgroundColor: colors.goldSoft }]}>
                  <ThemedText color="gold" style={styles.fontValueText}>
                    {formatNumber(fontSize, numeralStyle)}
                  </ThemedText>
                </View>

                <PressableScale
                  onPress={decreaseFontSize}
                  disabled={!canDecreaseFont}
                  scaleTo={0.88}
                  haptic="selection"
                  style={[
                    styles.fontButton,
                    { backgroundColor: colors.surface, opacity: canDecreaseFont ? 1 : 0.35 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="تصغير حجم خط المصحف"
                  accessibilityState={{ disabled: !canDecreaseFont }}
                >
                  <Text style={[styles.fontLetter, { color: colors.text }]}>أ</Text>
                  <Ionicons name="remove" size={12} color={colors.textSecondary} />
                </PressableScale>
              </View>

              <PressableScale
                onPress={resetFontSize}
                disabled={fontAtDefault}
                scaleTo={0.97}
                haptic="selection"
                style={[
                  styles.fitButton,
                  {
                    backgroundColor: fontAtDefault ? colors.surface : colors.accentSoft,
                    borderColor: fontAtDefault ? colors.border : colors.accent,
                    opacity: fontAtDefault ? 0.75 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="ملاءمة حجم الخط للصفحة تلقائيًا"
                accessibilityState={{ disabled: fontAtDefault }}
              >
                <Ionicons
                  name="resize-outline"
                  size={16}
                  color={fontAtDefault ? colors.textMuted : colors.accent}
                />
                <ThemedText
                  color={fontAtDefault ? 'textMuted' : 'accent'}
                  style={styles.fitButtonText}
                >
                  ملاءمة الصفحة
                </ThemedText>
                {fontAtDefault ? (
                  <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
                ) : null}
              </PressableScale>
            </View>
            <ThemedText color="textMuted" style={styles.settingsHint}>
              {fontAtDefault
                ? 'الوضع الافتراضي: مصحف المدينة ٦٠٤ صفحات، والنص مضبوط ليملأ كل صفحة دون فراغ.'
                : fontZoomed
                  ? `إعادة تدفّق ديناميكي (${formatNumber(pageCount, numeralStyle)} صفحة): يُوزَّع النص ليملأ كل صفحة، والتكبير يفتح صفحات أكثر دون تمرير داخلي. اضغط «ملاءمة الصفحة» للعودة إلى مصحف ٦٠٤ صفحات.`
                  : `إعادة تدفّق ديناميكي (${formatNumber(pageCount, numeralStyle)} صفحة): التصغير يجمع آيات إضافية في الصفحة دون فراغ سفلي. اضغط «ملاءمة الصفحة» للعودة إلى مصحف ٦٠٤ صفحات.`}
            </ThemedText>
          </ScrollView>
        ) : null}
      </View>
    </BottomSheet>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  headerBadge: {
    width: 38,
    height: 38,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 26,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  headerSubtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: -1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  groupLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: spacing.xs,
    marginBottom: -2,
    paddingHorizontal: 2,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 11,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 58,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  rowTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rowHint: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rowCheck: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  subview: {
    flex: 1,
    minHeight: 0,
  },
  flexList: {
    flex: 1,
    minHeight: 0,
  },
  searchWrap: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  listRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 11,
    minHeight: 58,
    borderRadius: radius.lg,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  indexBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  indexBadgeText: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['3xl'],
    gap: spacing.sm,
  },
  emptyText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'center',
  },
  pageJumpCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 8,
  },
  pageJumpHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
  },
  pageJumpTitle: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pageInputRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  pageInput: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1.2,
    paddingHorizontal: 12,
    paddingVertical: 0,
    fontFamily: fontFamily.semibold,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    includeFontPadding: false,
  },
  pageGoButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageGoText: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
  pageHint: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pageGridRow: {
    flexDirection: 'row-reverse',
  },
  pageGridContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  pageCell: {
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageCellText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  audioCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 4,
  },
  audioIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  audioSurah: {
    fontFamily: fontFamily.bold,
    fontSize: 19,
    lineHeight: 28,
    writingDirection: 'rtl',
  },
  audioReciter: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 19,
    writingDirection: 'rtl',
  },
  audioStatusRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 22,
    marginTop: 2,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  audioStatusText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  audioPlayButton: {
    marginTop: 10,
    height: 46,
    width: '100%',
    borderRadius: radius.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  audioPlayText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 22,
    writingDirection: 'rtl',
  },
  playGlyph: {
    marginLeft: 2,
  },
  audioRepeatCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  audioRepeatHint: {
    fontFamily: fontFamily.medium,
    fontSize: 10.5,
    lineHeight: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  secondaryAction: {
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
  },
  secondaryActionText: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
  alignRow: {
    flexDirection: 'row-reverse',
    gap: 8,
  },
  alignOption: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  alignOptionText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  themeRow: {
    flexDirection: 'row-reverse',
    gap: 8,
  },
  themeOption: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  themeOptionText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  numeralOption: {
    flex: 1,
    minHeight: 58,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  numeralLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
    writingDirection: 'rtl',
  },
  numeralSample: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'center',
  },
  fontCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  fontControlsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fontButton: {
    width: 56,
    height: 42,
    borderRadius: 14,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  fontLetter: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 24,
  },
  fontLetterLarge: {
    fontFamily: fontFamily.bold,
    fontSize: 18.5,
    lineHeight: 25,
  },
  fontValuePill: {
    minWidth: 56,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontValueText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 20,
    writingDirection: 'ltr',
  },
  fitButton: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1.2,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fitButtonText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
  settingsHint: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'right',
    writingDirection: 'rtl',
    paddingHorizontal: 2,
  },
});
