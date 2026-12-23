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
    expect(indexSrc).toContain("[styles.logSheet, WEB_MODAL_SHEET_FRAME]");
    expect(indexSrc).toContain("WEB_MODAL_SHEET_FRAME, styles.infoSheet");
  });
});
