import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useSettings } from '../context/SettingsContext';
import { useQuran } from '../context/QuranContext';
import { fontFamily } from '../theme';
import { formatNumber } from '../utils/format';
import { bookmarkPageIndex, type BookmarkLocation, type ReadingBookmarkEntry } from '../utils/readingBookmarks';
import { PressableScale } from './PressableScale';

const GOLD = '#D8B34D';
const TEAL = '#02AAA8';
const INK = '#101C31';

export function BookmarkRibbon({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  const reducedMotion = useReducedMotion();
  const drop = useRef(new Animated.Value(reducedMotion ? 0 : -14)).current;
  useEffect(() => {
    if (reducedMotion) { drop.setValue(0); return; }
    const animation = Animated.spring(drop, { toValue: 0, damping: 15, stiffness: 180, mass: 0.8, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [drop, reducedMotion]);
  return <Animated.View style={{ transform: [{ translateY: drop }] }}>
    <PressableScale onPress={onPress} scaleTo={0.9} haptic="selection" hitSlop={{ top: 10, bottom: 10 }}
    accessibilityState={{ selected: saved }}
    accessibilityRole="button" accessibilityLabel="فتح علامات القراءة" style={styles.ribbonHit}>
    <Svg width={19} height={23} viewBox="0 0 27 34" accessible={false}>
      <Path d="M3 1 H24 Q26 1 26 4 V33 L13.5 25 L1 33 V4 Q1 1 3 1Z" fill={saved ? GOLD : INK} stroke={GOLD} strokeWidth={1.5} />
      <Path d="M13.5 7 L15.2 11.5 L20 13 L15.2 14.5 L13.5 19 L11.8 14.5 L7 13 L11.8 11.5Z" fill={saved ? INK : GOLD} />
    </Svg>
  </PressableScale></Animated.View>;
}

/** Adapted from the user's ReadingBookmark.tsx: navy card, gold ribbon and spring reveal. */
export function ReadingBookmark({ visible, currentLocation, onClose, onJump }: {
  visible: boolean; currentLocation: BookmarkLocation; onClose: () => void;
  onJump: (bookmark: ReadingBookmarkEntry) => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const settings = useSettings();
  const { data } = useQuran();
  const { bookmarks, bookmarksError, numeralStyle } = settings;
  const [present, setPresent] = useState(visible);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const listRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reveal = useRef(new Animated.Value(visible ? 1 : 0)).current;
  useEffect(() => {
    reveal.stopAnimation();
    if (visible) { setPresent(true); setEditing(null); setDraft(''); }
    if (reduceMotion) { reveal.setValue(visible ? 1 : 0); setPresent(visible); return; }
    const animation = visible
      ? Animated.spring(reveal, { toValue: 1, damping: 18, stiffness: 210, mass: 0.8, useNativeDriver: true })
      : Animated.timing(reveal, { toValue: 0, duration: 150, useNativeDriver: true });
    animation.start(({ finished }) => { if (finished && !visible) setPresent(false); });
    return () => animation.stop();
  }, [visible, reduceMotion, reveal]);

  const execute = async (operation: () => Promise<void>, clear = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await operation(); if (clear) { setDraft(''); setEditing(null); } }
    catch (error) { Alert.alert('علامات القراءة', error instanceof Error ? error.message : 'تعذّر حفظ التغيير. أعد المحاولة.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const pageLabel = (location: BookmarkLocation) => `الصفحة ${formatNumber(bookmarkPageIndex(location) + 1, numeralStyle)}${location.kind === 'verse' ? ` • الآية ${formatNumber(location.ayahNumber, numeralStyle)}` : ' • علامة صفحة'}`;
  const surahName = (number: number) => data?.surahs[number - 1]?.name ?? '';
  const confirmDelete = (item: ReadingBookmarkEntry) => Alert.alert('حذف العلامة', `حذف «${item.name}»؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => { void execute(() => settings.deleteBookmark(item.id)); } },
  ]);
  const confirmMove = (item: ReadingBookmarkEntry) => Alert.alert('تحديث موضع العلامة', `نقل «${item.name}» إلى ${pageLabel(currentLocation)}؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'تحديث الموضع', onPress: () => { void execute(() => settings.updateBookmarkLocation(item.id, currentLocation)); } },
  ]);
  return <Modal visible={present} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modal}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق لوحة العلامات">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#00080C', opacity: reveal.interpolate({ inputRange: [0, 1], outputRange: [0, 0.58] }) }]} />
      </Pressable>
      <Animated.View accessibilityViewIsModal style={[styles.card, {
        width: Math.min(420, width - insets.left - insets.right - 24),
        maxHeight: Math.max(120, height - insets.top - insets.bottom - 28),
        opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) },
          { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
      }]}>
        <View style={styles.topLine} />
        <View style={styles.heading}>
          <Text style={styles.title}>✦ علامات القراءة</Text>
          <PressableScale onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق" style={styles.icon}>
            <Ionicons name="close" size={23} color="#B5BECC" />
          </PressableScale>
        </View>
        <ScrollView ref={listRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <Text style={styles.caption}>الموضع الحالي</Text>
          <Text style={styles.surah}>سورة {surahName(currentLocation.surahNumber)}</Text>
          <Text style={styles.position}>{pageLabel(currentLocation)}</Text>
          {bookmarksError ? <View style={styles.item}>
            <Text style={styles.position}>{bookmarksError}</Text>
            <PressableScale disabled={busy} onPress={() => { void execute(settings.retryBookmarks); }} style={styles.primary} accessibilityRole="button">
              <Text style={styles.primaryText}>إعادة المحاولة</Text>
            </PressableScale>
          </View> : <>
            <Text style={styles.caption}>{editing ? 'تعديل اسم العلامة' : `حفظ موضع جديد (${formatNumber(bookmarks.length, numeralStyle)} / ${formatNumber(10, numeralStyle)})`}</Text>
            <TextInput ref={inputRef} value={draft} onChangeText={setDraft} maxLength={60} editable={!busy}
              placeholder="اسم العلامة (اختياري)" placeholderTextColor="#9CA8B6" style={styles.input}
              accessibilityLabel="اسم علامة القراءة" returnKeyType="done" />
            <PressableScale disabled={busy || (!editing && bookmarks.length >= 10)} accessibilityRole="button"
              accessibilityState={{ disabled: busy || (!editing && bookmarks.length >= 10) }}
              style={[styles.primary, { opacity: busy || (!editing && bookmarks.length >= 10) ? 0.45 : 1 }]}
              onPress={() => { void execute(() => editing ? settings.renameBookmark(editing, draft) : settings.addReadingBookmark(currentLocation, draft), true); }}>
              <Text style={styles.primaryText}>{editing ? 'حفظ الاسم' : 'حفظ هذا الموضع'}</Text>
            </PressableScale>
            {editing ? <PressableScale onPress={() => { setEditing(null); setDraft(''); }} style={styles.cancel} accessibilityRole="button"><Text style={styles.caption}>إلغاء تعديل الاسم</Text></PressableScale> : null}
            {bookmarks.length >= 10 ? <Text style={styles.position}>اكتملت الخانات العشر. يمكنك تحديث علامة موجودة أو حذفها دون استبدال تلقائي.</Text> : null}
            {bookmarks.length === 0 ? <Text style={styles.empty}>لم تحفظ علامات بعد</Text> : null}
            {[...bookmarks].sort((a, b) => a.slot - b.slot).map((item) => <View key={item.id} style={styles.item}>
              <PressableScale onPress={() => { onClose(); onJump(item); }} accessibilityRole="button" accessibilityLabel={`الانتقال إلى ${item.name}، سورة ${surahName(item.surahNumber)}، ${pageLabel(item)}`}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemSurah}>سورة {surahName(item.surahNumber)}</Text>
                <Text style={styles.position}>{pageLabel(item)}</Text>
              </PressableScale>
              <View style={styles.actions}>
                <PressableScale disabled={busy} onPress={() => { onClose(); onJump(item); }} style={styles.icon} accessibilityRole="button" accessibilityLabel={`فتح ${item.name}`}><Ionicons name="arrow-back" size={20} color={TEAL} /></PressableScale>
                <PressableScale disabled={busy} onPress={() => {
                  setEditing(item.id); setDraft(item.name);
                  listRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
                  requestAnimationFrame(() => inputRef.current?.focus());
                }} style={styles.icon} accessibilityRole="button" accessibilityLabel={`تسمية ${item.name}`}><Ionicons name="pencil-outline" size={20} color={GOLD} /></PressableScale>
                <PressableScale disabled={busy} onPress={() => confirmMove(item)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`تحديث موضع ${item.name} هنا`}><Ionicons name="locate-outline" size={20} color={GOLD} /></PressableScale>
                <PressableScale disabled={busy} onPress={() => confirmDelete(item)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`حذف ${item.name}`}><Ionicons name="trash-outline" size={20} color="#EDABA6" /></PressableScale>
              </View>
            </View>)}
          </>}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  ribbonHit: { width: 44, height: 24, alignItems: 'center', justifyContent: 'center' },
  modal: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { flexShrink: 1, backgroundColor: INK, borderColor: GOLD, borderWidth: 1, borderRadius: 19, padding: 16, elevation: 15 },
  topLine: { height: 2, position: 'absolute', top: 0, left: 34, right: 34, backgroundColor: TEAL },
  heading: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: GOLD, fontFamily: fontFamily.bold, fontSize: 18, writingDirection: 'rtl' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 8, gap: 10 },
  caption: { color: '#ABB8C9', fontFamily: fontFamily.regular, fontSize: 12, textAlign: 'right', writingDirection: 'rtl' },
  surah: { color: '#F5F2E7', fontFamily: fontFamily.bold, fontSize: 21, textAlign: 'right', writingDirection: 'rtl' },
  position: { color: GOLD, fontFamily: fontFamily.regular, fontSize: 12, textAlign: 'right', writingDirection: 'rtl' },
  input: { minHeight: 48, color: '#F5F2E7', borderWidth: 1, borderColor: '#61747A', borderRadius: 10, paddingHorizontal: 12, fontFamily: fontFamily.regular, textAlign: 'right', writingDirection: 'rtl' },
  primary: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#062225', fontFamily: fontFamily.bold, fontSize: 14 },
  cancel: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  empty: { color: '#ABB8C9', textAlign: 'center', fontFamily: fontFamily.regular, paddingVertical: 14 },
  item: { borderWidth: 1, borderColor: '#4B4850', borderRadius: 13, padding: 12, gap: 6 },
  itemName: { color: GOLD, fontFamily: fontFamily.bold, fontSize: 16, textAlign: 'right', writingDirection: 'rtl' },
  itemSurah: { color: '#F5F2E7', fontFamily: fontFamily.regular, fontSize: 14, textAlign: 'right', writingDirection: 'rtl' },
  actions: { flexDirection: 'row-reverse', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#4B4850', marginTop: 4 },
});
