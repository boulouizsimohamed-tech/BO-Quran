import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OrnamentDivider } from '../components/Ornament';
import { PressableScale } from '../components/PressableScale';
import { ThemedText } from '../components/ThemedText';
import { UpdateModal } from '../components/UpdateModal';
import { useSettings } from '../context/SettingsContext';
import {
  checkForUpdatesNow,
  compareVersions,
  getCurrentAppVersion,
  getKnownAvailableUpdate,
  isUpdateDismissed,
  subscribeToUpdateChange,
  type UpdateInfo,
} from '../services/updateService';
import {
  cardShadow,
  darkColors,
  fontFamily,
  layout,
  lightColors,
  radius,
  spacing,
  useTheme,
} from '../theme';
import type { ColorKey, NumeralStyle, ThemeMode } from '../types';
import { formatNumber } from '../utils/format';

export interface SettingsScreenProps {
  /** Returns to the surah index. */
  onBack: () => void;
}

const GITHUB_URL = 'https://github.com/boulouizsimohamed-tech';
const GITHUB_LABEL = 'github.com/boulouizsimohamed-tech';
const APP_LOGO = require('../../assets/icon.png');

const DEDICATION_TITLE = '"صَدَقَةٌ جَارِيَةٌ لأَبِي وَأُمِّي"';
const DEDICATION_DUA =
  'اللهم احفظ والديّ وأطل في عمرهما على طاعتك، ومتّعهما بالصحة والعافية، واجعل هذا العمل خالصاً لوجهك الكريم وفي ميزان حسناتهما، ونفع به كل من قرأه أو استمع إليه.';

/* -------------------------------------------------------------------------- */
/*  Themed building blocks                                                    */
/* -------------------------------------------------------------------------- */

interface AnimatedSurfaceProps {
  children: ReactNode;
  delay?: number;
  style?: object;
  /** Semantic colour keys interpolated with the theme transition. */
  backgroundKey?: ColorKey;
  borderKey?: ColorKey;
}

/**
 * Card surface whose background and border interpolate between the light and
 * dark palettes on the shared theme progress value (smooth theme switch).
 */
function AnimatedSurface({
  children,
  delay = 0,
  style,
  backgroundKey = 'backgroundElevated',
  borderKey = 'border',
}: AnimatedSurfaceProps) {
  const { progress } = useTheme();
  const surfaceStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors[backgroundKey], darkColors[backgroundKey]],
    ),
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors[borderKey], darkColors[borderKey]],
    ),
  }));

  return (
    <Animated.View
      entering={FadeInDown.delay(delay).duration(480).easing(Easing.out(Easing.cubic))}
      style={[styles.card, surfaceStyle, style]}
    >
      {children}
    </Animated.View>
  );
}

interface SectionHeadingProps {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  hint?: string;
  /** Subtle gold dot shown when an update is known to be available. */
  badge?: boolean;
}

