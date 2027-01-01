import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const previewPath = join(root, "components/tarneeb/settings-live-preview.tsx");
const settingsPath = join(root, "app/(tabs)/settings.tsx");
const rulesPath = join(root, "app/(tabs)/rules.tsx");
const statsPath = join(root, "app/(tabs)/stats.tsx");

const readPreview = () => {
  expect(existsSync(previewPath), "components/tarneeb/settings-live-preview.tsx must exist").toBe(true);
  return readFileSync(previewPath, "utf8");
};

const readSettings = () => readFileSync(settingsPath, "utf8");
const readRules = () => readFileSync(rulesPath, "utf8");
const readStats = () => readFileSync(statsPath, "utf8");

describe("Wave 4 — Task 8: معاينة حية مدمجة ومثبتة في تبويب المظهر", () => {
  it("يصدّر SettingsLivePreview بجميع خصائص المظهر السبع وارتفاع مدمج 104 مع لباد وحدود الحزمة", () => {
    const src = readPreview();

    expect(src).toMatch(/export\s+function\s+SettingsLivePreview\b/);
    for (const prop of [
      "themePack",
      "cardBackOverride",
      "cardFaceColor",
      "cardPipSize",
      "cardEmblemSize",
      "cardFanCurve",
      "tableTextSize",
    ]) {
      expect(src, `missing prop ${prop}`).toContain(prop);
    }

    expect(src).toContain("getThemePack(themePack)");
    expect(src).toContain("effectiveCardBack(pack, cardBackOverride)");
    expect(src).toContain("resolveCardFace(pack, cardFaceColor, fourColorDeck)");
    expect(src).toContain("pack.table");
    expect(src).toContain("pack.border");
    expect(src).toMatch(/height:\s*104\b/);
  });

  it("يعرض 3 أوراق PlayingCard مدمجة (A♠ طرنيب، K♥، 10♦) مع dealFlip={false} وزوايا مروحة متجاوبة مع cardFanCurve", () => {
    const src = readPreview();

    expect(src).toContain("PlayingCard");
    expect(src).toContain("CardBack");

    // الأوراق الثلاث النموذجية: A♠ مع isTrump، ثم K♥، ثم 10♦
    expect(src).toMatch(/suit:\s*"spades"[^}]*rank:\s*14/);
    expect(src).toMatch(/suit:\s*"hearts"[^}]*rank:\s*13/);
    expect(src).toMatch(/suit:\s*"diamonds"[^}]*rank:\s*10/);
    expect(src).toContain("isTrump");

    // تمرير خصائص الورقة الحية دون ومضة قلب التوزيع عند التركيب
    expect(src).toContain("compact");
    expect(src).toContain("dealFlip={false}");
    expect(src).toContain("cardFace={");
    expect(src).toContain("pipSize={cardPipSize}");
    expect(src).toContain("emblemSize={cardEmblemSize}");

    // زوايا المروحة الثلاثة: خفيف ±4°، متوازن ±8°، عميق ±13°
    expect(src).toMatch(/gentle[^0-9\n]*4/);
    expect(src).toMatch(/balanced[^0-9\n]*8/);
    expect(src).toMatch(/deep[^0-9\n]*13/);
    expect(src).toContain("deg");
  });

  it("يعرض ظهر البطاقة الحي وشارة اللاعب العربية (أنت · 4 لطوش) المتجاوبة مع tableTextSize وعقد RTL", () => {
    const src = readPreview();

    expect(src).toMatch(/<CardBack[\s\S]*?pattern=\{cardBackPattern\}/);
    expect(src).toContain("أنت · 4 لطوش");
    expect(src).toMatch(/tableTextSize\s*===\s*"large"/);
    expect(src).toContain("arabicRow()");
    expect(src).toContain('writingDirection: "rtl"');
    expect(src).toContain("APP_COLORS");
  });

  it("يحمي liveMetaRow وpackLabel من تجاوز العرض على 360px ويثبّت اتجاه cardsFanRow ويجمّع قراءة المعاينة عبر accessible", () => {
    const src = readPreview();

    expect(src).toMatch(/<View\s+accessible\s+accessibilityLabel=\{`معاينة حية لثيم \$\{pack\.label\}`\}/);
    expect(src).toMatch(/liveMetaRow:\s*\{[^}]*maxWidth:\s*"100%"/);
    expect(src).toMatch(/packLabel:\s*\{[^}]*flexShrink:\s*1\b/);
    expect(src).toMatch(/cardsFanRow:\s*\{[^}]*direction:\s*"ltr"/);
  });

  it("يثبّت SettingsLivePreview في settings.tsx مباشرة بين الترويسة وScrollView عند activeTab === appearance ويزيل AppearancePreview", () => {
    const src = readSettings();

    expect(src).toContain("SettingsLivePreview");
    expect(src).not.toContain("<AppearancePreview");
    expect(src).not.toContain("function AppearancePreview");
    expect(src).not.toContain("previewSurface");

    // التحقق من موضع التثبيت: بعد إغلاق الترويسة (header) وقبل <ScrollView العمودي للمحتوى
    const tablistIdx = src.indexOf('accessibilityRole="tablist"');
    expect(tablistIdx).toBeGreaterThan(-1);
    const pinnedIdx = src.indexOf("styles.pinnedPreviewWrap");
    expect(pinnedIdx).toBeGreaterThan(tablistIdx);

    const verticalScrollIdx = src.indexOf('keyboardShouldPersistTaps="handled"');
    expect(verticalScrollIdx).toBeGreaterThan(pinnedIdx);

    const pinnedSlice = src.slice(tablistIdx, verticalScrollIdx);
    expect(pinnedSlice).toContain('activeTab === "appearance"');
    expect(pinnedSlice).toContain("styles.pinnedPreviewWrap");
    expect(pinnedSlice).toContain("<SettingsLivePreview");

    // تمرير إعدادات المظهر السبع الحية وعدم تكرار المعاينة داخل ScrollView
    const allOccurrences = src.match(/<SettingsLivePreview\b/g) ?? [];
    expect(allOccurrences).toHaveLength(1);
    for (const binding of [
      "themePack={effectiveThemePack}",
      "cardBackOverride={settings.cardBackOverride}",
      "cardFaceColor={settings.cardFaceColor}",
      "cardPipSize={settings.cardPipSize}",
      "cardEmblemSize={settings.cardEmblemSize}",
      "cardFanCurve={settings.cardFanCurve}",
      "tableTextSize={settings.tableTextSize}",
    ]) {
      expect(pinnedSlice, `missing prop binding ${binding}`).toContain(binding);
    }
  });
});

