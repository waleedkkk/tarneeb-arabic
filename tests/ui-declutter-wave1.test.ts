import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { resolvePrimaryHomeBanner } from "../lib/tarneeb/home-banner-priority";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("Wave 1 — Screen Declutter & UX Reorganization", () => {
  it("resolvePrimaryHomeBanner enforces announcement > promo > pwa > null priority", () => {
    expect(
      resolvePrimaryHomeBanner({ hasAnnouncement: true, hasPromo: true, hasPwaInstall: true }),
    ).toBe("announcement");
    expect(
      resolvePrimaryHomeBanner({ hasAnnouncement: false, hasPromo: true, hasPwaInstall: true }),
    ).toBe("promo");
    expect(
      resolvePrimaryHomeBanner({ hasAnnouncement: false, hasPromo: false, hasPwaInstall: true }),
    ).toBe("pwa");
    expect(
      resolvePrimaryHomeBanner({ hasAnnouncement: false, hasPromo: false, hasPwaInstall: false }),
    ).toBeNull();
  });

  it("defaults bottom bar to 4 tabs while keeping rules accessible via Home ? button and MatchActions", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.ui.tabs.showRulesTab).toBe(false);
    expect(DEFAULT_GAME_ADMIN_CONFIG.ui.tabs.showStatsTab).toBe(true);

    const indexSrc = read("app/(tabs)/index.tsx");
    const homeSlice = indexSrc.slice(
      indexSrc.indexOf("function Home("),
      indexSrc.indexOf("function ConnectionLostScreen("),
    );
    expect(homeSlice).toContain('accessibilityLabel="قواعد اللعبة"');
    expect(homeSlice).toContain('name="help"');
    expect(homeSlice).not.toContain("useRouter");

    const matchActionsSlice = indexSrc.slice(
      indexSrc.indexOf("function MatchActions("),
      indexSrc.indexOf("function MatchLogButton("),
    );
    expect(matchActionsSlice).toContain('accessibilityLabel="قواعد اللعبة"');
    expect(matchActionsSlice).toContain('router.push("/rules")');

    const rulesSrc = read("app/(tabs)/rules.tsx");
    expect(rulesSrc).toContain("showBackButton");
    expect(rulesSrc).toContain('accessibilityLabel="العودة"');
    expect(rulesSrc).not.toContain('alignItems: "flex-end"');
  });

  it("hides advanced tab for non-admins in settings and unifies destructive reset", () => {
    const settingsSrc = read("app/(tabs)/settings.tsx");
    expect(settingsSrc).toContain("visibleTabs");
    expect(settingsSrc).toContain('tab.id !== "advanced"');
    expect(settingsSrc).toContain("!isSuperAdmin && (");
    expect(settingsSrc).toContain("!webAudioUnlocked");
    expect(settingsSrc).not.toContain("Alert.alert");

    const statsSrc = read("app/(tabs)/stats.tsx");
    expect(statsSrc).not.toContain("Alert.alert");
    expect(statsSrc).not.toContain("مسح السجل");
  });

  it("moves AvatarFramePicker to ProfileEditorSheet and reorders account sections gameplay-first", () => {
    const accountSrc = read("app/(tabs)/account.tsx");
    const memberStart = accountSrc.indexOf(") : (", accountSrc.indexOf("{!snapshot.user ? ("));
    const memberEnd = accountSrc.indexOf("{controller.notice &&", memberStart);
    const memberBranch = accountSrc.slice(memberStart, memberEnd);

    expect(memberBranch.indexOf("<ProfileHero")).toBeLessThan(memberBranch.indexOf("<AccountManagementSection"));
    expect(memberBranch.indexOf("<AccountManagementSection")).toBeLessThan(memberBranch.indexOf("<CareerSection"));
    expect(memberBranch.indexOf("<CareerSection")).toBeLessThan(memberBranch.indexOf("<MembershipCard"));
    expect(accountSrc).toContain("inboxBadgeLabel");
    expect(accountSrc).not.toContain('alignItems: "flex-start"');

    const editorSrc = read("components/account/profile-editor-sheet.tsx");
    expect(editorSrc).toContain("<AvatarFramePicker");
    expect(editorSrc).not.toContain('alignItems: "flex-start"');

    const pickerSrc = read("components/account/avatar-frame-picker.tsx");
    expect(pickerSrc).not.toContain('alignItems: "flex-start"');
    expect(pickerSrc).toContain("arabicRow()");
  });

  it("splits stats screen into 2 sub-tabs and makes rewards collapsible", () => {
    const statsSrc = read("app/(tabs)/stats.tsx");
    expect(statsSrc).toContain("التقدّم والتحديات");
    expect(statsSrc).toContain("سجل الجولات");
    expect(statsSrc).toContain('accessibilityRole="tablist"');
    expect(statsSrc).toContain('activeTab === "progress"');
    expect(statsSrc).toContain('activeTab === "history"');

    const progSrc = read("components/tarneeb/progression-section.tsx");
    expect(progSrc).toContain("rewardsExpanded");
    expect(progSrc).toContain("عرض الكل");
    expect(progSrc).toContain("طي");
  });

  it("relabels multiplayer CTA and LocalRoomSheet to highlight online private rooms", () => {
    const indexSrc = read("app/(tabs)/index.tsx");
    expect(indexSrc).toContain("العب مع أصدقائك");
    expect(indexSrc).toContain("غرفة خاصة · أونلاين أو محلي");
    expect(indexSrc).toContain("resolvePrimaryHomeBanner");

    const sheetSrc = read("components/tarneeb/local-room-sheet.tsx");
    expect(sheetSrc).toContain("العب مع أصدقائك");
    expect(sheetSrc).toContain("غرفة خاصة أونلاين برمز قصير أو على شبكة Wi‑Fi");
  });
});
