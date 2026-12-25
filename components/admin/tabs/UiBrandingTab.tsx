import { useState } from "react";
import { Switch, Text, TextInput, TouchableOpacity, View } from "react-native";

import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  type FieldRequirement,
  type GameAdminConfig,
} from "@/shared/game-admin-config";

const PLACEHOLDER_COLOR = "rgba(180,214,199,0.52)";
const SWITCH_THUMB_COLOR = APP_COLORS.cream;

const PROMO_TONES: { value: GameAdminConfig["ui"]["home"]["promoCard"]["tone"]; label: string }[] = [
  { value: "gold", label: "ذهبي" },
  { value: "emerald", label: "زمردي" },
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
  bootTipsDraft: string;
  bootOverlayMsDraft: string;
  busy: boolean;
  onChangeUi: (updater: (prev: GameAdminConfig["ui"]) => GameAdminConfig["ui"]) => void;
  onChangeBootTipsDraft: (text: string) => void;
  onChangeBootOverlayMsDraft: (text: string) => void;
  onResetUiDefaults: () => void;
  onSave: () => void;
}

function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={s.toggleRow}>
      <View style={s.toggleCopy}>
        <Text style={s.toggleLabel}>{label}</Text>
        {description ? <Text style={s.toggleDesc}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: "rgba(180,214,199,0.22)", true: APP_COLORS.gold }}
        thumbColor={SWITCH_THUMB_COLOR}
      />
    </View>
  );
}

