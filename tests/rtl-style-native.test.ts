import { beforeEach, describe, expect, it, vi } from "vitest";

describe("RTL الأصلي بعد إعادة تشغيل Android", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("تعيد arabicRow قيمة row-reverse حتى مع isRTL مفعّلًا (جذور الشاشات تثبّت direction ltr)", async () => {
    vi.doMock("react-native", () => ({
      I18nManager: { isRTL: true, allowRTL: vi.fn(), forceRTL: vi.fn() },
      Platform: { OS: "android", select: (options: { android?: unknown; default?: unknown }) => options.android ?? options.default },
    }));
    const { arabicRow, isNativeRTL, isRTL } = await import("../lib/rtl-style");
    expect(isNativeRTL).toBe(true);
    expect(isRTL).toBe(true);
    // Yoga يقلب row↔row-reverse فقط حين تكون خاصية direction في العقدة rtl
    // (ReactCommon/yoga/algorithm/FlexDirection.h → resolveDirection).
    // كل جذر شاشة يثبّت direction: "ltr"، لذا الصف العربي يجب أن يبقى row-reverse.
    expect(arabicRow()).toBe("row-reverse");
  });

  it("لا يعيد طلب RTL عند تفعيله سابقًا", async () => {
    const allowRTL = vi.fn();
    const forceRTL = vi.fn();
    vi.doMock("react-native", () => ({
      I18nManager: { isRTL: true, allowRTL, forceRTL },
      Platform: { OS: "android", select: (options: { android?: unknown; default?: unknown }) => options.android ?? options.default },
    }));
    const { enableRTL } = await import("../lib/rtl");
    expect(enableRTL()).toBe(false);
    expect(allowRTL).not.toHaveBeenCalled();
    expect(forceRTL).not.toHaveBeenCalled();
  });

  it("يطلب forceRTL(true) عندما لا يكون RTL مفعّلًا", async () => {
    const forceRTL = vi.fn();
    const allowRTL = vi.fn();
    vi.doMock("react-native", () => ({
      I18nManager: { isRTL: false, allowRTL, forceRTL },
      Platform: { OS: "android", select: (options: { android?: unknown; default?: unknown }) => options.android ?? options.default },
    }));
    const { enableRTL } = await import("../lib/rtl");
    expect(enableRTL()).toBe(true);
    expect(allowRTL).toHaveBeenCalledWith(true);
    expect(forceRTL).toHaveBeenCalledWith(true);
  });
});
