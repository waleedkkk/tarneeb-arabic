import { afterEach, describe, expect, it } from "vitest";

import {
  detectAndroid,
  detectIos,
  isBrowser,
  PWA_DISMISS_COOLDOWN_MS,
  resolveBannerMode,
  shouldShowInstallBanner,
} from "../lib/pwa/install-policy";

describe("PWA install policy", () => {
  it("مثبت = لا بانر أبدًا", () => {
    expect(
      shouldShowInstallBanner({ isInstalled: true, canPrompt: true, isIos: false, dismissedAt: null, now: 1000 }),
    ).toBe(false);
  });

  it("مرفوض حديثًا = مخفي حتى نهاية المهلة", () => {
    const now = 10_000_000;
    expect(
      shouldShowInstallBanner({ isInstalled: false, canPrompt: true, isIos: false, dismissedAt: now - 1000, now }),
    ).toBe(false);
    expect(
      shouldShowInstallBanner({
        isInstalled: false,
        canPrompt: true,
        isIos: false,
        dismissedAt: now - PWA_DISMISS_COOLDOWN_MS - 1,
        now,
      }),
    ).toBe(true);
  });

  it("حدث التثبيت متاح = اعرض زر التثبيت", () => {
    expect(
      shouldShowInstallBanner({ isInstalled: false, canPrompt: true, isIos: false, dismissedAt: null, now: 0 }),
    ).toBe(true);
  });

  it("iOS بلا حدث = اعرض التعليمات (وليس زرًا مكسورًا)", () => {
    expect(
      shouldShowInstallBanner({ isInstalled: false, canPrompt: false, isIos: true, dismissedAt: null, now: 0 }),
    ).toBe(true);
  });

  it("متصفح بلا دعم وبلا iOS = لا UI مكسور", () => {
    expect(
      shouldShowInstallBanner({ isInstalled: false, canPrompt: false, isIos: false, dismissedAt: null, now: 0 }),
    ).toBe(false);
  });

  it("أندرويد + SW مسجل بلا حدث = وضع تعليمات القائمة (لا زر ميت)", () => {
    expect(
      resolveBannerMode({ isInstalled: false, canPrompt: false, isIos: false, isAndroid: true, swRegistered: true, dismissedAt: null, now: 0 }),
    ).toBe("menu");
    expect(
      shouldShowInstallBanner({ isInstalled: false, canPrompt: false, isIos: false, isAndroid: true, swRegistered: true, dismissedAt: null, now: 0 }),
    ).toBe(true);
  });

  it("أندرويد بلا SW مسجل = مخفي حتى يجهز (لا زر مكسور)", () => {
    expect(
      resolveBannerMode({ isInstalled: false, canPrompt: false, isIos: false, isAndroid: true, swRegistered: false, dismissedAt: null, now: 0 }),
    ).toBeNull();
  });

  it("الحدث عند وصوله يتفوق على وضع القائمة", () => {
    expect(
      resolveBannerMode({ isInstalled: false, canPrompt: true, isIos: false, isAndroid: true, swRegistered: true, dismissedAt: null, now: 0 }),
    ).toBe("prompt");
  });

  it("مثبت سابقًا (علَم محفوظ) = لا بانر أبدًا حتى مع حدث متاح", () => {
    const input = { isInstalled: false, hasInstalledFlag: true, canPrompt: true, isIos: false, isAndroid: true, swRegistered: true, dismissedAt: null, now: 0 };
    expect(resolveBannerMode(input)).toBeNull();
    expect(shouldShowInstallBanner(input)).toBe(false);
  });

  it("كشف أندرويد من UA", () => {
    expect(detectAndroid("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120")).toBe(true);
    expect(detectAndroid("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(false);
    expect(detectAndroid("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120")).toBe(false);
  });

  it("كشف iOS من UA", () => {
    expect(detectIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", false)).toBe(true);
    expect(detectIos("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", false)).toBe(true);
    expect(detectIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", true)).toBe(true);
    expect(detectIos("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120", false)).toBe(false);
    expect(detectIos("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120", false)).toBe(false);
  });
});

describe("isBrowser يميز المتصفح الحقيقي عن React Native", () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const savedWindow = g.window;
  afterEach(() => {
    if (savedWindow === undefined) delete g.window;
    else g.window = savedWindow;
  });

  it("بلا window (SSR/Node) = false", () => {
    delete g.window;
    expect(isBrowser()).toBe(false);
  });

  it("window من React Native (global.window = global بلا واجهات متصفح) = false", () => {
    // يحاكي RN: window موجود لكنه ليس متصفحًا — لا addEventListener ولا localStorage،
    // وnavigator.product = ReactNative. هذا ما كان يُسقط التطبيق عند الإقلاع.
    g.window = { navigator: { product: "ReactNative" } };
    expect(isBrowser()).toBe(false);
  });

  it("متصفح حقيقي (Chrome) = true", () => {
    g.window = {
      navigator: { userAgent: "Mozilla/5.0 Chrome/120", product: "Gecko" },
      addEventListener: () => undefined,
      localStorage: { getItem: () => null, setItem: () => undefined },
    };
    expect(isBrowser()).toBe(true);
  });
});
