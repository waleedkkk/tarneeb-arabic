import { useEffect, useState } from "react";

import {
  APP_THEME_IDS,
  DEFAULT_GAME_ADMIN_CONFIG,
  HEX_COLOR_RE,
  resolveHomeCustomAssetsForTheme,
  type AppThemeId,
  type FieldRequirement,
  type GameAdminConfig,
} from "../../../shared/game-admin-config";
import { AdminImageField } from "../components/AdminImageField";
import { ToggleSwitch } from "../components/ToggleSwitch";
import type { AdminMediaAssetItem } from "../lib/trpc";

const APP_THEME_META: Record<AppThemeId, { label: string; shortLabel: string; swatch: string }> = {
  emerald: { label: "الزمرّد الملكي", shortLabel: "زمردي", swatch: "#16624a" },
  sapphire: { label: "الكحلي الملكي", shortLabel: "كحلي ملكي", swatch: "#163563" },
  ishraqa: { label: "إشراقة", shortLabel: "إشراقة", swatch: "#FAF4E8" },
};

const PROMO_TONES: { value: GameAdminConfig["ui"]["home"]["promoCard"]["tone"]; label: string }[] = [
  { value: "gold", label: "ذهبي" },
  { value: "theme", label: "بلون الهوية (تلقائي)" },
  { value: "emerald", label: "زمردي" },
  { value: "sapphire", label: "كحلي ملكي" },
  { value: "ishraqa", label: "إشراقة" },
  { value: "warning", label: "تحذيري" },
];

const PROMO_ACTIONS: { value: GameAdminConfig["ui"]["home"]["promoCard"]["actionType"]; label: string }[] = [
  { value: "none", label: "بدون زر" },
  { value: "url", label: "رابط خارجي" },
  { value: "campaign", label: "رحلة المجلس" },
  { value: "puzzle", label: "لغز اليوم" },
  { value: "account", label: "حسابي" },
];

const BENEFIT_ICONS: { value: "check" | "globe" | "lock"; label: string }[] = [
  { value: "check", label: "صح" },
  { value: "globe", label: "عالم" },
  { value: "lock", label: "قفل" },
];

const FIELD_REQ_OPTIONS: { value: FieldRequirement; label: string }[] = [
  { value: "required", label: "إجباري" },
  { value: "optional", label: "اختياري" },
  { value: "hidden", label: "مخفي" },
];

const PASSWORD_MIN_OPTIONS = [6, 8, 10, 12] as const;

export interface UiBrandingTabProps {
  ui: GameAdminConfig["ui"];
  defaultAppTheme: AppThemeId;
  mediaAssets: AdminMediaAssetItem[];
  bootTipsDraft: string;
  bootOverlayMsDraft: string;
  busy: boolean;
  onChangeUi: (updater: (prev: GameAdminConfig["ui"]) => GameAdminConfig["ui"]) => void;
  onChangeDefaultAppTheme: (next: AppThemeId) => void;
  onChangeBootTipsDraft: (text: string) => void;
  onChangeBootOverlayMsDraft: (text: string) => void;
  onResetUiDefaults: (defaultUi: GameAdminConfig["ui"]) => void;
  onRefreshMedia: () => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  onSave: () => void;
}

