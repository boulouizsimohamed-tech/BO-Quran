import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Reciter } from '../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../context/SettingsContext';
import { fontFamily, radius, spacing, useTheme } from '../theme';
import { formatNumber, normalizeArabic } from '../utils/format';
import { BottomSheet } from './BottomSheet';
import { PressableScale } from './PressableScale';
import { SearchBar } from './SearchBar';
import { ThemedText } from './ThemedText';

export interface ReciterSheetProps {
  visible: boolean;
  onClose: () => void;
}

const SOURCE_LABEL: Record<'network' | 'cache' | 'fallback', string> = {
  network: 'القائمة محدّثة من خدمة القرّاء',
  cache: 'قائمة محفوظة من آخر اتصال',
  fallback: 'قائمة أساسية تعمل دون اتصال',
};

interface ReciterRowProps {
  reciter: Reciter;
  active: boolean;
  onSelect: (reciter: Reciter) => void;
}

function ReciterRow({ reciter, active, onSelect }: ReciterRowProps) {
  const { colors } = useTheme();
  const { numeralStyle } = useSettings();
  const initial = reciter.name.trim().charAt(0) || 'ق';
  const complete = reciter.surahIds.length >= 114;
  const coverage = complete
    ? 'المصحف كامل'
    : `${formatNumber(reciter.surahCount, numeralStyle)} سورة متاحة`;

  return (
    <PressableScale
      scaleTo={0.98}
      haptic="selection"
      onPress={() => onSelect(reciter)}
      style={[
        styles.row,
        {
          backgroundColor: active ? colors.accentSoft : colors.surfaceAlt,
          borderColor: active ? colors.accent : 'transparent',
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`القارئ ${reciter.name}، ${reciter.moshafName}${active ? '، القارئ المحدد حاليًا' : ''}`}
    >
      <View
        style={[
          styles.avatar,
          { backgroundColor: active ? colors.accent : colors.surface },
        ]}
      >
        <Text
          style={[
            styles.avatarLetter,
            { color: active ? colors.onAccent : colors.accent },
          ]}
        >
          {initial}
        </Text>
      </View>

      <View style={styles.rowInfo}>
        <ThemedText numberOfLines={1} style={styles.rowName}>
          {reciter.name}
        </ThemedText>
        <ThemedText color="textMuted" numberOfLines={1} style={styles.rowMeta}>
          {reciter.moshafName} • {coverage}
        </ThemedText>
      </View>

      <View
        style={[
          styles.indicator,
          active
            ? { backgroundColor: colors.accent, borderColor: colors.accent }
            : { backgroundColor: 'transparent', borderColor: colors.borderStrong },
        ]}
      >
        {active ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}
      </View>
    </PressableScale>
  );
}

/**
 * Reciter picker bottom sheet. Lists the online mp3quran catalogue (with
 * cached / bundled fallbacks), supports instant search, and clearly marks the
 * currently selected reciter.
 */
export function ReciterSheet({ visible, onClose }: ReciterSheetProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const landscape = windowWidth > windowHeight;
  const {
    reciters,
    reciter: selectedReciter,
    reciterSource,
    isRecitersLoading,
    recitersError,
    selectReciter,
    refreshReciters,
    numeralStyle,
  } = useSettings();

  const [query, setQuery] = useState('');

  // Start fresh every time the sheet opens.
  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

  const filtered = useMemo(() => {
    const normalized = normalizeArabic(query);
    if (!normalized) return reciters;
    return reciters.filter(
      (item) =>
        normalizeArabic(item.name).includes(normalized) ||
        normalizeArabic(item.moshafName).includes(normalized),
    );
  }, [query, reciters]);

  const handleSelect = (reciter: Reciter) => {
    selectReciter(reciter);
    onClose();
  };

  const renderItem = ({ item }: ListRenderItemInfo<Reciter>) => (
    <ReciterRow reciter={item} active={item.id === selectedReciter.id} onSelect={handleSelect} />
  );

  const listHeader = (
    <View style={styles.listInfo}>
      <ThemedText color="textMuted" style={styles.listInfoText}>
        {formatNumber(filtered.length, numeralStyle)} قارئ
      </ThemedText>
      {isRecitersLoading ? (
        <View style={styles.refreshing}>
          <ActivityIndicator size="small" color={colors.accent} />
          <ThemedText color="textMuted" style={styles.listInfoText}>
            جارٍ تحديث القائمة…
          </ThemedText>
        </View>
      ) : (
        <ThemedText color="textMuted" style={styles.listInfoText}>
          {SOURCE_LABEL[reciterSource]}
        </ThemedText>
      )}
    </View>
  );

  const listEmpty = (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name="search-outline" size={26} color={colors.textMuted} />
      </View>
      <ThemedText preset="subtitle" align="center" style={styles.emptyTitle}>
        لا يوجد قارئ بهذا الاسم
      </ThemedText>
      <ThemedText color="textMuted" align="center" style={styles.emptyText}>
        جرّب اسمًا آخر أو امسح كلمة البحث
      </ThemedText>
    </View>
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={
        landscape
          ? Math.max(150, windowHeight - insets.top - insets.bottom - 8)
          : Math.min(Math.round(windowHeight * 0.84), 760)
      }
    >
      <View style={[styles.topArea, landscape && styles.topAreaLandscape]}>
        <View style={[styles.header, landscape && styles.headerLandscape]}>
          <View style={styles.headerText}>
            <ThemedText
              preset="title"
              style={[styles.title, landscape && styles.titleLandscape]}
            >
              اختيار القارئ
            </ThemedText>
            <ThemedText
              color="textMuted"
              numberOfLines={1}
              style={[styles.subtitle, landscape && styles.subtitleLandscape]}
            >
              اختر صوتًا يرافق تلاوتك
            </ThemedText>
          </View>
          <PressableScale
            onPress={onClose}
            scaleTo={0.88}
            style={[
              styles.closeButton,
              landscape && styles.closeButtonLandscape,
              { backgroundColor: colors.surfaceAlt },
            ]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق قائمة القرّاء"
          >
            <Ionicons name="close" size={landscape ? 18 : 20} color={colors.text} />
          </PressableScale>
        </View>

        <View style={[styles.searchWrapper, landscape && styles.searchWrapperLandscape]}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder="ابحث عن قارئ…"
            accessibilityLabel="البحث عن قارئ"
            style={landscape ? styles.searchLandscape : undefined}
          />
        </View>
      </View>

      {recitersError ? (
        <Animated.View
          entering={FadeInDown.duration(280)}
          style={[styles.notice, { backgroundColor: colors.errorSoft, borderColor: colors.error }]}
        >
          <Ionicons name="cloud-offline-outline" size={18} color={colors.error} />
          <ThemedText color="error" style={styles.noticeText}>
            {recitersError}
          </ThemedText>
          <PressableScale
            onPress={() => void refreshReciters()}
            disabled={isRecitersLoading}
            scaleTo={0.94}
            style={[styles.retryButton, { backgroundColor: colors.surface }]}
            accessibilityRole="button"
            accessibilityLabel="إعادة محاولة تحديث قائمة القرّاء"
          >
            <Ionicons name="refresh" size={14} color={colors.error} />
            <ThemedText color="error" style={styles.retryText}>
              إعادة المحاولة
            </ThemedText>
          </PressableScale>
        </Animated.View>
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          <ThemedText color="textMuted" align="center" style={styles.footerNote}>
            مصدر التلاوات: mp3quran.net
          </ThemedText>
        }
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews={false}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  topArea: {},
  topAreaLandscape: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  headerLandscape: {
    width: 216,
    flexShrink: 0,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    alignItems: 'flex-end',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    lineHeight: 30,
  },
  titleLandscape: {
    fontSize: 18,
    lineHeight: 27,
  },
  subtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
    marginTop: 1,
  },
  subtitleLandscape: {
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 0,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonLandscape: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  searchWrapper: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  searchWrapperLandscape: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  searchLandscape: {
    height: 44,
  },
  notice: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  noticeText: {
    flex: 1,
    minWidth: 150,
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 19,
  },
  retryButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: radius.pill,
  },
  retryText: {
    fontFamily: fontFamily.semibold,
    fontSize: 11.5,
    lineHeight: 18,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    flexGrow: 1,
  },
  listInfo: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm + 2,
    paddingHorizontal: 2,
    gap: spacing.sm,
  },
  listInfoText: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
    flexShrink: 1,
  },
  refreshing: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.4,
    marginBottom: spacing.sm + 2,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'center',
  },
  rowInfo: {
    flex: 1,
    alignItems: 'flex-end',
  },
  rowName: {
    fontFamily: fontFamily.semibold,
    fontSize: 15.5,
    lineHeight: 25,
  },
  rowMeta: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
    marginTop: 1,
  },
  indicator: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingTop: spacing['3xl'],
    paddingBottom: spacing['2xl'],
    paddingHorizontal: spacing.xl,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 26,
  },
  emptyText: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
    marginTop: 4,
  },
  footerNote: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 18,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
});
