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
import { loadStoredSettings } from "../lib/tarneeb/storage";

const SETTINGS_KEY = "tarneeb.settings.v1";
const seed = (payload: Record<string, unknown>) =>
  (AsyncStorage as unknown as { setItem: (k: string, v: string) => Promise<void> }).setItem(SETTINGS_KEY, JSON.stringify(payload));

describe("هجرة إعدادات الثيم إلى themePack", () => {
  beforeEach(() => {
    (AsyncStorage as unknown as { __clear: () => void }).__clear();
  });

  it.each([
    ["emerald", "classic"],
    ["midnight", "midnight"],
    ["sand", "cafe"],
    ["junk", "classic"],
  ])("tableTheme قديمة %s ← themePack %s", async (legacy, expected) => {
    await seed({ tableTheme: legacy });
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe(expected);
  });

  it("تحترم themePack محفوظًا مباشرة", async () => {
    await seed({ themePack: "cafe" });
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe("cafe");
  });

  it("themePack مجهول يسقط إلى classic حتى مع legacy سليمة", async () => {
    await seed({ themePack: "from-future", tableTheme: "midnight" });
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe("midnight"); // §6: يُشتق من القديمة عند فساد themePack
  });

  it("غياب أي مفتاح يعني classic", async () => {
    await seed({});
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe("classic");
  });

  it("معرّف وراثي محفوظ (constructor) لا يتسرب كحزمة", async () => {
    await seed({ themePack: "constructor" });
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe("classic");
  });

  it("يتجاهل cardFaceTheme القديمة بلا أثر", async () => {
    await seed({ cardFaceTheme: "parchment" });
    const settings = await loadStoredSettings();
    expect(settings?.themePack).toBe("classic");
  });

  it("يقفل خروج المفاتيح القديمة من ناتج القراءة", async () => {
    await seed({ tableTheme: "sand", cardFaceTheme: "ivory", cardBackPattern: "royal" });
    const settings = (await loadStoredSettings()) as Record<string, unknown> | null;
    expect(settings?.themePack).toBe("cafe");
    expect(settings).not.toHaveProperty("tableTheme");
    expect(settings).not.toHaveProperty("cardFaceTheme");
    expect(settings).not.toHaveProperty("cardBackPattern");
  });

  it("لون الوجه الافتراضي عاجي عند غياب المفتاح", async () => {
    await seed({});
    const settings = await loadStoredSettings();
    expect(settings?.cardFaceColor).toBe("ivory");
  });

  it("يحفظ الأبيض ويعيده في القراءة التالية", async () => {
    await seed({ cardFaceColor: "white" });
    const settings = await loadStoredSettings();
    expect(settings?.cardFaceColor).toBe("white");
  });

  it("قيمة لون وجه مجهولة تسقط إلى العاجي", async () => {
    await seed({ cardFaceColor: "gold" });
    const settings = await loadStoredSettings();
    expect(settings?.cardFaceColor).toBe("ivory");
  });

  it("نمط وجه الورق الافتراضي تلقائي ويحفظ الخيارين الآخرين ويسقط عند قيمة مجهولة", async () => {
    await seed({});
    expect((await loadStoredSettings())?.cardFaceStyle).toBe("auto");

    await seed({ cardFaceStyle: "illustrated" });
    expect((await loadStoredSettings())?.cardFaceStyle).toBe("illustrated");

    await seed({ cardFaceStyle: "majlis" });
    expect((await loadStoredSettings())?.cardFaceStyle).toBe("majlis");

    await seed({ cardFaceStyle: "unknown" });
    expect((await loadStoredSettings())?.cardFaceStyle).toBe("auto");
  });

  it("isIllustratedCardFace يفصل نمط الوجه عن كون الثيم لمسيًا", async () => {
    const { isIllustratedCardFace } = await import("../lib/tarneeb/themes");
    expect(isIllustratedCardFace("auto", true)).toBe(true);
    expect(isIllustratedCardFace("auto", false)).toBe(false);
    expect(isIllustratedCardFace("illustrated", false)).toBe(true);
    expect(isIllustratedCardFace("illustrated", true)).toBe(true);
    expect(isIllustratedCardFace("majlis", true)).toBe(false);
    expect(isIllustratedCardFace("majlis", false)).toBe(false);
    expect(isIllustratedCardFace(undefined, false)).toBe(false);
    expect(isIllustratedCardFace(undefined, true)).toBe(true);
  });
});