export function UiBrandingTab({
  ui,
  defaultAppTheme,
  mediaAssets,
  bootTipsDraft,
  bootOverlayMsDraft,
  busy,
  onChangeUi,
  onChangeDefaultAppTheme,
  onChangeBootTipsDraft,
  onChangeBootOverlayMsDraft,
  onResetUiDefaults,
  onRefreshMedia,
  onNotify,
  onError,
  onSave,
}: UiBrandingTabProps) {
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleText, setNewRuleText] = useState("");
  const [previewTheme, setPreviewTheme] = useState<AppThemeId>(defaultAppTheme);
  const [assetThemeTab, setAssetThemeTab] = useState<AppThemeId>(defaultAppTheme);

  useEffect(() => {
    setPreviewTheme(defaultAppTheme);
  }, [defaultAppTheme]);

  const updateHome = <K extends keyof GameAdminConfig["ui"]["home"]>(
    key: K,
    value: GameAdminConfig["ui"]["home"][K],
  ) => onChangeUi((prev) => ({ ...prev, home: { ...prev.home, [key]: value } }));

  const updateHomeThemeAsset = (
    themeId: AppThemeId,
    key: "customLogoUrl" | "customBackdropUrl",
    value: string | null,
  ) =>
    onChangeUi((prev) => ({
      ...prev,
      home: {
        ...prev.home,
        themeAssets: {
          ...prev.home.themeAssets,
          [themeId]: {
            ...prev.home.themeAssets[themeId],
            [key]: value,
          },
        },
      },
    }));

  const updateAppThemePolicy = (
    updater: (prev: GameAdminConfig["ui"]["appThemePolicy"]) => GameAdminConfig["ui"]["appThemePolicy"],
  ) => onChangeUi((prev) => ({ ...prev, appThemePolicy: updater(prev.appThemePolicy) }));

  const handleSelectDefaultTheme = (nextTheme: AppThemeId) => {
    onChangeDefaultAppTheme(nextTheme);
    updateAppThemePolicy((prev) =>
      prev.enabledThemes.includes(nextTheme)
        ? prev
        : { ...prev, enabledThemes: [...prev.enabledThemes, nextTheme] },
    );
  };

  const handleToggleEnabledTheme = (themeId: AppThemeId) => {
    const current = ui.appThemePolicy.enabledThemes;
    const isEnabled = current.includes(themeId);
    if (isEnabled && current.length <= 1) {
      onError("يجب إبقاء هوية واحدة على الأقل متاحة للتطبيق.");
      return;
    }
    const nextEnabled = isEnabled
      ? current.filter((id) => id !== themeId)
      : APP_THEME_IDS.filter((id) => id === themeId || current.includes(id));
    updateAppThemePolicy((prev) => ({ ...prev, enabledThemes: nextEnabled }));
    if (isEnabled && defaultAppTheme === themeId) {
      onChangeDefaultAppTheme(nextEnabled[0]);
    }
  };

  const updatePromo = <K extends keyof GameAdminConfig["ui"]["home"]["promoCard"]>(
    key: K,
    value: GameAdminConfig["ui"]["home"]["promoCard"][K],
  ) =>
    onChangeUi((prev) => ({
      ...prev,
      home: { ...prev.home, promoCard: { ...prev.home.promoCard, [key]: value } },
    }));

  const updateBoot = <K extends keyof GameAdminConfig["ui"]["bootSplash"]>(
    key: K,
    value: GameAdminConfig["ui"]["bootSplash"][K],
  ) => onChangeUi((prev) => ({ ...prev, bootSplash: { ...prev.bootSplash, [key]: value } }));

  const updateWelcome = <K extends keyof GameAdminConfig["ui"]["welcomeGate"]>(
    key: K,
    value: GameAdminConfig["ui"]["welcomeGate"][K],
  ) => onChangeUi((prev) => ({ ...prev, welcomeGate: { ...prev.welcomeGate, [key]: value } }));

  const updateAuth = <K extends keyof GameAdminConfig["ui"]["authPolicy"]>(
    key: K,
    value: GameAdminConfig["ui"]["authPolicy"][K],
  ) => onChangeUi((prev) => ({ ...prev, authPolicy: { ...prev.authPolicy, [key]: value } }));

  const updateTabs = <K extends keyof GameAdminConfig["ui"]["tabs"]>(
    key: K,
    value: GameAdminConfig["ui"]["tabs"][K],
  ) => onChangeUi((prev) => ({ ...prev, tabs: { ...prev.tabs, [key]: value } }));

  const addBenefit = () => {
    if (ui.welcomeGate.benefits.length >= 5) return;
    updateWelcome("benefits", [
      ...ui.welcomeGate.benefits,
      { icon: "check", text: "ميزة جديدة للعضوية" },
    ]);
  };

  const addExtraRule = () => {
    const title = newRuleTitle.trim();
    const text = newRuleText.trim();
    if (!title || !text || ui.rules.extraCards.length >= 8) return;
    onChangeUi((prev) => ({
      ...prev,
      rules: {
        extraCards: [
          ...prev.rules.extraCards,
          { id: `rule-${Date.now().toString(36)}`, title, text },
        ],
      },
    }));
    setNewRuleTitle("");
    setNewRuleText("");
  };

  const validAccent =
    !ui.bootSplash.accentColor || HEX_COLOR_RE.test(ui.bootSplash.accentColor.trim());
  const previewAssets = resolveHomeCustomAssetsForTheme(ui.home, previewTheme);
  const policySummary = ui.appThemePolicy.allowPlayerSwitch && ui.appThemePolicy.enabledThemes.length > 1
    ? "التبديل متاح للاعبين"
    : `مفروضة: ${APP_THEME_META[defaultAppTheme].shortLabel}`;

  return (
    <div className="adm-stack">
      {/* معاينة مصغّرة حية */}
      <div className={`adm-preview-box adm-preview-box--${previewTheme}`}>
        <div className="adm-preview-toolbar">
          <span className="adm-badge adm-badge-gold">{policySummary}</span>
          <div className="adm-chip-row">
            {APP_THEME_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`adm-chip${previewTheme === id ? " adm-chip-active" : ""}`}
                onClick={() => setPreviewTheme(id)}
              >
                {APP_THEME_META[id].label}
              </button>
            ))}
          </div>
        </div>
        {previewAssets.logoUrl ? (
          <img
            src={previewAssets.logoUrl}
            alt={`معاينة شعار ${APP_THEME_META[previewTheme].label}`}
            className="adm-preview-logo"
          />
        ) : null}
        <span className="adm-preview-eyebrow">{ui.home.eyebrow}</span>
        <h3 className="adm-preview-title">{ui.home.welcomeTitle}</h3>
        {ui.home.subtitle.trim().length > 0 ? (
          <p className="adm-preview-sub">{ui.home.subtitle}</p>
        ) : null}
        <span className="adm-preview-cta">{ui.home.primaryCtaLabel}</span>
        <div className="adm-preview-badges">
          <span className="adm-badge">
            {ui.home.themeAssets[previewTheme].customLogoUrl
              ? "شعار مخصّص للهوية"
              : ui.home.customLogoUrl
                ? "شعار عام"
                : "شعار أصلي"}
          </span>
          <span className="adm-badge">
            {ui.home.themeAssets[previewTheme].customBackdropUrl
              ? "خلفية مخصّصة للهوية"
              : ui.home.customBackdropUrl
                ? "خلفية عامة"
                : "خلفية أصلية"}
          </span>
        </div>
        <p className="adm-hint" style={{ marginTop: 4 }}>
          شاشة التحميل: {ui.bootSplash.brandTitle} · {ui.bootSplash.statusTitle}
        </p>
      </div>

      {/* هوية التطبيق وسياسة التبديل */}
      <section className="adm-card">
        <h2 className="adm-card-title">هوية التطبيق والتحكم بالثيم</h2>
        <div className="adm-field">
          <span className="adm-sub-label">هوية التطبيق الافتراضية</span>
          <div className="adm-chip-row">
            {APP_THEME_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`adm-chip${defaultAppTheme === id ? " adm-chip-active" : ""}`}
                onClick={() => handleSelectDefaultTheme(id)}
              >
                {APP_THEME_META[id].label}
              </button>
            ))}
          </div>
          <p className="adm-hint">
            المكان الوحيد لاختيار هوية التطبيق — تُطبَّق على شاشات اللعبة فور الحفظ وتتبعها لوحة التحكم تلقائيًا.
          </p>
        </div>
        <ToggleSwitch
          label="السماح للاعبين بتبديل هوية التطبيق"
          description="عند التعطيل، تُفرض الهوية الافتراضية على جميع اللاعبين ويُخفى مبدّل الهوية من إعداداتهم."
          checked={ui.appThemePolicy.allowPlayerSwitch}
          onChange={(v) => updateAppThemePolicy((prev) => ({ ...prev, allowPlayerSwitch: v }))}
        />
        <div className="adm-field">
          <span className="adm-sub-label">الهويات المتاحة للاعبين</span>
          <div className="adm-chip-row">
            {APP_THEME_IDS.map((id) => {
              const enabled = ui.appThemePolicy.enabledThemes.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={enabled}
                  className={`adm-chip${enabled ? " adm-chip-active" : ""}`}
                  onClick={() => handleToggleEnabledTheme(id)}
                >
                  {APP_THEME_META[id].label} {enabled ? "✓" : ""}
                </button>
              );
            })}
          </div>
        </div>
        <p className="adm-hint">
          ملاحظة: يمكن تقييد التطبيق بهوية واحدة في المواسم أو المناسبات الخاصة، وعندها تصبح هذه الهوية نشطة للجميع تلقائيًا دون مسح تفضيل اللاعب السابق.
        </p>
      </section>

      {/* الشاشة الأولى */}
      <section className="adm-card">
        <h2 className="adm-card-title">الشاشة الأولى (الرئيسية)</h2>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">الشارة العلوية</span>
            <input
              className="adm-input"
              maxLength={40}
              value={ui.home.eyebrow}
              onChange={(e) => updateHome("eyebrow", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">عنوان الترحيب</span>
            <input
              className="adm-input"
              maxLength={80}
              value={ui.home.welcomeTitle}
              onChange={(e) => updateHome("welcomeTitle", e.target.value)}
            />
          </label>
        </div>
        <label className="adm-field">
          <span className="adm-sub-label">السطر التعريفي</span>
          <input
            className="adm-input"
            maxLength={160}
            value={ui.home.subtitle}
            onChange={(e) => updateHome("subtitle", e.target.value)}
          />
        </label>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">نص زر البدء الرئيسي</span>
            <input
              className="adm-input"
              maxLength={48}
              value={ui.home.primaryCtaLabel}
              onChange={(e) => updateHome("primaryCtaLabel", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">النص التذييلي أسفل الشاشة</span>
            <input
              className="adm-input"
              maxLength={160}
              value={ui.home.footnote}
              onChange={(e) => updateHome("footnote", e.target.value)}
            />
          </label>
        </div>
        <AdminImageField
          label="شعار الشاشة الرئيسية العام (اختياري)"
          value={ui.home.customLogoUrl}
          placeholder="اتركه فارغًا للشعار الأصلي"
          mediaAssets={mediaAssets}
          busy={busy}
          clearLabel="استعادة الشعار الأصلي"
          onChange={(url) => updateHome("customLogoUrl", url)}
          onRefreshMedia={onRefreshMedia}
          onNotify={onNotify}
          onError={onError}
        />
        <AdminImageField
          label="خلفية الشاشة الرئيسية العامة (اختياري)"
          value={ui.home.customBackdropUrl}
          placeholder="اتركه فارغًا للخلفية الأصلية"
          mediaAssets={mediaAssets}
          busy={busy}
          clearLabel="استعادة الخلفية الأصلية"
          onChange={(url) => updateHome("customBackdropUrl", url)}
          onRefreshMedia={onRefreshMedia}
          onNotify={onNotify}
          onError={onError}
        />
        <p className="adm-hint">
          الأولوية: الصورة المخصّصة للهوية أولًا، ثم الصورة العامة أعلاه، ثم الصورة الأصلية المدمجة لكل هوية.
        </p>

        <div className="adm-divider" />
        <div className="adm-field">
          <span className="adm-sub-label">تخصيص صور مستقلة لكل هوية (اختياري)</span>
          <div className="adm-chip-row">
            {APP_THEME_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`adm-chip${assetThemeTab === id ? " adm-chip-active" : ""}`}
                onClick={() => setAssetThemeTab(id)}
              >
                {APP_THEME_META[id].label}
              </button>
            ))}
          </div>
        </div>
        <AdminImageField
          label={`شعار ${APP_THEME_META[assetThemeTab].label} (اختياري)`}
          value={ui.home.themeAssets[assetThemeTab].customLogoUrl}
          placeholder="اتركه فارغًا لاستخدام الشعار العام أو الأصلي"
          mediaAssets={mediaAssets}
          busy={busy}
          clearLabel="استعادة الافتراضي"
          onChange={(url) => updateHomeThemeAsset(assetThemeTab, "customLogoUrl", url)}
          onRefreshMedia={onRefreshMedia}
          onNotify={onNotify}
          onError={onError}
        />
        <AdminImageField
          label={`خلفية ${APP_THEME_META[assetThemeTab].label} (اختياري)`}
          value={ui.home.themeAssets[assetThemeTab].customBackdropUrl}
          placeholder="اتركه فارغًا لاستخدام الخلفية العامة أو الأصلية"
          mediaAssets={mediaAssets}
          busy={busy}
          clearLabel="استعادة الافتراضي"
          onChange={(url) => updateHomeThemeAsset(assetThemeTab, "customBackdropUrl", url)}
          onRefreshMedia={onRefreshMedia}
          onNotify={onNotify}
          onError={onError}
        />

        <ToggleSwitch label="إظهار بطاقة التقدّم والمستوى" checked={ui.home.showProgressionCard} onChange={(v) => updateHome("showProgressionCard", v)} />
        <ToggleSwitch label="إظهار بطاقة لغز اليوم" checked={ui.home.showDailyPuzzleBanner} onChange={(v) => updateHome("showDailyPuzzleBanner", v)} />
        <ToggleSwitch label="إظهار زر رحلة المجلس" checked={ui.home.showCampaignButton} onChange={(v) => updateHome("showCampaignButton", v)} />
        <ToggleSwitch label="إظهار زر «العب مع أصدقائك» (الغرف الخاصة)" checked={ui.home.showLocalRoomButton} onChange={(v) => updateHome("showLocalRoomButton", v)} />
        <ToggleSwitch label="إظهار شارة الترتيب العلوي (#rank)" checked={ui.home.showRankBadge} onChange={(v) => updateHome("showRankBadge", v)} />
        <ToggleSwitch label="إظهار شريط تثبيت PWA" checked={ui.home.showPwaInstallBanner} onChange={(v) => updateHome("showPwaInstallBanner", v)} />
        <ToggleSwitch label="إظهار زر تسجيل/دخول للضيف" checked={ui.home.showGuestAuthButton} onChange={(v) => updateHome("showGuestAuthButton", v)} />
        <ToggleSwitch label="تفعيل حركة الدخول الافتتاحية" checked={ui.home.enableIntroAnimation} onChange={(v) => updateHome("enableIntroAnimation", v)} />
        <ToggleSwitch label="تفعيل ذرات الذهب والإضاءة المحيطية" checked={ui.home.enableAmbientMotes} onChange={(v) => updateHome("enableAmbientMotes", v)} />

        <div className="adm-divider" />
        <h3 className="adm-sub-label">البطاقة الترويجية الاختيارية (Promo Card)</h3>
        <p className="adm-hint">تظهر بطاقة واحدة كحد أقصى فوق زر البدء حسب الأولوية: الإعلان الإداري ثم البطاقة الترويجية ثم شريط تثبيت PWA.</p>
        <ToggleSwitch label="تفعيل البطاقة الترويجية" checked={ui.home.promoCard.enabled} onChange={(v) => updatePromo("enabled", v)} />
        <input
          className="adm-input"
          maxLength={80}
          placeholder="عنوان البطاقة"
          value={ui.home.promoCard.title}
          onChange={(e) => updatePromo("title", e.target.value)}
        />
        <textarea
          className="adm-textarea"
          maxLength={240}
          placeholder="وصف قصير للفعالية أو الإعلان"
          value={ui.home.promoCard.body}
          onChange={(e) => updatePromo("body", e.target.value)}
        />
        <input
          className="adm-input"
          maxLength={40}
          placeholder="نص الزر (اختياري)"
          value={ui.home.promoCard.ctaLabel}
          onChange={(e) => updatePromo("ctaLabel", e.target.value)}
        />
        <div className="adm-field">
          <span className="adm-sub-label">إجراء الزر</span>
          <div className="adm-chip-row">
            {PROMO_ACTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${ui.home.promoCard.actionType === opt.value ? " adm-chip-active" : ""}`}
                onClick={() => updatePromo("actionType", opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        {ui.home.promoCard.actionType === "url" ? (
          <input
            className="adm-input adm-ltr"
            placeholder="https://..."
            value={ui.home.promoCard.actionUrl}
            onChange={(e) => updatePromo("actionUrl", e.target.value.trim())}
          />
        ) : null}
        <div className="adm-field">
          <span className="adm-sub-label">لون البطاقة</span>
          <div className="adm-chip-row">
            {PROMO_TONES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${ui.home.promoCard.tone === opt.value ? " adm-chip-active" : ""}`}
                onClick={() => updatePromo("tone", opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* شاشة التحميل */}
      <section className="adm-card">
        <h2 className="adm-card-title">شاشة التحميل والبداية</h2>
        <p className="adm-hint">
          على الويب تتحدّث شاشة الإقلاع فورًا في الزيارات التالية عبر الكاش، وعلى APK تظهر الطبقة الديناميكية عند ضبط مدة أعلى من 0ms.
        </p>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">اسم العلامة</span>
            <input
              className="adm-input"
              maxLength={40}
              value={ui.bootSplash.brandTitle}
              onChange={(e) => updateBoot("brandTitle", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">الوصف الفرعي</span>
            <input
              className="adm-input"
              maxLength={80}
              value={ui.bootSplash.tagline}
              onChange={(e) => updateBoot("tagline", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">عنوان حالة التحميل</span>
            <input
              className="adm-input"
              maxLength={60}
              value={ui.bootSplash.statusTitle}
              onChange={(e) => updateBoot("statusTitle", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">السطر الثانوي لحالة التحميل</span>
            <input
              className="adm-input"
              maxLength={80}
              value={ui.bootSplash.statusSubtitle}
              onChange={(e) => updateBoot("statusSubtitle", e.target.value)}
            />
          </label>
        </div>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">لون التمييز (Hex #RRGGBB، اختياري)</span>
            <div className="adm-input-row" style={{ alignItems: "center" }}>
              <span
                className="adm-swatch"
                style={{
                  background: validAccent && ui.bootSplash.accentColor ? ui.bootSplash.accentColor : "#e3b341",
                }}
                aria-hidden="true"
              />
              <input
                className={`adm-input adm-ltr${!validAccent ? " adm-input-invalid" : ""}`}
                placeholder="مثال: #C9A84C"
                value={ui.bootSplash.accentColor ?? ""}
                onChange={(e) => updateBoot("accentColor", e.target.value.trim() === "" ? null : e.target.value.trim())}
              />
            </div>
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">مدة طبقة التحميل داخل التطبيق (0–2500 مللي ثانية)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              value={bootOverlayMsDraft}
              onChange={(e) => onChangeBootOverlayMsDraft(e.target.value)}
            />
          </label>
        </div>
        <AdminImageField
          label="شعار شاشة التحميل (اختياري)"
          value={ui.bootSplash.customLogoUrl}
          placeholder="اتركه فارغًا للشعار الأصلي"
          mediaAssets={mediaAssets}
          busy={busy}
          clearLabel="استعادة الشعار الأصلي"
          onChange={(url) => updateBoot("customLogoUrl", url)}
          onRefreshMedia={onRefreshMedia}
          onNotify={onNotify}
          onError={onError}
        />
        <ToggleSwitch label="إظهار نصيحة عشوائية أثناء التحميل" checked={ui.bootSplash.showTips} onChange={(v) => updateBoot("showTips", v)} />
        <label className="adm-field">
          <span className="adm-sub-label">قائمة النصائح (سطر لكل نصيحة، حتى 20)</span>
          <textarea
            className="adm-textarea"
            rows={4}
            placeholder="اكتب نصيحة في كل سطر…"
            value={bootTipsDraft}
            onChange={(e) => onChangeBootTipsDraft(e.target.value)}
          />
        </label>
      </section>

      {/* بوابة الترحيب وسياسة التسجيل */}
      <section className="adm-card">
        <h2 className="adm-card-title">بوابة الترحيب وتسجيل الدخول</h2>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">الشارة العلوية</span>
            <input
              className="adm-input"
              maxLength={40}
              value={ui.welcomeGate.eyebrow}
              onChange={(e) => updateWelcome("eyebrow", e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">العنوان الرئيسي</span>
            <input
              className="adm-input"
              maxLength={80}
              value={ui.welcomeGate.title}
              onChange={(e) => updateWelcome("title", e.target.value)}
            />
          </label>
        </div>
        <label className="adm-field">
          <span className="adm-sub-label">الوصف</span>
          <textarea
            className="adm-textarea"
            maxLength={220}
            value={ui.welcomeGate.subtitle}
            onChange={(e) => updateWelcome("subtitle", e.target.value)}
          />
        </label>
        <div className="adm-grid-2">
          <input
            className="adm-input"
            maxLength={48}
            placeholder="زر إنشاء الحساب"
            value={ui.welcomeGate.registerBtnLabel}
            onChange={(e) => updateWelcome("registerBtnLabel", e.target.value)}
          />
          <input
            className="adm-input"
            maxLength={48}
            placeholder="زر تسجيل الدخول"
            value={ui.welcomeGate.loginBtnLabel}
            onChange={(e) => updateWelcome("loginBtnLabel", e.target.value)}
          />
          <input
            className="adm-input"
            maxLength={48}
            placeholder="زر الدخول كضيف"
            value={ui.welcomeGate.guestBtnLabel}
            onChange={(e) => updateWelcome("guestBtnLabel", e.target.value)}
          />
          <input
            className="adm-input"
            maxLength={100}
            placeholder="تلميح أسفل زر الضيف"
            value={ui.welcomeGate.guestBtnHint}
            onChange={(e) => updateWelcome("guestBtnHint", e.target.value)}
          />
        </div>
        <label className="adm-field">
          <span className="adm-sub-label">رسالة إيقاف التسجيل</span>
          <textarea
            className="adm-textarea"
            maxLength={200}
            value={ui.welcomeGate.registrationPausedMessage}
            onChange={(e) => updateWelcome("registrationPausedMessage", e.target.value)}
          />
        </label>

        <span className="adm-sub-label">مزايا إنشاء الحساب ({ui.welcomeGate.benefits.length}/5)</span>
        <div className="adm-stack">
          {ui.welcomeGate.benefits.map((item, idx) => (
            <div key={idx} className="adm-item-box">
              <input
                className="adm-input"
                maxLength={120}
                value={item.text}
                onChange={(e) => {
                  const next = ui.welcomeGate.benefits.map((b, i) =>
                    i === idx ? { ...b, text: e.target.value } : b,
                  );
                  updateWelcome("benefits", next);
                }}
              />
              <div className="adm-actions-wrap">
                {BENEFIT_ICONS.map((iconOpt) => (
                  <button
                    key={iconOpt.value}
                    type="button"
                    className={`adm-chip${item.icon === iconOpt.value ? " adm-chip-active" : ""}`}
                    onClick={() => {
                      const next = ui.welcomeGate.benefits.map((b, i) =>
                        i === idx ? { ...b, icon: iconOpt.value } : b,
                      );
                      updateWelcome("benefits", next);
                    }}
                  >
                    {iconOpt.label}
                  </button>
                ))}
                {ui.welcomeGate.benefits.length > 1 ? (
                  <button
                    type="button"
                    className="adm-btn adm-btn-danger adm-btn-sm"
                    onClick={() =>
                      updateWelcome(
                        "benefits",
                        ui.welcomeGate.benefits.filter((_, i) => i !== idx),
                      )
                    }
                  >
                    حذف
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        {ui.welcomeGate.benefits.length < 5 ? (
          <div>
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" onClick={addBenefit}>
              + إضافة ميزة
            </button>
          </div>
        ) : null}

        <div className="adm-divider" />
        <div className="adm-field">
          <span className="adm-sub-label">حقل البريد الإلكتروني عند التسجيل</span>
          <div className="adm-chip-row">
            {FIELD_REQ_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${ui.authPolicy.emailRequirement === opt.value ? " adm-chip-active" : ""}`}
                onClick={() => updateAuth("emailRequirement", opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="adm-field">
          <span className="adm-sub-label">حقل رقم الهاتف عند التسجيل</span>
          <div className="adm-chip-row">
            {FIELD_REQ_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${ui.authPolicy.phoneRequirement === opt.value ? " adm-chip-active" : ""}`}
                onClick={() => updateAuth("phoneRequirement", opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="adm-field">
          <span className="adm-sub-label">الحد الأدنى لطول كلمة المرور</span>
          <div className="adm-chip-row">
            {PASSWORD_MIN_OPTIONS.map((len) => (
              <button
                key={len}
                type="button"
                className={`adm-chip${ui.authPolicy.minPasswordLength === len ? " adm-chip-active" : ""}`}
                onClick={() => updateAuth("minPasswordLength", len)}
              >
                {len} أحرف
              </button>
            ))}
          </div>
        </div>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">رمز الدولة الاحتياطي (مثال: PS أو JO)</span>
            <input
              className="adm-input adm-ltr"
              maxLength={2}
              value={ui.authPolicy.fallbackCountryIso}
              onChange={(e) =>
                updateAuth(
                  "fallbackCountryIso",
                  e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2),
                )
              }
            />
          </label>
        </div>
        <label className="adm-field">
          <span className="adm-sub-label">رسالة أعلى نموذج التسجيل</span>
          <textarea
            className="adm-textarea"
            maxLength={200}
            value={ui.authPolicy.postRegisterWelcomeNote}
            onChange={(e) => updateAuth("postRegisterWelcomeNote", e.target.value)}
          />
        </label>
      </section>

      {/* القوانين والتبويبات */}
      <section className="adm-card">
        <h2 className="adm-card-title">شاشة القوانين وشريط التبويبات</h2>
        <ToggleSwitch label="إظهار تبويب الإحصاءات" checked={ui.tabs.showStatsTab} onChange={(v) => updateTabs("showStatsTab", v)} />
        <ToggleSwitch label="إظهار تبويب القواعد في الشريط السفلي (القواعد متاحة دائمًا من ? وقائمة المباراة)" checked={ui.tabs.showRulesTab} onChange={(v) => updateTabs("showRulesTab", v)} />

        <span className="adm-sub-label">بطاقات قوانين أو بطولات إضافية ({ui.rules.extraCards.length}/8)</span>
        <div className="adm-stack">
          {ui.rules.extraCards.map((card) => (
            <div key={card.id} className="adm-item-box">
              <strong>{card.title}</strong>
              <p className="adm-hint">{card.text}</p>
              <div>
                <button
                  type="button"
                  className="adm-btn adm-btn-danger adm-btn-sm"
                  onClick={() =>
                    onChangeUi((prev) => ({
                      ...prev,
                      rules: { extraCards: prev.rules.extraCards.filter((c) => c.id !== card.id) },
                    }))
                  }
                >
                  حذف البطاقة
                </button>
              </div>
            </div>
          ))}
        </div>

        {ui.rules.extraCards.length < 8 ? (
          <div className="adm-item-box">
            <input
              className="adm-input"
              maxLength={80}
              placeholder="عنوان البطاقة الجديدة"
              value={newRuleTitle}
              onChange={(e) => setNewRuleTitle(e.target.value)}
            />
            <textarea
              className="adm-textarea"
              maxLength={500}
              placeholder="نص القاعدة أو تنبيه البطولة…"
              value={newRuleText}
              onChange={(e) => setNewRuleText(e.target.value)}
            />
            <div>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={!newRuleTitle.trim() || !newRuleText.trim()}
                onClick={addExtraRule}
              >
                + إضافة بطاقة قانون
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="adm-card">
        <div className="adm-row-between">
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            disabled={busy}
            onClick={() => {
              onResetUiDefaults(DEFAULT_GAME_ADMIN_CONFIG.ui);
              onChangeBootTipsDraft(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.loadingTips.join("\n"));
              onChangeBootOverlayMsDraft(String(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.inAppOverlayMinMs));
            }}
          >
            استعادة افتراضيات الواجهات
          </button>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
            حفظ إعدادات الواجهات
          </button>
        </div>
      </section>
    </div>
  );
}

export default UiBrandingTab;
