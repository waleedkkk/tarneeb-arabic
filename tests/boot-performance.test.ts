import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WEB_FONT_WAIT_BUDGET_MS,
  waitForThemeFontsWithBudget,
  withSwapFontDisplay,
} from "../lib/tarneeb/boot-fonts";

afterEach(() => {
  vi.useRealTimers();
});

describe("بوابة خطوط الإقلاع غير الحاجبة للويب", () => {
  it("تضيف display: swap لجميع أشكال مصادر الخطوط على الويب وتترك الأصلي كما هو", () => {
    const objectSource = { uri: "/fonts/cairo.ttf" };
    const fontMap = {
      FromString: "/fonts/plex.ttf",
      FromAssetId: 42,
      FromObject: objectSource,
    };

    expect(withSwapFontDisplay(fontMap, false)).toBe(fontMap);

    const webMap = withSwapFontDisplay(fontMap, true);
    expect(webMap.FromString).toEqual({ uri: "/fonts/plex.ttf", display: "swap" });
    expect(webMap.FromAssetId).toEqual({ uri: 42, display: "swap" });
    expect(webMap.FromObject).toEqual({ uri: "/fonts/cairo.ttf", display: "swap" });
    expect(webMap.FromObject).not.toBe(objectSource);
    expect(objectSource).toEqual({ uri: "/fonts/cairo.ttf" });
  });

  it("تعود فورًا عندما تجهز الخطوط قبل انتهاء المهلة على الويب", async () => {
    vi.useFakeTimers();
    let done = false;
    const wait = waitForThemeFontsWithBudget(Promise.resolve("ok"), true, WEB_FONT_WAIT_BUDGET_MS).then(() => {
      done = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    await wait;
    expect(done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("تنهي الانتظار بعد المهلة المحددة على الويب دون unhandled rejection عند رفض لاحق", async () => {
    vi.useFakeTimers();
    let rejectFont!: (reason?: unknown) => void;
    const stalledLoad = new Promise<void>((_, reject) => {
      rejectFont = reject;
    });
    const onUnhandled = vi.fn();
    process.on("unhandledRejection", onUnhandled);
    try {
      let resolved = false;
      const wait = waitForThemeFontsWithBudget(stalledLoad, true, 450).then(() => {
        resolved = true;
      });
      await vi.advanceTimersByTimeAsync(449);
      expect(resolved).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await wait;
      expect(resolved).toBe(true);

      rejectFont(new Error("late font failure"));
      await Promise.resolve();
      await Promise.resolve();
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });

  it("تنتظر اكتمال الوعد كاملًا على التطبيق الأصلي دون مهلة ويب", async () => {
    vi.useFakeTimers();
    let resolveFont!: () => void;
    const slowLoad = new Promise<void>((resolve) => {
      resolveFont = resolve;
    });
    let resolved = false;
    const wait = waitForThemeFontsWithBudget(slowLoad, false, 450).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(resolved).toBe(false);
    resolveFont();
    await wait;
    expect(resolved).toBe(true);
  });

  it("يربط app/_layout.tsx الدالتين عند تحميل خطوط الثيمة النشطة", () => {
    const layoutSrc = readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");
    expect(layoutSrc).toContain("withSwapFontDisplay(THEME_FONT_FILES[theme], isWeb)");
    expect(layoutSrc).toContain("waitForThemeFontsWithBudget(loadThemeFontsAsync(fontSources), isWeb)");
  });
});
