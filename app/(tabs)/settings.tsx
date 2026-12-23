import { arabicRow } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { Platform, ScrollView, Share, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { useEffect, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "@/lib/tarneeb/game-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { CardBack } from "@/components/tarneeb/card";
import { SectionCard } from "@/components/ui/section-card";
import { TabIcon, type TabIconName } from "@/components/ui/tab-icons";
import { getAiPersona, getCustomPersona } from "@/lib/tarneeb/personas";
import { DEFAULT_SETTINGS } from "@/lib/tarneeb/engine";
import { clearDiagnostics, formatDiagnosticReport, readDiagnostics, type DiagnosticEntry } from "@/lib/tarneeb/diagnostics";
import { FONT_THEMES, type AppFontTheme } from "@/lib/tarneeb/font-theme";
import { saveStoredSettings } from "@/lib/tarneeb/storage";
import type { AiLevel, AiStyle, AnimationSpeed, CardFanCurve, CardSymbolSize, ChatDensity, ContractHapticsStrength, OpponentCardDensity, SoundProfile, TableTextSize, TurnTimerSeconds } from "@/lib/tarneeb/types";
import { CARD_BACK_KEYS, THEME_PACKS, effectiveCardBack, getThemePack, type CardBackKey, type ThemePack } from "@/lib/tarneeb/themes";
import { AVATAR_FRAME_IDS, AVATAR_FRAMES, CARD_BACK_LABELS, cosmeticUnlockLevel, type AvatarFrameId } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";

/** لون مقبض المفتاح من التوكن (كمعرف مستقل: محلل ESLint يتعثر بصيغة العضو داخل الخاصية). */
const SWITCH_THUMB_COLOR = APP_COLORS.cream;
/** زرّ الترتيب لمحتوى التبويب: يشغّل في أعلى الـScrollView. */
const WORKSPACE_HEADER_HEIGHT = 46;

type SettingsTabId = "game" | "appearance" | "audio" | "advanced";

interface SettingsTabConfig {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: TabIconName;
}

const SETTINGS_TABS: SettingsTabConfig[] = [
  { id: "game", label: "اللعب والخصوم", description: "القواعد والتشكيل قبل الجولة", icon: "people" },
  { id: "appearance", label: "المظهر والطاولة", description: "هوية البصرية وقراءة الأوراق", icon: "image" },
  { id: "audio", label: "الصوت والحركة", description: "إيقاع التجربة وردود الفعل", icon: "sound" },
  { id: "advanced", label: "متقدم والنظام", description: "التشخيص والبيانات والتحكم", icon: "sliders" },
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
  const { settings, updateSettings, state } = useGame();
  const progressionLevel = useProgression().level.level;
  const insets = useSafeAreaInsets();
  const activePartner = getCustomPersona(settings.activePartnerId);
  const resetSettings = () => updateSettings({ ...DEFAULT_SETTINGS });
  const [activeTab, setActiveTab] = useState<SettingsTabId>("game");
  const activeTabConfig = SETTINGS_TABS.find((tab) => tab.id === activeTab);

  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <View style={styles.header}>
        <View style={styles.settingsAccent} />
        <View style={styles.headerTopLine}>
          <View>
            <Text style={styles.title}>الإعدادات</Text>
            <Text style={styles.subtitle}>مركز تحكم واحد لجلستك.</Text>
          </View>
          <View style={styles.localStatus}><View style={styles.localStatusDot} /><Text style={styles.localStatusText}>محفوظ محليًا</Text></View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeGrid}>
          {SETTINGS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                accessibilityRole="tab"
                accessibilityLabel={`فتح ${tab.label}`}
                accessibilityState={{ selected: isActive }}
                activeOpacity={0.82}
                onPress={() => setActiveTab(tab.id)}
                style={[styles.modeCard, isActive && styles.modeCardActive]}
              >
                <View style={[styles.modeIcon, isActive && styles.modeIconActive]}><TabIcon name={tab.icon} size={18} color={isActive ? APP_COLORS.night : APP_COLORS.goldPale} /></View>
                <Text numberOfLines={2} style={[styles.modeLabel, isActive && styles.modeLabelActive]}>{tab.label}</Text>
                {isActive && <View style={styles.modeActiveLine} />}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { flexGrow: 1, paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        <View style={styles.workspaceHeader}>
          <View style={styles.workspaceTitleWrap}><View style={styles.workspaceKickerBar} /><View><Text style={styles.workspaceKicker}>مساحة التحكم</Text><Text style={styles.workspaceTitle}>{activeTabConfig?.label}</Text></View></View>
          <Text style={styles.workspaceHint}>{activeTabConfig?.description}</Text>
        </View>
        {/* تبويب 1: اللعب والخصوم */}
        {activeTab === "game" && (
          <>
            <SettingsSnapshot targetScore={settings.targetScore} timer={settings.turnTimerSeconds} />
            <Section title="هدف المباراة">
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
              {state.phase !== "home" && <Text style={styles.curveDescription}>التغيير يطبق على المباراة التالية؛ هدف المباراة الحالية يبقى {state.targetScore}.</Text>}
            </Section>

            <Section title="مستوى الخصوم">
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
              <Text style={styles.curveDescription}>
                المبتدئ يتبع القواعد الأساسية، والمتوازن يدير المخاطرة، والخبير يقرأ الأوراق المكشوفة ويحافظ على أوراقه الرابحة.
              </Text>
            </Section>

            <Section title="أسلوب الخصوم">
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
              <Text style={styles.curveDescription}>
                الحذر يقلّل المزايدات والمخاطرة، والمتوازن مناسب للتعلّم، والمبادر يضغط للمّات عندما تكون يده قوية.
              </Text>
            </Section>

            <Section title="مؤقّت الدور">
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
              <Text style={styles.curveDescription}>
                يظهر في دورك فقط خلال اللعب الفردي وينبّه صوتيًا قبل آخر خمس ثوانٍ. لا يمنعك انتهاء الوقت من إكمال الحركة.
              </Text>
            </Section>

            <Section title="ملخص الإعدادات">
              <Text style={styles.curveDescription}>هدف المباراة: {settings.targetScore} نقطة · الخصوم: {settings.aiLevel} · الأسلوب: {settings.aiStyle}</Text>
              <Text style={styles.curveDescription}>البوتات: عشوائية دائمًا · المؤقت: {settings.turnTimerSeconds === 0 ? "معطل" : `${settings.turnTimerSeconds} ثانية`}</Text>
            </Section>

            {activePartner && (
              <Section title="شريكك النشط">
                <Text style={styles.curveDescription}>{activePartner.name} · {getAiPersona(activePartner.id).description}</Text>
                <Text style={styles.curveDescription}>هذا الشريك يشارك في المباراة القادمة، ويستخدم المقعد 2.</Text>
              </Section>
            )}

          </>
        )}

        {/* تبويب 2: المظهر والطاولة */}
        {activeTab === "appearance" && (
          <>
            <AppearancePreview themePack={settings.themePack} cardBackOverride={settings.cardBackOverride} tableTextSize={settings.tableTextSize} />
            <FontThemeSection />
            <Section title="الثيم">
              <View style={styles.themePackGrid}>
                {Object.values(THEME_PACKS).map((pack) => {
                  const unlockLevel = cosmeticUnlockLevel("themePack", pack.id);
                  return (
                    <ThemePackCard
                      key={pack.id}
                      pack={pack}
                      active={settings.themePack === pack.id}
                      lockedLevel={progressionLevel < unlockLevel ? unlockLevel : null}
                      onPress={() => updateSettings({ themePack: pack.id })}
                    />
                  );
                })}
              </View>
              <Text style={styles.curveDescription}>
                كل ثيم يشمل سطح الطاولة ووجه البطاقات وظهرها بتوافق واحد. يُطبّق التغيير فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <CardBackPicker
              selected={settings.cardBackOverride}
              themeBack={getThemePack(settings.themePack).cardBack.key}
              level={progressionLevel}
              onSelect={(cardBackOverride) => updateSettings({ cardBackOverride })}
            />

            <AvatarFramePicker
              selected={settings.avatarFrame}
              level={progressionLevel}
              onSelect={(avatarFrame) => updateSettings({ avatarFrame })}
            />

            <Section title="لون وجه الورق">
              <View style={styles.choiceRow}>
                <Choice
                  label="عاجي"
                  active={settings.cardFaceColor !== "white"}
                  onPress={() => updateSettings({ cardFaceColor: "ivory" })}
                />
                <Choice
                  label="أبيض"
                  active={settings.cardFaceColor === "white"}
                  onPress={() => updateSettings({ cardFaceColor: "white" })}
                />
              </View>
              <Text style={styles.curveDescription}>
                العاجي هو لون الحزمة الأصلي، والأبيض يستبدل خلفية الوجه فقط مع إبقاء ألوان الرموز والإطار. يُطبّق فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <Section title="مظهر الأوراق">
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
              <Text style={styles.curveDescription}>
                اختر ارتفاع القوس وميل الأوراق في يدك. يطبّق التغيير فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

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
              <Text style={styles.curveDescription}>
                يكبّر أسماء اللاعبين والنتائج وبيانات الطرنيب داخل الطاولة لتسهيل القراءة. يُطبّق فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <Section title="الرمز الصغير">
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
              <Text style={styles.curveDescription}>
                حجم رمز الفهرس تحت الرقم في زاوية البطاقة. جرّب الكبير إن بدا لك صغيرًا، ثم ثبّت ما يناسبك. يُطبّق فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <Section title="الرمز الكبير">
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
              <Text style={styles.curveDescription}>
                حجم الشعار الأوسط للبطاقة. يُطبّق فورًا على اليد والطاولة ويُحفظ على جهازك.
              </Text>
            </Section>

            <Section title="تكديس أوراق الخصوم">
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
              <Text style={styles.curveDescription}>
                يتحكم في تباعد أوراق الخصوم على الطاولة. اختر المتقارب للشاشات الصغيرة أو المتباعد لتمييز الأوراق أكثر.
              </Text>
            </Section>
          </>
        )}

        {/* تبويب 3: الصوت والحركة */}
        {activeTab === "audio" && (
          <>
            <Section title="التغذية الراجعة">
              <ToggleRow
                label="الاهتزاز للمسات المهمة"
                description="عند بدء الجولة ولعب الورق والنتائج."
                value={settings.hapticsEnabled}
                onChange={(hapticsEnabled) => updateSettings({ hapticsEnabled })}
              />
              <ToggleRow
                label="اهتزاز بطاقة حسم العقد"
                description="اهتزاز مستقل عند تأمين العقد أو كسره."
                value={settings.contractHapticsEnabled}
                onChange={(contractHapticsEnabled) => updateSettings({ contractHapticsEnabled })}
              />
              <Text style={styles.curveDescription}>قوة اهتزاز بطاقة الحسم</Text>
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
              <ToggleRow
                label="المؤثرات الصوتية"
                description="أصوات خفيفة للتوزيع ولعب الورق وحسم اللمّة."
                value={settings.soundEnabled}
                onChange={(soundEnabled) => updateSettings({ soundEnabled })}
              />
            </Section>

            <Section title="صوت اللعبة">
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
              <Text style={styles.curveDescription}>
                يتحكم في شدة أصوات توزيع الأوراق ولعبها وحسم اللمّة، مع بقاء زر المؤثرات الصوتية هو مفتاح التشغيل العام.
              </Text>
            </Section>

            <Section title="سرعة الحركات">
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
              <Text style={styles.curveDescription}>
                تطبّق على توزيع الأوراق والسحب والرمي وجمع اللمّة. اختر السريعة لوتيرة أسرع أو الهادئة لمشاهدة التحركات بوضوح.
              </Text>
            </Section>

            <Section title="الدردشة والحوار">
              <ToggleRow
                label="كتم المحادثات"
                description="يُخفي فقاعات الحوار وردود الشخصيات وصوت التنبيه الخفيف أثناء اللعب."
                value={settings.chatMuted}
                onChange={(chatMuted) => updateSettings({ chatMuted })}
              />
              <Text style={styles.curveDescription}>كثافة حوار الشخصيات</Text>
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
              <Text style={styles.curveDescription}>
                «هادئ» للحظات الحاسمة فقط، «متوازن» لإيقاع طبيعي مريح، و«حيوي» لتعليقات وردود متبادلة أكثر داخل المجلس.
              </Text>
            </Section>
          </>
        )}

        {/* تبويب 4: متقدم والنظام */}
        {activeTab === "advanced" && (
          <>
            <Section title="للاعبين المتقدمين">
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
                label="إشعار تقدّم اللطش"
                description="يعرض عبارة «تبدأ اللطش التالية تلقائيًا» داخل الطاولة بعد حسم اللمّة. أوقفه لتلخيص اللعب."
                value={settings.showTrickAdvanceNotice}
                onChange={(showTrickAdvanceNotice) => updateSettings({ showTrickAdvanceNotice })}
              />
            </Section>

            <DiagnosticPanel />

            <Section title="استعادة الإعدادات">
              <Text style={styles.curveDescription}>يعيد خيارات اللعب والمظهر والصوت إلى قيمها الافتراضية، ولا يحذف بياناتك المحلية.</Text>
              <DiagnosticAction label="استعادة الإعدادات الافتراضية" onPress={resetSettings} />
            </Section>

            <DataResetSection />

            <View style={styles.note}>
              <Text style={styles.noteTitle}>اللعب الجماعي</Text>
              <Text style={styles.noteText}>
                يمكنك إنشاء غرفة محلية وضم ثلاثة لاعبين عبر الشبكة نفسها أو نقطة الاتصال، من دون حاجة إلى الإنترنت.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingsSnapshot({ targetScore, timer }: { targetScore: number; timer: TurnTimerSeconds }) {
  return <View style={styles.snapshotGrid}><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>{targetScore}</Text><Text style={styles.snapshotLabel}>هدف الجولة</Text></View><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>عشوائية</Text><Text style={styles.snapshotLabel}>البوتات</Text></View><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>{timer === 0 ? "—" : `${timer}ث`}</Text><Text style={styles.snapshotLabel}>المؤقت</Text></View></View>;
}

function AppearancePreview({ themePack, cardBackOverride, tableTextSize }: { themePack: ThemePack["id"]; cardBackOverride: CardBackKey | null; tableTextSize: TableTextSize }) {
  const pack = getThemePack(themePack);
  const surface = pack.table;
  const cardBackPattern = effectiveCardBack(pack, cardBackOverride);
  return <SectionCard title="معاينة سريعة" hint="هكذا ستبدو الطاولة في المباراة القادمة."><View style={[styles.previewSurface, { backgroundColor: surface }]}><View style={styles.previewHeader}><View><Text style={styles.previewTitle}>طرنيب</Text><Text style={styles.previewSubtitle}>معاينة {tableTextSize === "large" ? "كبيرة" : "عادية"}</Text></View><View style={styles.previewLive}><View style={styles.previewLiveDot} /><Text style={styles.previewLiveText}>معاينة</Text></View></View><View style={styles.previewTable}><View style={styles.previewCenter}><Text style={styles.previewCenterText}>13</Text><Text style={styles.previewCenterCaption}>لمّة</Text></View><View style={styles.previewCards}><CardBack compact pattern={cardBackPattern} /><CardBack compact pattern={cardBackPattern} /><CardBack compact pattern={cardBackPattern} /></View></View></View></SectionCard>;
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

function FontThemeSection() {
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
    <SectionCard title="خط اللعبة" hint="بلكس للنصوص وقاهرة للعناوين في الوضع الموصى به.">
      <View style={styles.choiceRow}>
        {FONT_THEMES.map((theme) => (
          <Choice key={theme.value} label={theme.label} active={draft === theme.value} onPress={() => setDraft(theme.value)} />
        ))}
      </View>
      <Text style={styles.curveDescription}>تطبيق الخط يعيد تشغيل التطبيق مرة واحدة حتى تُبنى كل الشاشات بالخط الجديد.</Text>
      <DiagnosticAction label={applying ? "جارٍ التطبيق…" : draft === settings.fontTheme ? "الخط الحالي مطبق" : "تطبيق الخط وإعادة التشغيل"} disabled={applying || draft === settings.fontTheme} onPress={apply} />
      {notice && <Text style={diagnosticStyles.notice}>{notice}</Text>}
    </SectionCard>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <SectionCard title={title}>{children}</SectionCard>;
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
     <TouchableOpacity
       accessibilityRole="radio"
       accessibilityState={{ selected: active }}
       accessibilityLabel={label}
       activeOpacity={0.82}
       onPress={onPress}
       style={[styles.choice, active && styles.choiceActive]}
     >
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function lockCopy(level: number) {
  return `🔒 يُفتح بالمستوى ${level}`;
}

function ThemePackCard({ pack, active, lockedLevel, onPress }: { pack: ThemePack; active: boolean; lockedLevel: number | null; onPress: () => void }) {
  const locked = lockedLevel !== null;
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: locked }}
      accessibilityLabel={locked ? `الثيم ${pack.label}، يُفتح بالمستوى ${lockedLevel}` : `الثيم ${pack.label}`}
      activeOpacity={0.82}
      disabled={locked}
      onPress={onPress}
      style={[styles.themePackCard, { backgroundColor: pack.screen, borderColor: active ? pack.accent : "transparent" }, locked && styles.lockedOption]}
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
      <Text style={[styles.themePackLabel, active && styles.themePackLabelActive]}>{pack.label}</Text>
      {locked && <Text style={styles.lockText}>{lockCopy(lockedLevel)}</Text>}
    </TouchableOpacity>
  );
}

function CosmeticOption({ label, active, lockedLevel, onPress, children }: { label: string; active: boolean; lockedLevel: number | null; onPress: () => void; children: React.ReactNode }) {
  const locked = lockedLevel !== null;
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: locked }}
      accessibilityLabel={locked ? `${label}، يُفتح بالمستوى ${lockedLevel}` : label}
      activeOpacity={0.82}
      disabled={locked}
      onPress={onPress}
      style={[styles.cosmeticOption, active && styles.cosmeticOptionActive, locked && styles.lockedOption]}
    >
      {children}
      <Text style={[styles.cosmeticLabel, active && styles.themePackLabelActive]} numberOfLines={1}>{label}</Text>
      {locked && <Text style={styles.lockText}>{lockCopy(lockedLevel)}</Text>}
    </TouchableOpacity>
  );
}

function CardBackPicker({ selected, themeBack, level, onSelect }: { selected: CardBackKey | null; themeBack: CardBackKey; level: number; onSelect: (key: CardBackKey | null) => void }) {
  return (
    <Section title="ظهر الورق">
      <View style={styles.cosmeticGrid}>
        <CosmeticOption label="حسب الثيم" active={selected === null} lockedLevel={null} onPress={() => onSelect(null)}>
          <CardBack compact pattern={themeBack} />
        </CosmeticOption>
        {CARD_BACK_KEYS.map((key) => {
          const unlockLevel = cosmeticUnlockLevel("cardBack", key);
          return (
            <CosmeticOption key={key} label={CARD_BACK_LABELS[key]} active={selected === key} lockedLevel={level < unlockLevel ? unlockLevel : null} onPress={() => onSelect(key)}>
              <CardBack compact pattern={key} />
            </CosmeticOption>
          );
        })}
      </View>
      <Text style={styles.curveDescription}>ظهور جديدة تُفتح مع تقدّم مستواك. «حسب الثيم» يتبع ظهر الثيم المختار.</Text>
    </Section>
  );
}

function AvatarFramePicker({ selected, level, onSelect }: { selected: AvatarFrameId | null; level: number; onSelect: (id: AvatarFrameId | null) => void }) {
  return (
    <Section title="إطار الصورة">
      <View style={styles.cosmeticGrid}>
        <CosmeticOption label="بلا إطار" active={selected === null} lockedLevel={null} onPress={() => onSelect(null)}>
          <View style={styles.framePreview} />
        </CosmeticOption>
        {AVATAR_FRAME_IDS.map((id) => {
          const def = AVATAR_FRAMES[id];
          const unlockLevel = cosmeticUnlockLevel("avatarFrame", id);
          return (
            <CosmeticOption key={id} label={def.label} active={selected === id} lockedLevel={level < unlockLevel ? unlockLevel : null} onPress={() => onSelect(id)}>
              <View style={[styles.framePreview, { borderColor: def.color, backgroundColor: def.glow, borderWidth: 3 }]} />
            </CosmeticOption>
          );
        })}
      </View>
      <Text style={styles.curveDescription}>يظهر الإطار حول صورتك في صفحة الحساب وبطاقة التقدّم الرئيسية.</Text>
    </Section>
  );
}

function ToggleRow({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
       <Switch
         accessibilityLabel={label}
         accessibilityHint={description}
         value={value}
         onValueChange={onChange}
        trackColor={{ false: "#365A4C", true: "#D39F28" }}
        thumbColor={SWITCH_THUMB_COLOR}
      />
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleDescription}>{description}</Text>
      </View>
    </View>
  );
}

function DiagnosticPanel() {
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
    <Section title="التشخيص">
        <Text style={styles.curveDescription}>
          يحفظ هذا السجل الأخطاء وقياسات الأداء ومعلومات الإصدار والمنصة فقط. لا يتضمن أوراق اللاعبين أو رموز الغرفة أو مفاتيح الاتصال.
        </Text>
      <Text style={diagnosticStyles.status}>
        {entries.length === 0 ? "لا توجد سجلات محفوظة." : `${entries.length} سجل محفوظ`}
      </Text>
      {latest && (
        <Text selectable style={diagnosticStyles.latest}>
          {latest.at} · {latest.kind}{"\n"}{latest.message}
        </Text>
      )}
      <View style={diagnosticStyles.actions}>
        <DiagnosticAction label="تحديث" onPress={() => { void refresh(); }} />
        <DiagnosticAction label="نسخ السجل" onPress={() => { void copy(); }} />
        <DiagnosticAction label="مشاركة" onPress={() => { void share(); }} />
      </View>
      {entries.length > 0 && (
        <DiagnosticAction label="مسح السجل" destructive onPress={() => { void clear(); }} />
      )}
      {notice && <Text style={diagnosticStyles.notice}>{notice}</Text>}
    </Section>
  );
}

