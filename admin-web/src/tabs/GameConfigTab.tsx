import { useEffect, useState } from "react";

import {
  parseBlockedWordsDraft,
  resolveActiveXpMultiplier,
  type GameAdminConfig,
} from "../../../shared/game-admin-config";
import { Modal } from "../components/Modal";
import { ScopeBadge, type SettingScope } from "../components/ScopeBadge";
import { SubTabBar } from "../components/SubTabBar";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { formatDate } from "../lib/format";
import type { AdminJumpRequest } from "../lib/quick-search";
import type { SeasonList } from "../lib/trpc";
import type { UiSubTab } from "./UiBrandingTab";

export type ConfigSubTab = "operations" | "gameplay" | "eventsRooms";

const CONFIG_SUB_TABS: readonly { id: ConfigSubTab; label: string }[] = [
  { id: "operations", label: "التشغيل والصيانة" },
  { id: "gameplay", label: "اللعب والخصوم" },
  { id: "eventsRooms", label: "الفعاليات والغرف" },
];

const XP_MULTIPLIERS: { value: GameAdminConfig["events"]["xpMultiplier"]; label: string }[] = [
  { value: 1, label: "×1 (بدون مضاعف)" },
  { value: 1.25, label: "×1.25" },
  { value: 1.5, label: "×1.5" },
  { value: 2, label: "×2" },
];

const TARGET_SCORES: (31 | 41 | 61)[] = [31, 41, 61];
const TURN_TIMERS: (0 | 30 | 45 | 60)[] = [0, 30, 45, 60];
const AI_LEVELS: GameAdminConfig["defaults"]["aiLevel"][] = ["مبتدئ", "متوازن", "خبير"];
const AI_STYLES: GameAdminConfig["defaults"]["aiStyle"][] = ["حذر", "متوازن", "مبادر"];
const APP_THEME_LABELS: Record<GameAdminConfig["defaults"]["appTheme"], string> = {
  emerald: "الزمرّد الملكي",
  sapphire: "الكحلي الملكي",
  ishraqa: "إشراقة",
};
const TABLE_PACK_LABELS: Record<GameAdminConfig["defaults"]["themePack"], string> = {
  classic: "كلاسيكي",
  cafe: "مقهى",
  midnight: "منتصف الليل",
  majesty: "ملكي",
  ishraqa: "إشراقة المشمسة",
};
const ANIMATION_SPEEDS: GameAdminConfig["defaults"]["animationSpeed"][] = ["هادئة", "متوازنة", "سريعة"];
const CHAT_DENSITIES: GameAdminConfig["defaults"]["chatDensity"][] = ["هادئ", "متوازن", "حيوي"];
const ANNOUNCEMENT_TONES: { value: GameAdminConfig["announcement"]["tone"]; label: string }[] = [
  { value: "gold", label: "ذهبي" },
  { value: "theme", label: "بلون الهوية (تلقائي)" },
  { value: "emerald", label: "زمردي" },
  { value: "sapphire", label: "كحلي ملكي" },
  { value: "ishraqa", label: "إشراقة" },
  { value: "warning", label: "تحذيري" },
];
const SOUND_PROFILES: GameAdminConfig["defaults"]["soundProfile"][] = ["هادئة", "متوازنة", "بارزة"];

export interface GameConfigTabProps {
  config: GameAdminConfig;
  configVersion: number;
  configUpdatedAt: Date | string | null;
  seasons: SeasonList;
  blockedWordsDraft: string;
  maxRoomsDraft: string;
  shortCodeTtlDraft: string;
  chatMinIntervalDraft: string;
  chatMaxWindowDraft: string;
  busy: boolean;
  jumpRequest?: AdminJumpRequest | null;
  onChangeConfig: (updater: (current: GameAdminConfig) => GameAdminConfig) => void;
  onChangeBlockedWordsDraft: (next: string) => void;
  onChangeMaxRoomsDraft: (next: string) => void;
  onChangeShortCodeTtlDraft: (next: string) => void;
  onChangeChatMinIntervalDraft: (next: string) => void;
  onChangeChatMaxWindowDraft: (next: string) => void;
  onSave: () => void;
  onStartSeason: (name: string) => Promise<void>;
  onOpenUiBranding: (subTab?: UiSubTab) => void;
  onOpenAudioDefaults: () => void;
}

