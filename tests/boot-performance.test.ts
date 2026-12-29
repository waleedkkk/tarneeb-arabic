import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WEB_FONT_WAIT_BUDGET_MS,
  waitForThemeFontsWithBudget,
  withSwapFontDisplay,
} from "../lib/tarneeb/boot-fonts";
import { precompressWebDirectory } from "../scripts/compress-web-dist.mjs";
import { optimizeExportedHtml } from "../scripts/optimize-web-html.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  vi.useRealTimers();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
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

  it("لا تحجز الإقلاع على الويب افتراضيًا (WEB_FONT_WAIT_BUDGET_MS = 0) وتمنع unhandled rejection", async () => {
    expect(WEB_FONT_WAIT_BUDGET_MS).toBe(0);
    let rejectFont!: (reason?: unknown) => void;
    const stalledLoad = new Promise<void>((_, reject) => {
      rejectFont = reject;
    });
    const onUnhandled = vi.fn();
    process.on("unhandledRejection", onUnhandled);
    try {
      await waitForThemeFontsWithBudget(stalledLoad, true);
      rejectFont(new Error("late font failure"));
      await Promise.resolve();
      await Promise.resolve();
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });

  it("تنهي الانتظار بعد المهلة المحددة صراحةً على الويب دون unhandled rejection عند رفض لاحق", async () => {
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

  it("يربط app/_layout.tsx الدالتين عند تحميل خطوط الثيمة النشطة ويوفر خطوط WOFF2 وأيقونة WebP للويب", () => {
    const root = process.cwd();
    const layoutSrc = readFileSync(join(root, "app/_layout.tsx"), "utf8");
    expect(layoutSrc).toContain("withSwapFontDisplay(THEME_FONT_FILES[theme], isWeb)");
    expect(layoutSrc).toContain("waitForThemeFontsWithBudget(loadThemeFontsAsync(fontSources), isWeb)");

    const webFontMap = readFileSync(join(root, "lib/tarneeb/theme-font-files.web.ts"), "utf8");
    for (const file of [
      "IBMPlexSansArabic_400Regular.woff2",
      "IBMPlexSansArabic_700Bold.woff2",
      "Cairo_800ExtraBold.woff2",
    ]) {
      expect(webFontMap).toContain(file);
      const fullPath = join(root, "assets/fonts", file);
      expect(existsSync(fullPath), file).toBe(true);
      expect(statSync(fullPath).size).toBeLessThan(60 * 1024);
    }

    const webpIconPath = join(root, "public/icons/icon-192.webp");
    expect(existsSync(webpIconPath)).toBe(true);
    expect(statSync(webpIconPath).size).toBeLessThan(20 * 1024);
  });

  it("يحسّن optimizeExportedHtml أولويات entry.js والخطوط ويزيل preload المكرر ويولّد ضغط Brotli-11/gzip-9", async () => {
    const sampleHtml = [
      '<!DOCTYPE html><html><head>',
      '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
      '<link rel="preload" as="image" href="/icons/icon-192.webp"/>',
      '<link rel="preload" as="image" href="/icons/icon-192.webp"/>',
      '</head><body>',
      '<script src="/_expo/static/js/web/entry-abcdef1234.js" defer></script>',
      '</body></html>',
    ].join("");

    const optimized = optimizeExportedHtml(sampleHtml, [
      "/assets/assets/fonts/IBMPlexSansArabic_400Regular.abc.woff2",
      "/assets/assets/fonts/IBMPlexSansArabic_700Bold.def.woff2",
    ]);

    expect(optimized.match(/icon-192\.webp/g)?.length).toBe(1);
    expect(optimized).toContain(
      '<link rel="preload" href="/_expo/static/js/web/entry-abcdef1234.js" as="script" fetchpriority="high"/>',
    );
    expect(optimized).toContain(
      '<script src="/_expo/static/js/web/entry-abcdef1234.js" defer fetchpriority="high"></script>',
    );
    expect(optimized).toContain(
      '<link rel="preload" href="/assets/assets/fonts/IBMPlexSansArabic_400Regular.abc.woff2" as="font" type="font/woff2" crossorigin="anonymous"/>',
    );

    const dir = mkdtempSync(join(tmpdir(), "tarneeb-precompress-"));
    tempDirs.push(dir);
    mkdirSync(join(dir, "_expo/static/js/web"), { recursive: true });
    const bigJs = "export const tarneeb = '" + "طرنيب ".repeat(600) + "';\n";
    const jsPath = join(dir, "_expo/static/js/web/entry-test.js");
    writeFileSync(jsPath, bigJs, "utf8");

    const stats = await precompressWebDirectory(dir);
    expect(stats.brotliCount).toBe(1);
    expect(stats.gzipCount).toBe(1);
    expect(existsSync(`${jsPath}.br`)).toBe(true);
    expect(existsSync(`${jsPath}.gz`)).toBe(true);
    expect(statSync(`${jsPath}.br`).size).toBeLessThan(statSync(`${jsPath}.gz`).size);
  });

  it("يحافظ على فصل الحزم الثقيلة عن مسار الإقلاع الأولي (__common)", () => {
    const root = process.cwd();
    const read = (rel: string) => readFileSync(join(root, rel), "utf8");

    // game-context و local-room-context لا يستوردان ai.ts أو persona-evolution.ts أو chat/state.ts مباشرةً
    const gameCtx = read("lib/tarneeb/game-context.tsx");
    expect(gameCtx).not.toMatch(/from\s+["']\.\/ai["']/);
    expect(gameCtx).not.toMatch(/from\s+["']\.\/persona-evolution["']/);
    expect(gameCtx).not.toMatch(/from\s+["']\.\/chat\/state["']/);
    expect(gameCtx).toContain("./ai-timing");
    expect(gameCtx).toContain("./persona-evolution-config");
    expect(gameCtx).toContain("./chat/density");
    expect(gameCtx).toContain("./match-ai-loader");

    const localRoomCtx = read("lib/tarneeb/local-room-context.tsx");
    expect(localRoomCtx).not.toMatch(/from\s+["']\.\/ai["']/);
    expect(localRoomCtx).toContain("./ai-timing");
    expect(localRoomCtx).toContain("./match-ai-loader");

    // PuzzleProvider و state و storage و sync-schemas لا تسحب PUZZLE_BANK الكامل
    for (const rel of [
      "lib/tarneeb/puzzles/puzzle-context.tsx",
      "lib/tarneeb/puzzles/state.ts",
      "lib/tarneeb/puzzles/storage.ts",
      "lib/tarneeb/sync-schemas.ts",
    ]) {
      expect(read(rel), rel).not.toMatch(/puzzles\/bank|from\s+["']\.\/bank["']/);
    }

    // مراحل المباراة ونتائج الجولة تذهب عبر حزمة كسولة موحّدة واحدة
    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("@/components/tarneeb/match-stage-bundle");
    expect(home).not.toMatch(/import\s+\{[^}]*emitRoundMomentBubble[^}]*\}\s+from\s+["']@\/lib\/tarneeb\/chat["']/);

    // نوافذ العضوية ولوحة المتصدرين محمّلة كسولًا في جميع المسارات لتفادي ترحيلها إلى __common
    expect(read("app/(tabs)/stats.tsx")).not.toMatch(/import\s+\{[^}]*LeaderboardSheet[^}]*\}/);
    expect(read("app/(tabs)/account.tsx")).not.toMatch(/import\s+\{[^}]*MembershipAuthSheet[^}]*\}/);
    expect(read("components/tarneeb/maintenance-gate.tsx")).not.toMatch(/import\s+\{[^}]*MembershipAuthSheet[^}]*\}/);
  });

  it("يربط خلفيات التنقل والتلاشي الملكي المتكرّر (TabTransitionView 260ms) بالثيمة النشطة وإعداد تقليل الحركة", () => {
    const root = process.cwd();
    const read = (rel: string) => readFileSync(join(root, rel), "utf8");

    const rootLayout = read("app/_layout.tsx");
    expect(rootLayout).toContain("NavigationThemeProvider");
    expect(rootLayout).toContain("background: activeAppTheme.colors.ink");
    expect(rootLayout).toContain("contentStyle: { backgroundColor: activeAppTheme.colors.ink }");
    expect(rootLayout).toContain('animation: reduceMotionSetting ? "none" : "fade"');
    expect(rootLayout).toContain("animationDuration: 180");

    const tabsLayout = read("app/(tabs)/_layout.tsx");
    expect(tabsLayout).toContain("sceneStyle: { backgroundColor: appTheme.colors.ink }");
    expect(tabsLayout).toContain('animation: "none"');

    const tabTransition = read("components/ui/tab-transition-view.tsx");
    expect(tabTransition).toContain("useIsFocused");
    expect(tabTransition).toContain("useReduceMotion");
    expect(tabTransition).toContain("TabFocusContext.Provider");
    expect(tabTransition).toContain("backgroundColor: appTheme.colors.ink");

    const sectionCard = read("components/ui/section-card.tsx");
    expect(sectionCard).toContain("useTabFocus");
    expect(sectionCard).toContain("key={entering ? visitId : 0}");

    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("<Suspense fallback={<View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} />}>");
    expect(home).toContain("<TabTransitionView skipInitialFade>");
    expect(home).toContain("useTabFocus");
    expect(home).toContain("<PhaseFadeFrame");
    expect(home).toContain("duration: 260");

    for (const tabFile of [
      "app/(tabs)/stats.tsx",
      "app/(tabs)/rules.tsx",
      "app/(tabs)/settings.tsx",
      "app/(tabs)/account.tsx",
    ]) {
      expect(read(tabFile), tabFile).toContain("<TabTransitionView>");
    }
  });
});
