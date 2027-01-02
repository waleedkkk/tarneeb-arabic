import { arabicRow } from "@/lib/rtl-style";
import { APP_THEMES, APP_THEME_IDS, buildAppThemePatch, canPlayerSwitchAppTheme, resolveAdminUnifiedTablePack, useAppTheme, useEffectiveThemePackId, type AppThemeDefinition } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { openAdminRoute } from "@/lib/admin-navigation";
import { useGame } from "@/lib/tarneeb/game-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { CardBack } from "@/components/tarneeb/card";
import { PwaOfflineCard } from "@/components/tarneeb/pwa-offline-card";
import { SettingsLivePreview } from "@/components/tarneeb/settings-live-preview";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard, useTactilePress } from "@/components/ui/section-card";
import { TabTransitionView } from "@/components/ui/tab-transition-view";
import { TabIcon, type TabIconName } from "@/components/ui/tab-icons";
import { getAiPersona, getCustomPersona } from "@/lib/tarneeb/personas";
import { DEFAULT_SETTINGS } from "@/lib/tarneeb/engine";
import { CLASSIC_MAJLIS_RULES, FULL_MAJLIS_RULES, getRulesetPresetId } from "@/lib/tarneeb/rulesets";
import { clearDiagnostics, formatDiagnosticReport, readDiagnostics, type DiagnosticEntry } from "@/lib/tarneeb/diagnostics";
import { FONT_THEMES, type AppFontTheme } from "@/lib/tarneeb/font-theme";
import { saveStoredSettings } from "@/lib/tarneeb/storage";
import { MUSIC_PLACEMENTS, MUSIC_TRACKS, MUSIC_VOLUME_PRESETS, normalizeMusicTrack } from "@/lib/tarneeb/music";
import { isWebAudioUnlocked, subscribeWebAudioUnlock } from "@/lib/tarneeb/sound-playback";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { applyAdminLockedSettings, mergeRemoteDefaultsIntoSettings } from "@/lib/tarneeb/remote-config-store";
import type { AiLevel, AiStyle, AnimationSpeed, CardFanCurve, CardSymbolSize, ChatDensity, ContractHapticsStrength, OpponentCardDensity, SoundProfile, TableTextSize, TurnTimerSeconds } from "@/lib/tarneeb/types";
import { CARD_BACK_KEYS, THEME_PACKS, applyThemePackOverride, effectiveCardBack, getThemePack, type CardBackKey, type ThemePack } from "@/lib/tarneeb/themes";
import { CARD_BACK_LABELS, cosmeticUnlockLevel, isCardBackUnlocked, isThemePackUnlocked } from "@/lib/tarneeb/progression/cosmetics";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { resolveEffectiveActivePartnerId } from "@/lib/tarneeb/member-perks";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { shouldShowPlayerMusicControls, type CardBackArtOverrides, type RewardUnlockOverrides } from "@/shared/game-admin-runtime";

/** لون مقبض المفتاح من التوكن (كمعرف مستقل: محلل ESLint يتعثر بصيغة العضو داخل الخاصية). */
const SWITCH_THUMB_COLOR = APP_COLORS.cream;

type SettingsTabId = "game" | "appearance" | "audio" | "advanced";

interface SettingsTabConfig {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: TabIconName;
}

const SETTINGS_TABS: SettingsTabConfig[] = [
  { id: "game", label: "اللعب", description: "قواعد المباراة والخصوم والمؤقت", icon: "people" },
  { id: "appearance", label: "المظهر", description: "الهوية البصرية والطاولة والأوراق", icon: "image" },
  { id: "audio", label: "الصوت", description: "الصوت والاهتزاز وسرعة الحركات", icon: "sound" },
  { id: "advanced", label: "النظام", description: "استعادة الإعدادات وتصفير البيانات", icon: "sliders" },
];

const CARD_FAN_CURVES: { value: CardFanCurve; label: string }[] = [
  { value: "gentle", label: "خفيف" },
  { value: "balanced", label: "متوازن" },
  { value: "deep", label: "عميق" },
];
const TABLE_TEXT_SIZES: { value: TableTextSize; label: string }[] = [
  { value: "normal", label: "عادي" },
  { value: "large", label: "كبير" },
];
const OPPONENT_CARD_DENSITIES: { value: OpponentCardDensity; label: string }[] = [
  { value: "compact", label: "متقارب" },
  { value: "balanced", label: "متوازن" },
  { value: "spacious", label: "متباعد" },
];
const CARD_SYMBOL_SIZES: { value: CardSymbolSize; label: string }[] = [
  { value: "small", label: "صغير" },
  { value: "medium", label: "متوسط" },
  { value: "large", label: "كبير" },
];
const TURN_TIMER_OPTIONS: { value: TurnTimerSeconds; label: string }[] = [
  { value: 0, label: "معطّل" },
  { value: 30, label: "30 ث" },
  { value: 45, label: "45 ث" },
  { value: 60, label: "60 ث" },
];
const CONTRACT_HAPTICS_STRENGTHS: { value: ContractHapticsStrength; label: string }[] = [
  { value: "هادئة", label: "هادئة" },
  { value: "متوازنة", label: "متوازنة" },
  { value: "بارزة", label: "بارزة" },
];
const AI_LEVELS: { value: AiLevel; label: string }[] = [
  { value: "مبتدئ", label: "مبتدئ" },
  { value: "متوازن", label: "متوازن" },
  { value: "خبير", label: "خبير" },
];
const AI_STYLES: { value: AiStyle; label: string }[] = [
  { value: "حذر", label: "حذر" },
  { value: "متوازن", label: "متوازن" },
  { value: "مبادر", label: "مبادر" },
];
const SOUND_PROFILES: { value: SoundProfile; label: string }[] = [
  { value: "هادئة", label: "هادئة" },
  { value: "متوازنة", label: "متوازنة" },
  { value: "بارزة", label: "بارزة" },
];
const ANIMATION_SPEEDS: { value: AnimationSpeed; label: string }[] = [
  { value: "هادئة", label: "هادئة" },
  { value: "متوازنة", label: "متوازنة" },
  { value: "سريعة", label: "سريعة" },
];
const CHAT_DENSITIES: { value: ChatDensity; label: string }[] = [
  { value: "هادئ", label: "هادئ" },
  { value: "متوازن", label: "متوازن" },
  { value: "حيوي", label: "حيوي" },
];

