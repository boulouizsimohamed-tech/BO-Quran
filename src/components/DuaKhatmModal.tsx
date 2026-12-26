import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DUA_KHATM_CLOSING,
  DUA_KHATM_PARAGRAPHS,
  DUA_KHATM_TITLE,
} from '../data/duaKhatm';
import { fontFamily, radius, spacing, useTheme } from '../theme';
import { OrnamentDivider, StarMark } from './Ornament';
import { PressableScale } from './PressableScale';
import { ThemedText } from './ThemedText';

export interface DuaKhatmModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Offline, fully styled Dua Khatm Al-Quran modal.
 *
 * Works without any network request. Every paragraph is rendered with Amiri
 * Quran and generous line spacing so tashkeel is never cramped or clipped.
 */
export function DuaKhatmModal({ visible, onClose }: DuaKhatmModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors } = useTheme();

  const compact = windowWidth > windowHeight || windowHeight < 640;
  const paragraphFont = compact ? 18 : 21;
  const paragraphLineHeight = Math.round(paragraphFont * (compact ? 2.12 : 2.18));
  const titleFont = compact ? 20 : 23;
  const titleLineHeight = Math.round(titleFont * 1.95);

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
                { backgroundColor: colors.goldSoft, borderColor: colors.gold },
              ]}
            >
              <Ionicons name="heart-outline" size={18} color={colors.gold} />
            </View>
            <View style={styles.headerText}>
              <ThemedText numberOfLines={1} style={styles.headerTitle}>
                دعاء ختم القرآن
              </ThemedText>
              <ThemedText color="textMuted" numberOfLines={1} style={styles.headerSubtitle}>
                يُستحبّ قراءته بعد ختم المصحف • يعمل دون اتصال
              </ThemedText>
            </View>
          </View>
          <PressableScale
            onPress={onClose}
            scaleTo={0.86}
            haptic="light"
            style={[styles.closeButton, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق دعاء الختم"
          >
            <Ionicons name="close" size={21} color={colors.text} />
          </PressableScale>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingLeft: Math.max(insets.left, 0) + spacing.lg,
              paddingRight: Math.max(insets.right, 0) + spacing.lg,
              paddingBottom: Math.max(insets.bottom, 16) + spacing['2xl'],
            },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
        >
          {/* Ornamented frame */}
          <View style={[styles.frameOuter, { borderColor: colors.gold }]}>
            <View
              style={[
                styles.frameInner,
                { borderColor: colors.accent, backgroundColor: colors.surface },
              ]}
            >
              <View style={styles.titleBlock}>
                <StarMark size={30} />
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.duaTitle,
                    {
                      color: colors.accent,
                      fontSize: titleFont,
                      lineHeight: titleLineHeight,
                    },
                  ]}
                >
                  {DUA_KHATM_TITLE}
                </Text>
                <OrnamentDivider width={200} color={colors.gold} />
              </View>

              {DUA_KHATM_PARAGRAPHS.map((paragraph, index) => (
                <Text
                  key={`dua-${index}`}
                  allowFontScaling={false}
                  style={[
                    styles.paragraph,
                    {
                      color: colors.text,
                      fontSize: paragraphFont,
                      lineHeight: paragraphLineHeight,
                    },
                  ]}
                >
                  {paragraph}
                </Text>
              ))}

              <View style={styles.closingBlock}>
                <OrnamentDivider width={150} color={colors.gold} />
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.closing,
                    {
                      color: colors.gold,
                      fontSize: paragraphFont,
                      lineHeight: paragraphLineHeight,
                    },
                  ]}
                >
                  {DUA_KHATM_CLOSING}
                </Text>
              </View>
            </View>
          </View>

          <PressableScale
            onPress={onClose}
            scaleTo={0.96}
            haptic="light"
            style={[styles.doneButton, { backgroundColor: colors.accent }]}
            accessibilityRole="button"
            accessibilityLabel="إغلاق دعاء الختم والعودة إلى المصحف"
          >
            <Ionicons name="checkmark" size={18} color={colors.onAccent} />
            <ThemedText style={[styles.doneButtonText, { color: colors.onAccent }]}>
              العودة إلى المصحف
            </ThemedText>
          </PressableScale>

          <ThemedText color="textMuted" align="center" style={styles.footnote}>
            اللَّهُمَّ تَقَبَّلْ مِنَّا وَنَفَعَنَا بِالْقُرْآنِ الْعَظِيمِ
          </ThemedText>
        </ScrollView>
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
  headerTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  headerSubtitle: {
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  frameOuter: {
    borderRadius: radius['2xl'],
    borderWidth: 1.4,
    padding: 4,
  },
  frameInner: {
    borderRadius: radius['2xl'] - 4,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.lg,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 6,
    paddingBottom: 2,
  },
  duaTitle: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
    paddingHorizontal: 4,
  },
  paragraph: {
    fontFamily: fontFamily.quran,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  closingBlock: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  closing: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  doneButton: {
    height: 48,
    borderRadius: radius.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  doneButtonText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 22,
    writingDirection: 'rtl',
  },
  footnote: {
    fontFamily: fontFamily.quran,
    fontSize: 15,
    lineHeight: 34,
    writingDirection: 'rtl',
    paddingHorizontal: spacing.md,
  },
});