function DataResetSection() {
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
      <Text style={styles.curveDescription}>
         يحذف المباراة والإعدادات والإحصاءات والتقدّم وتطور الشخصيات والتشخيص وذاكرة الأسلوب وسجل الشراكة والشركاء المخصصين من هذا الجهاز. لا يحذف الحساب أو البيانات السحابية.
      </Text>
      {confirming ? (
        <>
          <Text style={styles.curveDescription}>متأكد؟ سيُحذف كل شيء من هذا الجهاز ولا يمكن التراجع. إذا كنت مسجّل الدخول، سيعود تقدّم حسابك من السيرفر عند الدخول.</Text>
          <View style={diagnosticStyles.actions}>
            <DiagnosticAction label="إلغاء" onPress={() => setConfirming(false)} />
            <DiagnosticAction label="تأكيد التصفير" destructive onPress={executeReset} />
          </View>
        </>
      ) : (
        <DiagnosticAction
          label="تصفير بيانات اللعبة"
          destructive
          onPress={() => {
            setNotice(null);
            setConfirming(true);
          }}
        />
      )}
      {notice && <Text style={diagnosticStyles.notice}>{notice}</Text>}
    </Section>
  );
}

function DiagnosticAction({ label, destructive = false, disabled = false, onPress }: { label: string; destructive?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      activeOpacity={0.82}
      disabled={disabled}
      onPress={onPress}
      style={[diagnosticStyles.action, destructive && diagnosticStyles.destructiveAction, disabled && diagnosticStyles.disabledAction]}
    >
      <Text style={[diagnosticStyles.actionText, destructive && diagnosticStyles.destructiveText]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  header: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    backgroundColor: APP_COLORS.ink,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,248,231,0.08)",
  },
  headerTopLine: { flexDirection: arabicRow(), alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16 },
  settingsAccent: { position: "absolute", width: 190, height: 190, borderRadius: 95, backgroundColor: "rgba(227,179,65,0.05)", borderWidth: 1, borderColor: "rgba(227,179,65,0.14)", right: -70, top: -90 },
  localStatus: { minHeight: 30, flexDirection: arabicRow(), alignItems: "center", gap: 6, paddingHorizontal: 9, borderRadius: 10, backgroundColor: "rgba(180,214,199,0.1)", borderWidth: 1, borderColor: "rgba(180,214,199,0.22)" },
  localStatusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: APP_COLORS.mint },
  localStatusText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  modeGrid: { flexDirection: arabicRow(), gap: 8, paddingVertical: 2, paddingHorizontal: 1 },
  modeCard: { width: 124, minHeight: 76, padding: 8, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.05)", borderWidth: 1, borderColor: "rgba(255,248,231,0.12)" },
  modeCardActive: { backgroundColor: "rgba(227,179,65,0.15)", borderColor: APP_COLORS.gold },
  modeIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.13)" },
  modeIconActive: { backgroundColor: APP_COLORS.gold },
  modeLabel: { color: APP_COLORS.cream, fontSize: 10.5, lineHeight: 12, fontWeight: "900", textAlign: "center", writingDirection: "rtl", marginTop: 4 },
  modeLabelActive: { color: APP_COLORS.goldPale },
  modeActiveLine: { position: "absolute", bottom: 0, right: 8, left: 8, height: 2, borderRadius: 1, backgroundColor: APP_COLORS.gold },
  title: { color: APP_COLORS.cream, fontSize: 29, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  subtitle: { color: APP_COLORS.mint, fontSize: 13, lineHeight: 19, textAlign: "right", marginTop: 3, marginBottom: 14, writingDirection: "rtl" },
  tabBar: {
    flexDirection: arabicRow(),
    gap: 8,
    paddingVertical: 2,
  },
  tabButton: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: "rgba(22,98,74,0.75)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
  },
  tabButtonActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 3,
  },
  tabText: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "700",
    writingDirection: "rtl",
  },
  tabTextActive: {
    color: APP_COLORS.night,
    fontWeight: "900",
  },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  workspaceHeader: { flexDirection: arabicRow(), alignItems: "flex-end", justifyContent: "space-between", marginBottom: 12 },
  workspaceTitleWrap: { flexDirection: arabicRow(), alignItems: "center", gap: 10 },
  workspaceKickerBar: { width: 4, height: 26, borderRadius: 2, backgroundColor: APP_COLORS.gold },
  workspaceKicker: { color: APP_COLORS.goldPale, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  workspaceTitle: { color: APP_COLORS.cream, fontSize: 23, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl", marginTop: 2 },
  workspaceHint: { color: APP_COLORS.mint, fontSize: 10, writingDirection: "rtl" },
  snapshotGrid: { flexDirection: arabicRow(), gap: 8, marginBottom: 14 },
  snapshotItem: { flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: "rgba(227,179,65,0.11)", borderWidth: 1, borderColor: "rgba(227,179,65,0.28)" },
  snapshotValue: { color: APP_COLORS.goldPale, fontSize: 20, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  snapshotLabel: { color: APP_COLORS.mint, fontSize: 10, writingDirection: "rtl", marginTop: 2 },
  previewSurface: { minHeight: 168, borderRadius: 18, padding: 14, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,248,231,0.18)" },
  previewHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between" },
  previewTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  previewSubtitle: { color: APP_COLORS.mint, fontSize: 10, textAlign: "right", writingDirection: "rtl", marginTop: 2 },
  previewLive: { flexDirection: arabicRow(), alignItems: "center", gap: 5, paddingHorizontal: 8, minHeight: 26, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.18)" },
  previewLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: APP_COLORS.gold },
  previewLiveText: { color: APP_COLORS.goldPale, fontSize: 9, fontWeight: "800", writingDirection: "rtl" },
  previewTable: { flex: 1, minHeight: 92, marginTop: 12, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.18)", alignItems: "center", justifyContent: "center" },
  previewCenter: { width: 62, height: 62, borderRadius: 31, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.16)", borderWidth: 1, borderColor: APP_COLORS.gold },
  previewCenterText: { color: APP_COLORS.goldPale, fontSize: 24, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  previewCenterCaption: { color: APP_COLORS.mint, fontSize: 9, writingDirection: "rtl" },
  previewCards: { position: "absolute", bottom: 10, flexDirection: arabicRow(), gap: 6, opacity: 0.82 },
  section: { backgroundColor: APP_COLORS.pine, borderRadius: 20, padding: 16, marginTop: 14 },
  sectionTitle: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "800", fontFamily: APP_FONTS.bold, textAlign: "right", marginBottom: 13, writingDirection: "rtl" },
  choiceRow: { flexDirection: arabicRow(), gap: 8 },
  timerChoiceRow: { flexDirection: arabicRow(), gap: 7 },
  choice: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", alignItems: "center", justifyContent: "center" },
  choiceActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  choiceText: { color: APP_COLORS.mintPale, fontWeight: "700", fontSize: 12, writingDirection: "rtl" },
  choiceTextActive: { color: APP_COLORS.night },
   curveDescription: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 10, writingDirection: "rtl" },
  personaOptionTextActive: { color: APP_COLORS.night },
  pressed: { transform: [{ scale: 0.965 }], opacity: 0.82, elevation: 1, shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,248,231,0.12)" },
  toggleText: { flex: 1, alignItems: "flex-end" },
  toggleLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  toggleDescription: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right", marginTop: 2, writingDirection: "rtl" },
  themePackGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "flex-start" },
  themePackCard: { width: "47%", borderRadius: 14, padding: 10, borderWidth: 2, alignItems: "center", gap: 8 },
  themePackTable: { width: "100%", borderRadius: 22, borderWidth: 2, paddingVertical: 10, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-evenly" },
  themePackFaces: { flexDirection: "row", gap: 4 },
  themePackFace: { width: 16, height: 22, borderRadius: 3, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  themePackLabel: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  themePackLabelActive: { color: APP_COLORS.cream },
  lockedOption: { opacity: 0.55 },
  lockText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "700", writingDirection: "rtl", textAlign: "center" },
  cosmeticGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8, justifyContent: "flex-start" },
  cosmeticOption: { width: "30%", minHeight: 96, borderRadius: 12, padding: 8, borderWidth: 2, borderColor: "transparent", backgroundColor: "rgba(0,0,0,0.18)", alignItems: "center", gap: 6 },
  cosmeticOptionActive: { borderColor: APP_COLORS.gold },
  cosmeticLabel: { color: APP_COLORS.mintPale, fontSize: 12, fontWeight: "800", writingDirection: "rtl", textAlign: "center" },
  framePreview: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: "rgba(180,214,199,0.3)", backgroundColor: APP_COLORS.deepGreen },
  note: { backgroundColor: "rgba(227,179,65,0.13)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)", borderRadius: 18, padding: 15, marginTop: 16 },
  noteTitle: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  noteText: { color: APP_COLORS.mintPale, fontSize: 13, lineHeight: 20, textAlign: "right", marginTop: 5, writingDirection: "rtl" },
});

const diagnosticStyles = StyleSheet.create({
  status: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "800", textAlign: "right", marginTop: 12, writingDirection: "rtl" },
  latest: { color: APP_COLORS.mintPale, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 8, writingDirection: "rtl" },
  actions: { flexDirection: arabicRow(), gap: 8, marginTop: 12 },
  action: { flex: 1, minHeight: 39, borderWidth: 1, borderColor: "rgba(255,248,231,0.28)", borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  actionText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  destructiveAction: { borderColor: "rgba(245,152,146,0.62)", marginTop: 8, alignSelf: "flex-end", paddingHorizontal: 16 },
  destructiveText: { color: APP_COLORS.dangerSoft },
  disabledAction: { opacity: 0.45 },
  notice: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 10, writingDirection: "rtl" },
});