function isConfigSubTab(value?: string): value is ConfigSubTab {
  return value === "operations" || value === "gameplay" || value === "eventsRooms";
}

export function GameConfigTab({
  config,
  configVersion,
  configUpdatedAt,
  seasons,
  blockedWordsDraft,
  maxRoomsDraft,
  shortCodeTtlDraft,
  chatMinIntervalDraft,
  chatMaxWindowDraft,
  busy,
  jumpRequest,
  onChangeConfig,
  onChangeBlockedWordsDraft,
  onChangeMaxRoomsDraft,
  onChangeShortCodeTtlDraft,
  onChangeChatMinIntervalDraft,
  onChangeChatMaxWindowDraft,
  onSave,
  onStartSeason,
  onOpenUiBranding,
  onOpenAudioDefaults,
}: GameConfigTabProps) {
  const [subTab, setSubTab] = useState<ConfigSubTab>(() =>
    isConfigSubTab(jumpRequest?.subTab) ? jumpRequest.subTab : "operations",
  );
  const [seasonName, setSeasonName] = useState("");
  const [seasonConfirmOpen, setSeasonConfirmOpen] = useState(false);

  useEffect(() => {
    if (!jumpRequest) return;
    if (isConfigSubTab(jumpRequest.subTab)) {
      setSubTab(jumpRequest.subTab);
    }
    if (!jumpRequest.sectionId) return;
    const targetId = jumpRequest.sectionId;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("adm-jump-highlight");
      window.setTimeout(() => el.classList.remove("adm-jump-highlight"), 1800);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpRequest]);

  const updateMaintenance = <K extends keyof GameAdminConfig["maintenance"]>(
    key: K,
    value: GameAdminConfig["maintenance"][K],
  ) => onChangeConfig((cur) => ({ ...cur, maintenance: { ...cur.maintenance, [key]: value } }));

  const updateAnnouncement = <K extends keyof GameAdminConfig["announcement"]>(
    key: K,
    value: GameAdminConfig["announcement"][K],
  ) => onChangeConfig((cur) => ({ ...cur, announcement: { ...cur.announcement, [key]: value } }));

  const updateFeature = (key: keyof GameAdminConfig["features"], value: boolean) =>
    onChangeConfig((cur) => ({ ...cur, features: { ...cur.features, [key]: value } }));

  const updateDefault = <K extends keyof GameAdminConfig["defaults"]>(
    key: K,
    value: GameAdminConfig["defaults"][K],
  ) => onChangeConfig((cur) => ({ ...cur, defaults: { ...cur.defaults, [key]: value } }));

  const updateEvents = <K extends keyof GameAdminConfig["events"]>(
    key: K,
    value: GameAdminConfig["events"][K],
  ) => onChangeConfig((cur) => ({ ...cur, events: { ...cur.events, [key]: value } }));

  const applyEventQuickRange = (kind: "day" | "weekend") => {
    const start = new Date();
    const end = new Date(start.getTime());
    if (kind === "day") {
      end.setTime(start.getTime() + 24 * 60 * 60 * 1000);
    } else {
      end.setDate(start.getDate() + ((7 - start.getDay()) % 7));
      end.setHours(23, 59, 59, 0);
    }
    onChangeConfig((cur) => ({
      ...cur,
      events: { ...cur.events, startsAt: start.toISOString(), endsAt: end.toISOString() },
    }));
  };

  const eventPreview = resolveActiveXpMultiplier(config.events);
  const currentSeason = seasons.find((s) => !s.endedAt);

  return (
    <div className="adm-stack">
      <SubTabBar
        items={CONFIG_SUB_TABS}
        activeId={subTab}
        onSelect={(id) => setSubTab(id as ConfigSubTab)}
        ariaLabel="أقسام إعدادات اللعبة"
      />

      {/* ═════════ التبويب الفرعي 1: التشغيل والصيانة ═════════ */}
      {subTab === "operations" ? (
        <>
          <section id="sec-maintenance" className="adm-card">
            <h2 className="adm-card-title">الصيانة والإعلان العام</h2>
            <ToggleSwitch
              label="وضع الصيانة"
              description="يحجب التطبيق عن المشتركين ويعرض رسالة الصيانة؛ المشرفون يستمرون بالدخول."
              scopeBadge="live"
              checked={config.maintenance.enabled}
              onChange={(val) => updateMaintenance("enabled", val)}
            />
            <label className="adm-field">
              <span className="adm-sub-label">رسالة الصيانة</span>
              <textarea
                className="adm-textarea"
                maxLength={300}
                placeholder="نجري صيانة سريعة لتحسين تجربة اللعب…"
                value={config.maintenance.message}
                onChange={(e) => updateMaintenance("message", e.target.value)}
              />
            </label>
            <div className="adm-grid-2">
              <label className="adm-field">
                <span className="adm-sub-label">بدء الصيانة المجدولة (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-25T18:00:00Z"
                  value={config.maintenance.startsAt ?? ""}
                  onChange={(e) => updateMaintenance("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span className="adm-sub-label">انتهاء الصيانة المجدولة (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-25T20:00:00Z"
                  value={config.maintenance.endsAt ?? ""}
                  onChange={(e) => updateMaintenance("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
            </div>
            <div>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busy}
                onClick={() => {
                  updateMaintenance("startsAt", null);
                  updateMaintenance("endsAt", null);
                }}
              >
                مسح جدولة الصيانة
              </button>
            </div>

            <div className="adm-divider" />

            <ToggleSwitch
              label="إظهار الإعلان العام"
              description="يعرض شريط إعلان في الشاشة الرئيسية لجميع اللاعبين."
              scopeBadge="live"
              checked={config.announcement.enabled}
              onChange={(val) => updateAnnouncement("enabled", val)}
            />
            <label className="adm-field">
              <span className="adm-sub-label">عنوان الإعلان</span>
              <input
                className="adm-input"
                maxLength={80}
                placeholder="عنوان قصير (اختياري)"
                value={config.announcement.title}
                onChange={(e) => updateAnnouncement("title", e.target.value)}
              />
            </label>
            <label className="adm-field">
              <span className="adm-sub-label">نص الإعلان</span>
              <textarea
                className="adm-textarea"
                maxLength={280}
                placeholder="نص الإعلان الذي يظهر للاعبين…"
                value={config.announcement.message}
                onChange={(e) => updateAnnouncement("message", e.target.value)}
              />
            </label>
            <div className="adm-field">
              <span className="adm-sub-label">لون الإعلان</span>
              <div className="adm-chip-row">
                {ANNOUNCEMENT_TONES.map((tone) => (
                  <button
                    key={tone.value}
                    type="button"
                    className={`adm-chip${config.announcement.tone === tone.value ? " adm-chip-active" : ""}`}
                    onClick={() => updateAnnouncement("tone", tone.value)}
                  >
                    {tone.label}
                  </button>
                ))}
              </div>
            </div>
            <ToggleSwitch
              label="يسمح بإغلاق الإعلان"
              description="عند التفعيل يستطيع اللاعب إغلاق الإعلان؛ إيقافه يجعله ثابتًا."
              checked={config.announcement.dismissible}
              onChange={(val) => updateAnnouncement("dismissible", val)}
            />
            <div className="adm-grid-2">
              <label className="adm-field">
                <span className="adm-sub-label">بدء الإعلان المجدول (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-25T18:00:00Z"
                  value={config.announcement.startsAt ?? ""}
                  onChange={(e) => updateAnnouncement("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span className="adm-sub-label">انتهاء الإعلان المجدول (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-28T23:59:59Z"
                  value={config.announcement.endsAt ?? ""}
                  onChange={(e) => updateAnnouncement("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
            </div>
            <div className="adm-row-between">
              <span className="adm-hint">
                المعرّف الحالي: <span className="adm-ltr">{config.announcement.id}</span>
              </span>
              <div className="adm-actions-wrap">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    updateAnnouncement("startsAt", null);
                    updateAnnouncement("endsAt", null);
                  }}
                >
                  مسح الجدولة
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  disabled={busy}
                  onClick={() => updateAnnouncement("id", `ann-${Date.now().toString(36)}`)}
                >
                  توليد معرّف جديد
                </button>
              </div>
            </div>
          </section>

          <section id="sec-features" className="adm-card">
            <h2 className="adm-card-title">أوضاع اللعبة والميزات</h2>
            <ToggleSwitch
              label="تفعيل الغرف الشبكية"
              description="يسمح بإنشاء غرف اللعب الجماعي عبر LAN وWebRTC."
              scopeBadge="live"
              checked={config.features.networkRoomsEnabled}
              onChange={(v) => updateFeature("networkRoomsEnabled", v)}
            />
            <ToggleSwitch
              label="مزامنة الشريك المخصص"
              description="يتحكم في حفظ وحذف الشركاء المخصصين على السحابة."
              scopeBadge="live"
              checked={config.features.customPartnerSyncEnabled}
              onChange={(v) => updateFeature("customPartnerSyncEnabled", v)}
            />
            <ToggleSwitch
              label="تدريب الشريك المخصص"
              description="يتحكم في إتاحة ميزة التدريب السريع للشريك المخصص."
              scopeBadge="live"
              checked={config.features.customPartnerTrainingEnabled}
              onChange={(v) => updateFeature("customPartnerTrainingEnabled", v)}
            />
            <ToggleSwitch
              label="رحلة المجلس"
              description="يتحكم في إتاحة طور الحملة (رحلة المجلس) من الشاشة الرئيسية."
              scopeBadge="live"
              checked={config.features.campaignEnabled}
              onChange={(v) => updateFeature("campaignEnabled", v)}
            />
            <ToggleSwitch
              label="لغز اليوم"
              description="يتحكم في إظهار بطاقة لغز اليوم في الشاشة الرئيسية."
              scopeBadge="live"
              checked={config.features.dailyPuzzlesEnabled}
              onChange={(v) => updateFeature("dailyPuzzlesEnabled", v)}
            />
            <ToggleSwitch
              label="لوحة المتصدرين"
              description="يتحكم في إتاحة الترتيب العالمي للاعبين."
              scopeBadge="live"
              checked={config.features.leaderboardEnabled}
              onChange={(v) => updateFeature("leaderboardEnabled", v)}
            />
            <ToggleSwitch
              label="دردشة الأصدقاء في الغرف"
              description="يتحكم في إدخال رسائل الأصدقاء داخل الغرف الجماعية فقط."
              scopeBadge="live"
              checked={config.features.roomChatEnabled}
              onChange={(v) => updateFeature("roomChatEnabled", v)}
            />
            <div className="adm-theme-link-row">
              <div className="adm-theme-link-info">
                <span className="adm-sub-label">مفاتيح التسجيل والدخول كضيف وبوابة الترحيب</span>
                <p className="adm-hint">
                  نُقلت مع إعدادات بوابة الترحيب ونموذج التسجيل لتكون في مكان واحد.
                </p>
              </div>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                onClick={() => onOpenUiBranding("bootAuth")}
              >
                فتح «التحميل والدخول»
              </button>
            </div>
          </section>
        </>
      ) : null}

      {/* ═════════ التبويب الفرعي 2: اللعب والخصوم ═════════ */}
      {subTab === "gameplay" ? (
        <>
          <section className="adm-card">
            <div className="adm-theme-link-row">
              <div className="adm-theme-link-info">
                <span className="adm-sub-label">هوية التطبيق الافتراضية وطاولة اللعب والبطاقات</span>
                <div className="adm-theme-link-value">
                  <span>{APP_THEME_LABELS[config.defaults.appTheme]}</span>
                  <span className="adm-badge adm-badge-neutral">
                    الطاولة: {TABLE_PACK_LABELS[config.defaults.themePack]}
                  </span>
                  <span className="adm-badge adm-badge-gold">
                    {!config.ui.appThemePolicy.allowPlayerSwitch
                      ? "مفروضة على جميع اللاعبين"
                      : "يسمح للاعبين بالتبديل"}
                  </span>
                </div>
              </div>
              <div className="adm-actions-wrap">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() => onOpenUiBranding("tableCards")}
                >
                  تعديل من تبويب «الواجهات والمظهر»
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={onOpenAudioDefaults}
                >
                  افتراضيات الصوت والموسيقى
                </button>
              </div>
            </div>
            <div className="adm-scope-legend">
              <div className="adm-label-with-badge">
                <ScopeBadge scope="live" />
                <span className="adm-hint">
                  الخيارات الـ14 المخفية عن اللاعبين العاديين تُفرض حيًا فور الحفظ.
                </span>
              </div>
              <div className="adm-label-with-badge">
                <ScopeBadge scope="default" />
                <span className="adm-hint">
                  قيمة افتراضية لأول فتح فقط مع بقاء حرية التغيير للاعب.
                </span>
              </div>
            </div>
          </section>

          <section id="sec-gameplay-rules" className="adm-card">
            <h2 className="adm-card-title">قواعد اللعب والذكاء الاصطناعي</h2>
            <ChipGroup
              label="هدف المباراة الافتراضي"
              scopeBadge="default"
              options={TARGET_SCORES.map((s) => ({ value: s, label: `${s}` }))}
              value={config.defaults.targetScore}
              onChange={(v) => updateDefault("targetScore", v)}
            />
            <ChipGroup
              label="مؤقت الدور الافتراضي (ثانية)"
              scopeBadge="default"
              options={TURN_TIMERS.map((s) => ({ value: s, label: s === 0 ? "بلا مؤقت" : `${s} ث` }))}
              value={config.defaults.turnTimerSeconds}
              onChange={(v) => updateDefault("turnTimerSeconds", v)}
            />
            <ChipGroup
              label="مستوى الذكاء الاصطناعي الافتراضي"
              scopeBadge="default"
              options={AI_LEVELS.map((l) => ({ value: l, label: l }))}
              value={config.defaults.aiLevel}
              onChange={(v) => updateDefault("aiLevel", v)}
            />
            <ChipGroup
              label="أسلوب الذكاء الاصطناعي"
              scopeBadge="live"
              options={AI_STYLES.map((s) => ({ value: s, label: s }))}
              value={config.defaults.aiStyle}
              onChange={(v) => updateDefault("aiStyle", v)}
            />
          </section>

          <section id="sec-motion-haptics" className="adm-card">
            <h2 className="adm-card-title">الحركة والاهتزازات</h2>
            <ChipGroup
              label="سرعة الحركات الافتراضية"
              scopeBadge="default"
              options={ANIMATION_SPEEDS.map((s) => ({ value: s, label: s }))}
              value={config.defaults.animationSpeed}
              onChange={(v) => updateDefault("animationSpeed", v)}
            />
            <ToggleSwitch
              label="تقليل الحركة"
              description="يقلل المؤثرات الحركية داخل اللعبة للاعبين الجدد."
              scopeBadge="default"
              checked={config.defaults.reduceMotion}
              onChange={(v) => updateDefault("reduceMotion", v)}
            />
            <ToggleSwitch
              label="تفعيل الاهتزازات افتراضيًا"
              description="اهتزازات اللمس العامة على الأجهزة الداعمة."
              scopeBadge="default"
              checked={config.defaults.hapticsEnabled}
              onChange={(v) => updateDefault("hapticsEnabled", v)}
            />
            <ToggleSwitch
              label="اهتزاز حسم العقد"
              description="اهتزاز مستقل عند نجاح أو كسر العقد."
              scopeBadge="live"
              checked={config.defaults.contractHapticsEnabled}
              onChange={(v) => updateDefault("contractHapticsEnabled", v)}
            />
            <ChipGroup
              label="شدة اهتزاز العقد"
              scopeBadge="live"
              options={SOUND_PROFILES.map((s) => ({ value: s, label: s }))}
              value={config.defaults.contractHapticsStrength}
              onChange={(v) => updateDefault("contractHapticsStrength", v)}
            />
          </section>

          <section id="sec-table-hud-chat" className="adm-card">
            <h2 className="adm-card-title">عناصر الطاولة المساعدة والدردشة</h2>
            <ToggleSwitch
              label="إظهار مؤشر قوة اليد"
              description="يعرض تلميح قوة اليد أثناء المزايدة لجميع اللاعبين العاديين."
              scopeBadge="live"
              checked={config.defaults.showStrengthIndicator}
              onChange={(v) => updateDefault("showStrengthIndicator", v)}
            />
            <ToggleSwitch
              label="إظهار بطاقات ملفات الخصوم"
              description="يعرض اسم وشخصية كل خصم على الطاولة."
              scopeBadge="live"
              checked={config.defaults.showOpponentProfileCards}
              onChange={(v) => updateDefault("showOpponentProfileCards", v)}
            />
            <ToggleSwitch
              label="إشعار انتقال اللطشة التلقائي"
              description="يعرض تنبيه الانتقال التلقائي بعد حسم اللمّة."
              scopeBadge="live"
              checked={config.defaults.showTrickAdvanceNotice}
              onChange={(v) => updateDefault("showTrickAdvanceNotice", v)}
            />
            <ChipGroup
              label="كثافة حوار الشخصيات الافتراضية"
              scopeBadge="default"
              options={CHAT_DENSITIES.map((d) => ({ value: d, label: d }))}
              value={config.defaults.chatDensity}
              onChange={(v) => updateDefault("chatDensity", v)}
            />
            <ToggleSwitch
              label="تموضع فقاعات الدردشة الديناميكي"
              description="يغيّر مكان ظهور فقاعات الدردشة حول اللاعبين."
              scopeBadge="live"
              checked={config.defaults.dynamicBubblePlacement}
              onChange={(v) => updateDefault("dynamicBubblePlacement", v)}
            />
          </section>
        </>
      ) : null}

      {/* ═════════ التبويب الفرعي 3: الفعاليات والغرف ═════════ */}
      {subTab === "eventsRooms" ? (
        <>
          <section id="sec-xp-events" className="adm-card">
            <h2 className="adm-card-title">مضاعف الخبرة والفعاليات</h2>
            <ChipGroup
              label="مضاعف الخبرة"
              options={XP_MULTIPLIERS}
              value={config.events.xpMultiplier}
              onChange={(v) => updateEvents("xpMultiplier", v)}
            />
            <label className="adm-field">
              <span className="adm-sub-label">عنوان الفعالية</span>
              <input
                className="adm-input"
                maxLength={80}
                placeholder="مثال: سهرة الجمعة"
                value={config.events.label}
                onChange={(e) => updateEvents("label", e.target.value)}
              />
            </label>
            <div className="adm-grid-2">
              <label className="adm-field">
                <span className="adm-sub-label">بدء الفعالية (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-25T18:00:00Z"
                  value={config.events.startsAt ?? ""}
                  onChange={(e) => updateEvents("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span className="adm-sub-label">انتهاء الفعالية (ISO، اختياري)</span>
                <input
                  className="adm-input adm-ltr"
                  placeholder="2026-12-28T23:59:59Z"
                  value={config.events.endsAt ?? ""}
                  onChange={(e) => updateEvents("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
                />
              </label>
            </div>
            <div className="adm-actions-wrap">
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busy}
                onClick={() => applyEventQuickRange("day")}
              >
                24 ساعة
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busy}
                onClick={() => applyEventQuickRange("weekend")}
              >
                نهاية الأسبوع
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={busy}
                onClick={() => {
                  updateEvents("startsAt", null);
                  updateEvents("endsAt", null);
                }}
              >
                مسح التواريخ
              </button>
            </div>
            {eventPreview.active ? (
              <div className="adm-banner adm-banner-notice">
                <span>
                  الفعالية نشطة الآن: مضاعف خبرة ×{eventPreview.multiplier}
                  {eventPreview.label ? ` — ${eventPreview.label}` : ""}
                </span>
              </div>
            ) : null}
          </section>

          <section id="sec-seasons" className="adm-card">
            <h2 className="adm-card-title">مواسم لوحة المتصدرين</h2>
            <p className="adm-hint">
              {currentSeason
                ? `الموسم الحالي: ${currentSeason.name} · بدأ ${formatDate(currentSeason.startedAt)}`
                : "لا يوجد موسم مفتوح حاليًا."}
            </p>
            <div className="adm-input-row">
              <input
                className="adm-input"
                maxLength={80}
                placeholder="اسم الموسم الجديد، مثال: موسم رمضان"
                value={seasonName}
                onChange={(e) => setSeasonName(e.target.value)}
              />
              <button
                type="button"
                className="adm-btn adm-btn-primary adm-btn-sm"
                disabled={busy || seasonName.trim().length === 0}
                onClick={() => setSeasonConfirmOpen(true)}
              >
                بدء موسم جديد
              </button>
            </div>
            {seasons.length === 0 ? (
              <p className="adm-empty">لا توجد مواسم مسجّلة بعد.</p>
            ) : (
              <div className="adm-stack">
                {seasons.map((season) => (
                  <div key={season.id} className="adm-item-box">
                    <div className="adm-row-between">
                      <span className="adm-audit-title">{season.name}</span>
                      <span className={`adm-badge ${season.endedAt ? "adm-badge-neutral" : "adm-badge-active"}`}>
                        {season.endedAt ? `أُغلق ${formatDate(season.endedAt)}` : "مفتوح"}
                      </span>
                    </div>
                    <p className="adm-hint">
                      بدأ {formatDate(season.startedAt)} · أرشيف أعلى {season.topSnapshot.length} متصدرًا
                    </p>
                    {season.topSnapshot.length > 0 ? (
                      <div className="adm-audit-details">
                        {season.topSnapshot
                          .slice(0, 3)
                          .map((entry) => `${entry.rank}. ${entry.displayName}`)
                          .join(" · ")}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section id="sec-room-limits" className="adm-card">
            <h2 className="adm-card-title">حدود الغرف</h2>
            <p className="adm-hint">
              الحد الأقصى لإجمالي الغرف النشطة (WS + LAN + RTC) — عند بلوغه ترفض بوابتا إنشاء الغرف الطلبات الجديدة برسالة «حاول بعد قليل».
            </p>
            <div className="adm-grid-2">
              <label className="adm-field">
                <span className="adm-sub-label">الحد الأقصى للغرف النشطة (1–1000)</span>
                <input
                  className="adm-input adm-ltr"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="1000"
                  value={maxRoomsDraft}
                  onChange={(e) => onChangeMaxRoomsDraft(e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span className="adm-sub-label">عمر رمز الدعوة القصير بالدقائق (5–180)</span>
                <input
                  className="adm-input adm-ltr"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="30"
                  value={shortCodeTtlDraft}
                  onChange={(e) => onChangeShortCodeTtlDraft(e.target.value)}
                />
              </label>
            </div>
            <p className="adm-hint">يُطبَّق عمر الرمز الجديد فورًا على كل غرفة جديدة تُنشأ.</p>
          </section>

          <section id="sec-chat-mod" className="adm-card">
            <h2 className="adm-card-title">إشراف دردشة الأصدقاء</h2>
            <p className="adm-hint">
              كلمات محظورة تُرفض رسائل الأصدقاء التي تحويها — مع مراعاة التشكيل والتطويل وتبديل أ/إ/آ وة/ه وى/ي. المرسِل يبقى في الغرفة.
            </p>
            <label className="adm-field">
              <span className="adm-sub-label">
                الكلمات المحظورة ({parseBlockedWordsDraft(blockedWordsDraft).length} / 200)
              </span>
              <textarea
                className="adm-textarea"
                rows={4}
                placeholder="كلمة في كل سطر أو مفصولة بفاصلة"
                value={blockedWordsDraft}
                onChange={(e) => onChangeBlockedWordsDraft(e.target.value)}
              />
            </label>
            <div className="adm-grid-2">
              <label className="adm-field">
                <span className="adm-sub-label">أدنى فاصل بين رسالتين بالمللي ثانية (500–15000)</span>
                <input
                  className="adm-input adm-ltr"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="1500"
                  value={chatMinIntervalDraft}
                  onChange={(e) => onChangeChatMinIntervalDraft(e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span className="adm-sub-label">أقصى رسائل في النافذة (1–20)</span>
                <input
                  className="adm-input adm-ltr"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="5"
                  value={chatMaxWindowDraft}
                  onChange={(e) => onChangeChatMaxWindowDraft(e.target.value)}
                />
              </label>
            </div>
          </section>
        </>
      ) : null}

      <section className="adm-card">
        <div className="adm-row-between">
          <span className="adm-hint">
            النسخة v{configVersion} · آخر تحديث: {formatDate(configUpdatedAt)}
          </span>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
            {busy ? "جارٍ الحفظ…" : "حفظ إعدادات اللعبة"}
          </button>
        </div>
      </section>

      <Modal
        open={seasonConfirmOpen}
        title={`بدء موسم جديد: ${seasonName.trim()}`}
        onClose={() => setSeasonConfirmOpen(false)}
      >
        <p className="adm-hint">
          سيتم أرشفة أعلى 25 متصدرًا حاليًا في هذا الموسم وإغلاق الموسم الحالي إن وُجد. لن يُحذف تقدّم أي لاعب ولا أوسمته ولا إطاراته.
        </p>
        <div className="adm-modal-footer">
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            onClick={() => setSeasonConfirmOpen(false)}
          >
            تراجع
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy}
            onClick={() => {
              const name = seasonName.trim();
              setSeasonConfirmOpen(false);
              if (!name) return;
              setSeasonName("");
              void onStartSeason(name);
            }}
          >
            تأكيد بدء الموسم
          </button>
        </div>
      </Modal>
    </div>
  );
}

function ChipGroup<T extends string | number>({
  label,
  options,
  value,
  scopeBadge,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  scopeBadge?: SettingScope;
  onChange: (next: T) => void;
}) {
  return (
    <div className="adm-field">
      <div className="adm-label-with-badge">
        <span className="adm-sub-label">{label}</span>
        {scopeBadge ? <ScopeBadge scope={scopeBadge} /> : null}
      </div>
      <div className="adm-chip-row">
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            className={`adm-chip${value === opt.value ? " adm-chip-active" : ""}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default GameConfigTab;
