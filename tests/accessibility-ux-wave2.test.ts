import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("Accessibility & UX Batch 2: Polish fixes", () => {
  it("adds quick-emotes close header, full-screen backdrop dismiss, and Escape handler in GameTable", () => {
    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain('import { useWebModalEscape } from "@/hooks/useWebModalEscape"');
    expect(table).toContain("useWebModalEscape(showEmotePicker, () => setShowEmotePicker(false))");
    expect(table).toContain('accessibilityLabel="إغلاق قائمة الردود السريعة"');
    expect(table).toContain('accessibilityLabel="إغلاق الردود السريعة"');
    expect(table).toContain("emoteDismissBackdrop");
    expect(table).toContain("emotePickerHeader");
    expect(table).toMatch(/emotePickerWrap:\s*\{\s*position:\s*"absolute",\s*bottom:\s*"100%"/);
  });

  it("adds non-color vertical separation and darker overlay for disabled cards", () => {
    const card = read("components/tarneeb/card.tsx");
    expect(card).toContain("const liftTarget = selected ? -8 : disabled ? 4 : 0;");
    expect(card).toContain("const lift = useSharedValue(liftTarget);");
    expect(card).toContain('backgroundColor: "rgba(11, 44, 34, 0.42)"');
    expect(card).not.toContain("highlightedCard");
  });

  it("bumps tiny labels and applies maxFontSizeMultiplier={1.35} on compact fixed-height HUD texts", () => {
    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("timerLabel: { color: APP_COLORS.cream, fontSize: 10.5, lineHeight: 13");
    expect(table).toContain("emotePackTabText: { color: APP_COLORS.cream, fontSize: 11");
    expect(table).toContain("chatUnreadBadgeText: { color: APP_COLORS.ink, fontSize: 9.5, fontWeight: \"900\", lineHeight: 11");
    expect(table).toContain("cardCountText: { color: APP_COLORS.moss, fontSize: 12,");
    expect(table.match(/maxFontSizeMultiplier=\{1\.35\}/g)?.length ?? 0).toBeGreaterThanOrEqual(7);

    const bidding = read("components/tarneeb/bidding-table-stage.tsx");
    expect(bidding.match(/maxFontSizeMultiplier=\{1\.35\}/g)?.length ?? 0).toBeGreaterThanOrEqual(5);

    const progression = read("components/tarneeb/progression-card.tsx");
    expect(progression.match(/maxFontSizeMultiplier=\{1\.35\}/g)?.length ?? 0).toBeGreaterThanOrEqual(6);

    const chart = read("components/tarneeb/stats-trend-chart.tsx");
    expect(chart.match(/fontSize:\s*10\.5/g)?.length ?? 0).toBeGreaterThanOrEqual(3);

    const leaderboard = read("components/tarneeb/leaderboard-card.tsx");
    expect(leaderboard).toMatch(/rankBadgeLabel:\s*\{[^}]*fontSize:\s*10\.5/);
  });

  it("harmonizes WelcomeAuthGate with RoyalScreenBackdrop, RoyalCardChrome, and APP_SURFACES", () => {
    const gate = read("components/account/welcome-auth-gate.tsx");
    expect(gate).toContain("<RoyalScreenBackdrop />");
    expect(gate).toContain("<RoyalCardChrome borderRadius={appTheme.style.cardRadius} />");
    expect(gate).toContain("APP_SURFACES.cardSurface");
    expect(gate).toContain("APP_SURFACES.cardBorderStrong");
    expect(gate).toContain("APP_SURFACES.accentSoft");
    expect(gate).toContain("color: APP_COLORS.night");
    expect(gate).not.toContain("ambientTop");
    expect(gate).not.toContain("ambientBottom");
  });

  it("restores focus-visible outline on admin form controls and honors prefers-reduced-motion", () => {
    const css = read("admin-web/src/styles/admin.css");
    expect(css).not.toMatch(/\.adm-select\s*\{[^}]*outline:\s*none;/);
    expect(css).toContain(".adm-input:focus-visible");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("animation-duration: 0.01ms !important;");
  });
});
