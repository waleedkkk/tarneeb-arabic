import { readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import {
  BID_BUTTON_HEIGHT,
  BID_GRID_GAP,
  getBidGridLayout,
  getStrengthColumns,
  getSuitButtonSize,
  getTableHudLayout,
  STRENGTH_GRID_GAP,
  SUIT_GRID_GAP,
} from "../lib/tarneeb/responsive-layout";
import { ANDROID_TEST_VIEWPORTS } from "../lib/tarneeb/native-ui-layout";

/**
 * اختبارات انحدار لتجاوب شاشتي المزايدة والطاولة على مقاسات الهواتف المستهدفة:
 * شبكة الأزرار تملأ الصف دون تجاوز، وأزرار الطرنيب تبقى عمودين،
 * وبطاقات القوة تنهار لعمود واحد مقروء على الضيق، وشريط الطاولة العلوي يتسع.
 */

const indexPath = join(process.cwd(), "app/(tabs)/index.tsx");
const indexSrc = readFileSync(indexPath, "utf8");
const tablePath = join(process.cwd(), "components/tarneeb/table.tsx");
const tableSrc = readFileSync(tablePath, "utf8");

describe("تجاوب شبكة أزرار المزايدة", () => {
  it.each([320, 360, 412])("يملأ الصف تمامًا دون تجاوز على عرض %ipx", (width) => {
    const layout = getBidGridLayout(width);
    const content = width - 40 - 24;
    const total = layout.columns * layout.buttonWidth + (layout.columns - 1) * layout.gap;
    expect(total).toBeLessThanOrEqual(content + 0.01);
    expect(content - total).toBeLessThan(layout.buttonWidth);
    expect(layout.buttonHeight).toBe(BID_BUTTON_HEIGHT);
    expect(layout.gap).toBe(BID_GRID_GAP);
  });

  it("يحافظ على 4 أعمدة على الشاشات الصغيرة ويوسع على الكبيرة", () => {
    expect(getBidGridLayout(320).columns).toBe(4);
    expect(getBidGridLayout(360).columns).toBe(4);
    expect(getBidGridLayout(412).columns).toBe(5);
    expect(getBidGridLayout(768).columns).toBe(7);
  });

  it("يحد عرض الزر الأقصى على الشاشات الواسعة بدل التمدد", () => {
    expect(getBidGridLayout(768).buttonWidth).toBeLessThanOrEqual(76);
    expect(getBidGridLayout(360).buttonWidth).toBeGreaterThan(56);
  });
});

describe("تجاوب أزرار الطرنيب وبطاقات القوة", () => {
  it("يبقي حجم التصميم الأصلي على الشاشات القياسية", () => {
    expect(getSuitButtonSize(360)).toEqual({ width: 134, height: 124 });
    expect(getSuitButtonSize(412)).toEqual({ width: 134, height: 124 });
  });

  it("يتقلص ليبقي عمودين على الشاشات الضيقة بدل السقوط لعمود واحد", () => {
    const small = getSuitButtonSize(300);
    expect(small.width).toBeLessThan(134);
    expect(2 * small.width + SUIT_GRID_GAP).toBeLessThanOrEqual(300 - 40 + 0.01);
  });

  it("يعرض بطاقات القوة عمودين على القياسية وعمودًا واحدًا على الضيقة", () => {
    expect(getStrengthColumns(360)).toBe(2);
    expect(getStrengthColumns(412)).toBe(2);
    expect(getStrengthColumns(320)).toBe(1);
    expect(STRENGTH_GRID_GAP).toBe(8);
  });
});

describe("تجاوب شريط الطاولة العلوي", () => {
  it.each([ANDROID_TEST_VIEWPORTS.compact.width, ANDROID_TEST_VIEWPORTS.standard.width])(
    "يتسع الشريط العلوي (عدادان + شارة) على عرض %ipx",
    (width) => {
      const hud = getTableHudLayout(width);
      expect(hud.fits).toBe(true);
      expect(hud.availableWidth).toBeGreaterThanOrEqual(hud.minNeededWidth);
    },
  );

  it("يترك خانة سجل اللطوش ضيقة لأن محتواها زر واحد فقط", () => {
    expect(getTableHudLayout(360).placeholderWidth).toBeLessThan(getTableHudLayout(360).actionSlotWidth);
  });
});

const stagePath = join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx");
const stageSrc = readFileSync(stagePath, "utf8");

describe("ربط التجاوب بالمكونات", () => {
  it("مسرح المزايدة والطرنيب يحسب التخطيط من عرض النافذة الفعّال", () => {
    expect(indexSrc).toContain("useEffectiveViewportWidth");
    expect(stageSrc).toContain("useEffectiveViewportWidth");
    expect(stageSrc).toContain("getBidGridLayout(width)");
    expect(stageSrc).toContain("getCompactSuitDockMetrics(width)");
    expect(stageSrc).toContain("getStrengthColumns(width)");
  });

  it("شبكات المزايدة والطرنيب تستخدم الفجوة بدل الهوامش حتى لا يتجاوز الالتفاف", () => {
    expect(stageSrc).toMatch(/bidGrid:\s*\{[^}]*flexDirection:\s*"column"[^}]*gap:\s*8/);
    expect(stageSrc).toMatch(/bidGridRow:\s*\{[^}]*flexDirection:\s*arabicRow\(\)[^}]*justifyContent:\s*"center"[^}]*gap:\s*8/);
    expect(stageSrc).toContain("style={[styles.suitDockRow, { gap: suitDock.gap }]}");
    expect(stageSrc).toMatch(/suitDockRow:\s*\{[^}]*flexDirection:\s*"row"/);
    expect(stageSrc).toMatch(/strengthGrid:\s*\{[^}]*flexDirection:\s*"row"[^}]*flexWrap:\s*"wrap"[^}]*gap:\s*8/);
  });

  it("شريط الطاولة يسمح بالانكماش على الشاشات الضيقة", () => {
    expect(tableSrc).toContain("topHudScoreGroup: { flex: 1, flexShrink: 1, flexDirection: \"row\", alignItems: \"center\", justifyContent: \"center\", gap: 6 }");
    expect(tableSrc).toContain("flexShrink: 1");
    expect(tableSrc).toContain("topHudActionSlotPlaceholder: { width: 44, alignItems: \"flex-end\", justifyContent: \"center\" }");
  });
});
