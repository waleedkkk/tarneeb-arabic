import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const previewPath = join(root, "components/tarneeb/settings-live-preview.tsx");
const settingsPath = join(root, "app/(tabs)/settings.tsx");

const readPreview = () => {
  expect(existsSync(previewPath), "components/tarneeb/settings-live-preview.tsx must exist").toBe(true);
  return readFileSync(previewPath, "utf8");
};

const readSettings = () => readFileSync(settingsPath, "utf8");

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
    expect(src).toContain("resolveCardFace(pack, cardFaceColor)");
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

  it("يثبّت SettingsLivePreview في settings.tsx مباشرة بين الترويسة وScrollView عند activeTab === appearance ويزيل AppearancePreview", () => {
    const src = readSettings();

    expect(src).toContain("SettingsLivePreview");
    expect(src).not.toContain("<AppearancePreview");
    expect(src).not.toContain("function AppearancePreview");
    expect(src).not.toContain("previewSurface");

    // التحقق من موضع التثبيت: بعد إغلاق الترويسة (header) وقبل <ScrollView العمودي للمحتوى
    const modeScrollEnd = src.indexOf("</ScrollView>");
    expect(modeScrollEnd).toBeGreaterThan(-1);
    const headerCloseIdx = src.indexOf("</View>", modeScrollEnd);
    expect(headerCloseIdx).toBeGreaterThan(modeScrollEnd);

    const verticalScrollIdx = src.indexOf('keyboardShouldPersistTaps="handled"');
    expect(verticalScrollIdx).toBeGreaterThan(headerCloseIdx);

    const pinnedSlice = src.slice(headerCloseIdx, verticalScrollIdx);
    expect(pinnedSlice).toContain('activeTab === "appearance"');
    expect(pinnedSlice).toContain("styles.pinnedPreviewWrap");
    expect(pinnedSlice).toContain("<SettingsLivePreview");

    // تمرير إعدادات المظهر السبع الحية وعدم تكرار المعاينة داخل ScrollView
    const allOccurrences = src.match(/<SettingsLivePreview\b/g) ?? [];
    expect(allOccurrences).toHaveLength(1);
    for (const binding of [
      "themePack={settings.themePack}",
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