export default function SettingsScreen() {
  const appTheme = useAppTheme();
  const effectiveThemePack = useEffectiveThemePackId();
  const { settings, updateSettings, state } = useGame();
  const progressionLevel = useProgression().level.level;
  const { grantedRewardIds, isSuperAdmin, userRole, refresh: refreshPlayerLive } = usePlayerAccountLive();
  const remoteConfig = useRemoteGameConfig();
  const insets = useSafeAreaInsets();
  const activePartner = getCustomPersona(resolveEffectiveActivePartnerId(settings.activePartnerId, userRole));
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refreshPlayerLive();
    }, [refreshPlayerLive]),
  );

  const resetSettings = () => {
    const baseDefaults = mergeRemoteDefaultsIntoSettings(
      DEFAULT_SETTINGS,
      remoteConfig.config.defaults,
      false,
    );
    const restoredBase = {
      ...baseDefaults,
      activePartnerId: settings.activePartnerId,
      showTranscriptButton: false,
    };
    const restored = isSuperAdmin
      ? restoredBase
      : applyAdminLockedSettings(restoredBase, remoteConfig.config.defaults, false);
    const fontChanged = settings.fontTheme !== restored.fontTheme;
    updateSettings(restored);
    setResetNotice("تمت استعادة الإعدادات الافتراضية بنجاح.");
    if (fontChanged) {
      void saveStoredSettings(restored).then(() => restartForFontChange());
    }
  };

  const adminUnifiedTablePack = resolveAdminUnifiedTablePack(remoteConfig.config.defaults);

  const syncFromAdminDefaults = () => {
    const d = remoteConfig.config.defaults;
    const synced = {
      ...applyAdminLockedSettings(settings, d, false),
      appTheme: d.appTheme,
      appThemeCustomized: false,
      themePack: d.themePack,
      themePackCustomized: false,
      cardBackOverride: d.cardBackOverride === "auto" ? null : d.cardBackOverride,
      cardFaceColor: d.cardFaceColor,
      cardFaceStyle: d.cardFaceStyle,
    };
    const fontChanged = settings.fontTheme !== synced.fontTheme;
    updateSettings(synced);
    setAdminNotice("تمت مطابقة إعدادات المعاينة مع قيم لوحة الإدارة.");
    if (fontChanged) {
      void saveStoredSettings(synced).then(() => restartForFontChange());
    }
  };

  const [activeTab, setActiveTab] = useState<SettingsTabId>("game");
  const visibleTabs = useMemo(
    () => (isSuperAdmin ? SETTINGS_TABS : SETTINGS_TABS.filter((tab) => tab.id !== "advanced")),
    [isSuperAdmin],
  );
  const [webAudioUnlocked, setWebAudioUnlocked] = useState<boolean>(() => isWebAudioUnlocked());

  useEffect(() => {
    if (!isSuperAdmin && activeTab === "advanced") {
      setActiveTab("game");
    }
  }, [activeTab, isSuperAdmin]);

  useEffect(() => {
    if (Platform.OS !== "web" || webAudioUnlocked) return;
    return subscribeWebAudioUnlock(() => setWebAudioUnlocked(true));
  }, [webAudioUnlocked]);

  const isTactile = appTheme.style.styleFamily === "tactile";

  return (
    <TabTransitionView>
    <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
      <RoyalScreenBackdrop />
      <View
        style={[
          styles.header,
          {
            backgroundColor: appTheme.surfaces.headerSurface,
            borderBottomColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
          },
        ]}
      >
        <View
          style={[
            styles.settingsAccent,
            { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
          ]}
        />
        <RoyalScreenHeader
          eyebrow="ديوان الإعدادات"
          title="الإعدادات"
          compact
          trailing={
            isSuperAdmin ? (
              <View
                style={[
                  styles.adminStatusPill,
                  { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                ]}
              >
                <View style={[styles.adminStatusDot, { backgroundColor: appTheme.colors.gold }]} />
                <Text style={[styles.adminStatusText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
                  وضع المشرف · معاينة محلية
                </Text>
              </View>
            ) : null
          }
        />
        <View style={styles.modeGrid} accessibilityRole="tablist">
          {visibleTabs.map((tab) => (
            <SettingsModeTab
              key={tab.id}
              tab={tab}
              isActive={activeTab === tab.id}
              onPress={() => setActiveTab(tab.id)}
            />
          ))}
        </View>
      </View>

      {activeTab === "appearance" && (
        <View
          style={[
            styles.pinnedPreviewWrap,
            {
              backgroundColor: appTheme.surfaces.headerSurface,
              borderBottomColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
            },
          ]}
        >
          <SettingsLivePreview
            themePack={effectiveThemePack}
            cardBackOverride={settings.cardBackOverride}
            cardFaceColor={settings.cardFaceColor}
            cardFaceStyle={settings.cardFaceStyle}
            fourColorDeck={settings.fourColorDeck}
            cardPipSize={settings.cardPipSize}
            cardEmblemSize={settings.cardEmblemSize}
            cardFanCurve={settings.cardFanCurve}
            tableTextSize={settings.tableTextSize}
          />
        </View>
      )}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { flexGrow: 1, paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        {/* تبويب 1: اللعب */}
        {activeTab === "game" && (
          <>
            <Section index={0} title="هدف المباراة">
              <View style={styles.choiceRow}>
                {([31, 41, 61] as const).map((score) => (
                  <Choice
                    key={score}
                    label={`${score} نقطة`}
                    active={settings.targetScore === score}
                    onPress={() => updateSettings({ targetScore: score })}
                  />
                ))}
              </View>
              {state.phase !== "home" && (
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  التغيير يُطبّق على المباراة التالية؛ هدف المباراة الحالية يبقى {state.targetScore}.
                </Text>
              )}
            </Section>

            <Section title="قواعد المجلس">
              <View style={styles.choiceRow}>
                <Choice
                  label="كلاسيك (افتراضي)"
                  active={getRulesetPresetId(settings.majlisRules) === "classic"}
                  onPress={() => updateSettings({ majlisRules: { ...CLASSIC_MAJLIS_RULES } })}
                />
                <Choice
                  label="قواعد المجلس"
                  active={getRulesetPresetId(settings.majlisRules) === "majlis"}
                  onPress={() => updateSettings({ majlisRules: { ...FULL_MAJLIS_RULES } })}
                />
              </View>
              <ToggleRow
                label="مكافأة الكبوت (13/13)"
                description="عند حسم جميع اللطوش (13/13) يحصل الفريق على مكافأة كبوت (+16 طبيعي أو +26 معلن)."
                value={settings.majlisRules.kabootBonus}
                onChange={(kabootBonus) => updateSettings({ majlisRules: { ...settings.majlisRules, kabootBonus } })}
              />
              <ToggleRow
                label="إعادة التوزيع عند التمرير"
                description="إذا مرّر الجميع دون طلب تُعاد الأوراق مع تدوير المقعد البادئ (حتى 3 مرات متتالية)."
                value={settings.majlisRules.misdealOnAllPass}
                onChange={(misdealOnAllPass) => updateSettings({ majlisRules: { ...settings.majlisRules, misdealOnAllPass } })}
              />
              <ToggleRow
                label="اللعب بلا طرنيب (صن ☀)"
                description="يتيح لصاحب الطلب اختيار اللعب بصن دون حكم طرنيب خلال الجولة."
                value={settings.majlisRules.allowSun}
                onChange={(allowSun) => updateSettings({ majlisRules: { ...settings.majlisRules, allowSun } })}
              />
              {state.phase !== "home" && (
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  التغيير يُطبّق على المباراة التالية؛ القواعد الحالية مستمرة حتى نهايتها.
                </Text>
              )}
            </Section>

            <Section index={1} title="مستوى الخصوم">
              <View style={styles.choiceRow}>
                {AI_LEVELS.map((level) => (
                  <Choice
                    key={level.value}
                    label={level.label}
                    active={settings.aiLevel === level.value}
                    onPress={() => updateSettings({ aiLevel: level.value })}
                  />
                ))}
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                المبتدئ يتبع القواعد الأساسية، والمتوازن يدير المخاطرة، والخبير يقرأ الأوراق المكشوفة ويحافظ على أوراقه الرابحة.
              </Text>
            </Section>

            <Section index={2} title="انسيابية اللعب">
              <ToggleRow
                label="رمي الورقة الوحيدة بلمسة"
                description="عندما تكون لديك ورقة قانونية واحدة فقط، تُلعب مباشرة بلمسة واحدة بدل لمستين."
                value={settings.quickForcedPlay}
                onChange={(quickForcedPlay) => updateSettings({ quickForcedPlay })}
              />
            </Section>

            {isSuperAdmin && (
              <Section title="أسلوب الخصوم" adminOnly>
                <View style={styles.choiceRow}>
                  {AI_STYLES.map((style) => (
                    <Choice
                      key={style.value}
                      label={style.label}
                      active={settings.aiStyle === style.value}
                      onPress={() => updateSettings({ aiStyle: style.value })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  الحذر يقلّل المزايدات والمخاطرة، والمتوازن مناسب للتعلّم، والمبادر يضغط لحصد اللطوش عندما تكون يده قوية.
                </Text>
              </Section>
            )}

            <Section index={3} title="مؤقّت الدور">
              <View style={styles.timerChoiceRow}>
                {TURN_TIMER_OPTIONS.map((option) => (
                  <Choice
                    key={option.value}
                    label={option.label}
                    active={settings.turnTimerSeconds === option.value}
                    onPress={() => updateSettings({ turnTimerSeconds: option.value })}
                  />
                ))}
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                يظهر في دورك فقط خلال اللعب الفردي وينبّه صوتيًا قبل آخر خمس ثوانٍ. لا يمنعك انتهاء الوقت من إكمال الحركة.
              </Text>
            </Section>

            {activePartner && (
              <Section index={4} title="شريكك النشط">
                <Text style={[styles.partnerSummaryTitle, { color: appTheme.colors.cream }]}>{activePartner.name}</Text>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>{getAiPersona(activePartner.id).description}</Text>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>يجلس شريكك مقابلك على الطاولة ويمكنك تعديله من تبويب «حسابي».</Text>
              </Section>
            )}

            {Platform.OS === "web" && <PwaOfflineCard index={5} />}

            {!isSuperAdmin && (
              <>
                <Section index={6} title="استعادة الإعدادات">
                  <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>يعيد خيارات اللعب والمظهر والصوت إلى قيمها الافتراضية، ولا يحذف بياناتك المحلية أو شريكك المخصص.</Text>
                  <DiagnosticAction label="استعادة الإعدادات الافتراضية" onPress={resetSettings} />
                  {resetNotice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{resetNotice}</Text>}
                </Section>

                <DataResetSection />
              </>
            )}
          </>
        )}

        {/* تبويب 2: المظهر (الخيارات المؤثرة على المعاينة الحية أولاً) */}
        {activeTab === "appearance" && (() => {
          const appThemePolicy = remoteConfig.config.ui.appThemePolicy;
          const canSwitchAppTheme = canPlayerSwitchAppTheme(appThemePolicy);
          const visibleThemeIds = APP_THEME_IDS.filter((id) => appThemePolicy.enabledThemes.includes(id));
          return (
          <>
            {canSwitchAppTheme ? (
              <Section title="هوية التطبيق">
                <View style={styles.appThemeGrid}>
                  {visibleThemeIds.map((themeId) => (
                    <AppThemeCard
                      key={themeId}
                      theme={APP_THEMES[themeId]}
                      active={appTheme.id === themeId}
                      onPress={() => updateSettings({ ...buildAppThemePatch(themeId, effectiveThemePack, adminUnifiedTablePack), appThemeCustomized: true })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  تغيير فوري لألوان التطبيق والخلفية والشعار والشريط السفلي. يزامن الطاولة الافتراضية تلقائيًا دون المساس بأي طاولة خاصة اخترتها.
                </Text>
              </Section>
            ) : isSuperAdmin ? (
              <Section title="هوية التطبيق">
                <AdminBadge />
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  تم تقييد تبديل الهوية حاليًا من لوحة الإدارة — الهوية الفعّالة: {APP_THEMES[appTheme.id].label}. يمكنك تعديل السياسة من تبويب «الواجهات والهوية».
                </Text>
              </Section>
            ) : null}

            <Section title="الثيم">
              <View style={styles.themePackGrid}>
                {Object.values(THEME_PACKS).map((pack) => {
                  const rewardOverrides = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
                  const themePackOverrides = remoteConfig.config.progression.cosmeticCustomization.themePackOverrides;
                  const effectivePack = applyThemePackOverride(pack, themePackOverrides);
                  const unlockLevel = cosmeticUnlockLevel("themePack", pack.id, rewardOverrides);
                  const unlocked = isThemePackUnlocked(pack.id, progressionLevel, rewardOverrides, grantedRewardIds);
                  return (
                    <ThemePackCard
                      key={pack.id}
                      pack={effectivePack}
                      active={effectiveThemePack === pack.id}
                      lockedLevel={!unlocked ? unlockLevel : null}
                      onPress={() => updateSettings({ themePack: pack.id, themePackCustomized: true })}
                    />
                  );
                })}
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                كل ثيم يوحّد سطح الطاولة ووجه الأوراق وظهرها. يُطبّق التغيير فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <CardBackPicker
              selected={settings.cardBackOverride}
              themeBack={effectiveCardBack(
                getThemePack(
                  effectiveThemePack,
                  remoteConfig.config.progression.cosmeticCustomization.themePackOverrides,
                ),
                null,
              )}
              level={progressionLevel}
              rewardOverrides={remoteConfig.config.progression.unlockMatrix.rewardOverrides}
              grantedRewardIds={grantedRewardIds}
              cardBackArtOverrides={remoteConfig.config.progression.cosmeticCustomization.cardBackArtOverrides}
              onSelect={(cardBackOverride) => updateSettings({ cardBackOverride })}
            />

            <Section title="لون وجه الورق">
              <View style={styles.choiceRow}>
                <Choice
                  label="عاجي"
                  swatchColor={getThemePack(effectiveThemePack).cardFace.bg}
                  active={settings.cardFaceColor !== "white"}
                  onPress={() => updateSettings({ cardFaceColor: "ivory" })}
                />
                <Choice
                  label="أبيض"
                  swatchColor="#FFFFFF"
                  active={settings.cardFaceColor === "white"}
                  onPress={() => updateSettings({ cardFaceColor: "white" })}
                />
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                العاجي يمنح الأوراق دفئًا كلاسيكيًا مريحًا للعين، والأبيض الناصع يعطي تباينًا حديثًا حادًا.
              </Text>
              <ToggleRow
                label="أوراق بأربعة ألوان"
                description="يلوّن السباتي بالأخضر والديناري بالأزرق (♠ ♥ ♣ ♦) لتمييز سريع ومريح لضعاف تمييز الألوان."
                value={settings.fourColorDeck}
                onChange={(fourColorDeck) => updateSettings({ fourColorDeck })}
              />
            </Section>

            <Section title="نمط وجه الورق">
              <View style={styles.choiceRow}>
                <Choice
                  label="تلقائي"
                  active={settings.cardFaceStyle === "auto"}
                  onPress={() => updateSettings({ cardFaceStyle: "auto" })}
                />
                <Choice
                  label="مجلس"
                  active={settings.cardFaceStyle === "majlis"}
                  onPress={() => updateSettings({ cardFaceStyle: "majlis" })}
                />
                <Choice
                  label="كلاسيكي مرسوم"
                  active={settings.cardFaceStyle === "illustrated"}
                  onPress={() => updateSettings({ cardFaceStyle: "illustrated" })}
                />
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                «كلاسيكي مرسوم» يتيح وجه بطاقات إشراقة (نقاط 2–10 ورسوم الملك والملكة والولد) على جميع الثيمات، بينما «تلقائي» يتبع هوية التطبيق.
              </Text>
            </Section>

            {isSuperAdmin && (
              <>
                <Section title="مظهر الأوراق" adminOnly>
                  <View style={styles.choiceRow}>
                    {CARD_FAN_CURVES.map((curve) => (
                      <Choice
                        key={curve.value}
                        label={curve.label}
                        active={settings.cardFanCurve === curve.value}
                        onPress={() => updateSettings({ cardFanCurve: curve.value })}
                      />
                    ))}
                  </View>
                  <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                    اختر ارتفاع القوس وميل الأوراق في يدك.
                  </Text>
                </Section>

                <Section title="الرمز الصغير" adminOnly>
                  <View style={styles.choiceRow}>
                    {CARD_SYMBOL_SIZES.map((size) => (
                      <Choice
                        key={size.value}
                        label={size.label}
                        active={settings.cardPipSize === size.value}
                        onPress={() => updateSettings({ cardPipSize: size.value })}
                      />
                    ))}
                  </View>
                  <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                    حجم رمز الفهرس تحت الرقم في زاوية البطاقة.
                  </Text>
                </Section>

                <Section title="الرمز الكبير" adminOnly>
                  <View style={styles.choiceRow}>
                    {CARD_SYMBOL_SIZES.map((size) => (
                      <Choice
                        key={size.value}
                        label={size.label}
                        active={settings.cardEmblemSize === size.value}
                        onPress={() => updateSettings({ cardEmblemSize: size.value })}
                      />
                    ))}
                  </View>
                  <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                    حجم الشعار الأوسط للبطاقة على اليد والطاولة.
                  </Text>
                </Section>
              </>
            )}

            <Section title="قراءة الطاولة">
              <View style={styles.choiceRow}>
                {TABLE_TEXT_SIZES.map((size) => (
                  <Choice
                    key={size.value}
                    label={size.label}
                    active={settings.tableTextSize === size.value}
                    onPress={() => updateSettings({ tableTextSize: size.value })}
                  />
                ))}
              </View>
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                يكبّر أسماء اللاعبين والنتائج وبيانات الطرنيب داخل الطاولة لتسهيل القراءة.
              </Text>
            </Section>

            {isSuperAdmin && (
              <Section title="تكديس أوراق الخصوم" adminOnly>
                <View style={styles.choiceRow}>
                  {OPPONENT_CARD_DENSITIES.map((density) => (
                    <Choice
                      key={density.value}
                      label={density.label}
                      active={settings.opponentCardDensity === density.value}
                      onPress={() => updateSettings({ opponentCardDensity: density.value })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  يتحكم في تباعد أوراق الخصوم على الطاولة. اختر المتقارب للشاشات الصغيرة أو المتباعد لتمييز الأوراق أكثر.
                </Text>
              </Section>
            )}

            {isSuperAdmin && <FontThemeSection adminOnly />}
          </>
          );
        })()}

        {/* تبويب 3: الصوت والحركة */}
        {activeTab === "audio" && (
          <>
            {shouldShowPlayerMusicControls(remoteConfig.config.audio, isSuperAdmin) && (
            <Section title="موسيقى الخلفية">
              {isSuperAdmin && remoteConfig.config.audio.hideMusicControlsForPlayers ? (
                <Text
                  style={[
                    styles.webInfoBanner,
                    {
                      color: appTheme.colors.goldPale,
                      backgroundColor: appTheme.surfaces.accentSoft,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  قسم موسيقى الخلفية مخفي حاليًا عن الأعضاء من لوحة التحكم (يظهر لك بصفتك المشرف العام فقط).
                </Text>
              ) : null}
              {Platform.OS === "web" && !webAudioUnlocked && (
                <Text
                  style={[
                    styles.webInfoBanner,
                    {
                      color: appTheme.colors.goldPale,
                      backgroundColor: appTheme.surfaces.accentSoft,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  تبدأ موسيقى المقاهي العربية تلقائيًا فور أول لمسة داخل الصفحة التزامًا بقيود المتصفح، وتتوقف مؤقتًا عند تبديل التبويب.
                </Text>
              )}
              {remoteConfig.config.audio.musicGlobalMute ? (
                <Text
                  style={[
                    styles.webInfoBanner,
                    {
                      color: appTheme.colors.goldPale,
                      backgroundColor: appTheme.surfaces.accentSoft,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  أُوقفت موسيقى الخلفية مؤقتًا من قِبل الإدارة — تبقى اختياراتك محفوظة وتعود فور رفع الكتم.
                </Text>
              ) : null}
              <ToggleRow
                label="موسيقى الخلفية"
                description="تخت شرقي أصيل مستوحى من أجواء المقاهي العربية؛ مفعّلة تلقائيًا ومستقلة عن المؤثرات."
                value={settings.musicEnabled}
                onChange={(musicEnabled) => updateSettings({ musicEnabled })}
              />
              <View style={!settings.musicEnabled && styles.subControlDisabled}>
                <View style={styles.musicVolumeHeader}>
                  <Text style={[styles.subGroupLabelFlush, { color: appTheme.colors.goldPale }]}>مستوى صوت الموسيقى</Text>
                  <View style={styles.musicVolumeControls}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="خفض صوت الموسيقى"
                      hitSlop={TOUCH_SLOP}
                      activeOpacity={0.8}
                      disabled={!settings.musicEnabled}
                      onPress={() => updateSettings({ musicVolume: Math.max(0, settings.musicVolume - 5) })}
                      style={[
                        styles.musicStepButton,
                        { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.surfaces.accentBorder },
                      ]}
                    >
                      <Text style={[styles.musicStepButtonText, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }]}>−</Text>
                    </TouchableOpacity>
                    <View
                      style={[
                        styles.musicVolumePill,
                        { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                      ]}
                    >
                      <Text style={[styles.musicVolumePillText, { color: appTheme.colors.cream }]}>{settings.musicVolume}%</Text>
                    </View>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="رفع صوت الموسيقى"
                      hitSlop={TOUCH_SLOP}
                      activeOpacity={0.8}
                      disabled={!settings.musicEnabled}
                      onPress={() => updateSettings({ musicVolume: Math.min(100, settings.musicVolume + 5) })}
                      style={[
                        styles.musicStepButton,
                        { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.surfaces.accentBorder },
                      ]}
                    >
                      <Text style={[styles.musicStepButtonText, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={[styles.musicProgressTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}>
                  <View style={[styles.musicProgressFill, { backgroundColor: appTheme.colors.gold, width: `${settings.musicVolume}%` }]} />
                </View>
                <View style={styles.choiceRow}>
                  {MUSIC_VOLUME_PRESETS.map((preset) => (
                    <Choice
                      key={preset.value}
                      label={preset.label}
                      active={settings.musicVolume === preset.value}
                      onPress={() => updateSettings({ musicVolume: preset.value })}
                    />
                  ))}
                </View>

                <Text style={[styles.subGroupLabel, { color: appTheme.colors.goldPale }]}>المقطوعة الموسيقية</Text>
                <View style={styles.musicTrackList}>
                  {(remoteConfig.musicCatalog.length > 0
                    ? remoteConfig.musicCatalog.filter((entry) => entry.enabled)
                    : MUSIC_TRACKS
                  ).map((track) => {
                    const trackId = normalizeMusicTrack(track.id);
                    const unlockLevel = "unlockLevel" in track ? track.unlockLevel : 1;
                    const locked = unlockLevel > progressionLevel;
                    const selected = settings.musicTrack === trackId;
                    return (
                      <TouchableOpacity
                        key={track.id}
                        accessibilityRole="button"
                        accessibilityLabel={
                          locked
                            ? `مقطوعة ${track.title} مقفلة حتى المستوى ${unlockLevel}`
                            : `اختيار مقطوعة ${track.title}`
                        }
                        accessibilityState={{ selected, disabled: locked }}
                        disabled={locked}
                        activeOpacity={0.84}
                        onPress={() => updateSettings({ musicTrack: trackId })}
                        style={[
                          styles.musicTrackCard,
                          {
                            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                            borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                          },
                          selected && [
                            styles.musicTrackCardActive,
                            { borderColor: appTheme.colors.gold, backgroundColor: appTheme.surfaces.accentSoft },
                          ],
                          locked && styles.subControlDisabled,
                        ]}
                      >
                        <View style={styles.musicTrackMeta}>
                          <Text
                            style={[
                              styles.musicTrackTitle,
                              { color: appTheme.colors.cream },
                              selected && [
                                styles.musicTrackTitleActive,
                                { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale },
                              ],
                            ]}
                          >
                            {track.title}
                          </Text>
                          <Text style={[styles.musicTrackSubtitle, { color: appTheme.colors.mint }]}>
                            {track.maqam}{track.subtitle ? ` · ${track.subtitle}` : ""}
                          </Text>
                        </View>
                        {locked ? (
                          <View style={[styles.musicPlayingPill, { backgroundColor: appTheme.colors.gold }]}>
                            <Text style={[styles.musicPlayingPillText, { color: appTheme.colors.night }]}>
                              مستوى {unlockLevel}
                            </Text>
                          </View>
                        ) : selected ? (
                          <View style={[styles.musicPlayingPill, { backgroundColor: appTheme.colors.gold }]}>
                            <Text style={[styles.musicPlayingPillText, { color: appTheme.colors.night }]}>
                              {settings.musicEnabled && !remoteConfig.config.audio.musicGlobalMute ? "قيد التشغيل" : "مختارة"}
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {isSuperAdmin && (
                  <>
                    <AdminInlineHeader label="موضع تشغيل الموسيقى" />
                    <View style={styles.choiceRow}>
                      {MUSIC_PLACEMENTS.map((entry) => (
                        <Choice
                          key={entry.value}
                          label={entry.label}
                          active={settings.musicPlacement === entry.value}
                          onPress={() => updateSettings({ musicPlacement: entry.value })}
                        />
                      ))}
                    </View>

                    <ToggleRow
                      label="خفض ذكي أثناء اللعب والمؤثرات"
                      description="يخفض الموسيقى تلقائيًا أثناء المزايدة واللعب والانتصارات لتبقى المؤثرات والدردشة واضحة."
                      value={settings.musicAutoDuck}
                      onChange={(musicAutoDuck) => updateSettings({ musicAutoDuck })}
                    />
                  </>
                )}
              </View>
            </Section>
            )}

            <Section title="صوت اللعبة">
              <ToggleRow
                label="المؤثرات الصوتية"
                description="أصوات توزيع الأوراق ولعبها وحسم اللطشة."
                value={settings.soundEnabled}
                onChange={(soundEnabled) => updateSettings({ soundEnabled })}
              />
              <View style={!settings.soundEnabled && styles.subControlDisabled}>
                <Text style={[styles.subGroupLabel, { color: appTheme.colors.goldPale }]}>شدة الصوت</Text>
                <View style={styles.choiceRow}>
                  {SOUND_PROFILES.map((profile) => (
                    <Choice
                      key={profile.value}
                      label={profile.label}
                      active={settings.soundProfile === profile.value}
                      onPress={() => updateSettings({ soundProfile: profile.value })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  يتحكم في مستوى المؤثرات مع بقاء مفتاح التشغيل بالأعلى للتحكم العام.
                </Text>
              </View>
            </Section>

            {Platform.OS !== "web" && (
              <Section title="الاهتزاز واللمس">
                <ToggleRow
                  label="الاهتزاز للمسات المهمة"
                  description="عند بدء الجولة ولعب الورق والنتائج."
                  value={settings.hapticsEnabled}
                  onChange={(hapticsEnabled) => updateSettings({ hapticsEnabled })}
                />
                {isSuperAdmin && (
                  <>
                    <AdminInlineHeader label="خيارات المشرف للاهتزاز" />
                    <ToggleRow
                      label="اهتزاز بطاقة حسم العقد"
                      description="اهتزاز مستقل عند تأمين العقد أو كسره."
                      value={settings.contractHapticsEnabled}
                      onChange={(contractHapticsEnabled) => updateSettings({ contractHapticsEnabled })}
                    />
                    <View style={!settings.contractHapticsEnabled && styles.subControlDisabled}>
                      <Text style={[styles.subGroupLabel, { color: appTheme.colors.goldPale }]}>قوة اهتزاز بطاقة الحسم</Text>
                      <View style={styles.choiceRow}>
                        {CONTRACT_HAPTICS_STRENGTHS.map((strength) => (
                          <Choice
                            key={strength.value}
                            label={strength.label}
                            active={settings.contractHapticsStrength === strength.value}
                            onPress={() => updateSettings({ contractHapticsStrength: strength.value })}
                          />
                        ))}
                      </View>
                    </View>
                  </>
                )}
              </Section>
            )}

            <Section title="سرعة الحركات">
              <ToggleRow
                label="تقليل المؤثرات الحركية"
                description="يخفّف حركات الورق والشاشة الرئيسية. يبقى مطفأً افتراضيًا حتى لو أوقفت حركات النظام في أندرويد."
                value={settings.reduceMotion}
                onChange={(reduceMotion) => updateSettings({ reduceMotion })}
              />
              <View style={settings.reduceMotion && styles.subControlDisabled}>
                <View style={styles.choiceRow}>
                  {ANIMATION_SPEEDS.map((speed) => (
                    <Choice
                      key={speed.value}
                      label={speed.label}
                      active={settings.animationSpeed === speed.value}
                      onPress={() => updateSettings({ animationSpeed: speed.value })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  تطبّق على توزيع الأوراق والسحب والرمي وجمع اللطشة.
                </Text>
              </View>
            </Section>

            <Section title="الدردشة والحوار">
              <ToggleRow
                label="كتم المحادثات"
                description="يُخفي فقاعات الحوار وردود الشخصيات وصوت التنبيه الخفيف أثناء اللعب."
                value={settings.chatMuted}
                onChange={(chatMuted) => updateSettings({ chatMuted })}
              />
              <ToggleRow
                label="المساعدة في تحسين فهم الدردشة"
                description="ترسل الرسائل التي لم تفهمها الشخصيات فقط، دون اسمك أو حسابك، وبعد إخفاء الأرقام والروابط."
                value={settings.chatInsightsEnabled !== false}
                onChange={(chatInsightsEnabled) => updateSettings({ chatInsightsEnabled })}
              />
              <View style={settings.chatMuted && styles.subControlDisabled}>
                <Text style={[styles.subGroupLabel, { color: appTheme.colors.goldPale }]}>كثافة حوار الشخصيات</Text>
                <View style={styles.choiceRow}>
                  {CHAT_DENSITIES.map((density) => (
                    <Choice
                      key={density.value}
                      label={density.label}
                      active={settings.chatDensity === density.value}
                      onPress={() => updateSettings({ chatDensity: density.value })}
                    />
                  ))}
                </View>
                <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                  «هادئ» للحظات الحاسمة فقط، «متوازن» لإيقاع طبيعي مريح، و«حيوي» لتعليقات وردود أكثر داخل المجلس.
                </Text>
                {isSuperAdmin && (
                  <>
                    <AdminInlineHeader label="خيارات المشرف للدردشة" />
                    <ToggleRow
                      label="تموضع عشوائي لفقاعات الدردشة"
                      description="عند التفعيل يتغيّر مكان ظهور فقاعات الدردشة ديناميكيًا حول كل لاعب؛ وعند الإيقاف تثبت في أنظف موضع طافٍ بلا تداخل."
                      value={settings.dynamicBubblePlacement}
                      onChange={(dynamicBubblePlacement) => updateSettings({ dynamicBubblePlacement })}
                    />
                  </>
                )}
              </View>
            </Section>
          </>
        )}

        {/* تبويب 4: النظام */}
        {activeTab === "advanced" && (
          <>
            {isSuperAdmin && (
              <>
                <Section title="أدوات المشرف والمعاينة" adminOnly>
                  <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
                    أي تعديل تجريه على الخيارات المميزة بشارة «مشرف» يُطبَّق كمعاينة محلية على جهازك فقط. لتعميم التغييرات على جميع اللاعبين استخدم لوحة الإدارة.
                  </Text>
                  <View style={diagnosticStyles.actions}>
                    <DiagnosticAction label="العودة لقيم الإدارة" inRow onPress={syncFromAdminDefaults} />
                    <DiagnosticAction label="فتح لوحة الإدارة /admin" inRow onPress={() => openAdminRoute(router)} />
                  </View>
                  {adminNotice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{adminNotice}</Text>}
                </Section>

                <Section title="للاعبين المتقدمين" adminOnly>
                  <ToggleRow
                    label="مؤشر قوة الأنواع"
                    description="يعرض الاقتراح والدرجات وأيقونة شرح طريقة الاحتساب في المزايدة."
                    value={settings.showStrengthIndicator}
                    onChange={(showStrengthIndicator) => updateSettings({ showStrengthIndicator })}
                  />
                  <ToggleRow
                    label="بطاقات تعريف الخصوم"
                    description="اعرض ملف كل خصم وأسلوب لعبه عند النقر على صورته الرمزية أثناء المباراة."
                    value={settings.showOpponentProfileCards}
                    onChange={(showOpponentProfileCards) => updateSettings({ showOpponentProfileCards })}
                  />
                  <ToggleRow
                    label="زر نسخ سجل الجولة"
                    description="يعرض زر نسخ سجل المباراة (للمشاركة والتحليل) بعد كل جولة. متوقف افتراضيًا."
                    value={settings.showTranscriptButton}
                    onChange={(showTranscriptButton) => updateSettings({ showTranscriptButton })}
                  />
                  <ToggleRow
                    label="إشعار تقدّم اللطشة"
                    description="يعرض عبارة «تبدأ اللطشة التالية تلقائيًا» داخل الطاولة بعد حسم اللطشة. أوقفه لتلخيص اللعب."
                    value={settings.showTrickAdvanceNotice}
                    onChange={(showTrickAdvanceNotice) => updateSettings({ showTrickAdvanceNotice })}
                  />
                </Section>

                <DiagnosticPanel adminOnly />
              </>
            )}

            <Section title="استعادة الإعدادات">
              <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>يعيد خيارات اللعب والمظهر والصوت إلى قيمها الافتراضية، ولا يحذف بياناتك المحلية أو شريكك المخصص.</Text>
              <DiagnosticAction label="استعادة الإعدادات الافتراضية" onPress={resetSettings} />
              {resetNotice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{resetNotice}</Text>}
            </Section>

            <DataResetSection />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
    </TabTransitionView>
  );
}

function restartForFontChange() {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.location.reload();
    return;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const restartModule = require("react-native-restart");
    const restart = restartModule.default?.restart ?? restartModule.restart;
    restart?.();
  } catch {
    return;
  }
}

function FontThemeSection({ adminOnly = false }: { adminOnly?: boolean }) {
  const appTheme = useAppTheme();
  const { settings, updateSettings } = useGame();
  const [draft, setDraft] = useState<AppFontTheme>(settings.fontTheme);
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    setDraft(settings.fontTheme);
  }, [settings.fontTheme]);
  const apply = () => {
    if (applying || draft === settings.fontTheme) return;
    setApplying(true);
    setNotice(null);
    void (async () => {
      try {
        await saveStoredSettings({ ...settings, fontTheme: draft });
        updateSettings({ fontTheme: draft });
        restartForFontChange();
      } catch {
        setNotice("تعذر تطبيق الخط على هذا الجهاز.");
      } finally {
        setApplying(false);
      }
    })();
  };
  return (
    <SectionCard
      title="خط اللعبة"
      hint="بلكس للنصوص وقاهرة للعناوين في الوضع الموصى به."
      action={adminOnly ? <AdminBadge /> : undefined}
    >
      <View style={styles.choiceRow}>
        {FONT_THEMES.map((theme) => (
          <Choice key={theme.value} label={theme.label} active={draft === theme.value} onPress={() => setDraft(theme.value)} />
        ))}
      </View>
      <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>تطبيق الخط يعيد تشغيل التطبيق مرة واحدة حتى تُبنى كل الشاشات بالخط الجديد.</Text>
      <DiagnosticAction label={applying ? "جارٍ التطبيق…" : draft === settings.fontTheme ? "الخط الحالي مطبق" : "تطبيق الخط وإعادة التشغيل"} disabled={applying || draft === settings.fontTheme} onPress={apply} />
      {notice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{notice}</Text>}
    </SectionCard>
  );
}

function SettingsModeTab({
  tab,
  isActive,
  onPress,
}: {
  tab: SettingsTabConfig;
  isActive: boolean;
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const press = useTactilePress(isTactile);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`فتح قسم ${tab.label}`}
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.modeCardOuter}
    >
      <View
        style={[
          styles.modeCard,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
          },
          isActive && [
            styles.modeCardActive,
            {
              backgroundColor: appTheme.surfaces.accentSoft,
              borderColor: appTheme.colors.gold,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: isTactile ? 3 : 1,
              borderBottomColor: appTheme.colors.gold,
            },
          ],
          press.animatedStyle,
        ]}
      >
        <View
          style={[
            styles.modeIcon,
            { backgroundColor: appTheme.surfaces.accentSoft },
            isActive && [styles.modeIconActive, { backgroundColor: appTheme.colors.gold }],
          ]}
        >
          <TabIcon name={tab.icon} size={16} color={isActive ? appTheme.colors.night : appTheme.colors.goldPale} />
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.modeLabel,
            { color: appTheme.colors.cream },
            isActive && [styles.modeLabelActive, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }],
          ]}
        >
          {tab.label}
        </Text>
        {isActive && !isTactile && <View style={[styles.modeActiveLine, { backgroundColor: appTheme.colors.gold }]} />}
      </View>
    </Pressable>
  );
}

function AdminBadge() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View
      style={[
        styles.adminBadge,
        { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
      ]}
    >
      <Text style={[styles.adminBadgeText, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }]}>مشرف</Text>
    </View>
  );
}

function AdminInlineHeader({ label }: { label: string }) {
  const appTheme = useAppTheme();
  return (
    <View style={styles.adminInlineHeader}>
      <Text style={[styles.adminInlineLabel, { color: appTheme.colors.goldPale }]}>{label}</Text>
      <AdminBadge />
    </View>
  );
}

function Section({
  title,
  adminOnly = false,
  index = 0,
  children,
}: {
  title: string;
  adminOnly?: boolean;
  index?: number;
  children: React.ReactNode;
}) {
  return <SectionCard title={title} index={index} action={adminOnly ? <AdminBadge /> : undefined}>{children}</SectionCard>;
}

function AppThemeCard({
  theme,
  active,
  onPress,
}: {
  theme: AppThemeDefinition;
  active: boolean;
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isCardLight = theme.style.scheme === "light";
  const press = useTactilePress(isTactile);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${theme.label} — ${theme.description}`}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.appThemeCardOuter}
    >
      <View
        style={[
          styles.appThemeCard,
          {
            backgroundColor: theme.swatchPrimary,
            borderColor: active ? theme.colors.gold : isCardLight ? "rgba(59,48,40,0.24)" : "rgba(255,248,231,0.2)",
            borderWidth: active ? 2 : isCardLight ? 1 : 2,
            borderBottomWidth: isCardLight ? 2.5 : active ? 2.5 : 2,
            borderBottomColor: active ? theme.colors.gold : isCardLight ? theme.style.cardLedgeColor : "rgba(255,248,231,0.2)",
          },
          active && [
            styles.appThemeCardActive,
            { borderColor: theme.colors.gold, shadowColor: theme.colors.gold },
          ],
          press.animatedStyle,
        ]}
      >
        <View
          style={[
            styles.appThemeSwatch,
            {
              backgroundColor: theme.swatchSecondary,
              borderColor: isCardLight ? "rgba(59,48,40,0.2)" : "rgba(245,216,137,0.45)",
            },
          ]}
        >
          <View style={[styles.appThemeSwatchGlow, { backgroundColor: theme.swatchPrimary }]} />
          <View style={[styles.appThemeSwatchBar, { backgroundColor: theme.swatchAccent }]} />
          {active ? (
            <View style={[styles.appThemeActivePill, { backgroundColor: theme.colors.gold }]}>
              <Text style={[styles.appThemeActivePillText, { color: theme.colors.night }]}>مُفعّل ✓</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.appThemeTitle, { color: theme.colors.cream }]}>{theme.label}</Text>
        <Text style={[styles.appThemeDesc, { color: theme.colors.mint }]} numberOfLines={4}>
          {theme.description}
        </Text>
      </View>
    </Pressable>
  );
}

function Choice({ label, active, onPress, swatchColor }: { label: string; active: boolean; onPress: () => void; swatchColor?: string }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const press = useTactilePress(isTactile);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.choiceOuter}
    >
      <View
        style={[
          styles.choice,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
          },
          active && [
            styles.choiceActive,
            {
              backgroundColor: appTheme.colors.gold,
              borderColor: appTheme.colors.gold,
              borderBottomWidth: isTactile ? 3 : 1,
              borderBottomColor: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold,
            },
          ],
          press.animatedStyle,
        ]}
      >
        <View style={styles.choiceInner}>
          {swatchColor ? (
            <View
              style={[
                styles.choiceSwatch,
                {
                  backgroundColor: swatchColor,
                  borderColor: active
                    ? isLight
                      ? "rgba(255,252,245,0.85)"
                      : "rgba(23,33,29,0.45)"
                    : isLight
                      ? "rgba(59,48,40,0.3)"
                      : "rgba(255,248,231,0.55)",
                },
              ]}
            />
          ) : null}
          <Text
            style={[
              styles.choiceText,
              { color: appTheme.colors.mintPale },
              active && [styles.choiceTextActive, { color: appTheme.colors.night }],
            ]}
          >
            {label}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function lockCopy(level: number) {
  return `🔒 يُفتح بالمستوى ${level}`;
}

function ThemePackCard({ pack, active, lockedLevel, onPress }: { pack: ThemePack; active: boolean; lockedLevel: number | null; onPress: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const press = useTactilePress(isTactile && lockedLevel === null);
  const locked = lockedLevel !== null;
  const isLightPack = pack.screenScheme === "light";
  const labelColor = isLightPack ? "#3B3028" : APP_COLORS.mintPale;
  const activeLabelColor = isLightPack ? "#3B3028" : APP_COLORS.cream;
  const lockTextColor = isLightPack ? "#6B5E52" : APP_COLORS.mint;
  const inactiveBorderColor = isLightPack ? "rgba(59,48,40,0.24)" : "transparent";

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: locked }}
      accessibilityLabel={locked ? `الثيم ${pack.label}، يُفتح بالمستوى ${lockedLevel}` : `الثيم ${pack.label}`}
      disabled={locked}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.themePackCardOuter}
    >
      <View
        style={[
          styles.themePackCard,
          {
            backgroundColor: pack.screen,
            borderColor: active ? pack.accent : inactiveBorderColor,
            borderBottomWidth: isLightPack ? 2.5 : 2,
            borderBottomColor: active ? pack.accent : isLightPack ? "#C9B89C" : "transparent",
          },
          locked && styles.lockedOption,
          press.animatedStyle,
        ]}
      >
        <View style={[styles.themePackTable, { backgroundColor: pack.table, borderColor: pack.border }]}>
          <View style={styles.themePackFaces}>
            <View style={[styles.themePackFace, { backgroundColor: pack.cardFace.bg, borderColor: pack.cardFace.rim ?? "transparent" }]}>
              <Text style={{ color: pack.cardFace.black, fontSize: 9, fontWeight: "900" }}>A</Text>
            </View>
            <View style={[styles.themePackFace, { backgroundColor: pack.cardFace.bg, borderColor: pack.cardFace.rim ?? "transparent" }]}>
              <Text style={{ color: pack.cardFace.red, fontSize: 9, fontWeight: "900" }}>K</Text>
            </View>
          </View>
          <CardBack compact pattern={pack.cardBack.key} />
        </View>
        <Text style={[styles.themePackLabel, { color: active ? activeLabelColor : labelColor }]}>{pack.label}</Text>
        {locked && <Text style={[styles.lockText, { color: lockTextColor }]}>{lockCopy(lockedLevel)}</Text>}
      </View>
    </Pressable>
  );
}

function CosmeticOption({ label, active, lockedLevel, onPress, children }: { label: string; active: boolean; lockedLevel: number | null; onPress: () => void; children: React.ReactNode }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const locked = lockedLevel !== null;
  const press = useTactilePress(isTactile && !locked);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: locked }}
      accessibilityLabel={locked ? `${label}، يُفتح بالمستوى ${lockedLevel}` : label}
      disabled={locked}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.cosmeticOptionOuter}
    >
      <View
        style={[
          styles.cosmeticOption,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.surfaces.divider : "transparent",
          },
          active && [styles.cosmeticOptionActive, { borderColor: appTheme.colors.gold }],
          locked && styles.lockedOption,
          press.animatedStyle,
        ]}
      >
        {children}
        <Text
          style={[
            styles.cosmeticLabel,
            { color: appTheme.colors.mintPale },
            active && [styles.themePackLabelActive, { color: isTactile ? appTheme.colors.gold : appTheme.colors.cream }],
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {locked && <Text style={[styles.lockText, { color: appTheme.colors.mint }]}>{lockCopy(lockedLevel)}</Text>}
      </View>
    </Pressable>
  );
}

function CardBackPicker({
  selected,
  themeBack,
  level,
  rewardOverrides,
  grantedRewardIds,
  cardBackArtOverrides,
  onSelect,
}: {
  selected: CardBackKey | null;
  themeBack: CardBackKey;
  level: number;
  rewardOverrides?: RewardUnlockOverrides;
  grantedRewardIds?: readonly string[];
  cardBackArtOverrides?: CardBackArtOverrides;
  onSelect: (key: CardBackKey | null) => void;
}) {
  const appTheme = useAppTheme();
  return (
    <Section title="ظهر الورق">
      <View style={styles.cosmeticGrid}>
        <CosmeticOption label="حسب الثيم" active={selected === null} lockedLevel={null} onPress={() => onSelect(null)}>
          <CardBack compact pattern={themeBack} />
        </CosmeticOption>
        {CARD_BACK_KEYS.map((key) => {
          const unlockLevel = cosmeticUnlockLevel("cardBack", key, rewardOverrides);
          const unlocked = isCardBackUnlocked(key, level, rewardOverrides, grantedRewardIds);
          const label = cardBackArtOverrides?.[key]?.label || CARD_BACK_LABELS[key];
          return (
            <CosmeticOption key={key} label={label} active={selected === key} lockedLevel={!unlocked ? unlockLevel : null} onPress={() => onSelect(key)}>
              <CardBack compact pattern={key} />
            </CosmeticOption>
          );
        })}
      </View>
      <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>ظهور جديدة تُفتح مع تقدّم مستواك. «حسب الثيم» يتبع ظهر الثيم المختار.</Text>
    </Section>
  );
}

function ToggleRow({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (value: boolean) => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const thumbColor = isLight ? appTheme.colors.night : SWITCH_THUMB_COLOR;
  const webSwitchProps = Platform.OS === "web" ? ({ activeThumbColor: thumbColor } as Record<string, unknown>) : {};
  return (
    <View style={[styles.toggleRow, { borderBottomColor: appTheme.surfaces.divider }]}>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={description}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: appTheme.chrome.switchTrackOff, true: isTactile ? appTheme.colors.gold : "#C99A2E" }}
        thumbColor={thumbColor}
        {...webSwitchProps}
      />
      <View style={styles.toggleText}>
        <Text style={[styles.toggleLabel, { color: appTheme.colors.cream }]}>{label}</Text>
        <Text style={[styles.toggleDescription, { color: appTheme.colors.mint }]}>{description}</Text>
      </View>
    </View>
  );
}

function DiagnosticPanel({ adminOnly = false }: { adminOnly?: boolean }) {
  const appTheme = useAppTheme();
  const [entries, setEntries] = useState<DiagnosticEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = async () => setEntries(await readDiagnostics());
  useEffect(() => { void refresh(); }, []);
  const report = formatDiagnosticReport(entries);
  const latest = entries[0];
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(report);
      setNotice("تم نسخ السجل. الصقه في المحادثة عند طلب الدعم.");
    } catch {
      setNotice("تعذر نسخ السجل على هذا الجهاز.");
    }
  };
  const share = async () => {
    try {
      await Share.share({ title: "سجل تشخيص طرنيب", message: report });
    } catch {
      setNotice("تعذر فتح قائمة المشاركة.");
    }
  };
  const clear = async () => {
    await clearDiagnostics();
    await refresh();
    setNotice("تم مسح السجل من هذا الهاتف.");
  };
  return (
    <Section title="التشخيص" adminOnly={adminOnly}>
        <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
          يحفظ هذا السجل الأخطاء وقياسات الأداء ومعلومات الإصدار والمنصة فقط. لا يتضمن أوراق اللاعبين أو رموز الغرفة أو مفاتيح الاتصال.
        </Text>
      <Text style={[diagnosticStyles.status, { color: appTheme.colors.goldPale }]}>
        {entries.length === 0 ? "لا توجد سجلات محفوظة." : `${entries.length} سجل محفوظ`}
      </Text>
      {latest && (
        <Text selectable style={[diagnosticStyles.latest, { color: appTheme.colors.mintPale }]}>
          {latest.at} · {latest.kind}{"\n"}{latest.message}
        </Text>
      )}
      <View style={diagnosticStyles.actions}>
        <DiagnosticAction label="تحديث" inRow onPress={() => { void refresh(); }} />
        <DiagnosticAction label="نسخ السجل" inRow onPress={() => { void copy(); }} />
        <DiagnosticAction label="مشاركة" inRow onPress={() => { void share(); }} />
      </View>
      {entries.length > 0 && (
        <DiagnosticAction label="مسح السجل" destructive outerStyle={styles.diagnosticActionSpacing} onPress={() => { void clear(); }} />
      )}
      {notice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{notice}</Text>}
    </Section>
  );
}

function DataResetSection() {
  const appTheme = useAppTheme();
  const { resetLocalData } = useGame();
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // تأكيد داخلي: نوافذ النظام المنبثقة لا تظهر على متصفح الهاتف
  const executeReset = () => {
    void (async () => {
      try {
        await resetLocalData();
        setConfirming(false);
        setNotice("تم تصفير البيانات المحلية. لن يُمس حسابك أو بياناتك السحابية.");
      } catch {
        setNotice("تعذر التصفير على هذا الجهاز.");
      }
    })();
  };
  return (
    <Section title="تصفير البيانات">
      <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>
         يحذف المباراة والإعدادات والإحصاءات والتقدّم وتطور الشخصيات والتشخيص وذاكرة الأسلوب وسجل الشراكة والشركاء المخصصين من هذا الجهاز. لا يحذف الحساب أو البيانات السحابية.
      </Text>
      {confirming ? (
        <>
          <Text style={[styles.curveDescription, { color: appTheme.colors.mint }]}>متأكد؟ سيُحذف كل شيء من هذا الجهاز ولا يمكن التراجع. إذا كنت مسجّل الدخول، سيعود تقدّم حسابك من السيرفر عند الدخول.</Text>
          <View style={diagnosticStyles.actions}>
            <DiagnosticAction label="إلغاء" inRow onPress={() => setConfirming(false)} />
            <DiagnosticAction label="تأكيد التصفير" destructive inRow onPress={executeReset} />
          </View>
        </>
      ) : (
        <DiagnosticAction
          label="تصفير بيانات اللعبة"
          destructive
          outerStyle={styles.diagnosticActionSpacing}
          onPress={() => {
            setNotice(null);
            setConfirming(true);
          }}
        />
      )}
      {notice && <Text style={[diagnosticStyles.notice, { color: appTheme.colors.mint }]}>{notice}</Text>}
    </Section>
  );
}

function DiagnosticAction({
  label,
  destructive = false,
  disabled = false,
  inRow = false,
  outerStyle,
  onPress,
}: {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  inRow?: boolean;
  outerStyle?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const press = useTactilePress(isTactile && !disabled);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[
        inRow ? styles.diagnosticActionOuter : undefined,
        destructive && !inRow ? styles.diagnosticActionDestructiveOuter : undefined,
        outerStyle,
      ]}
    >
      <View
        style={[
          diagnosticStyles.action,
          {
            backgroundColor: appTheme.surfaces.pillSurface,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: isTactile ? 3 : 1,
            borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.pillBorder,
          },
          destructive && [
            diagnosticStyles.destructiveAction,
            {
              backgroundColor: isLight ? appTheme.tokens.dangerSoft : appTheme.surfaces.pillSurface,
              borderColor: isLight ? appTheme.tokens.dangerBorder : "rgba(245,152,146,0.62)",
              borderBottomColor: isLight ? appTheme.tokens.danger : "rgba(245,152,146,0.62)",
            },
          ],
          disabled && diagnosticStyles.disabledAction,
          press.animatedStyle,
        ]}
      >
        <Text
          style={[
            diagnosticStyles.actionText,
            { color: appTheme.colors.cream },
            destructive && [diagnosticStyles.destructiveText, { color: appTheme.colors.dangerSoft }],
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: APP_SURFACES.headerSurface,
    borderBottomWidth: 1,
    borderBottomColor: APP_SURFACES.cardBorder,
    overflow: "hidden",
  },
  settingsAccent: { position: "absolute", width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(227,179,65,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.16)", right: -64, top: -86 },
  adminStatusPill: { minHeight: 28, flexDirection: arabicRow(), alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: APP_SURFACES.accentSoft, borderWidth: 1, borderColor: APP_SURFACES.accentBorder },
  adminStatusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: APP_COLORS.gold },
  adminStatusText: { color: APP_COLORS.goldPale, fontSize: 10.5, fontWeight: "800", writingDirection: "rtl" },
  adminBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: APP_SURFACES.accentSoft, borderWidth: 1, borderColor: APP_SURFACES.accentBorder },
  adminBadgeText: { color: APP_COLORS.goldPale, fontSize: 10, fontWeight: "900", writingDirection: "rtl" },
  adminInlineHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12, marginBottom: 8 },
  adminInlineLabel: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  modeGrid: { flexDirection: arabicRow(), gap: 6 },
  modeCardOuter: { flex: 1, minWidth: 0 },
  modeCard: { flex: 1, minHeight: 58, paddingHorizontal: 4, paddingVertical: 7, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.cardSurfaceSubtle, borderWidth: 1, borderColor: APP_SURFACES.pillBorder },
  modeCardActive: { backgroundColor: APP_SURFACES.accentSoft, borderColor: APP_COLORS.gold },
  modeIcon: { width: 26, height: 26, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.accentSoft },
  modeIconActive: { backgroundColor: APP_COLORS.gold },
  modeLabel: { color: APP_COLORS.cream, fontSize: 11, lineHeight: 14, fontWeight: "900", fontFamily: APP_FONTS.bold, textAlign: "center", writingDirection: "rtl", marginTop: 4 },
  modeLabelActive: { color: APP_COLORS.goldPale },
  modeActiveLine: { position: "absolute", bottom: 0, right: 10, left: 10, height: 2.5, borderRadius: 2, backgroundColor: APP_COLORS.gold },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40 },
  pinnedPreviewWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: APP_SURFACES.headerSurface,
    borderBottomWidth: 1,
    borderBottomColor: APP_SURFACES.cardBorder,
  },
  partnerSummaryTitle: { color: APP_COLORS.cream, fontSize: 14.5, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  subGroupLabel: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: "right", marginTop: 12, marginBottom: 8, writingDirection: "rtl" },
  subGroupLabelFlush: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  musicVolumeHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", marginTop: 12, marginBottom: 8, gap: 8 },
  musicVolumeControls: { flexDirection: "row", alignItems: "center", gap: 6 },
  musicStepButton: { width: 38, height: 36, borderRadius: 10, borderWidth: 1, borderColor: APP_SURFACES.accentBorder, backgroundColor: APP_SURFACES.cardSurfaceSubtle, alignItems: "center", justifyContent: "center" },
  musicStepButtonText: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", lineHeight: 19 },
  musicVolumePill: { minWidth: 50, height: 30, borderRadius: 10, paddingHorizontal: 8, borderWidth: 1, borderColor: APP_SURFACES.accentBorder, backgroundColor: APP_SURFACES.accentSoft, alignItems: "center", justifyContent: "center" },
  musicVolumePillText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "900" },
  musicProgressTrack: { width: "100%", height: 7, borderRadius: 999, backgroundColor: APP_SURFACES.segmentedTrack, overflow: "hidden", marginBottom: 10, flexDirection: arabicRow() },
  musicProgressFill: { height: "100%", borderRadius: 999, backgroundColor: APP_COLORS.gold },
  musicTrackList: { gap: 8 },
  musicTrackCard: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11, borderWidth: 1, borderColor: APP_SURFACES.pillBorder, backgroundColor: APP_SURFACES.cardSurfaceSubtle },
  musicTrackCardActive: { borderColor: APP_COLORS.gold, backgroundColor: APP_SURFACES.accentSoft },
  musicTrackMeta: { flex: 1, alignItems: "flex-end" },
  musicTrackTitle: { color: APP_COLORS.cream, fontSize: 13.5, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  musicTrackTitleActive: { color: APP_COLORS.goldPale },
  musicTrackSubtitle: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 16, textAlign: "right", marginTop: 2, writingDirection: "rtl" },
  musicPlayingPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: APP_COLORS.gold },
  musicPlayingPillText: { color: APP_COLORS.night, fontSize: 10.5, fontWeight: "900", writingDirection: "rtl" },
  section: { backgroundColor: APP_SURFACES.cardSurface, borderRadius: 20, borderWidth: 1, borderColor: APP_SURFACES.cardBorder, padding: 16, marginTop: 14 },
  sectionTitle: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "800", fontFamily: APP_FONTS.bold, textAlign: "right", marginBottom: 13, writingDirection: "rtl" },
  choiceRow: { flexDirection: arabicRow(), gap: 8 },
  timerChoiceRow: { flexDirection: arabicRow(), gap: 7 },
  choiceOuter: { flex: 1, minWidth: 0 },
  choice: { flex: 1, minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: APP_SURFACES.pillBorder, backgroundColor: APP_SURFACES.cardSurfaceSubtle, alignItems: "center", justifyContent: "center" },
  choiceInner: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 7 },
  choiceSwatch: { width: 15, height: 15, borderRadius: 7.5, borderWidth: 1.5 },
  choiceActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  choiceText: { color: APP_COLORS.mintPale, fontWeight: "700", fontSize: 12.5, writingDirection: "rtl" },
  choiceTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  curveDescription: { color: APP_COLORS.mint, fontSize: 11.5, lineHeight: 18, textAlign: "right", marginTop: 9, writingDirection: "rtl" },
  personaOptionTextActive: { color: APP_COLORS.night },
  pressed: { transform: [{ scale: 0.965 }], opacity: 0.82, elevation: 1, shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: APP_SURFACES.divider },
  toggleText: { flex: 1, alignItems: "flex-end" },
  toggleLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  toggleDescription: { color: APP_COLORS.mint, fontSize: 11.5, lineHeight: 17, textAlign: "right", marginTop: 2, writingDirection: "rtl" },
  subControlDisabled: { opacity: 0.45 },
  webInfoBanner: { color: APP_COLORS.goldPale, fontSize: 11.5, lineHeight: 17, textAlign: "right", writingDirection: "rtl", backgroundColor: APP_SURFACES.accentSoft, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8, marginBottom: 6, borderWidth: 1, borderColor: APP_SURFACES.accentBorder },
  appThemeGrid: { flexDirection: arabicRow(), gap: 8 },
  appThemeCardOuter: { flex: 1, minWidth: 0 },
  appThemeCard: { flex: 1, minHeight: 118, borderRadius: 16, paddingHorizontal: 8, paddingVertical: 10, borderWidth: 2, gap: 6, alignItems: "stretch" },
  appThemeCardActive: { borderColor: APP_COLORS.gold, shadowColor: APP_COLORS.gold, shadowOpacity: 0.28, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  appThemeSwatch: { height: 48, borderRadius: 11, borderWidth: 1, overflow: "hidden", justifyContent: "space-between", padding: 7 },
  appThemeSwatchGlow: { position: "absolute", top: -12, right: -10, width: 54, height: 54, borderRadius: 27, opacity: 0.65 },
  appThemeSwatchBar: { height: 4, width: "52%", borderRadius: 2, alignSelf: "flex-end" },
  appThemeActivePill: { alignSelf: "flex-start", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: APP_COLORS.gold },
  appThemeActivePillText: { color: APP_COLORS.night, fontSize: 9.5, fontWeight: "900", writingDirection: "rtl" },
  appThemeTitle: { color: APP_COLORS.cream, fontSize: 12.5, lineHeight: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  appThemeDesc: { fontSize: 10, lineHeight: 14, textAlign: "right", writingDirection: "rtl" },
  themePackGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" },
  themePackCardOuter: { width: "48%" },
  themePackCard: { width: "100%", borderRadius: 14, padding: 10, borderWidth: 2, alignItems: "center", gap: 8 },
  themePackTable: { width: "100%", borderRadius: 22, borderWidth: 2, paddingVertical: 10, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-evenly" },
  themePackFaces: { flexDirection: "row", gap: 4 },
  themePackFace: { width: 16, height: 22, borderRadius: 3, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  themePackLabel: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  themePackLabelActive: { color: APP_COLORS.cream },
  lockedOption: { opacity: 0.55 },
  lockText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "700", writingDirection: "rtl", textAlign: "center" },
  cosmeticGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8, justifyContent: "flex-start" },
  cosmeticOptionOuter: { width: "30.5%" },
  cosmeticOption: { width: "100%", minHeight: 92, borderRadius: 12, padding: 8, borderWidth: 2, borderColor: "transparent", backgroundColor: APP_SURFACES.cardSurfaceSubtle, alignItems: "center", gap: 6 },
  cosmeticOptionActive: { borderColor: APP_COLORS.gold },
  cosmeticLabel: { color: APP_COLORS.mintPale, fontSize: 11.5, fontWeight: "800", writingDirection: "rtl", textAlign: "center" },
  diagnosticActionOuter: { flex: 1 },
  diagnosticActionDestructiveOuter: { alignSelf: "flex-end" },
  diagnosticActionSpacing: { marginTop: 8 },
});

const diagnosticStyles = StyleSheet.create({
  status: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "800", textAlign: "right", marginTop: 12, writingDirection: "rtl" },
  latest: { color: APP_COLORS.mintPale, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 8, writingDirection: "rtl" },
  actions: { flexDirection: arabicRow(), gap: 8, marginTop: 12 },
  action: { flexGrow: 1, minHeight: 39, backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  actionText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  destructiveAction: { borderColor: "rgba(245,152,146,0.62)", paddingHorizontal: 16 },
  destructiveText: { color: APP_COLORS.dangerSoft },
  disabledAction: { opacity: 0.45 },
  notice: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 10, writingDirection: "rtl" },
});
