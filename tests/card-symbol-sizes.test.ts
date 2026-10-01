import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: (key: string) => Promise.resolve(store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); return Promise.resolve(); },
      removeItem: (key: string) => { store.delete(key); return Promise.resolve(); },
      multiRemove: (keys: string[]) => { keys.forEach((k) => store.delete(k)); return Promise.resolve(); },
      __clear: () => store.clear(),
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import { loadStoredSettings } from "../lib/tarneeb/storage";
import {
  CARD_EMBLEM_SIZES,
  CARD_PIP_SIZES,
  getCardEmblemStyle,
  getCardPipStyle,
  type CardSymbolSize,
} from "../lib/tarneeb/themes";

const SETTINGS_KEY = "tarneeb.settings.v1";
const seed = (payload: Record<string, unknown>) =>
  (AsyncStorage as unknown as { setItem: (k: string, v: string) => Promise<void> }).setItem(SETTINGS_KEY, JSON.stringify(payload));

const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
const tableSource = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
const settingsSource = readFileSync(join(process.cwd(), "app/(tabs)/settings.tsx"), "utf8");
const gameScreenSource = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");

describe("أحجام رموز البطاقات القابلة للضبط", () => {
  beforeEach(() => {
    (AsyncStorage as unknown as { __clear: () => void }).__clear();
  });

  it("المتوسط هو القيم الحالية (لا يتغيّر شيء افتراضيًا)", () => {
    expect(CARD_PIP_SIZES.medium).toEqual({ full: 18, compact: 14 });
    expect(CARD_EMBLEM_SIZES.medium).toEqual({ full: 33, compact: 26 });
  });

  it("التدرّج صغير < متوسط < كبير في النسختين", () => {
    (["full", "compact"] as const).forEach((variant) => {
      expect(CARD_PIP_SIZES.small[variant]).toBeLessThan(CARD_PIP_SIZES.medium[variant]);
      expect(CARD_PIP_SIZES.medium[variant]).toBeLessThan(CARD_PIP_SIZES.large[variant]);
      expect(CARD_EMBLEM_SIZES.small[variant]).toBeLessThan(CARD_EMBLEM_SIZES.medium[variant]);
      expect(CARD_EMBLEM_SIZES.medium[variant]).toBeLessThan(CARD_EMBLEM_SIZES.large[variant]);
    });
  });

  it("المحلل يعيد lineHeight أكبر من fontSize دائمًا (بلا قصّ)", () => {
    (["small", "medium", "large"] as CardSymbolSize[]).forEach((size) => {
      [false, true].forEach((compact) => {
        const pip = getCardPipStyle(size, compact);
        const emblem = getCardEmblemStyle(size, compact);
        expect(pip.lineHeight).toBeGreaterThan(pip.fontSize);
        expect(emblem.lineHeight).toBeGreaterThan(emblem.fontSize);
      });
    });
    // القيمة الكبيرة التي طلبها المستخدم (مضاعفة المساحة المرئية)
    expect(getCardPipStyle("large", false)).toEqual({ fontSize: 25, lineHeight: 27, marginTop: -2 });
    expect(getCardPipStyle("large", true)).toEqual({ fontSize: 20, lineHeight: 22, marginTop: -1 });
    // العملاق: قريب من الحافتين السفلية واليمنى (large فقط)
    expect(CARD_EMBLEM_SIZES.large).toEqual({ full: 50, compact: 40 });
    expect(getCardEmblemStyle("large", false)).toEqual({ fontSize: 50, lineHeight: 54 });
    expect(getCardEmblemStyle("large", true)).toEqual({ fontSize: 40, lineHeight: 44 });
  });

  it("الرمز الصغير مرفوع قليلًا نحو الرقم دون لمسه", () => {
    expect(getCardPipStyle("medium", false).marginTop).toBe(-2);
    expect(getCardPipStyle("medium", true).marginTop).toBe(-1);
  });

  it("إزاحة الأوسط للأسفل-اليمين خاصة بمقاس large فقط", () => {
    expect(cardSource).toContain('emblemSize === "large"');
    expect(cardSource).toContain("x: 6, y: 10");
    expect(cardSource).toContain("x: 3, y: 4");
  });

  it("الافتراضيات متوسط/متوسط", () => {
    expect(DEFAULT_SETTINGS.cardPipSize).toBe("medium");
    expect(DEFAULT_SETTINGS.cardEmblemSize).toBe("medium");
  });

  it("المحفوظات القديمة بلا الحقلين تسقط إلى متوسط", async () => {
    await seed({});
    const settings = await loadStoredSettings();
    expect(settings?.cardPipSize).toBe("medium");
    expect(settings?.cardEmblemSize).toBe("medium");
  });

  it("القيم المحفوظة السليمة تُحترم والفاسدة تسقط إلى متوسط", async () => {
    await seed({ cardPipSize: "large", cardEmblemSize: "small" });
    const kept = await loadStoredSettings();
    expect(kept?.cardPipSize).toBe("large");
    expect(kept?.cardEmblemSize).toBe("small");
    await seed({ cardPipSize: "junk", cardEmblemSize: 42 });
    const fallen = await loadStoredSettings();
    expect(fallen?.cardPipSize).toBe("medium");
    expect(fallen?.cardEmblemSize).toBe("medium");
  });

  it("شاشة الإعدادات تعرض صفي الرمز الصغير والرمز الكبير", () => {
    expect(settingsSource).toContain("الرمز الصغير");
    expect(settingsSource).toContain("cardPipSize");
    expect(settingsSource).toContain("الرمز الكبير");
    expect(settingsSource).toContain("cardEmblemSize");
  });

  it("مكوّن البطاقة يستقبل المقاسين ويمررهما الطاولة", () => {
    expect(cardSource).toContain("pipSize");
    expect(cardSource).toContain("emblemSize");
    expect(tableSource).toContain("cardPipSize");
    expect(tableSource).toContain("cardEmblemSize");
  });

  it("ورقة خيارات المباراة فيها زر إعدادات يفتح شاشة الإعدادات", () => {
    expect(gameScreenSource).toContain('accessibilityLabel="الإعدادات"');
    expect(gameScreenSource).toContain('"/settings"');
  });
});
