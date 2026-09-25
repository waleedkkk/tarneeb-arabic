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
import { AVAILABLE_AI_PERSONAS, getAiPersona, getCustomPersona } from "@/lib/tarneeb/personas";
import { DEFAULT_SETTINGS } from "@/lib/tarneeb/engine";
import { clearDiagnostics, formatDiagnosticReport, readDiagnostics, type DiagnosticEntry } from "@/lib/tarneeb/diagnostics";
import { FONT_THEMES, type AppFontTheme } from "@/lib/tarneeb/font-theme";
import { saveStoredSettings } from "@/lib/tarneeb/storage";
import type { AiLevel, AiPersonaId, AiStyle, AnimationSpeed, CardBackPattern, CardFaceTheme, CardFanCurve, OpponentCardDensity, OpponentPersonaAssignments, SoundProfile, TableTextSize, TableTheme, TurnTimerSeconds } from "@/lib/tarneeb/types";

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
const CARD_BACK_PATTERNS: { value: CardBackPattern; label: string }[] = [
  { value: "royal", label: "ملكي" },
  { value: "navy", label: "شبكي" },
  { value: "emerald", label: "تراثي" },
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
const TURN_TIMER_OPTIONS: { value: TurnTimerSeconds; label: string }[] = [
  { value: 0, label: "معطّل" },
  { value: 30, label: "30 ث" },
  { value: 45, label: "45 ث" },
  { value: 60, label: "60 ث" },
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
const TABLE_THEMES: { value: TableTheme; label: string }[] = [
  { value: "emerald", label: "زمردية" },
  { value: "midnight", label: "ليلية" },
  { value: "sand", label: "رملية" },
];
const CARD_FACE_THEMES: { value: CardFaceTheme; label: string }[] = [
  { value: "ivory", label: "عاجية" },
  { value: "parchment", label: "ورقية" },
  { value: "midnight", label: "داكنة" },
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

export default function SettingsScreen() {
  const { settings, updateSettings, state } = useGame();
  const insets = useSafeAreaInsets();
  const activePartner = getCustomPersona(settings.activePartnerId);
  const resetSettings = () => updateSettings({ ...DEFAULT_SETTINGS });
  const [activeTab, setActiveTab] = useState<SettingsTabId>("game");
  const activeTabConfig = SETTINGS_TABS.find((tab) => tab.id === activeTab);

  const selectOpponentPersona = (seat: 1 | 2 | 3, personaId: AiPersonaId) => {
    const current = settings.opponentPersonas;
    const currentSeat = ([1, 2, 3] as const).find((candidate) => current[candidate] === personaId);
    const next: OpponentPersonaAssignments = { ...current, [seat]: personaId };
    if (currentSeat !== undefined && currentSeat !== seat) next[currentSeat] = current[seat];
    updateSettings({ opponentPersonas: next, opponentSelectionMode: "custom" });
  };

  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <View style={styles.header}>
        <View style={styles.headerTopLine}>
          <View>
            <Text style={styles.title}>الإعدادات</Text>
            <Text style={styles.subtitle}>مركز تحكم واحد لجلستك.</Text>
          </View>
          <View style={styles.localStatus}><View style={styles.localStatusDot} /><Text style={styles.localStatusText}>محفوظ محليًا</Text></View>
        </View>
        <View style={styles.modeGrid}>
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
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { flexGrow: 1, paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        <View style={styles.workspaceHeader}>
          <View><Text style={styles.workspaceKicker}>مساحة التحكم</Text><Text style={styles.workspaceTitle}>{activeTabConfig?.label}</Text></View>
          <Text style={styles.workspaceHint}>{activeTabConfig?.description}</Text>
        </View>
        {/* تبويب 1: اللعب والخصوم */}
        {activeTab === "game" && (
          <>
            <SettingsSnapshot targetScore={settings.targetScore} mode={settings.opponentSelectionMode} timer={settings.turnTimerSeconds} />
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

            <Section title="طريقة اختيار الخصوم">
              <View style={styles.choiceRow}>
                <Choice
                  label="اختيار عشوائي"
                  active={settings.opponentSelectionMode === "random"}
                  onPress={() => updateSettings({ opponentSelectionMode: "random" })}
                />
                <Choice
                  label="التشكيل المختار"
                  active={settings.opponentSelectionMode === "custom"}
                  onPress={() => updateSettings({ opponentSelectionMode: "custom" })}
                />
              </View>
              <Text style={styles.curveDescription}>
                الافتراضي اختيار عشوائي عند بدء المباراة. اختر تشكيلًا محددًا لتثبيت الشخصيات التي تريدها من البداية.
              </Text>
            </Section>

            <Section title="ملخص الإعدادات">
              <Text style={styles.curveDescription}>هدف المباراة: {settings.targetScore} نقطة · الخصوم: {settings.aiLevel} · الأسلوب: {settings.aiStyle}</Text>
              <Text style={styles.curveDescription}>التشكيل: {settings.opponentSelectionMode === "random" ? "عشوائي" : "مختار"} · المؤقت: {settings.turnTimerSeconds === 0 ? "معطل" : `${settings.turnTimerSeconds} ثانية`}</Text>
            </Section>

            {activePartner && (
              <Section title="شريكك النشط">
                <Text style={styles.curveDescription}>{activePartner.name} · {getAiPersona(activePartner.id).description}</Text>
                <Text style={styles.curveDescription}>هذا الشريك يشارك في المباراة القادمة، ويستخدم المقعد 2.</Text>
              </Section>
            )}

            <Section title="تشكيل الخصوم والشريك">
              <Text style={styles.curveDescription}>
                لكل خصم شخصية مستقلة تؤثر في قراراته داخل مستوى الصعوبة المختار. عند اختيار شخصية مستخدمة لمقعد آخر، تتبادل المقعدَين تلقائيًا لتبقى الأسماء فريدة.
              </Text>
              {([1, 2, 3] as const).map((seat) => (
                <OpponentPersonaPicker
                  key={seat}
                  seat={seat}
                  value={settings.opponentPersonas[seat]}
                  onSelect={(personaId) => selectOpponentPersona(seat, personaId)}
                />
              ))}
            </Section>
          </>
        )}

        {/* تبويب 2: المظهر والطاولة */}
        {activeTab === "appearance" && (
          <>
            <AppearancePreview tableTheme={settings.tableTheme} cardBackPattern={settings.cardBackPattern} tableTextSize={settings.tableTextSize} />
            <FontThemeSection />
            <Section title="سطح الطاولة">
              <View style={styles.choiceRow}>
                {TABLE_THEMES.map((theme) => (
                  <Choice
                    key={theme.value}
                    label={theme.label}
                    active={settings.tableTheme === theme.value}
                    onPress={() => updateSettings({ tableTheme: theme.value })}
                  />
                ))}
              </View>
              <Text style={styles.curveDescription}>
                اختر سطحًا زمرديًا تقليديًا أو ليليًا هادئًا أو رمليًا دافئًا. يظهر التغيير فورًا داخل المباراة.
              </Text>
            </Section>

            <Section title="نقش ظهر البطاقات">
              <View style={styles.patternRow}>
                {CARD_BACK_PATTERNS.map((pattern) => (
                  <CardBackChoice
                    key={pattern.value}
                    {...pattern}
                    active={settings.cardBackPattern === pattern.value}
                    onPress={() => updateSettings({ cardBackPattern: pattern.value })}
                  />
                ))}
              </View>
              <Text style={styles.curveDescription}>
                اختر النقش الذي يظهر على أوراق الخصوم. يُطبّق التغيير فورًا ويُحفظ على جهازك.
              </Text>
            </Section>

            <Section title="وجه البطاقات">
              <View style={styles.choiceRow}>
                {CARD_FACE_THEMES.map((theme) => (
                  <Choice
                    key={theme.value}
                    label={theme.label}
                    active={settings.cardFaceTheme === theme.value}
                    onPress={() => updateSettings({ cardFaceTheme: theme.value })}
                  />
                ))}
              </View>
              <Text style={styles.curveDescription}>
                غيّر خلفية وجه أوراقك وتباين أرقامها، مع الحفاظ على وضوح اللونين الأحمر والأسود.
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

function SettingsSnapshot({ targetScore, mode, timer }: { targetScore: number; mode: "random" | "custom"; timer: TurnTimerSeconds }) {
  return <View style={styles.snapshotGrid}><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>{targetScore}</Text><Text style={styles.snapshotLabel}>هدف الجولة</Text></View><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>{mode === "random" ? "عشوائي" : "مختار"}</Text><Text style={styles.snapshotLabel}>التشكيل</Text></View><View style={styles.snapshotItem}><Text style={styles.snapshotValue}>{timer === 0 ? "—" : `${timer}ث`}</Text><Text style={styles.snapshotLabel}>المؤقت</Text></View></View>;
}

function AppearancePreview({ tableTheme, cardBackPattern, tableTextSize }: { tableTheme: TableTheme; cardBackPattern: CardBackPattern; tableTextSize: TableTextSize }) {
  const surface = tableTheme === "midnight" ? "#101A1B" : tableTheme === "sand" ? "#7C5C3B" : APP_COLORS.cardTable;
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

function CardBackChoice({ value, label, active, onPress }: { value: CardBackPattern; label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
       accessibilityRole="radio"
       accessibilityState={{ selected: active }}
       accessibilityLabel={`نقش ظهر البطاقات ${label}`}
      activeOpacity={0.82}
      onPress={onPress}
      style={[styles.patternChoice, active && styles.patternChoiceActive]}
    >
      <CardBack compact pattern={value} />
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function OpponentPersonaPicker({ seat, value, onSelect }: { seat: 1 | 2 | 3; value: AiPersonaId | string; onSelect: (personaId: AiPersonaId) => void }) {
  const persona = getAiPersona(value);
  const seatLabel = seat === 2 ? "شريكك" : seat === 1 ? "الخصم الأيمن" : "الخصم الأيسر";
  return (
    <View style={styles.personaPicker}>
      <View style={styles.personaHeading}>
        <View style={styles.personaAvatar}>
          <Text style={styles.personaAvatarText}>{persona.name.slice(0, 1)}</Text>
        </View>
        <View style={styles.personaCopy}>
          <Text style={styles.personaSeat}>{seatLabel}: {persona.name}</Text>
          <Text style={styles.personaTitle}>{persona.title}</Text>
        </View>
      </View>
      <Text style={styles.personaDescription}>{persona.description}</Text>
      <View style={styles.personaOptions}>
        {AVAILABLE_AI_PERSONAS.map((option) => (
          <TouchableOpacity
            key={option.id}
             accessibilityRole="radio"
             accessibilityState={{ selected: value === option.id }}
             accessibilityLabel={`اختيار شخصية ${option.name}`}
            activeOpacity={0.82}
            onPress={() => onSelect(option.id)}
            style={[styles.personaOption, value === option.id && styles.personaOptionActive]}
          >
            <Text style={[styles.personaOptionText, value === option.id && styles.personaOptionTextActive]}>
              {option.name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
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
         يحذف المباراة والإعدادات والإحصاءات وتطور الشخصيات والتشخيص وذاكرة الأسلوب وسجل الشراكة والشركاء المخصصين من هذا الجهاز. لا يحذف الحساب أو البيانات السحابية.
      </Text>
      {confirming ? (
        <>
          <Text style={styles.curveDescription}>متأكد؟ سيُحذف كل شيء نهائيًا ولا يمكن التراجع.</Text>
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
  localStatus: { minHeight: 30, flexDirection: arabicRow(), alignItems: "center", gap: 6, paddingHorizontal: 9, borderRadius: 10, backgroundColor: "rgba(180,214,199,0.1)", borderWidth: 1, borderColor: "rgba(180,214,199,0.22)" },
  localStatusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: APP_COLORS.mint },
  localStatusText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  modeGrid: { flexDirection: arabicRow(), flexWrap: "nowrap", gap: 6 },
  modeCard: { flex: 1, minWidth: 0, minHeight: 78, padding: 8, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.05)", borderWidth: 1, borderColor: "rgba(255,248,231,0.12)" },
  modeCardActive: { backgroundColor: "rgba(227,179,65,0.15)", borderColor: APP_COLORS.gold },
  modeIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.13)" },
  modeIconActive: { backgroundColor: APP_COLORS.gold },
  modeLabel: { color: APP_COLORS.cream, fontSize: 9, lineHeight: 12, fontWeight: "900", textAlign: "center", writingDirection: "rtl", marginTop: 4 },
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
  workspaceKicker: { color: APP_COLORS.goldPale, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  workspaceTitle: { color: APP_COLORS.cream, fontSize: 20, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl", marginTop: 2 },
  workspaceHint: { color: APP_COLORS.mint, fontSize: 10, writingDirection: "rtl" },
  snapshotGrid: { flexDirection: arabicRow(), gap: 8, marginBottom: 14 },
  snapshotItem: { flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: "rgba(227,179,65,0.11)", borderWidth: 1, borderColor: "rgba(227,179,65,0.28)" },
  snapshotValue: { color: APP_COLORS.goldPale, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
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
  patternRow: { flexDirection: arabicRow(), gap: 8 },
  patternChoice: { flex: 1, minHeight: 76, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 6 },
  patternChoiceActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  choiceText: { color: APP_COLORS.mintPale, fontWeight: "700", fontSize: 12, writingDirection: "rtl" },
  choiceTextActive: { color: APP_COLORS.night },
   curveDescription: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 10, writingDirection: "rtl" },

  personaPicker: { borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.14)", paddingTop: 13, marginTop: 13 },
  personaHeading: { flexDirection: arabicRow(), alignItems: "center", gap: 9 },
  personaAvatar: { width: 31, height: 31, borderRadius: 16, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  personaAvatarText: { color: APP_COLORS.night, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  personaCopy: { flex: 1, alignItems: "flex-end" },
  personaSeat: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  personaTitle: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "700", textAlign: "right", writingDirection: "rtl", marginTop: 1 },
  personaDescription: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 16, textAlign: "right", marginTop: 6, writingDirection: "rtl" },
  personaOptions: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 6, marginTop: 9 },
  personaOption: { minWidth: 54, minHeight: 32, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,248,231,0.24)", alignItems: "center", justifyContent: "center" },
  personaOptionActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  personaOptionText: { color: APP_COLORS.mintPale, fontWeight: "700", fontSize: 11, writingDirection: "rtl" },
  personaOptionTextActive: { color: APP_COLORS.night },
  pressed: { transform: [{ scale: 0.965 }], opacity: 0.82, elevation: 1, shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 } },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,248,231,0.12)" },
  toggleText: { flex: 1, alignItems: "flex-end" },
  toggleLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "700", textAlign: "right", writingDirection: "rtl" },
  toggleDescription: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right", marginTop: 2, writingDirection: "rtl" },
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