describe("Wave 4 — Task 9: قواعد الطرنيب المصوّرة وشرائط نسب الإحصاءات", () => {
  it("تستخدم rules.tsx عنوان قواعد لعبة الطرنيب ومصطلح اللطوش الموحد وتحافظ على عقد Android RTL", () => {
    const src = readRules();

    expect(src).toContain("قواعد لعبة الطرنيب");
    expect(src).toContain("دليل سريع ومصوّر لقواعد اللعب وحساب النقاط داخل المجلس.");
    expect(src).toContain("حسم اللطشة");
    expect(src).toContain("لطشاته");
    expect(src).toContain("اللطوش");

    for (const legacy of ["اللمّة", "لممه", "اللمم", "قواعد النسخة المحلية", "يمكن تكييف"]) {
      expect(src, `legacy term found: ${legacy}`).not.toContain(legacy);
    }

    // عقد Android RTL وSafeArea
    expect(src).toContain("edges={TAB_SCREEN_SAFE_EDGES}");
    expect(src).toContain("getTabScreenBottomPadding(insets.bottom, 40)");
    expect(src).toContain('safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" }');
    expect(src).not.toContain('alignItems: "flex-end"');
  });

  it("تتضمن rules.tsx الكتل البصرية الثلاث (rankLadder، trumpCutDemo، scoringDemo) مع حماية BiDi للرموز والأرقام الموقّعة", () => {
    const src = readRules();

    // 1. سلم قوة الأوراق (rankLadder) من اليمين إلى اليسار عبر arabicRow()
    expect(src).toContain("rankLadder");
    expect(src).toContain("arabicRow()");
    for (const token of ['"A"', '"K"', '"Q"', '"J"', '"10"', '"…"', '"2"']) {
      expect(src, `missing rank token ${token}`).toContain(token);
    }

    // 2. مثال القطع بالطرنيب (trumpCutDemo): A♥ مقاد ضد 2♠ طرنيب يفوز ✓
    expect(src).toContain("trumpCutDemo");
    expect(src).toContain("A♥");
    expect(src).toContain("مقاد");
    expect(src).toContain("2♠");
    expect(src).toContain("طرنيب");
    expect(src).toContain("يفوز ✓");

    // 3. مثال النقاط (scoringDemo): نجاح +9 مقابل إخفاق -8 والخصم +7
    expect(src).toContain("scoringDemo");
    expect(src).toContain("طلب 8");
    expect(src).toContain("9 لطوش");
    expect(src).toContain("+9");
    expect(src).toContain("6 لطوش");
    expect(src).toContain("-8");
    expect(src).toContain("والخصم");
    expect(src).toContain("+7");

    // حماية BiDi لرموز الأوراق والإشارات الموقّعة
    expect(src).toContain('writingDirection: "ltr"');
  });

  it("تحقق بطاقات ScoringDiagram تباين WCAG AA الداكن مع flexShrink للعناوين وتجميع accessible للرسوم الثلاثة", () => {
    const src = readRules();

    // خلفية داكنة عالية التباين (>= 6.2:1) لبطاقتي النجاح والإخفاق وشارتي +9 / -8 مع الحفاظ على الحدود الدلالية
    expect(src).toMatch(/scoreOutcomeSuccess:\s*\{[^}]*backgroundColor:\s*"rgba\(9,34,27,0\.72\)"[^}]*borderColor:/);
    expect(src).toMatch(/scoreOutcomeFail:\s*\{[^}]*backgroundColor:\s*"rgba\(9,34,27,0\.72\)"[^}]*borderColor:/);
    expect(src).toMatch(/scoreDeltaPillSuccess:\s*\{[^}]*backgroundColor:\s*"rgba\(9,34,27,0\.82\)"[^}]*borderColor:/);
    expect(src).toMatch(/scoreDeltaPillFail:\s*\{[^}]*backgroundColor:\s*"rgba\(9,34,27,0\.82\)"[^}]*borderColor:/);

    // منع خروج الشارة الرقمية في عرض 360px مع خطوط النظام الكبيرة دون استخدام alignItems: "flex-end"
    expect(src).toMatch(/scoreOutcomeTitleSuccess:\s*\{[^}]*flexShrink:\s*1\b[^}]*textAlign:\s*"right"/);
    expect(src).toMatch(/scoreOutcomeTitleFail:\s*\{[^}]*flexShrink:\s*1\b[^}]*textAlign:\s*"right"/);
    expect(src).not.toContain('alignItems: "flex-end"');

    // تجميع accessible مع تسميات وصفية كاملة على جذور الرسوم الثلاثة
    expect(src).toMatch(/<View\s+accessible\s+style=\{styles\.rankLadder\}\s+accessibilityLabel="ترتيب قوة الأوراق من الأقوى A إلى الأضعف 2"/);
    expect(src).toMatch(/<View\s+accessible\s+style=\{styles\.trumpCutDemo\}\s+accessibilityLabel="مثال القطع بالطرنيب: ورقة 2 بستوني تفوز على آص كبة"/);
    expect(src).toMatch(
      /<View\s+accessible\s+style=\{styles\.scoringDemo\}\s+accessibilityLabel="مثال حساب النقاط: نجاح طلب 8 بـ 9 لطوش يعطي \+9، وإخفاق طلب 8 بـ 6 لطوش يخصم -8 ويحصل الخصم على \+7"/,
    );
  });

  it("تعرض stats.tsx شريط rateBarTrack وrateBarFill الآمن داخل بطاقة نجاح طلباتك (0% عند عدم وجود طلبات)", () => {
    const src = readStats();

    expect(src).toContain("rateBarTrack");
    expect(src).toContain("rateBarFill");
    expect(src).toContain('accessibilityRole="progressbar"');
    expect(src).toMatch(/summary\.ownContractAttempts\s*===\s*0[\s\S]*?0[\s\S]*?Math\.min\(100,\s*Math\.max\(0,/);
    expect(src).toContain("width: `${");

    // تأكد من ربط النسبة ببطاقة Metric الخاصة بنجاح طلباتك واتجاه التعبئة العربي
    const metricLine = src.match(/<Metric\s+label="نجاح طلباتك"[\s\S]*?\/>/);
    expect(metricLine?.[0]).toBeTruthy();
    expect(metricLine?.[0]).toMatch(/progressPct=\{|ratePct=\{/);
    expect(src).toMatch(/rateBarTrack:\s*\{[^}]*flexDirection:\s*arabicRow\(\)/);
  });

  it("تعرض stats.tsx شريط tricksRatioBar داخل RoundHistoryCard بتقسيم آمن ومقيد بين 0..100%", () => {
    const src = readStats();

    const cardStart = src.indexOf("function RoundHistoryCard");
    const stylesStart = src.indexOf("const styles = StyleSheet.create");
    expect(cardStart).toBeGreaterThan(-1);
    expect(stylesStart).toBeGreaterThan(cardStart);

    const cardBody = src.slice(cardStart, stylesStart);
    expect(cardBody).toContain("tricksRatioBar");
    expect(cardBody).toContain("tricksRatioTeam0");
    expect(cardBody).toContain("tricksRatioTeam1");
    expect(cardBody).toContain("record.tricksTeam0 + record.tricksTeam1");
    expect(cardBody).toContain("Math.min(100, Math.max(0,");

    expect(src).toMatch(/tricksRatioBar:\s*\{[^}]*flexDirection:\s*arabicRow\(\)/);
    expect(src).not.toContain("اللمم");
  });

  it("تدعم rules.tsx وضع الألوان الأربعة في سلم قوة الأوراق RankLadderDiagram", () => {
    const src = readRules();
    expect(src).toContain("useOptionalGame");
    expect(src).toContain("FOUR_COLOR_SUIT_TOKENS");
    expect(src).toContain("suitKey");
    expect(src).toContain("fourColorDeck");
  });
});

