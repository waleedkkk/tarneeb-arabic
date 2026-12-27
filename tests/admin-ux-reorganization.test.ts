import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  ADMIN_QUICK_SEARCH_ITEMS,
  filterQuickSearchItems,
  normalizeArabicQuery,
} from "../admin-web/src/lib/quick-search";

const readRepo = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("إعادة تنظيم لوحة التحكم — التبويبات الفرعية والبحث السريع وتوحيد المظهر والصوت", () => {
  it("يدعم normalizeArabicQuery توحيد الهمزات والتاء المربوطة والألف المقصورة والتشكيل", () => {
    expect(normalizeArabicQuery("إشْرَاقَةُ الطَّاوِلَةُ")).toBe("اشراقه الطاوله");
    expect(normalizeArabicQuery("أوراق المَقْهَى")).toBe("اوراق المقهي");
    expect(normalizeArabicQuery("  ظهر   الورق ")).toBe("ظهر الورق");
  });

  it("filterQuickSearchItems يعيد النتائج المطابقة ويحترم صلاحيات المراقب والمشرف العام", () => {
    const allSuper = filterQuickSearchItems("", true);
    expect(allSuper.length).toBe(ADMIN_QUICK_SEARCH_ITEMS.length);

    const allMod = filterQuickSearchItems("", false);
    expect(allMod.length).toBeGreaterThan(0);
    expect(allMod.every((item) => !item.superAdminOnly)).toBe(true);
    expect(allMod.map((item) => item.tab)).toEqual(
      expect.arrayContaining(["users", "analytics", "rooms", "audit"]),
    );

    const ishraqaHits = filterQuickSearchItems("اشراقة", true);
    expect(ishraqaHits.some((item) => item.id === "table-pack")).toBe(true);

    const cardBackHits = filterQuickSearchItems("ظهر الورق", true);
    expect(cardBackHits.some((item) => item.id === "card-back")).toBe(true);
    expect(cardBackHits.every((item) => item.tab === "ui" && item.subTab === "tableCards")).toBe(true);

    const audioHits = filterQuickSearchItems("موسيقى", true);
    expect(audioHits.some((item) => item.tab === "audio" && item.id === "audio-defaults")).toBe(true);
    expect(audioHits.some((item) => item.tab === "audio" && item.id === "audio-global")).toBe(true);

    const fanHits = filterQuickSearchItems("المروحه", true);
    expect(fanHits.some((item) => item.id === "card-fan" && item.scope === "live")).toBe(true);

    expect(filterQuickSearchItems("كلمة-غير-موجودة-123", true)).toEqual([]);
  });

  it("يوحّد إعدادات الطاولة والبطاقات مع معاينة حيّة في UiBrandingTab وينظم التبويبات الـ4 بـ SubTabBar", () => {
    const uiTab = readRepo("admin-web/src/tabs/UiBrandingTab.tsx");
    const configTab = readRepo("admin-web/src/tabs/GameConfigTab.tsx");
    const audioTab = readRepo("admin-web/src/tabs/AudioMediaTab.tsx");
    const progTab = readRepo("admin-web/src/tabs/ProgressionTab.tsx");
    const app = readRepo("admin-web/src/App.tsx");
    const topBar = readRepo("admin-web/src/components/TopBar.tsx");

    // All 4 major tabs use SubTabBar
    expect(uiTab).toContain("<SubTabBar");
    expect(configTab).toContain("<SubTabBar");
    expect(audioTab).toContain("<SubTabBar");
    expect(progTab).toContain("<SubTabBar");

    // Unified Table & Cards studio + live preview in UiBrandingTab
    expect(uiTab).toContain("adm-table-preview-box");
    expect(uiTab).toContain("adm-table-preview-felt");
    expect(uiTab).toContain("sec-table-pack");
    expect(uiTab).toContain("sec-cards-appearance");
    expect(uiTab).toContain("sec-cosmetics-custom");
    expect(uiTab).toContain("THEME_PACK_IDS");
    expect(uiTab).toContain("CARD_BACK_IDS");

    // GameConfigTab no longer duplicates audio preview handles or table/card-back selectors
    expect(configTab).not.toContain("createBrowserAudioHandle");
    expect(configTab).not.toContain("computePreviewMusicState");
    expect(configTab).not.toContain("CARD_BACK_OVERRIDES");
    expect(configTab).not.toContain("OPPONENT_CARD_DENSITIES");
    expect(configTab).toContain("onOpenAudioDefaults");
    expect(configTab).toContain("onOpenUiBranding(\"tableCards\")");

    // AudioMediaTab owns moved audio defaults
    expect(audioTab).toContain("sec-audio-defaults");
    expect(audioTab).toContain("الإعدادات الافتراضية للصوت والموسيقى");
    expect(audioTab).toContain("MUSIC_PLACEMENTS");

    // ProgressionTab delegates theme/card-back customization to Table & Cards
    expect(progTab).not.toContain("تخصيص الثيمات وظهور الورق");
    expect(progTab).toContain("onOpenTableCards");

    // Quick search wired into TopBar and App.tsx
    expect(topBar).toContain("onOpenQuickSearch");
    expect(topBar).not.toContain("adm-theme-btn");
    expect(app).toContain("<QuickSearchModal");
    expect(app).toContain("handleJumpTo");
  });
});
