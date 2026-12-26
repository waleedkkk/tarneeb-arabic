import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("Accessibility Batch 1: Core P0 & P1 fixes", () => {
  it("makes hand cards screen-reader and web-keyboard accessible without breaking gesture detector", () => {
    const src = read("components/tarneeb/card-fan.tsx");
    expect(src).toContain('import { cardLabel } from "@/lib/tarneeb/engine"');
    expect(src).toContain("accessibilityRole=\"button\"");
    expect(src).toContain("accessibilityState={{ disabled, selected }}");
    expect(src).toContain("accessibilityActions={[{ name: \"activate\"");
    expect(src).toContain("tabIndex: 0");
    expect(src).toContain('event.key === "Enter" || event.key === " "');
    expect(src).toContain("<View collapsable={false} style={WEB_CARD_GESTURE_STYLE}>");
  });

  it("raises WCAG AA contrast for error messages and placeholders on dark ink surfaces", () => {
    const profileEditor = read("components/account/profile-editor-sheet.tsx");
    expect(profileEditor).toContain("placeholderTextColor={appTheme.colors.mint}");
    expect(profileEditor).toContain("color: APP_COLORS.dangerSoft");

    const accountMgmt = read("components/account/account-management-section.tsx");
    expect(accountMgmt).toContain(
      'placeholderTextColor={isLight ? "rgba(75,70,63,0.68)" : "rgba(180,214,199,0.58)"}',
    );

    const maintenance = read("components/tarneeb/maintenance-gate.tsx");
    expect(maintenance).toContain("color: APP_COLORS.dangerSoft");

    const inbox = read("components/tarneeb/player-inbox-sheet.tsx");
    expect(inbox).toContain("text: APP_COLORS.dangerSoft");
    expect(inbox).toContain("color: APP_COLORS.dangerSoft");
    expect(inbox).toContain('accessibilityLiveRegion="polite"');
  });

  it("enforces in-app reduceMotion in table, speech bubbles, and bidding popover without altering PR #56 root bridge", () => {
    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("const reduceMotionRef = useRef(reduceMotion);");
    expect(table).toContain("reduceMotion={reduceMotion}");
    expect(table).toContain("entering={reduceMotion ? undefined : FadeIn.duration(180)}");

    const bubble = read("components/tarneeb/speech-bubble.tsx");
    expect(bubble).toContain("const reduceMotion = useReduceMotion();");
    expect(bubble).toContain("entering={reduceMotion ? undefined : FadeIn.duration(180)}");

    const bidding = read("components/tarneeb/bidding-table-stage.tsx");
    expect(bidding).toContain("const reduceMotion = useReduceMotion();");
    expect(bidding).toContain("entering={reduceMotion ? undefined : FadeIn.duration(Math.round(140 * motion))}");
  });

  it("adds live regions, grouped HUD labels, semantic roles, and non-overlapping tap targets", () => {
    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("const COMPACT_ROW_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };");
    expect(table).toContain("accessibilityState={{ expanded: showEmotePicker }}");
    expect(table).toContain("accessibilityState={{ selected: isChatMuted }}");
    expect(table).toContain("accessibilityLabel={`${label}: ${score}`}");
    expect(table).toContain('accessibilityLiveRegion={isUrgent ? "assertive" : "none"}');
    expect(table).toContain("emoteButton: { width: 34, height: 34, borderRadius: 17");
    expect(table).toContain("minHeight: 36");

    const settings = read("app/(tabs)/settings.tsx");
    expect(settings).toContain("musicStepButton: { width: 38, height: 36");

    const localRoom = read("components/tarneeb/local-room-sheet.tsx");
    expect(localRoom).toContain('accessibilityRole="alert"');
    expect(localRoom).toContain("accessibilityState={{ selected: partnerChoice === \"custom\" }}");

    const trickHistory = read("components/tarneeb/trick-history-modal.tsx");
    expect(trickHistory).toContain('accessibilityLabel="العودة للمباراة"');
  });

  it("provides web golden focus-visible outline and wires Escape key modal dismissal", () => {
    const css = read("global.css");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("#F5D889");

    const hook = read("hooks/useWebModalEscape.ts");
    expect(hook).toContain('event.key !== "Escape"');
    expect(hook).toContain('Platform.OS !== "web"');

    for (const file of [
      "components/account/membership-auth-sheet.tsx",
      "components/account/profile-editor-sheet.tsx",
      "components/tarneeb/chat-drawer.tsx",
      "components/tarneeb/trick-history-modal.tsx",
      "components/tarneeb/local-room-sheet.tsx",
      "components/tarneeb/player-inbox-sheet.tsx",
      "app/(tabs)/index.tsx",
    ]) {
      expect(read(file)).toContain("useWebModalEscape(");
    }
  });
});