function SectionHeading({ icon, title, hint, badge = false }: SectionHeadingProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHeading}>
      <View style={[styles.sectionIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={icon} size={16} color={colors.accent} />
        {badge ? (
          <View
            style={[
              styles.sectionBadge,
              { backgroundColor: colors.gold, borderColor: colors.background },
            ]}
          />
        ) : null}
      </View>
      <View style={styles.sectionText}>
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
        {hint ? (
          <ThemedText color="textMuted" style={styles.sectionHint}>
            {hint}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Dedication box                                                            */
/* -------------------------------------------------------------------------- */

function DedicationBox() {
  const { progress } = useTheme();
  const { colors } = useTheme();

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ['#FBF4E6', 'rgba(212, 175, 55, 0.08)'],
    ),
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      ['rgba(154, 116, 43, 0.30)', 'rgba(212, 175, 55, 0.30)'],
    ),
  }));

  const barStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors.gold, darkColors.gold],
    ),
  }));

  return (
    <Animated.View
      entering={FadeInDown.delay(300).duration(520).easing(Easing.out(Easing.cubic))}
      style={[styles.dedication, boxStyle]}
    >
      <Animated.View style={[styles.dedicationBar, barStyle]} pointerEvents="none" />
      <OrnamentDivider color={colors.gold} width={150} style={styles.dedicationOrnament} />

      <ThemedText color="gold" style={styles.dedicationTitle}>
        {DEDICATION_TITLE}
      </ThemedText>
      <ThemedText color="textSecondary" style={styles.dedicationDua}>
        {DEDICATION_DUA}
      </ThemedText>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/*  About / Developer card                                                    */
/* -------------------------------------------------------------------------- */

function AboutCard() {
  const { colors, isDark } = useTheme();
  const appVersion = getCurrentAppVersion();

  const handleOpenGithub = useCallback(() => {
    void Linking.openURL(GITHUB_URL).catch((error: unknown) => {
      console.warn('[SettingsScreen] Unable to open GitHub link', error);
    });
  }, []);

  return (
    <AnimatedSurface delay={160} style={styles.aboutCard}>
      {/* Soft emerald glow behind the identity block */}
      <LinearGradient
        colors={
          isDark
            ? ['rgba(212, 175, 55, 0.10)', 'rgba(20, 184, 166, 0.05)', 'rgba(0, 0, 0, 0)']
            : ['rgba(212, 175, 55, 0.14)', 'rgba(15, 118, 110, 0.06)', 'rgba(255, 255, 255, 0)']
        }
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.aboutGlow}
        pointerEvents="none"
      />

      <View style={styles.identity}>
        <View style={[styles.logoFrame, cardShadow(isDark)]}>
          <Image source={APP_LOGO} style={styles.logo} resizeMode="cover" />
        </View>

        <ThemedText align="center" style={styles.appTitle}>
          القرآن الكريم
        </ThemedText>
        <View style={[styles.latinPill, { backgroundColor: colors.goldSoft }]}>
          <Text style={[styles.latinTitle, { color: colors.gold }]}>BO Quran</Text>
        </View>

        <View style={styles.creditRow}>
          <Ionicons name="code-slash-outline" size={13} color={colors.accent} />
          <View style={styles.creditTextWrap}>
            <ThemedText color="textMuted" style={styles.creditLabel}>
              تم التطوير بواسطة:
            </ThemedText>
            <ThemedText color="textSecondary" style={styles.creditName}>
              Mohamed Boulouiz (محمد بولويز)
            </ThemedText>
          </View>
        </View>

        <PressableScale
          onPress={handleOpenGithub}
          scaleTo={0.96}
          haptic="light"
          style={[
            styles.githubButton,
            { backgroundColor: colors.accentSoft, borderColor: colors.borderStrong },
          ]}
          accessibilityRole="link"
          accessibilityLabel="حساب المطوّر على GitHub"
          accessibilityHint={`يفتح الرابط ${GITHUB_URL}`}
        >
          <Ionicons name="logo-github" size={17} color={colors.accent} />
          <Text style={[styles.githubText, { color: colors.accent }]} numberOfLines={1}>
            {GITHUB_LABEL}
          </Text>
          <Ionicons name="open-outline" size={13} color={colors.textMuted} />
        </PressableScale>
      </View>

      <DedicationBox />

      <View style={styles.aboutFooter}>
        <ThemedText color="textMuted" align="center" style={styles.versionText}>
          BO Quran • v{appVersion}
        </ThemedText>
      </View>
    </AnimatedSurface>
  );
}

/* -------------------------------------------------------------------------- */
/*  Settings screen                                                           */
/* -------------------------------------------------------------------------- */

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { mode: 'light', label: 'نهاري', icon: 'sunny-outline' },
  { mode: 'dark', label: 'ليلي', icon: 'moon-outline' },
];

const NUMERAL_OPTIONS: ReadonlyArray<{
  style: NumeralStyle;
  label: string;
  sample: string;
}> = [
  { style: 'eastern', label: 'عربية', sample: '١ ٢ ٣' },
  { style: 'western', label: 'فرنسية / غربية', sample: '1 2 3' },
];

/**
 * Settings: appearance, Quran font size and a minimalist About / Developer
 * card with the app identity, GitHub link and a dedication for the parents.
 */
type UpdateCheckStatus = 'idle' | 'checking' | 'up-to-date' | 'available' | 'error';

