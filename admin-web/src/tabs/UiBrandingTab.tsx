import { useEffect, useState } from "react";

import { CARD_BACK_LABELS } from "../../../lib/tarneeb/progression/cosmetics";
import { THEME_PACKS } from "../../../lib/tarneeb/themes";
import {
  APP_THEME_IDS,
  CARD_BACK_IDS,
  DEFAULT_GAME_ADMIN_CONFIG,
  HEX_COLOR_RE,
  THEME_PACK_IDS,
  resolveHomeCustomAssetsForTheme,
  type AppThemeId,
  type FieldRequirement,
  type GameAdminConfig,
} from "../../../shared/game-admin-config";
import { AdminImageField } from "../components/AdminImageField";
import { ScopeBadge, type SettingScope } from "../components/ScopeBadge";
import { SubTabBar } from "../components/SubTabBar";
import { ToggleSwitch } from "../components/ToggleSwitch";
import type { AdminJumpRequest } from "../lib/quick-search";
import type { AdminMediaAssetItem } from "../lib/trpc";

export type UiSubTab = "identity" | "tableCards" | "bootAuth" | "rules";

const UI_SUB_TABS: readonly { id: UiSubTab; label: string }[] = [
  { id: "identity", label: "الهوية والرئيسية" },
  { id: "tableCards", label: "الطاولة والبطاقات" },
  { id: "bootAuth", label: "التحميل والدخول" },
  { id: "rules", label: "القوانين" },
];

const APP_THEME_META: Record<AppThemeId, { label: string; shortLabel: string; swatch: string }> = {
  emerald: { label: "الزمرّد الملكي", shortLabel: "زمردي", swatch: "#16624a" },
  sapphire: { label: "الكحلي الملكي", shortLabel: "كحلي ملكي", swatch: "#163563" },
  ishraqa: { label: "إشراقة", shortLabel: "إشراقة", swatch: "#FAF4E8" },
};

const RECOMMENDED_TABLE_PACK_BY_THEME: Record<
  GameAdminConfig["defaults"]["appTheme"],
  GameAdminConfig["defaults"]["themePack"]
> = {
  emerald: "classic",
  sapphire: "midnight",
  ishraqa: "ishraqa",
};

const THEME_PACKS_OPTS: { value: GameAdminConfig["defaults"]["themePack"]; label: string }[] = [
  { value: "classic", label: "كلاسيكي" },
  { value: "cafe", label: "مقهى" },
  { value: "midnight", label: "منتصف الليل" },
  { value: "majesty", label: "ملكي" },
  { value: "ishraqa", label: "إشراقة المشمسة" },
];

const CARD_BACK_OVERRIDES: { value: GameAdminConfig["defaults"]["cardBackOverride"]; label: string }[] = [
  { value: "auto", label: "حسب الطاولة" },
  { value: "ishraqa", label: "بلاط إشراقة" },
  { value: "emerald", label: "زمرّدي" },
  { value: "navy", label: "كحلي" },
  { value: "walnut", label: "جوزي" },
  { value: "majesty", label: "فخامة" },
  { value: "royal", label: "ملكي" },
];

const CARD_BACK_PREVIEW_STYLES: Record<string, { bg: string; border: string; accent: string }> = {
  ishraqa: { bg: "#1E5B6B", border: "#FAF4E8", accent: "#E9A432" },
  emerald: { bg: "#14533E", border: "#F1E3C4", accent: "#E3B341" },
  navy: { bg: "#102A54", border: "#DCE8F7", accent: "#7FB4E3" },
  walnut: { bg: "#4E2E1A", border: "#EEDCB8", accent: "#D9B28C" },
  majesty: { bg: "#1C1C22", border: "#C9A84C", accent: "#F5D889" },
  royal: { bg: "#4A1822", border: "#F1E3C4", accent: "#E3B341" },
  arabesque: { bg: "#6E4928", border: "#F0DDBA", accent: "#E8C98A" },
  sadu: { bg: "#1F4441", border: "#F1E2C2", accent: "#D9A35B" },
  palace: { bg: "#2B2246", border: "#F2E2BA", accent: "#E3B341" },
};

