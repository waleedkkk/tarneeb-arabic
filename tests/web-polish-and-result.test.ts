import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DESKTOP_FRAME_BREAKPOINT,
  DESKTOP_FRAME_MAX_WIDTH,
  resolveEffectiveViewportWidth,
  useEffectiveViewportWidth,
  WEB_DOCUMENT_TITLE,
  WEB_MODAL_SHEET_FRAME,
} from "../lib/tarneeb/viewport-width";

const { mockPlatform, mockUseWindowDimensions } = vi.hoisted(() => ({
  mockPlatform: { OS: "web" },
  mockUseWindowDimensions: vi.fn(() => ({ width: 1440, height: 900 })),
}));

// مقطّرة مصدر react-native الأصلي (يحتوي صيغة Flow يكسر rollup)
vi.mock("react-native", () => ({
  Platform: mockPlatform,
  useWindowDimensions: mockUseWindowDimensions,
}));

const root = process.cwd();
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

describe("Task 6: عرض الشاشة الفعّال وإطار سطح المكتب (460px) ومزامنة عنوان التبويب", () => {
  beforeEach(() => {
    mockPlatform.OS = "web";
    mockUseWindowDimensions.mockReturnValue({ width: 1440, height: 900 });
  });

  it("يصدّر الثوابت الدقيقة لإطار سطح المكتب وعنوان الصفحة العربي", () => {
    expect(DESKTOP_FRAME_MAX_WIDTH).toBe(460);
    expect(DESKTOP_FRAME_BREAKPOINT).toBe(520);
    expect(WEB_DOCUMENT_TITLE).toBe("طرنيب — لعبة الورق العربية");
    expect(WEB_MODAL_SHEET_FRAME).toEqual({
      width: "100%",
      maxWidth: 460,
      alignSelf: "center",
    });
  });

  it("WEB_MODAL_SHEET_FRAME يعيد undefined على المنصات الأصلية (android/ios)", async () => {
    vi.resetModules();
    vi.doMock("react-native", () => ({
      Platform: { OS: "android" },
      useWindowDimensions: () => ({ width: 412, height: 915 }),
    }));
    const nativeMod = await import("../lib/tarneeb/viewport-width");
    expect(nativeMod.WEB_MODAL_SHEET_FRAME).toBeUndefined();
    vi.resetModules();
  });

  it("resolveEffectiveViewportWidth يعيد العرض الخام على Android وiOS بلا تأطير", () => {
    expect(resolveEffectiveViewportWidth(800, "android")).toEqual({
      width: 800,
      isDesktopFramed: false,
    });
    expect(resolveEffectiveViewportWidth(800, "ios")).toEqual({
      width: 800,
      isDesktopFramed: false,
    });
  });

  it("resolveEffectiveViewportWidth يبقي ويب الهواتف (<= 520px) ممتدًا بالكامل دون تأطير", () => {
    expect(resolveEffectiveViewportWidth(360, "web")).toEqual({
      width: 360,
      isDesktopFramed: false,
    });
    expect(resolveEffectiveViewportWidth(520, "web")).toEqual({
      width: 520,
      isDesktopFramed: false,
    });
  });

  it("resolveEffectiveViewportWidth يقيّد ويب سطح المكتب (> 520px) عند 460px مع isDesktopFramed=true", () => {
    expect(resolveEffectiveViewportWidth(521, "web")).toEqual({
      width: 460,
      isDesktopFramed: true,
    });
    expect(resolveEffectiveViewportWidth(1440, "web")).toEqual({
      width: 460,
      isDesktopFramed: true,
    });
  });

  it("resolveEffectiveViewportWidth يعيد قيمة آمنة (360) عند القيم غير الصالحة (0 / سالب / NaN / Infinity)", () => {
    expect(resolveEffectiveViewportWidth(0, "web")).toEqual({
      width: 360,
      isDesktopFramed: false,
    });
    expect(resolveEffectiveViewportWidth(-200, "web")).toEqual({
      width: 360,
      isDesktopFramed: false,
    });
    expect(resolveEffectiveViewportWidth(Number.NaN, "web")).toEqual({
      width: 360,
      isDesktopFramed: false,
    });
    expect(resolveEffectiveViewportWidth(Number.POSITIVE_INFINITY, "web")).toEqual({
      width: 360,
      isDesktopFramed: false,
    });
  });

  it("useEffectiveViewportWidth يربط أبعاد النافذة بتقييد سطح المكتب ويحفظ الارتفاع", () => {
    mockUseWindowDimensions.mockReturnValueOnce({ width: 1440, height: 900 });
    expect(useEffectiveViewportWidth()).toEqual({
      width: 460,
      height: 900,
      isDesktopFramed: true,
    });

    mockUseWindowDimensions.mockReturnValueOnce({ width: 412, height: 915 });
    expect(useEffectiveViewportWidth()).toEqual({
      width: 412,
      height: 915,
      isDesktopFramed: false,
    });
  });

  it("app/_layout.tsx يزامن document.title عند التحميل وتغيير المسار ويزيل وسوم title الفارغة ويؤطر سطح المكتب", () => {
    const layout = read("app/_layout.tsx");
    expect(layout).toContain("usePathname");
    expect(layout).toContain("useEffectiveViewportWidth");
    expect(layout).toContain("DESKTOP_FRAME_MAX_WIDTH");
    expect(layout).toContain("WEB_DOCUMENT_TITLE");
    expect(layout).toContain("document.title = WEB_DOCUMENT_TITLE");
    expect(layout).toContain('title[data-rh="true"]');
    expect(layout).toContain("typeof document");
    expect(layout).toContain("isDesktopFramed");
    expect(layout).toContain('backgroundColor: "#04140E"');
    expect(layout).toContain("maxWidth: DESKTOP_FRAME_MAX_WIDTH");
    expect(layout).toContain('overflow: "hidden"');
    expect(layout).toContain('alignSelf: "center"');
    expect(layout).toContain("borderLeftWidth");
    expect(layout).toContain("borderRightWidth");
  });

  it("مستهلكو التخطيط الخمسة يستخدمون useEffectiveViewportWidth بدل useWindowDimensions", () => {
    const layoutConsumers = [
      "components/tarneeb/card-fan.tsx",
      "components/tarneeb/table.tsx",
      "components/tarneeb/speech-bubble.tsx",
      "components/tarneeb/bidding-table-stage.tsx",
      "app/(tabs)/index.tsx",
    ];

    for (const file of layoutConsumers) {
      const src = read(file);
      expect(src, file).toContain("useEffectiveViewportWidth");
      expect(src, file).not.toContain("useWindowDimensions");
    }

    // فقاعة الكلام تعوّض إزاحة إطار سطح المكتب قبل تمرير pageX إلى clampBubbleShift
    const speechBubble = read("components/tarneeb/speech-bubble.tsx");
    expect(speechBubble).toContain("isDesktopFramed");
  });

  it("جميع النوافذ المنبثقة وأوراق Modal المبوّبة تطبّق WEB_MODAL_SHEET_FRAME", () => {
    const modalFiles = [
      "components/tarneeb/local-room-sheet.tsx",
      "components/tarneeb/chat-drawer.tsx",
      "components/tarneeb/campaign-sheet.tsx",
      "components/tarneeb/leaderboard-sheet.tsx",
      "components/tarneeb/daily-puzzle-sheet.tsx",
      "components/tarneeb/challenges-sheet.tsx",
      "components/tarneeb/trick-history-modal.tsx",
      "components/tarneeb/level-up-modal.tsx",
      "components/account/account-management-section.tsx",
      "components/account/profile-editor-sheet.tsx",
      "components/tarneeb/table.tsx",
      "app/(tabs)/index.tsx",
      "app/(tabs)/account.tsx",
    ];

    for (const file of modalFiles) {
      const src = read(file);
      expect(src, file).toContain("WEB_MODAL_SHEET_FRAME");
    }

    // التحقق الدقيق من ربط النوافذ المضمّنة في table.tsx وindex.tsx
    const tableSrc = read("components/tarneeb/table.tsx");
    expect(tableSrc).toContain("[styles.personaCard, WEB_MODAL_SHEET_FRAME]");

    const indexSrc = read("app/(tabs)/index.tsx");
    const menuMatches = indexSrc.match(/\[styles\.gameMenuSheet,\s*WEB_MODAL_SHEET_FRAME\]/g) ?? [];
    expect(menuMatches.length).toBeGreaterThanOrEqual(3);
    expect(indexSrc).toMatch(/\[\s*styles\.logSheet,\s*WEB_MODAL_SHEET_FRAME\b/);
    expect(indexSrc).toMatch(/WEB_MODAL_SHEET_FRAME,\s*styles\.infoSheet\b/);
  });
});

describe("Task 7: تلميع الشاشة الرئيسية وتطوير شاشة نتيجة الجولة (RoundResult)", () => {
  const indexSrc = read("app/(tabs)/index.tsx");
  const homeSection = indexSrc.slice(
    indexSrc.indexOf("function Home("),
    indexSrc.indexOf("function ConnectionLostScreen("),
  );
  const resultSection = indexSrc.slice(
    indexSrc.indexOf("function RoundResult("),
    indexSrc.indexOf("function PrimaryButton("),
  );

  it("Home يزيل أزرار حسابي والإعدادات المكررة وشارة 13 لطشة ويبقي مجلس طرنيب وشارة 🏅 و0.22 للشعار و+40 XP باتجاه ltr", () => {
    expect(homeSection).toContain("homeUtilityRow");
    expect(homeSection).toContain("مجلس طرنيب");
    expect(homeSection).toContain("🏅");
    expect(homeSection).not.toContain("فتح حسابي");
    expect(homeSection).not.toContain("فتح الإعدادات");
    expect(homeSection).not.toContain("useRouter");
    expect(homeSection).not.toContain("homeRoundPill");
    expect(homeSection).not.toContain("١٣");
    expect(homeSection).toContain("dailyPuzzleBadgeXp");
    expect(homeSection).toContain("Math.round(height * 0.22)");
    expect(homeSection).toContain("Math.min(188, Math.max(136, Math.round(height * 0.22)))");
  });

  it("RoundResult يغلّف شارة النتيجة بـ Animated.View متجاوبة مع animationSpeed وتوهج ✦ عند فوز فريقك", () => {
    expect(indexSrc).toContain('from "react-native-reanimated"');
    expect(resultSection).toContain("<Animated.View");
    expect(resultSection).toContain("styles.resultBadge");
    expect(resultSection).toContain("game.settings.animationSpeed");
    expect(resultSection).toContain('matchWinner === "فريقك"');
    expect(resultSection).toContain('name="sparkle"');
    expect(indexSrc).toContain("resultBadgeFlare");
  });

  it("RoundResult يعرض شارة ملخص العقد roundContractRecap برمز واسم الطرنيب واللطوش", () => {
    expect(indexSrc).toContain("suitSymbol");
    expect(indexSrc).toContain("suitName");
    expect(resultSection).toContain("roundContractRecap");
    expect(resultSection).toContain("summary.bid");
    expect(resultSection).toContain("suitSymbol(");
    expect(resultSection).toContain("suitName(");
    expect(resultSection).toContain("summary.roundTricks[0]");
    expect(resultSection).toContain("summary.roundTricks[1]");
    expect(resultSection).toContain("اللطوش");
  });

  it("RoundResult وScoreBlock يعرضان شريطَي تقدم نحو state.targetScore بتقييد آمن بين 0 و100%", () => {
    expect(resultSection).toContain("targetScore={state.targetScore}");
    expect(resultSection).toContain("roundProgressTrack");
    expect(resultSection).toContain("roundProgressFill");
    expect(resultSection).toContain("targetScore > 0");
    expect(resultSection).toContain("Math.min(");
    expect(resultSection).toContain("Math.max(0,");
    expect(resultSection).toContain('accessibilityRole="progressbar"');
    expect(indexSrc).toContain("roundProgressTrack:");
    expect(indexSrc).toContain("roundProgressFill:");
    expect(indexSrc).toMatch(/roundProgressMeta:\s*\{[^}]*writingDirection:\s*"ltr"/);
    expect(indexSrc).not.toMatch(/roundProgressMeta:\s*\{[^}]*writingDirection:\s*"rtl"/);
  });

  it("RoundResult يحافظ على كل الأفعال والعقود القائمة (الجولة التالية، مباراة جديدة، خروج سريع، السجل، الحملة)", () => {
    expect(resultSection).toContain("الجولة التالية");
    expect(resultSection).toContain("مباراة جديدة");
    expect(resultSection).toContain("خروج سريع");
    expect(resultSection).toContain("MatchLogButton");
    // نافذة الترقية لم تعد داخل RoundResult (كانت تحجب النتيجة فور
    // الفوز) — تعيش في فرع المزايدة بعد إغلاق النتيجة (انظر
    // tests/chat-playtest-round2.test.ts).
    expect(resultSection).not.toContain("LevelUpModal");
    expect(indexSrc).toContain("<LevelUpModal />");
    expect(resultSection).toContain("DevTranscriptGate");
    expect(resultSection).toContain("WEB_MODAL_SHEET_FRAME");
    expect(resultSection).toContain("TAB_SCREEN_SAFE_EDGES");
    expect(resultSection).toContain("getTabScreenBottomPadding(insets.bottom, 24)");
  });

  it("RoundResult مبسّطة وحيوية: شريط علوي بالسجل، هالة للشارة، بطاقة نتيجة وعقد موحّدة، وحذف النصوص المكررة", () => {
    expect(resultSection).toContain("styles.resultHeaderBar");
    expect(resultSection).toContain('<MatchLogButton pillLabel="السجل" />');
    expect(resultSection).toContain("الجولة {state.round}");
    expect(resultSection).toContain("styles.resultHeroStage");
    expect(resultSection).toContain("styles.resultHeroAura");
    expect(resultSection).toContain("styles.resultHeroCard");
    expect(resultSection).not.toContain("outcome.subtitle");
    expect(resultSection).not.toContain("مكافأة الجولة");
    expect(resultSection).not.toContain("styles.roundLogRow");

    const scoreBlockSection = indexSrc.slice(
      indexSrc.indexOf("function ScoreBlock("),
      indexSrc.indexOf("function PrimaryButton("),
    );
    expect(scoreBlockSection).toContain("styles.scoreDeltaPill");
    expect(scoreBlockSection).toContain('name="crown"');

    expect(resultSection).toContain("<ResultAtmosphere");
    expect(resultSection).toContain("resolveResultBackdropMood");
    expect(resultSection).toContain('name="replay"');
    expect(resultSection).toContain('name="home"');
    expect(resultSection).toContain('"star-filled"');
    expect(resultSection).toContain('"star-outline"');
    expect(resultSection).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥★☆↻⌂]/u);

    const atmosphereSrc = read("components/tarneeb/result-atmosphere.tsx");
    expect(atmosphereSrc).not.toContain("withRepeat");
    expect(atmosphereSrc).not.toContain("Math.random");
    expect(atmosphereSrc).toContain('pointerEvents="none"');
    expect(atmosphereSrc).toContain("cancelAnimation");
  });

  it("TrumpSuitCrestEmblem يرسم الديناري بشكل معيّن أوراق اللعب الممدود والمقوّس (لا مربع مدوّر)", () => {
    const tableSrc = read("components/tarneeb/table.tsx");
    const emblemStart = tableSrc.indexOf("function TrumpSuitCrestEmblem");
    const emblemEnd = tableSrc.indexOf("function TrumpCrestShield");
    const emblemSrc = tableSrc.slice(emblemStart, emblemEnd);

    expect(emblemSrc).toContain('viewBox="0 0 40 40"');
    expect(emblemSrc).toContain('activeSuit === "diamonds"');
    expect(emblemSrc).toContain("M20 1.2 Q25.4 11.8 33.8 20 Q25.4 28.2 20 38.8 Q14.6 28.2 6.2 20 Q14.6 11.8 20 1.2 Z");
    expect(emblemSrc).not.toContain("M20 1.5 L37.5 19 L20 36.5 L2.5 19 Z");
  });

  it("شاشة التحميل للويب (+html.tsx) تعرض هوية طرنيب ومؤشر progress مع احترام reduced-motion والتلاشي السلس", () => {
    const htmlSrc = read("app/+html.tsx");
    const layoutSrc = read("app/_layout.tsx");

    expect(htmlSrc).toContain('rel="preload" as="image" href="/icons/icon-192.webp"');
    expect(htmlSrc).toContain('src="/icons/icon-192.png"');
    expect(htmlSrc).toContain('className="boot-emblem"');
    expect(htmlSrc).toContain('className="boot-suits"');
    expect(htmlSrc).toContain('<progress className="boot-spinner" aria-label="جارٍ تحميل طرنيب" />');
    expect(htmlSrc).toContain("prefers-reduced-motion:reduce");
    expect(htmlSrc).toContain("forced-colors:active");
    expect(htmlSrc).toContain("background-clip:border-area");
    expect(htmlSrc).toContain("mask-image:radial-gradient");
    expect(htmlSrc).toContain("#boot-loader progress.boot-spinner:indeterminate::-webkit-progress-bar{display:none;background:none}");
    expect(htmlSrc).toContain("#boot-loader progress.boot-spinner:indeterminate::-moz-progress-bar{display:none;background:none}");
    expect(htmlSrc).toContain("#boot-loader.is-leaving");
    expect(layoutSrc).toContain('loader.classList.add("is-leaving")');
    expect(layoutSrc).toContain("loader.getAnimations");
  });
});