export function SettingsScreen({ onBack }: SettingsScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, mode, setThemeMode, progress } = useTheme();
  const {
    fontSize,
    canIncreaseFont,
    canDecreaseFont,
    increaseFontSize,
    decreaseFontSize,
    numeralStyle,
    setNumeralStyle,
  } = useSettings();

  const appVersion = getCurrentAppVersion();
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus>('idle');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Mirror the shared update state: seed from an already-known release and
  // stay in sync if a background/manual check completes (or a dismissal
  // happens) after this screen has mounted.
  useEffect(() => {
    let active = true;
    const sync = (known: UpdateInfo | null) => {
      if (!active) return;
      if (!known) {
        setAvailableUpdate((previous) => (previous ? null : previous));
        setUpdateStatus((previous) => (previous === 'available' ? 'idle' : previous));
        return;
      }
      void isUpdateDismissed(known.version).then((dismissed) => {
        if (!active) return;
        if (dismissed) {
          setAvailableUpdate((previous) =>
            previous && compareVersions(previous.version, known.version) <= 0 ? null : previous,
          );
          return;
        }
        setAvailableUpdate(known);
        setUpdateStatus((previous) => (previous === 'checking' ? previous : 'available'));
      });
    };
    sync(getKnownAvailableUpdate());
    const unsubscribe = subscribeToUpdateChange(sync);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleCheckUpdates = useCallback(async () => {
    if (updateStatus === 'checking') return;
    setUpdateStatus('checking');
    try {
      const latest = await checkForUpdatesNow();
      if (!mountedRef.current) return;
      if (compareVersions(latest.version, getCurrentAppVersion()) > 0) {
        setAvailableUpdate(latest);
        setUpdateStatus('available');
        setUpdateModalVisible(true);
      } else {
        setAvailableUpdate(null);
        setUpdateStatus('up-to-date');
      }
    } catch {
      if (!mountedRef.current) return;
      setUpdateStatus('error');
    }
  }, [updateStatus]);

  const handleOpenAvailableUpdate = useCallback(() => {
    if (!availableUpdate) return;
    setUpdateModalVisible(true);
  }, [availableUpdate]);

  const showUpdateBadge = availableUpdate != null;

  const rootStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [lightColors.background, darkColors.background],
    ),
  }));

  const previewFontSize = Math.min(fontSize, 34);
  const compactLandscape = windowWidth > windowHeight;
  const scrollBottomPadding =
    insets.bottom +
    layout.miniPlayerOffset +
    (compactLandscape ? layout.miniPlayerCompactHeight : layout.miniPlayerHeight) +
    36;

  return (
    <Animated.View
      style={[
        styles.root,
        rootStyle,
        { paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      {/* ------------------------------- Header ----------------------------- */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <PressableScale
          onPress={onBack}
          scaleTo={0.86}
          haptic="light"
          style={[styles.headerButton, { backgroundColor: colors.surfaceAlt }]}
          accessibilityRole="button"
          accessibilityLabel="العودة إلى قائمة السور"
        >
          {/* RTL: "back" points to the right. */}
          <Ionicons name="arrow-forward" size={21} color={colors.text} />
        </PressableScale>

        <View style={styles.headerTitleWrap}>
          <ThemedText style={styles.headerTitle}>الإعدادات</ThemedText>
          <ThemedText color="textMuted" numberOfLines={1} style={styles.headerSubtitle}>
            المظهر والقراءة وعن التطبيق
          </ThemedText>
        </View>

        <View style={[styles.headerBadge, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="settings-outline" size={18} color={colors.accent} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: scrollBottomPadding },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentInner}>
        {/* ----------------------------- Appearance -------------------------- */}
        <SectionHeading icon="color-palette-outline" title="المظهر" />
        <AnimatedSurface delay={20} style={styles.sectionCard}>
          <View style={styles.themeRow}>
            {THEME_OPTIONS.map((option) => {
              const selected = mode === option.mode;
              return (
                <PressableScale
                  key={option.mode}
                  onPress={() => setThemeMode(option.mode)}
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
                  <View
                    style={[
                      styles.radio,
                      selected
                        ? { borderColor: colors.accent, backgroundColor: colors.accent }
                        : { borderColor: colors.borderStrong, backgroundColor: 'transparent' },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={12} color={colors.onAccent} />
                    ) : null}
                  </View>
                </PressableScale>
              );
            })}
          </View>
        </AnimatedSurface>

        {/* ----------------------------- Quran font -------------------------- */}
        <SectionHeading icon="text-outline" title="حجم خط المصحف" />
        <AnimatedSurface delay={70} style={styles.sectionCard}>
          <View style={[styles.fontPreview, { backgroundColor: colors.surfaceAlt }]}>
            <Text
              style={[
                styles.fontPreviewText,
                {
                  color: colors.text,
                  fontSize: previewFontSize,
                  lineHeight: previewFontSize * 1.95,
                },
              ]}
              numberOfLines={2}
            >
              ﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾
            </Text>
          </View>

          <View style={styles.fontControlsRow}>
            <View style={styles.fontControlsButtons}>
              <PressableScale
                onPress={decreaseFontSize}
                disabled={!canDecreaseFont}
                scaleTo={0.88}
                haptic="selection"
                style={[
                  styles.fontButton,
                  {
                    backgroundColor: colors.surfaceAlt,
                    opacity: canDecreaseFont ? 1 : 0.35,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="تصغير حجم خط المصحف"
                accessibilityState={{ disabled: !canDecreaseFont }}
              >
                <Text style={[styles.fontLetter, { color: colors.text }]}>أ</Text>
                <Ionicons name="remove" size={11} color={colors.textSecondary} />
              </PressableScale>

              <PressableScale
                onPress={increaseFontSize}
                disabled={!canIncreaseFont}
                scaleTo={0.88}
                haptic="selection"
                style={[
                  styles.fontButton,
                  {
                    backgroundColor: colors.surfaceAlt,
                    opacity: canIncreaseFont ? 1 : 0.35,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="تكبير حجم خط المصحف"
                accessibilityState={{ disabled: !canIncreaseFont }}
              >
                <Text style={[styles.fontLetterLarge, { color: colors.accent }]}>أ</Text>
                <Ionicons name="add" size={11} color={colors.accent} />
              </PressableScale>
            </View>

            <View style={styles.fontMeta}>
              <ThemedText color="textMuted" style={styles.fontMetaLabel}>
                الحجم الحالي
              </ThemedText>
              <View style={[styles.fontValuePill, { backgroundColor: colors.goldSoft }]}>
                <ThemedText color="gold" style={styles.fontValueText}>
                  {formatNumber(fontSize, numeralStyle)}
                </ThemedText>
              </View>
            </View>
          </View>
        </AnimatedSurface>

        {/* --------------------------- Numeral style ------------------------- */}
        <SectionHeading
          icon="language-outline"
          title="شكل الأرقام"
          hint="طريقة عرض الأرقام في المصحف والقوائم والمشغّل"
        />
        <AnimatedSurface delay={120} style={styles.sectionCard}>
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
                  <View style={styles.numeralTextWrap}>
                    <ThemedText
                      color={selected ? 'accent' : 'textSecondary'}
                      style={styles.numeralLabel}
                    >
                      {option.label}
                    </ThemedText>
                    <ThemedText
                      color={selected ? 'gold' : 'textMuted'}
                      style={styles.numeralSample}
                    >
                      {option.sample}
                    </ThemedText>
                  </View>
                  <View
                    style={[
                      styles.radio,
                      selected
                        ? { borderColor: colors.accent, backgroundColor: colors.accent }
                        : { borderColor: colors.borderStrong, backgroundColor: 'transparent' },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={12} color={colors.onAccent} />
                    ) : null}
                  </View>
                </PressableScale>
              );
            })}
          </View>
        </AnimatedSurface>

        {/* ----------------------------- Updates ----------------------------- */}
        <SectionHeading
          icon="cloud-download-outline"
          title="التحديثات"
          hint="التحقق من أحدث إصدار على GitHub"
          badge={showUpdateBadge}
        />
        <AnimatedSurface delay={145} style={styles.sectionCard}>
          <View style={styles.updateTopRow}>
            <View style={styles.updateCurrent}>
              <ThemedText color="textMuted" style={styles.updateCurrentLabel}>
                الإصدار الحالي
              </ThemedText>
              <View style={[styles.updateVersionPill, { backgroundColor: colors.goldSoft }]}>
                <ThemedText color="gold" style={styles.updateVersionValue}>
                  v{appVersion}
                </ThemedText>
              </View>
            </View>
            {showUpdateBadge ? (
              <View
                style={[
                  styles.updateKnownPill,
                  { backgroundColor: colors.goldSoft, borderColor: colors.gold },
                ]}
              >
                <View style={[styles.updateDot, { backgroundColor: colors.gold }]} />
                <ThemedText color="gold" style={styles.updateKnownText}>
                  تحديث متوفر
                </ThemedText>
              </View>
            ) : null}
          </View>

          <PressableScale
            onPress={() => {
              void handleCheckUpdates();
            }}
            disabled={updateStatus === 'checking'}
            scaleTo={0.97}
            haptic="light"
            style={[
              styles.updateButton,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.accent,
                opacity: updateStatus === 'checking' ? 0.8 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="التحقق من التحديثات"
            accessibilityState={{ disabled: updateStatus === 'checking' }}
          >
            {updateStatus === 'checking' ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Ionicons name="refresh-outline" size={17} color={colors.accent} />
            )}
            <ThemedText color="accent" style={styles.updateButtonText}>
              {updateStatus === 'checking'
                ? 'جاري التحقق من التحديثات...'
                : 'التحقق من التحديثات'}
            </ThemedText>
          </PressableScale>

          {updateStatus === 'up-to-date' ? (
            <View style={styles.updateStatusRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
              <ThemedText color="textSecondary" style={styles.updateStatusText}>
                أنت تستخدم أحدث إصدار
              </ThemedText>
            </View>
          ) : null}

          {availableUpdate && updateStatus !== 'checking' ? (
            <PressableScale
              onPress={handleOpenAvailableUpdate}
              scaleTo={0.98}
              haptic="selection"
              style={[
                styles.updateStatusRow,
                styles.updateAvailableRow,
                { backgroundColor: colors.goldSoft, borderColor: colors.gold },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`يتوفر إصدار جديد v${availableUpdate.version}`}
            >
              <View style={[styles.updateDot, { backgroundColor: colors.gold }]} />
              <ThemedText color="gold" style={styles.updateStatusText}>
                يتوفر إصدار جديد v{availableUpdate.version}
              </ThemedText>
              <Ionicons name="chevron-back" size={15} color={colors.gold} />
            </PressableScale>
          ) : null}

          {updateStatus === 'error' ? (
            <View style={styles.updateStatusRow}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.error} />
              <ThemedText color="error" style={styles.updateStatusText}>
                تعذّر التحقق من التحديثات. تأكد من اتصالك بالإنترنت وحاول مجدداً.
              </ThemedText>
            </View>
          ) : null}
        </AnimatedSurface>

        {/* ------------------------------- About ----------------------------- */}
        <SectionHeading
          icon="book-outline"
          title="عن التطبيق"
          hint="تطبيق هادئ لقراءة القرآن الكريم والاستماع إليه"
        />
        <AboutCard />
        </View>
      </ScrollView>

      <UpdateModal
        visible={updateModalVisible && availableUpdate != null}
        update={availableUpdate}
        currentVersion={appVersion}
        onClose={() => setUpdateModalVisible(false)}
      />
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Styles                                                                    */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },

  /* Header */
  header: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.md,
  },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTitleWrap: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  headerTitle: {
    fontFamily: fontFamily.extrabold,
    fontSize: 21,
    lineHeight: 32,
  },
  headerSubtitle: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
  },
  headerBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  /* Layout */
  content: {
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  contentInner: {
    width: '100%',
    maxWidth: 720,
    paddingHorizontal: layout.screenPadding,
  },
  sectionHeading: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xxs,
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sectionBadge: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  sectionText: {
    flex: 1,
    minWidth: 0,
  },
  sectionTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 15.5,
    lineHeight: 24,
  },
  sectionHint: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
    marginTop: -1,
  },

  /* Cards */
  card: {
    borderRadius: radius['2xl'],
    borderWidth: 1,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  sectionCard: {
    padding: spacing.md,
  },

  /* Appearance */
  themeRow: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    height: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  themeOptionText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 13.5,
    lineHeight: 22,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  /* Numeral style */
  numeralOption: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 60,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  numeralTextWrap: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 0,
  },
  numeralLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 13.5,
    lineHeight: 22,
  },
  numeralSample: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 18,
    marginTop: 1,
  },

  /* Updates */
  updateTopRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  updateCurrent: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  updateCurrentLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
    writingDirection: 'rtl',
  },
  updateVersionPill: {
    height: 28,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateVersionValue: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    lineHeight: 20,
    letterSpacing: 0.3,
    writingDirection: 'ltr',
  },
  updateKnownPill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexShrink: 0,
  },
  updateKnownText: {
    fontFamily: fontFamily.semibold,
    fontSize: 10.5,
    lineHeight: 16,
    writingDirection: 'rtl',
  },
  updateDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  updateButton: {
    minHeight: 46,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  updateButtonText: {
    flexShrink: 1,
    fontFamily: fontFamily.bold,
    fontSize: 13.5,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  updateStatusRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
    marginTop: spacing.sm,
    paddingHorizontal: 4,
  },
  updateAvailableRow: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    marginTop: spacing.sm,
    paddingVertical: 6,
  },
  updateStatusText: {
    flexShrink: 1,
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  /* Font size */
  fontPreview: {
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 104,
  },
  fontPreviewText: {
    fontFamily: fontFamily.quran,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  fontControlsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingHorizontal: spacing.xxs,
  },
  fontControlsButtons: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
  },
  fontButton: {
    width: 54,
    height: 42,
    borderRadius: radius.sm,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  fontLetter: {
    fontFamily: fontFamily.bold,
    fontSize: 17,
    lineHeight: 26,
  },
  fontLetterLarge: {
    fontFamily: fontFamily.bold,
    fontSize: 19,
    lineHeight: 26,
  },
  fontMeta: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  fontMetaLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 12.5,
    lineHeight: 20,
  },
  fontValuePill: {
    minWidth: 36,
    height: 28,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontValueText: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },

  /* About card */
  aboutCard: {
    padding: 0,
  },
  aboutGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 190,
  },
  identity: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing['2xl'],
    paddingBottom: spacing.lg,
  },
  logoFrame: {
    width: 92,
    height: 92,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    backgroundColor: '#063D38',
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  appTitle: {
    fontFamily: fontFamily.extrabold,
    fontSize: 23,
    lineHeight: 38,
    marginTop: spacing.md,
  },
  latinPill: {
    marginTop: 2,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  latinTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    lineHeight: 20,
    letterSpacing: 0.5,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  creditRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
    maxWidth: '100%',
  },
  creditTextWrap: {
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  creditLabel: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 19,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  creditName: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  githubButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
    height: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    marginTop: spacing.md,
    maxWidth: '100%',
  },
  githubText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12.5,
    lineHeight: 20,
    writingDirection: 'ltr',
    flexShrink: 1,
  },

  /* Dedication */
  dedication: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    overflow: 'hidden',
  },
  dedicationBar: {
    position: 'absolute',
    top: spacing.lg,
    bottom: spacing.lg,
    right: 0,
    width: 3,
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
  },
  dedicationOrnament: {
    alignSelf: 'center',
    marginBottom: spacing.xs,
  },
  dedicationTitle: {
    fontFamily: fontFamily.quran,
    fontSize: 22,
    lineHeight: 54,
    paddingTop: 4,
    paddingBottom: 4,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  dedicationDua: {
    fontFamily: fontFamily.medium,
    fontSize: 13.5,
    lineHeight: 28,
    marginTop: spacing.xs,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  aboutFooter: {
    alignItems: 'center',
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  versionText: {
    fontFamily: fontFamily.medium,
    fontSize: 11.5,
    lineHeight: 20,
    letterSpacing: 0.3,
    writingDirection: 'ltr',
  },
});