export function UiBrandingTab({
  ui,
  bootTipsDraft,
  bootOverlayMsDraft,
  busy,
  onChangeUi,
  onChangeBootTipsDraft,
  onChangeBootOverlayMsDraft,
  onResetUiDefaults,
  onSave,
}: UiBrandingTabProps) {
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleText, setNewRuleText] = useState("");

  const updateHome = <K extends keyof GameAdminConfig["ui"]["home"]>(
    key: K,
    value: GameAdminConfig["ui"]["home"][K],
  ) => onChangeUi((prev) => ({ ...prev, home: { ...prev.home, [key]: value } }));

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

  return (
    <View style={s.tabWrap}>
      {/* معاينة مصغّرة حية */}
      <View style={s.previewBox}>
        <Text style={s.previewEyebrow}>{ui.home.eyebrow}</Text>
        <Text style={s.previewTitle}>{ui.home.welcomeTitle}</Text>
        {ui.home.subtitle.trim().length > 0 ? (
          <Text style={s.previewSub}>{ui.home.subtitle}</Text>
        ) : null}
        <View style={s.previewCta}>
          <Text style={s.previewCtaText}>{ui.home.primaryCtaLabel}</Text>
        </View>
        <View style={s.previewSplashStrip}>
          <Text style={s.hint}>
            شاشة التحميل: {ui.bootSplash.brandTitle} · {ui.bootSplash.statusTitle}
          </Text>
        </View>
      </View>

      {/* الشاشة الأولى */}
      <View style={s.card}>
        <Text style={s.cardTitle}>الشاشة الأولى (الرئيسية)</Text>
        <Text style={s.subLabel}>الشارة العلوية</Text>
        <TextInput
          value={ui.home.eyebrow}
          onChangeText={(v) => updateHome("eyebrow", v)}
          maxLength={40}
          style={s.input}
        />
        <Text style={s.subLabel}>عنوان الترحيب</Text>
        <TextInput
          value={ui.home.welcomeTitle}
          onChangeText={(v) => updateHome("welcomeTitle", v)}
          maxLength={80}
          style={s.input}
        />
        <Text style={s.subLabel}>السطر التعريفي</Text>
        <TextInput
          value={ui.home.subtitle}
          onChangeText={(v) => updateHome("subtitle", v)}
          maxLength={160}
          style={s.input}
        />
        <Text style={s.subLabel}>نص زر البدء الرئيسي</Text>
        <TextInput
          value={ui.home.primaryCtaLabel}
          onChangeText={(v) => updateHome("primaryCtaLabel", v)}
          maxLength={48}
          style={s.input}
        />
        <Text style={s.subLabel}>النص التذييلي أسفل الشاشة</Text>
        <TextInput
          value={ui.home.footnote}
          onChangeText={(v) => updateHome("footnote", v)}
          maxLength={160}
          style={s.input}
        />
        <Text style={s.subLabel}>رابط شعار مخصص (اختياري: https:// أو /api/media/...)</Text>
        <TextInput
          value={ui.home.customLogoUrl ?? ""}
          onChangeText={(v) => updateHome("customLogoUrl", v.trim() === "" ? null : v.trim())}
          placeholder="اتركه فارغًا للشعار الأصلي"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />
        <Text style={s.subLabel}>رابط خلفية مخصصة (اختياري: https:// أو /api/media/...)</Text>
        <TextInput
          value={ui.home.customBackdropUrl ?? ""}
          onChangeText={(v) => updateHome("customBackdropUrl", v.trim() === "" ? null : v.trim())}
          placeholder="اتركه فارغًا للخلفية الأصلية"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />

        <ToggleRow
          label="إظهار بطاقة التقدّم والمستوى"
          value={ui.home.showProgressionCard}
          onChange={(v) => updateHome("showProgressionCard", v)}
        />
        <ToggleRow
          label="إظهار بطاقة لغز اليوم"
          value={ui.home.showDailyPuzzleBanner}
          onChange={(v) => updateHome("showDailyPuzzleBanner", v)}
        />
        <ToggleRow
          label="إظهار زر رحلة المجلس"
          value={ui.home.showCampaignButton}
          onChange={(v) => updateHome("showCampaignButton", v)}
        />
        <ToggleRow
          label="إظهار زر اللعب المحلي"
          value={ui.home.showLocalRoomButton}
          onChange={(v) => updateHome("showLocalRoomButton", v)}
        />
        <ToggleRow
          label="إظهار شارة الترتيب العلوي (#rank)"
          value={ui.home.showRankBadge}
          onChange={(v) => updateHome("showRankBadge", v)}
        />
        <ToggleRow
          label="إظهار شريط تثبيت PWA"
          value={ui.home.showPwaInstallBanner}
          onChange={(v) => updateHome("showPwaInstallBanner", v)}
        />
        <ToggleRow
          label="إظهار زر تسجيل/دخول للضيف"
          value={ui.home.showGuestAuthButton}
          onChange={(v) => updateHome("showGuestAuthButton", v)}
        />
        <ToggleRow
          label="تفعيل حركة الدخول الافتتاحية"
          value={ui.home.enableIntroAnimation}
          onChange={(v) => updateHome("enableIntroAnimation", v)}
        />
        <ToggleRow
          label="تفعيل ذرات الذهب والإضاءة المحيطية"
          value={ui.home.enableAmbientMotes}
          onChange={(v) => updateHome("enableAmbientMotes", v)}
        />

        <Text style={s.subLabel}>البطاقة الترويجية الاختيارية (Promo Card)</Text>
        <ToggleRow
          label="تفعيل البطاقة الترويجية"
          value={ui.home.promoCard.enabled}
          onChange={(v) => updatePromo("enabled", v)}
        />
        <TextInput
          value={ui.home.promoCard.title}
          onChangeText={(v) => updatePromo("title", v)}
          maxLength={80}
          placeholder="عنوان البطاقة"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <TextInput
          value={ui.home.promoCard.body}
          onChangeText={(v) => updatePromo("body", v)}
          maxLength={240}
          multiline
          placeholder="وصف قصير للفعالية أو الإعلان"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={[s.input, s.multiline]}
        />
        <TextInput
          value={ui.home.promoCard.ctaLabel}
          onChangeText={(v) => updatePromo("ctaLabel", v)}
          maxLength={40}
          placeholder="نص الزر (اختياري)"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <Text style={s.subLabel}>إجراء الزر</Text>
        <View style={s.row}>
          {PROMO_ACTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => updatePromo("actionType", opt.value)}
              style={[s.chip, ui.home.promoCard.actionType === opt.value && s.chipActive]}
            >
              <Text style={[s.chipText, ui.home.promoCard.actionType === opt.value && s.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {ui.home.promoCard.actionType === "url" ? (
          <TextInput
            value={ui.home.promoCard.actionUrl}
            onChangeText={(v) => updatePromo("actionUrl", v.trim())}
            placeholder="https://..."
            placeholderTextColor={PLACEHOLDER_COLOR}
            autoCapitalize="none"
            style={[s.input, s.ltrInput]}
          />
        ) : null}
        <Text style={s.subLabel}>لون البطاقة</Text>
        <View style={s.row}>
          {PROMO_TONES.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => updatePromo("tone", opt.value)}
              style={[s.chip, ui.home.promoCard.tone === opt.value && s.chipActive]}
            >
              <Text style={[s.chipText, ui.home.promoCard.tone === opt.value && s.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* شاشة التحميل */}
      <View style={s.card}>
        <Text style={s.cardTitle}>شاشة التحميل والبداية</Text>
        <Text style={s.hint}>
          على الويب تتحدّث شاشة الإقلاع فورًا في الزيارات التالية عبر الكاش، وعلى APK تظهر الطبقة الديناميكية عند ضبط مدة أعلى من 0ms.
        </Text>
        <Text style={s.subLabel}>اسم العلامة</Text>
        <TextInput
          value={ui.bootSplash.brandTitle}
          onChangeText={(v) => updateBoot("brandTitle", v)}
          maxLength={40}
          style={s.input}
        />
        <Text style={s.subLabel}>الوصف الفرعي</Text>
        <TextInput
          value={ui.bootSplash.tagline}
          onChangeText={(v) => updateBoot("tagline", v)}
          maxLength={80}
          style={s.input}
        />
        <Text style={s.subLabel}>عنوان حالة التحميل</Text>
        <TextInput
          value={ui.bootSplash.statusTitle}
          onChangeText={(v) => updateBoot("statusTitle", v)}
          maxLength={60}
          style={s.input}
        />
        <Text style={s.subLabel}>السطر الثانوي لحالة التحميل</Text>
        <TextInput
          value={ui.bootSplash.statusSubtitle}
          onChangeText={(v) => updateBoot("statusSubtitle", v)}
          maxLength={80}
          style={s.input}
        />
        <Text style={s.subLabel}>لون التمييز (Hex #RRGGBB، اختياري)</Text>
        <TextInput
          value={ui.bootSplash.accentColor ?? ""}
          onChangeText={(v) => updateBoot("accentColor", v.trim() === "" ? null : v.trim())}
          placeholder="مثال: #C9A84C"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />
        <Text style={s.subLabel}>مدة طبقة التحميل داخل التطبيق (0–2500 مللي ثانية، 0 = بدون تأخير)</Text>
        <TextInput
          value={bootOverlayMsDraft}
          onChangeText={onChangeBootOverlayMsDraft}
          keyboardType="number-pad"
          style={[s.input, s.ltrInput]}
        />
        <ToggleRow
          label="إظهار نصيحة عشوائية أثناء التحميل"
          value={ui.bootSplash.showTips}
          onChange={(v) => updateBoot("showTips", v)}
        />
        <Text style={s.subLabel}>قائمة النصائح (سطر لكل نصيحة، حتى 20)</Text>
        <TextInput
          value={bootTipsDraft}
          onChangeText={onChangeBootTipsDraft}
          multiline
          placeholder="اكتب نصيحة في كل سطر…"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={[s.input, s.multiline]}
        />
      </View>

      {/* بوابة الترحيب وسياسة التسجيل */}
      <View style={s.card}>
        <Text style={s.cardTitle}>بوابة الترحيب وتسجيل الدخول</Text>
        <Text style={s.subLabel}>الشارة العلوية</Text>
        <TextInput
          value={ui.welcomeGate.eyebrow}
          onChangeText={(v) => updateWelcome("eyebrow", v)}
          maxLength={40}
          style={s.input}
        />
        <Text style={s.subLabel}>العنوان الرئيسي</Text>
        <TextInput
          value={ui.welcomeGate.title}
          onChangeText={(v) => updateWelcome("title", v)}
          maxLength={80}
          style={s.input}
        />
        <Text style={s.subLabel}>الوصف</Text>
        <TextInput
          value={ui.welcomeGate.subtitle}
          onChangeText={(v) => updateWelcome("subtitle", v)}
          maxLength={220}
          multiline
          style={[s.input, s.multiline]}
        />
        <Text style={s.subLabel}>نصوص الأزرار</Text>
        <TextInput
          value={ui.welcomeGate.registerBtnLabel}
          onChangeText={(v) => updateWelcome("registerBtnLabel", v)}
          maxLength={48}
          placeholder="زر إنشاء الحساب"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <TextInput
          value={ui.welcomeGate.loginBtnLabel}
          onChangeText={(v) => updateWelcome("loginBtnLabel", v)}
          maxLength={48}
          placeholder="زر تسجيل الدخول"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <TextInput
          value={ui.welcomeGate.guestBtnLabel}
          onChangeText={(v) => updateWelcome("guestBtnLabel", v)}
          maxLength={48}
          placeholder="زر الدخول كضيف"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <TextInput
          value={ui.welcomeGate.guestBtnHint}
          onChangeText={(v) => updateWelcome("guestBtnHint", v)}
          maxLength={100}
          placeholder="تلميح أسفل زر الضيف"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={s.input}
        />
        <Text style={s.subLabel}>رسالة إيقاف التسجيل</Text>
        <TextInput
          value={ui.welcomeGate.registrationPausedMessage}
          onChangeText={(v) => updateWelcome("registrationPausedMessage", v)}
          maxLength={200}
          multiline
          style={s.input}
        />

        <Text style={s.subLabel}>مزايا إنشاء الحساب ({ui.welcomeGate.benefits.length}/5)</Text>
        {ui.welcomeGate.benefits.map((item, idx) => (
          <View key={idx} style={s.itemBox}>
            <TextInput
              value={item.text}
              onChangeText={(text) => {
                const next = ui.welcomeGate.benefits.map((b, i) => (i === idx ? { ...b, text } : b));
                updateWelcome("benefits", next);
              }}
              maxLength={120}
              style={s.input}
            />
            <View style={s.row}>
              {BENEFIT_ICONS.map((iconOpt) => (
                <TouchableOpacity
                  key={iconOpt.value}
                  onPress={() => {
                    const next = ui.welcomeGate.benefits.map((b, i) =>
                      i === idx ? { ...b, icon: iconOpt.value } : b,
                    );
                    updateWelcome("benefits", next);
                  }}
                  style={[s.chip, item.icon === iconOpt.value && s.chipActive]}
                >
                  <Text style={[s.chipText, item.icon === iconOpt.value && s.chipTextActive]}>
                    {iconOpt.label}
                  </Text>
                </TouchableOpacity>
              ))}
              {ui.welcomeGate.benefits.length > 1 ? (
                <TouchableOpacity
                  onPress={() =>
                    updateWelcome(
                      "benefits",
                      ui.welcomeGate.benefits.filter((_, i) => i !== idx),
                    )
                  }
                  style={s.dangerBtn}
                >
                  <Text style={s.dangerBtnText}>حذف</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ))}
        {ui.welcomeGate.benefits.length < 5 ? (
          <TouchableOpacity onPress={addBenefit} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>+ إضافة ميزة</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={s.subLabel}>حقل البريد الإلكتروني عند التسجيل</Text>
        <View style={s.row}>
          {FIELD_REQ_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => updateAuth("emailRequirement", opt.value)}
              style={[s.chip, ui.authPolicy.emailRequirement === opt.value && s.chipActive]}
            >
              <Text style={[s.chipText, ui.authPolicy.emailRequirement === opt.value && s.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={s.subLabel}>حقل رقم الهاتف عند التسجيل</Text>
        <View style={s.row}>
          {FIELD_REQ_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => updateAuth("phoneRequirement", opt.value)}
              style={[s.chip, ui.authPolicy.phoneRequirement === opt.value && s.chipActive]}
            >
              <Text style={[s.chipText, ui.authPolicy.phoneRequirement === opt.value && s.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={s.subLabel}>الحد الأدنى لطول كلمة المرور</Text>
        <View style={s.row}>
          {PASSWORD_MIN_OPTIONS.map((len) => (
            <TouchableOpacity
              key={len}
              onPress={() => updateAuth("minPasswordLength", len)}
              style={[s.chip, ui.authPolicy.minPasswordLength === len && s.chipActive]}
            >
              <Text style={[s.chipText, ui.authPolicy.minPasswordLength === len && s.chipTextActive]}>
                {len} أحرف
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={s.subLabel}>رمز الدولة الاحتياطي (حرفان، مثال: PS أو JO أو SA)</Text>
        <TextInput
          value={ui.authPolicy.fallbackCountryIso}
          onChangeText={(v) => updateAuth("fallbackCountryIso", v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
          maxLength={2}
          autoCapitalize="characters"
          style={[s.input, s.ltrInput]}
        />
        <Text style={s.subLabel}>رسالة أعلى نموذج التسجيل</Text>
        <TextInput
          value={ui.authPolicy.postRegisterWelcomeNote}
          onChangeText={(v) => updateAuth("postRegisterWelcomeNote", v)}
          maxLength={200}
          multiline
          style={s.input}
        />
      </View>

      {/* القوانين والتبويبات */}
      <View style={s.card}>
        <Text style={s.cardTitle}>شاشة القوانين وشريط التبويبات</Text>
        <ToggleRow
          label="إظهار تبويب الإحصاءات"
          value={ui.tabs.showStatsTab}
          onChange={(v) => updateTabs("showStatsTab", v)}
        />
        <ToggleRow
          label="إظهار تبويب القواعد"
          value={ui.tabs.showRulesTab}
          onChange={(v) => updateTabs("showRulesTab", v)}
        />

        <Text style={s.subLabel}>بطاقات قوانين أو بطولات إضافية ({ui.rules.extraCards.length}/8)</Text>
        {ui.rules.extraCards.map((card) => (
          <View key={card.id} style={s.itemBox}>
            <Text style={s.toggleLabel}>{card.title}</Text>
            <Text style={s.toggleDesc}>{card.text}</Text>
            <TouchableOpacity
              onPress={() =>
                onChangeUi((prev) => ({
                  ...prev,
                  rules: { extraCards: prev.rules.extraCards.filter((c) => c.id !== card.id) },
                }))
              }
              style={s.dangerBtn}
            >
              <Text style={s.dangerBtnText}>حذف البطاقة</Text>
            </TouchableOpacity>
          </View>
        ))}
        {ui.rules.extraCards.length < 8 ? (
          <View style={s.itemBox}>
            <TextInput
              value={newRuleTitle}
              onChangeText={setNewRuleTitle}
              maxLength={80}
              placeholder="عنوان البطاقة الجديدة"
              placeholderTextColor={PLACEHOLDER_COLOR}
              style={s.input}
            />
            <TextInput
              value={newRuleText}
              onChangeText={setNewRuleText}
              maxLength={500}
              multiline
              placeholder="نص القاعدة أو تنبيه البطولة…"
              placeholderTextColor={PLACEHOLDER_COLOR}
              style={[s.input, s.multiline]}
            />
            <TouchableOpacity
              disabled={!newRuleTitle.trim() || !newRuleText.trim()}
              onPress={addExtraRule}
              style={[s.secondaryBtn, (!newRuleTitle.trim() || !newRuleText.trim()) && s.disabled]}
            >
              <Text style={s.secondaryBtnText}>+ إضافة بطاقة قانون</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <View style={s.actionsFooter}>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            onResetUiDefaults();
            onChangeBootTipsDraft(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.loadingTips.join("\n"));
            onChangeBootOverlayMsDraft(String(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.inAppOverlayMinMs));
          }}
          style={[s.secondaryBtn, busy && s.disabled]}
        >
          <Text style={s.secondaryBtnText}>استعادة افتراضيات الواجهات</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={onSave}
          style={[s.primaryBtn, busy && s.disabled]}
        >
          <Text style={s.primaryBtnText}>حفظ إعدادات الواجهات</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
