import { readFileSync } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";

const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  },
}));

const { loadStoredSettings } = await import("../lib/tarneeb/storage");

const root = process.cwd();
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

afterEach(() => {
  store.clear();
});

describe("إعداد الحركة المستقل عن تسريع النظام في أندرويد", () => {
  it("يجعل reduceMotion معطّلًا افتراضيًا حتى تبقى حركات اللعبة فعّالة", () => {
    expect(DEFAULT_SETTINGS.reduceMotion).toBe(false);
  });

  it("يحوّل الإعدادات القديمة إلى reduceMotion: false ويحفظ التفعيل الصريح", async () => {
    store.set("tarneeb.settings.v1", JSON.stringify({ animationSpeed: "سريعة" }));
    const legacy = await loadStoredSettings();
    expect(legacy?.reduceMotion).toBe(false);
    expect(legacy?.animationSpeed).toBe("سريعة");

    store.set("tarneeb.settings.v1", JSON.stringify({ reduceMotion: true }));
    const explicit = await loadStoredSettings();
    expect(explicit?.reduceMotion).toBe(true);
  });

  it("يتجاوز ReducedMotionConfig وضع النظام في الجذر ويربطه بإعدادات اللعبة", () => {
    const layout = read("app/_layout.tsx");
    expect(layout).toContain("ReducedMotionConfig");
    expect(layout).toContain("ReduceMotion.Never");
    expect(layout).toContain("ReduceMotion.Always");
    expect(layout).toContain("MotionSettingsBridge");
    expect(layout).toContain("setReduceMotionSetting(Boolean(stored?.reduceMotion))");
    expect(layout).toContain(
      "<ReducedMotionConfig mode={reduceMotionSetting ? ReduceMotion.Always : ReduceMotion.Never} />",
    );
  });

  it("يجعل useReduceMotion يقرأ من useOptionalGame لا من AccessibilityInfo", () => {
    const sectionCard = read("components/ui/section-card.tsx");
    expect(sectionCard).toContain("useOptionalGame");
    expect(sectionCard).not.toContain("AccessibilityInfo.isReduceMotionEnabled");
  });

  it("يوفر مفتاح «تقليل المؤثرات الحركية» في الإعدادات ويخفت خيارات السرعة عند تفعيله", () => {
    const settings = read("app/(tabs)/settings.tsx");
    expect(settings).toContain('label="تقليل المؤثرات الحركية"');
    expect(settings).toContain("value={settings.reduceMotion}");
    expect(settings).toContain("onChange={(reduceMotion) => updateSettings({ reduceMotion })}");
    expect(settings).toContain("settings.reduceMotion && styles.subControlDisabled");
  });

  it("يزيل التكرار غير الضروري لإضافة react-native-worklets/plugin من babel.config.js", () => {
    const babelConfig = read("babel.config.js");
    expect(babelConfig).not.toContain('plugins.push("react-native-worklets/plugin")');
    expect(babelConfig).not.toContain("plugins.push('react-native-worklets/plugin')");
  });
});
