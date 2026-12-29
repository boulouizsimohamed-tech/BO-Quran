import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useReaderDisplay } from '../context/ReaderDisplayContext';
import { fontFamily, useTheme } from '../theme';
import type { ThemePreference } from '../types';
import { PressableScale } from './PressableScale';
import { ThemedText } from './ThemedText';

function DisplaySlider({ value, label, onChange, onCommit, disabled = false }: {
  value: number; label: string; disabled?: boolean; onChange: (value: number) => void; onCommit: (value: number) => void;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(1);
  const latest = useRef(value); latest.current = value;
  const callbacks = useRef({ onChange, onCommit }); callbacks.current = { onChange, onCommit };
  const gesture = useMemo(() => {
    const change = (x: number) => { const next = Math.min(1, Math.max(0, (x - 10) / Math.max(1, width - 20))); latest.current = next; callbacks.current.onChange(next); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: (_, state) => !disabled && Math.abs(state.dx) > Math.abs(state.dy),
      onPanResponderGrant: (event) => change(event.nativeEvent.locationX),
      onPanResponderMove: (event) => change(event.nativeEvent.locationX),
      onPanResponderRelease: () => callbacks.current.onCommit(latest.current),
      onPanResponderTerminate: () => callbacks.current.onCommit(latest.current),
    });
  }, [width, disabled]);
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityState={{ disabled }}
    accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={(event) => {
      if (disabled) return;
      const next = Math.min(1, Math.max(0, value + (event.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)));
      onChange(next); onCommit(next);
    }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} {...gesture.panHandlers} style={{ height: 44, opacity: disabled ? 0.4 : 1 }}>
    <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.borderStrong }]} />
    <View pointerEvents="none" style={[styles.track, { right: undefined, width: Math.max(0, (width - 20) * value), backgroundColor: colors.accent }]} />
    <View pointerEvents="none" style={{ position: 'absolute', left: (width - 20) * value, top: 12, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.gold, borderColor: colors.surface, borderWidth: 2 }} />
  </View>;
}

export function ReaderDisplaySettings() {
  const { preferences: prefs, updateDisplay, hardwareBrightness, brightnessError, storageError } = useReaderDisplay();
  const { colors, preference, setThemePreference } = useTheme();
  const themes: { value: ThemePreference; name: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
    { value: 'system', name: 'النظام', icon: 'phone-portrait-outline' },
    { value: 'light', name: 'النهاري', icon: 'sunny-outline' },
    { value: 'dark', name: 'الليلي', icon: 'moon-outline' },
  ];
  const toggles = [
    ['showSideElements', 'إظهار الأشرطة الجانبية', 'الزخارف وشريط العلامة الاختياري في الوضع العمودي'],
    ['showStatusBar', 'عرض شريط الساعة', 'شريط حالة Android أثناء القراءة'],
    ['showBottomControls', 'عرض الأزرار السفلية', 'شريط التنقل السريع وأزرار النظام حيث يدعم الجهاز ذلك'],
    ['showPageTurn', 'عرض زر قلب الصفحات', 'زر إضافي في التذييل؛ السحب يبقى متاحاً دائماً'],
  ] as const;
  return <View style={styles.content}>
    <ThemedText preset="subtitle" align="right">إعدادات الشاشة</ThemedText>
    <View style={[styles.card, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <ThemedText align="right">درجة سطوع الشاشة • {Math.round((prefs.brightness ?? hardwareBrightness) * 100)}٪</ThemedText>
      <DisplaySlider label="درجة سطوع الشاشة" value={prefs.brightness ?? hardwareBrightness} disabled={!!brightnessError}
        onChange={(value) => updateDisplay({ brightness: value }, false)} onCommit={(value) => updateDisplay({ brightness: value })} />
      <ThemedText color="textMuted" style={styles.hint}>{brightnessError ?? 'سطوع مؤقت داخل القراءة، بحد أدنى آمن ٥٪. يعود السطوع السابق عند المغادرة.'}</ThemedText>
      <PressableScale accessibilityRole="button" onPress={() => updateDisplay({ brightness: null })} style={styles.reset}>
        <ThemedText color="accent">استخدام سطوع النظام</ThemedText>
      </PressableScale>
    </View>
    <View style={[styles.card, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <ThemedText align="right">درجة الاصفرار • {Math.round(prefs.warmth * 100)}٪</ThemedText>
      <DisplaySlider label="درجة اصفرار الورق" value={prefs.warmth}
        onChange={(value) => updateDisplay({ warmth: value }, false)} onCommit={(value) => updateDisplay({ warmth: value })} />
      <ThemedText color="textMuted" style={styles.hint}>لون الورق فقط؛ لا يغيّر حروف القرآن أو قياسها.</ThemedText>
    </View>
    <ThemedText align="right">وضع العرض</ThemedText>
    <View style={styles.themes}>
      {themes.map((item) => <PressableScale key={item.value} accessibilityRole="button" accessibilityState={{ selected: preference === item.value }}
        onPress={(event) => setThemePreference(item.value, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
        style={[styles.theme, { backgroundColor: preference === item.value ? colors.accentSoft : colors.surfaceAlt, borderColor: preference === item.value ? colors.gold : colors.border }]}>
        <Ionicons name={item.icon} size={20} color={colors.accent} /><ThemedText style={styles.hint}>{item.name}</ThemedText>
      </PressableScale>)}
    </View>
    {toggles.map(([key, title, description]) => <View key={key} style={[styles.toggle, { borderBottomColor: colors.border }]}>
      <View style={{ flex: 1 }}><ThemedText align="right">{title}</ThemedText><ThemedText color="textMuted" style={styles.hint}>{description}</ThemedText></View>
      <Switch value={prefs[key]} onValueChange={(value) => updateDisplay({ [key]: value })} accessibilityLabel={title} trackColor={{ false: colors.borderStrong, true: colors.accent }} thumbColor={prefs[key] ? colors.gold : colors.textMuted} />
    </View>)}
    <ThemedText color="textMuted" style={styles.hint}>قد يُبقي Android شريط الإيماءات ظاهراً. التنقل والسحب يظلان متاحين.</ThemedText>
    {storageError ? <ThemedText color="error" style={styles.hint}>{storageError}</ThemedText> : null}
  </View>;
}
const styles = StyleSheet.create({
  content: { gap: 14 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1 },
  track: { position: 'absolute', left: 10, right: 10, height: 5, top: 19.5, borderRadius: 3 },
  hint: { fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 18, textAlign: 'right', writingDirection: 'rtl' },
  reset: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  themes: { flexDirection: 'row-reverse', gap: 8 },
  theme: { flex: 1, minHeight: 70, padding: 8, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderRadius: 14 },
  toggle: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