const CARD_FACE_COLORS: { value: GameAdminConfig["defaults"]["cardFaceColor"]; label: string }[] = [
  { value: "ivory", label: "عاجي" },
  { value: "white", label: "أبيض" },
];

const CARD_FACE_STYLES: { value: GameAdminConfig["defaults"]["cardFaceStyle"]; label: string }[] = [
  { value: "auto", label: "تلقائي (حسب الهوية)" },
  { value: "majlis", label: "مجلس (الرمز الكبير)" },
  { value: "illustrated", label: "كلاسيكي مرسوم (إشراقة)" },
];

const FONT_THEMES_OPTS: { value: GameAdminConfig["defaults"]["fontTheme"]; label: string }[] = [
  { value: "plex-cairo", label: "Plex + Cairo" },
  { value: "plex", label: "IBM Plex" },
  { value: "noto", label: "Noto Kufi" },
];

const CARD_SYMBOL_SIZES: { value: GameAdminConfig["defaults"]["cardPipSize"]; label: string }[] = [
  { value: "small", label: "صغير" },
  { value: "medium", label: "متوسط" },
  { value: "large", label: "كبير" },
];

const CARD_FAN_CURVES: { value: GameAdminConfig["defaults"]["cardFanCurve"]; label: string }[] = [
  { value: "gentle", label: "خفيف" },
  { value: "balanced", label: "متوازن" },
  { value: "deep", label: "عميق" },
];

const TABLE_TEXT_SIZES: { value: GameAdminConfig["defaults"]["tableTextSize"]; label: string }[] = [
  { value: "normal", label: "عادي" },
  { value: "large", label: "كبير" },
];

const OPPONENT_CARD_DENSITIES: { value: GameAdminConfig["defaults"]["opponentCardDensity"]; label: string }[] = [
  { value: "compact", label: "متقارب" },
  { value: "balanced", label: "متوازن" },
  { value: "spacious", label: "متباعد" },
];

const TABLE_PACK_HINTS: Partial<Record<GameAdminConfig["defaults"]["appTheme"], string>> = {
  sapphire: " نصيحة: اختر «منتصف الليل» لتتناسق طاولة اللعب مع الكحلي الملكي.",
  ishraqa: " نصيحة: اختر «إشراقة المشمسة» لتتناسق طاولة اللعب مع هوية إشراقة.",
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

const SYMBOL_SCALE_MAP: Record<GameAdminConfig["defaults"]["cardPipSize"], number> = {
  small: 0.85,
  medium: 1,
  large: 1.18,
};

const FAN_ANGLE_MAP: Record<GameAdminConfig["defaults"]["cardFanCurve"], number> = {
  gentle: 5,
  balanced: 10,
  deep: 16,
};

const OPPONENT_GAP_MAP: Record<GameAdminConfig["defaults"]["opponentCardDensity"], number> = {
  compact: -10,
  balanced: -6,
  spacious: -2,
};

export interface UiBrandingTabProps {
  ui: GameAdminConfig["ui"];
  defaultAppTheme: AppThemeId;
  defaults: GameAdminConfig["defaults"];
  features: GameAdminConfig["features"];
  cosmetics: GameAdminConfig["progression"]["cosmeticCustomization"];
  mediaAssets: AdminMediaAssetItem[];
  bootTipsDraft: string;
  bootOverlayMsDraft: string;
  busy: boolean;
  jumpRequest?: AdminJumpRequest | null;
  onChangeUi: (updater: (prev: GameAdminConfig["ui"]) => GameAdminConfig["ui"]) => void;
  onChangeDefaults: (
    updater: (current: GameAdminConfig["defaults"]) => GameAdminConfig["defaults"],
  ) => void;
  onChangeFeature: (key: keyof GameAdminConfig["features"], value: boolean) => void;
  onChangeCosmetics: (
    updater: (
      current: GameAdminConfig["progression"]["cosmeticCustomization"],
    ) => GameAdminConfig["progression"]["cosmeticCustomization"],
  ) => void;
  onChangeDefaultAppTheme: (next: AppThemeId) => void;
  onChangeBootTipsDraft: (text: string) => void;
  onChangeBootOverlayMsDraft: (text: string) => void;
  onResetUiDefaults: (defaultUi: GameAdminConfig["ui"]) => void;
  onRefreshMedia: () => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  onSave: () => void;
}

function isUiSubTab(value?: string): value is UiSubTab {
  return value === "identity" || value === "tableCards" || value === "bootAuth" || value === "rules";
}

export function UiBrandingTab({
  ui,
  defaultAppTheme,
  defaults,
  features,
  cosmetics,
  mediaAssets,
  bootTipsDraft,
  bootOverlayMsDraft,
  busy,
  jumpRequest,
  onChangeUi,
  onChangeDefaults,
  onChangeFeature,
  onChangeCosmetics,
  onChangeDefaultAppTheme,
  onChangeBootTipsDraft,
  onChangeBootOverlayMsDraft,
  onResetUiDefaults,
  onRefreshMedia,
  onNotify,
  onError,
  onSave,
}: UiBrandingTabProps) {
  const [subTab, setSubTab] = useState<UiSubTab>(() =>
    isUiSubTab(jumpRequest?.subTab) ? jumpRequest.subTab : "identity",
  );
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleText, setNewRuleText] = useState("");
  const [previewTheme, setPreviewTheme] = useState<AppThemeId>(defaultAppTheme);
  const [assetThemeTab, setAssetThemeTab] = useState<AppThemeId>(defaultAppTheme);
  const [expandedThemeId, setExpandedThemeId] = useState<string | null>(null);
  const [expandedBackId, setExpandedBackId] = useState<string | null>(null);
  const [customSectionOpen, setCustomSectionOpen] = useState(false);

  useEffect(() => {
    setPreviewTheme(defaultAppTheme);
  }, [defaultAppTheme]);

  useEffect(() => {
    if (!jumpRequest) return;
    if (isUiSubTab(jumpRequest.subTab)) {
      setSubTab(jumpRequest.subTab);
    }
    if (jumpRequest.sectionId === "sec-cosmetics-custom") {
      setCustomSectionOpen(true);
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

  const updateHome = <K extends keyof GameAdminConfig["ui"]["home"]>(
    key: K,
    value: GameAdminConfig["ui"]["home"][K],
  ) => onChangeUi((prev) => ({ ...prev, home: { ...prev.home, [key]: value } }));

  const updateDefault = <K extends keyof GameAdminConfig["defaults"]>(
    key: K,
    value: GameAdminConfig["defaults"][K],
  ) => onChangeDefaults((prev) => ({ ...prev, [key]: value }));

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

  const updateThemeOverride = (
    id: (typeof THEME_PACK_IDS)[number],
    field: "label" | "screen" | "table" | "border" | "accent",
    raw: string,
  ) => {
    onChangeCosmetics((cur) => {
      const next = { ...cur.themePackOverrides };
      const trimmed = raw.trim();
      const prev = { ...(next[id] ?? {}) };
      if (!trimmed) delete prev[field];
      else prev[field] = trimmed;
      if (Object.keys(prev).length === 0) delete next[id];
      else next[id] = prev;
      return { ...cur, themePackOverrides: next };
    });
  };

  const resetThemeOverride = (id: (typeof THEME_PACK_IDS)[number]) => {
    onChangeCosmetics((cur) => {
      const next = { ...cur.themePackOverrides };
      delete next[id];
      return { ...cur, themePackOverrides: next };
    });
  };

  const updateBackOverride = (
    id: (typeof CARD_BACK_IDS)[number],
    patch: { label?: string; customImageUrl?: string | null } | null,
  ) => {
    onChangeCosmetics((cur) => {
      const next = { ...cur.cardBackArtOverrides };
      if (patch === null) {
        delete next[id];
      } else {
        const prev = next[id] ?? { customImageUrl: null };
        next[id] = { ...prev, ...patch };
      }
      return { ...cur, cardBackArtOverrides: next };
    });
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
  const policySummary =
    ui.appThemePolicy.allowPlayerSwitch && ui.appThemePolicy.enabledThemes.length > 1
      ? "التبديل متاح للاعبين"
      : `مفروضة: ${APP_THEME_META[defaultAppTheme].shortLabel}`;

  // بيانات المعاينة الحيّة للطاولة والبطاقات
  const themeOverrides = cosmetics.themePackOverrides;
  const backOverrides = cosmetics.cardBackArtOverrides;
  const activePackBase = THEME_PACKS[defaults.themePack];
  const activePackOv = themeOverrides[defaults.themePack];
  const previewScreenColor =
    activePackOv?.screen && HEX_COLOR_RE.test(activePackOv.screen)
      ? activePackOv.screen
      : activePackBase.screen;
  const previewFeltColor =
    activePackOv?.table && HEX_COLOR_RE.test(activePackOv.table)
      ? activePackOv.table
      : activePackBase.table;
  const previewBorderColor =
    activePackOv?.border && HEX_COLOR_RE.test(activePackOv.border)
      ? activePackOv.border
      : activePackBase.border;
  const effectiveBackKey =
    defaults.cardBackOverride !== "auto" ? defaults.cardBackOverride : activePackBase.cardBack.key;
  const effectiveBackCustomUrl = backOverrides[effectiveBackKey]?.customImageUrl ?? null;
  const backPalette = CARD_BACK_PREVIEW_STYLES[effectiveBackKey] ?? CARD_BACK_PREVIEW_STYLES.emerald;
  const effectiveFaceColor = defaults.cardFaceColor === "white" ? "#FFFFFF" : "#F5EDD8";
  const effectiveFaceStyle =
    defaults.cardFaceStyle === "auto"
      ? defaults.appTheme === "ishraqa"
        ? "illustrated"
        : "majlis"
      : defaults.cardFaceStyle;
  const pipScale = SYMBOL_SCALE_MAP[defaults.cardPipSize];
  const emblemScale = SYMBOL_SCALE_MAP[defaults.cardEmblemSize];
  const fanAngle = FAN_ANGLE_MAP[defaults.cardFanCurve];
  const opponentGap = OPPONENT_GAP_MAP[defaults.opponentCardDensity];
  const activeFontLabel =
    FONT_THEMES_OPTS.find((item) => item.value === defaults.fontTheme)?.label ?? defaults.fontTheme;
  const activePackLabel = activePackOv?.label || activePackBase.label;
  const activeBackLabel =
    backOverrides[effectiveBackKey]?.label || CARD_BACK_LABELS[effectiveBackKey];
  const recommendedPack = RECOMMENDED_TABLE_PACK_BY_THEME[defaults.appTheme];
  const mismatchHint =
    !defaults.unifyTablePackAcrossThemes && defaults.themePack !== recommendedPack
      ? TABLE_PACK_HINTS[defaults.appTheme] ?? ""
      : "";
  const isIshraqaMismatchHint =
    !defaults.unifyTablePackAcrossThemes &&
    defaults.appTheme === "ishraqa" &&
    defaults.themePack !== "ishraqa";

  const customOverrideCount =
    Object.keys(themeOverrides).length + Object.keys(backOverrides).length;

  return (
    <div className="adm-stack">
      <SubTabBar
        items={UI_SUB_TABS}
        activeId={subTab}
        onSelect={(id) => setSubTab(id as UiSubTab)}
        ariaLabel="أقسام الواجهات والمظهر"
      />

      {/* ═════════ التبويب الفرعي 1: الهوية والرئيسية ═════════ */}
      {subTab === "identity" ? (
        <>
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

          <section id="sec-app-theme" className="adm-card">
            <h2 className="adm-card-title">هوية التطبيق والتحكم بالثيم</h2>
            <div className="adm-field">
              <div className="adm-label-with-badge">
                <span className="adm-sub-label">هوية التطبيق الافتراضية</span>
                <ScopeBadge scope={ui.appThemePolicy.allowPlayerSwitch ? "default" : "live"} />
              </div>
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
              scopeBadge="live"
              checked={ui.appThemePolicy.allowPlayerSwitch}
              onChange={(v) => updateAppThemePolicy((prev) => ({ ...prev, allowPlayerSwitch: v }))}
            />
            <div className="adm-field">
              <div className="adm-label-with-badge">
                <span className="adm-sub-label">الهويات المتاحة للاعبين</span>
                <ScopeBadge scope="live" />
              </div>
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
              ملاحظة: لتغيير طاولة اللعب وظهر/وجه البطاقات والخطوط، افتح تبويب «الطاولة والبطاقات» بالأعلى.
            </p>
          </section>

          <section id="sec-home-screen" className="adm-card">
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

          <section id="sec-bottom-tabs" className="adm-card">
            <h2 className="adm-card-title">شريط التبويبات السفلية</h2>
            <ToggleSwitch label="إظهار تبويب الإحصاءات" scopeBadge="live" checked={ui.tabs.showStatsTab} onChange={(v) => updateTabs("showStatsTab", v)} />
            <ToggleSwitch label="إظهار تبويب القواعد في الشريط السفلي (القواعد متاحة دائمًا من ? وقائمة المباراة)" scopeBadge="live" checked={ui.tabs.showRulesTab} onChange={(v) => updateTabs("showRulesTab", v)} />
          </section>
        </>
      ) : null}

      {/* ═════════ التبويب الفرعي 2: الطاولة والبطاقات (البيت الموحّد) ═════════ */}
      {subTab === "tableCards" ? (
        <>
          {/* معاينة مصغّرة حيّة للطاولة والأوراق */}
          <section
            className="adm-table-preview-box"
            style={{ background: previewScreenColor }}
            aria-label="معاينة مصغّرة لطاولة اللعب والبطاقات"
          >
            <div
              className="adm-table-preview-felt"
              style={{
                background: previewFeltColor,
                borderColor: previewBorderColor,
              }}
            >
              <div className="adm-table-preview-opp" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="adm-mini-opp-card"
                    style={{
                      background: backPalette.bg,
                      borderColor: backPalette.border,
                      marginInlineStart: idx === 0 ? 0 : opponentGap,
                      transform: `rotate(${(idx - 2) * (fanAngle * 0.45)}deg) translateY(${Math.abs(idx - 2) * 1.5}px)`,
                    }}
                  />
                ))}
              </div>

              <div className="adm-table-preview-cards" aria-hidden="true">
                <div
                  className="adm-mini-card adm-mini-card-back"
                  style={{
                    background: backPalette.bg,
                    borderColor: backPalette.border,
                    transform: `rotate(-${fanAngle * 0.9}deg)`,
                  }}
                >
                  {effectiveBackCustomUrl ? (
                    <img
                      src={effectiveBackCustomUrl}
                      alt=""
                      className="adm-mini-card-back-img"
                    />
                  ) : (
                    <span className="adm-mini-back-diamond" style={{ borderColor: backPalette.accent }} />
                  )}
                </div>
                <div
                  className={`adm-mini-card adm-mini-card-face${effectiveFaceStyle === "illustrated" ? " adm-mini-card-illustrated" : ""}`}
                  style={{
                    background: effectiveFaceColor,
                    color: "#1F2421",
                    transform: "translateY(-4px)",
                  }}
                >
                  <span className="adm-mini-card-pip" style={{ transform: `scale(${pipScale})` }}>
                    A♠
                  </span>
                  <span className="adm-mini-card-emblem" style={{ transform: `scale(${emblemScale})` }}>
                    ♠
                  </span>
                </div>
                <div
                  className={`adm-mini-card adm-mini-card-face${effectiveFaceStyle === "illustrated" ? " adm-mini-card-illustrated" : ""}`}
                  style={{
                    background: effectiveFaceColor,
                    color: "#B83E25",
                    transform: `rotate(${fanAngle * 0.9}deg)`,
                  }}
                >
                  <span className="adm-mini-card-pip" style={{ transform: `scale(${pipScale})` }}>
                    K♥
                  </span>
                  <span className="adm-mini-card-emblem" style={{ transform: `scale(${emblemScale})` }}>
                    ♥
                  </span>
                </div>
              </div>
            </div>

            <div className="adm-preview-badges">
              <span className="adm-badge adm-badge-gold">
                الهوية: {APP_THEME_META[defaults.appTheme].shortLabel}
              </span>
              <span className="adm-badge adm-badge-neutral">
                الطاولة: {activePackLabel}
              </span>
              <span className="adm-badge adm-badge-neutral">
                {defaults.unifyTablePackAcrossThemes ? "موحّدة عبر الثيمات" : "تتبع الهوية"}
              </span>
              <span className="adm-badge adm-badge-neutral">
                الظهر: {activeBackLabel}
              </span>
              <span className="adm-badge adm-badge-neutral">
                الخط: {activeFontLabel}
              </span>
            </div>
          </section>

          <section id="sec-table-pack" className="adm-card">
            <h2 className="adm-card-title">طاولة اللعب الافتراضية</h2>
            <UiChipGroup
              label="طاولة اللعب الافتراضية"
              scopeBadge="default"
              options={THEME_PACKS_OPTS}
              value={defaults.themePack}
              onChange={(v) =>
                onChangeDefaults((current) => {
                  const recommended = RECOMMENDED_TABLE_PACK_BY_THEME[current.appTheme];
                  return {
                    ...current,
                    themePack: v,
                    ...(v !== recommended ? { unifyTablePackAcrossThemes: true } : null),
                  };
                })
              }
            />
            <ToggleSwitch
              label="تطبيق الطاولة المختارة على جميع الثيمات"
              description="عند التفعيل، تبقى الطاولة المختارة افتراضية عبر الزمرّد والكحلي وإشراقة بدل تبديلها تلقائيًا مع هوية التطبيق، مع بقاء حرية التغيير للاعب."
              scopeBadge="default"
              checked={defaults.unifyTablePackAcrossThemes}
              onChange={(v) => updateDefault("unifyTablePackAcrossThemes", v)}
            />
            <p className="adm-hint">
              تتحكم بشكل طاولة اللعب والأوراق داخل المباراة فقط (لتغيير لون التطبيق كاملًا استخدم تبويب «الهوية والرئيسية»).
              {isIshraqaMismatchHint
                ? " نصيحة: اختر «إشراقة المشمسة» لتتناسق طاولة اللعب مع هوية إشراقة."
                : mismatchHint}
            </p>
          </section>

          <section id="sec-cards-appearance" className="adm-card">
            <h2 className="adm-card-title">البطاقات والخطوط</h2>
            <UiChipGroup
              label="ظهر الورق الافتراضي"
              scopeBadge="default"
              options={CARD_BACK_OVERRIDES}
              value={defaults.cardBackOverride}
              onChange={(v) => updateDefault("cardBackOverride", v)}
            />
            <p className="adm-hint">
              اختيار ظهر محدد (مثل «بلاط إشراقة») يُطبَّق افتراضيًا على جميع الثيمات للاعبين الجدد، بينما «حسب الطاولة» يتبع ظهر الطاولة الفعّالة.
            </p>
            <UiChipGroup
              label="لون وجه الورق الافتراضي"
              scopeBadge="default"
              options={CARD_FACE_COLORS}
              value={defaults.cardFaceColor}
              onChange={(v) => updateDefault("cardFaceColor", v)}
            />
            <UiChipGroup
              label="نمط وجه الورق الافتراضي"
              scopeBadge="default"
              options={CARD_FACE_STYLES}
              value={defaults.cardFaceStyle}
              onChange={(v) => updateDefault("cardFaceStyle", v)}
            />

            <div className="adm-divider" />
            <h3 className="adm-sub-label">مقاسات البطاقات والخطوط</h3>
            <p className="adm-hint">
              العناصر الموسومة بـ «يُفرض حيًا» تُطبَّق فور الحفظ على جميع اللاعبين العاديين.
            </p>
            <UiChipGroup
              label="حجم الرمز الصغير (الزاوية)"
              scopeBadge="live"
              options={CARD_SYMBOL_SIZES}
              value={defaults.cardPipSize}
              onChange={(v) => updateDefault("cardPipSize", v)}
            />
            <UiChipGroup
              label="حجم الشعار الأوسط للبطاقة"
              scopeBadge="live"
              options={CARD_SYMBOL_SIZES}
              value={defaults.cardEmblemSize}
              onChange={(v) => updateDefault("cardEmblemSize", v)}
            />
            <UiChipGroup
              label="انحناء مروحة الأوراق"
              scopeBadge="live"
              options={CARD_FAN_CURVES}
              value={defaults.cardFanCurve}
              onChange={(v) => updateDefault("cardFanCurve", v)}
            />
            <UiChipGroup
              label="كثافة عرض أوراق الخصوم"
              scopeBadge="live"
              options={OPPONENT_CARD_DENSITIES}
              value={defaults.opponentCardDensity}
              onChange={(v) => updateDefault("opponentCardDensity", v)}
            />
            <UiChipGroup
              label="حزمة الخطوط"
              scopeBadge="live"
              options={FONT_THEMES_OPTS}
              value={defaults.fontTheme}
              onChange={(v) => updateDefault("fontTheme", v)}
            />
            <UiChipGroup
              label="حجم نص الطاولة"
              scopeBadge="default"
              options={TABLE_TEXT_SIZES}
              value={defaults.tableTextSize}
              onChange={(v) => updateDefault("tableTextSize", v)}
            />
          </section>

          <section id="sec-cosmetics-custom" className="adm-card">
            <button
              type="button"
              className="adm-accordion-head"
              aria-expanded={customSectionOpen}
              onClick={() => setCustomSectionOpen((v) => !v)}
            >
              <span className="adm-accordion-title">
                <span className="adm-card-title" style={{ fontSize: 15 }}>
                  تخصيص ألوان الطاولات وصور ظهور الورق
                </span>
                {customOverrideCount > 0 ? (
                  <span className="adm-badge adm-badge-gold">{customOverrideCount} تعديل</span>
                ) : null}
              </span>
              <span className="adm-hint">{customSectionOpen ? "إخفاء ▲" : "تعديل ▼"}</span>
            </button>
            <p className="adm-hint">
              مُجمّعة هنا بدل تبويب التقدّم: عدّل ألوان أي حزمة طاولة (7 حزم) أو ارفع صورة مخصّصة لأي ظهر ورق (9 تصاميم).
            </p>

            {customSectionOpen ? (
              <div className="adm-stack">
                <span className="adm-sub-label">حزم الطاولات ({THEME_PACK_IDS.length} حزم)</span>
                <div className="adm-stack">
                  {THEME_PACK_IDS.map((id) => {
                    const base = THEME_PACKS[id];
                    const ov = themeOverrides[id];
                    const open = expandedThemeId === id;
                    const swatchColor = ov?.table && HEX_COLOR_RE.test(ov.table) ? ov.table : base.table;
                    const borderColor = ov?.border && HEX_COLOR_RE.test(ov.border) ? ov.border : base.border;
                    return (
                      <div key={id} className="adm-item-box">
                        <button
                          type="button"
                          className="adm-accordion-head"
                          aria-expanded={open}
                          onClick={() => setExpandedThemeId(open ? null : id)}
                        >
                          <span className="adm-accordion-title">
                            <span className="adm-swatch" style={{ background: swatchColor, borderColor }} />
                            <span>{ov?.label || base.label}</span>
                          </span>
                          <span className="adm-hint">{open ? "إخفاء ▲" : "تعديل ▼"}</span>
                        </button>
                        {open ? (
                          <div className="adm-stack">
                            <input
                              className="adm-input"
                              placeholder={`الاسم الافتراضي: ${base.label}`}
                              value={ov?.label ?? ""}
                              onChange={(e) => updateThemeOverride(id, "label", e.target.value)}
                            />
                            <div className="adm-grid-auto">
                              <ColorField label="خلفية الشاشة" value={ov?.screen ?? ""} placeholder={base.screen} onChange={(t) => updateThemeOverride(id, "screen", t)} />
                              <ColorField label="لباد الطاولة" value={ov?.table ?? ""} placeholder={base.table} onChange={(t) => updateThemeOverride(id, "table", t)} />
                              <ColorField label="الإطار" value={ov?.border ?? ""} placeholder={base.border} onChange={(t) => updateThemeOverride(id, "border", t)} />
                              <ColorField label="اللون المميز" value={ov?.accent ?? ""} placeholder={base.accent} onChange={(t) => updateThemeOverride(id, "accent", t)} />
                            </div>
                            {ov ? (
                              <div>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger adm-btn-sm"
                                  onClick={() => resetThemeOverride(id)}
                                >
                                  إعادة ألوان الحزمة الأصلية
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <div className="adm-divider" />
                <span className="adm-sub-label">ظهور البطاقات ({CARD_BACK_IDS.length} تصاميم)</span>
                <div className="adm-stack">
                  {CARD_BACK_IDS.map((id) => {
                    const ov = backOverrides[id];
                    const open = expandedBackId === id;
                    return (
                      <div key={id} className="adm-item-box">
                        <button
                          type="button"
                          className="adm-accordion-head"
                          aria-expanded={open}
                          onClick={() => setExpandedBackId(open ? null : id)}
                        >
                          <span className="adm-accordion-title">{ov?.label || CARD_BACK_LABELS[id]}</span>
                          <span className="adm-hint">
                            {ov?.customImageUrl ? "صورة مخصّصة · " : ""}
                            {open ? "إخفاء ▲" : "تعديل ▼"}
                          </span>
                        </button>
                        {open ? (
                          <div className="adm-stack">
                            <input
                              className="adm-input"
                              placeholder={`الاسم الافتراضي: ${CARD_BACK_LABELS[id]}`}
                              value={ov?.label ?? ""}
                              onChange={(e) => updateBackOverride(id, { label: e.target.value })}
                            />
                            <AdminImageField
                              label="صورة ظهر الورقة المخصّصة (اختياري)"
                              value={ov?.customImageUrl ?? null}
                              placeholder="https://... أو /api/media/..."
                              mediaAssets={mediaAssets}
                              busy={busy}
                              clearLabel="استعادة التصميم الأصلي"
                              onChange={(url) => updateBackOverride(id, { customImageUrl: url })}
                              onRefreshMedia={onRefreshMedia}
                              onNotify={onNotify}
                              onError={onError}
                            />
                            {ov ? (
                              <div>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-danger adm-btn-sm"
                                  onClick={() => updateBackOverride(id, null)}
                                >
                                  مسح التخصيص
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {/* ═════════ التبويب الفرعي 3: التحميل والدخول ═════════ */}
      {subTab === "bootAuth" ? (
        <>
          <section id="sec-boot-splash" className="adm-card">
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

          <section id="sec-welcome-auth" className="adm-card">
            <h2 className="adm-card-title">بوابة الترحيب وتسجيل الدخول</h2>
            <ToggleSwitch
              label="تسجيل الحسابات الجديدة"
              description="عند الإيقاف يُرفض إنشاء أي حساب جديد برسالة واضحة."
              scopeBadge="live"
              checked={features.registrationEnabled}
              onChange={(v) => onChangeFeature("registrationEnabled", v)}
            />
            <ToggleSwitch
              label="الدخول كضيف"
              description="يتحكم في إظهار خيار اللعب كضيف في بوابة الترحيب."
              scopeBadge="live"
              checked={features.guestPlayEnabled}
              onChange={(v) => onChangeFeature("guestPlayEnabled", v)}
            />
            <ToggleSwitch
              label="بوابة الترحيب"
              description="عند الإيقاف يتخطى اللاعبون الجدد شاشة الترحيب مباشرة."
              scopeBadge="live"
              checked={features.welcomeGateEnabled}
              onChange={(v) => onChangeFeature("welcomeGateEnabled", v)}
            />
            <ToggleSwitch
              label="تأجيل بوابة الترحيب لما بعد أول فوز أو المستوى 2 (موصى به)"
              description="يبدأ الضيف اللعب فورًا ولا تظهر بوابة التسجيل إلا بعد أول جولة رابحة أو بلوغ المستوى 2 (يتجاوز إذا أُلزم تسجيل الدخول)."
              scopeBadge="live"
              checked={ui.welcomeGate.deferUntilEngaged}
              onChange={(v) => updateWelcome("deferUntilEngaged", v)}
            />
            <div className="adm-divider" />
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
        </>
      ) : null}

      {/* ═════════ التبويب الفرعي 4: القوانين ═════════ */}
      {subTab === "rules" ? (
        <section id="sec-rules-cards" className="adm-card">
          <h2 className="adm-card-title">بطاقات القوانين والبطولات الإضافية</h2>
          <p className="adm-hint">
            بطاقات إضافية تظهر داخل شاشة القوانين ({ui.rules.extraCards.length}/8).
          </p>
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
      ) : null}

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

function UiChipGroup<T extends string | number>({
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

function ColorField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const valid = value.length === 0 || HEX_COLOR_RE.test(value.trim());
  return (
    <label className="adm-field">
      <span className="adm-hint">{label}</span>
      <input
        className={`adm-input adm-ltr${!valid ? " adm-input-invalid" : ""}`}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export default UiBrandingTab;
