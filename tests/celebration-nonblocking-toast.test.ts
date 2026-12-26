import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

describe("إشعار الترقية والتحديات غير الحاجب (LevelUpModal)", () => {
  const modalSrc = readFileSync(join(process.cwd(), "components/tarneeb/level-up-modal.tsx"), "utf8");

  it("يعرّف ثوابت الإغلاق التلقائي: 4.2 ثانية للتحديات و5.2 ثوانٍ للترقية أو فتح مكافآت", () => {
    expect(modalSrc).toContain("export const CELEBRATION_TOAST_AUTO_DISMISS_MS = 4200;");
    expect(modalSrc).toContain("export const LEVEL_UP_TOAST_AUTO_DISMISS_MS = 5200;");
    expect(modalSrc).toContain("export function getCelebrationAutoDismissMs(");
    expect(modalSrc).toContain("celebration.leveledUpTo !== null || celebration.unlockedRewards.length > 0");
    expect(modalSrc).toContain("? LEVEL_UP_TOAST_AUTO_DISMISS_MS");
    expect(modalSrc).toContain(": CELEBRATION_TOAST_AUTO_DISMISS_MS;");
  });

  it("لا يستخدم Modal أو خلفية معتمة حاجبة ويسمح بمرور اللمس عبر pointerEvents box-none", () => {
    expect(modalSrc).not.toMatch(/<Modal\b/);
    expect(modalSrc).not.toMatch(/\bModal\b(?=\s*[,}])/);
    expect(modalSrc).not.toContain("styles.backdrop");
    expect(modalSrc).toContain('pointerEvents="box-none"');
    expect(modalSrc).toContain("onPress={dismissCelebration}");
    expect(modalSrc).toContain("autoDismissTimer = setTimeout(");
    expect(modalSrc).toContain("clearTimeout(autoDismissTimer)");
    expect(modalSrc).toContain("Date.now() - shownAtRef.current >= 400");
  });

  it("يحافظ على الأصول الصوتية والبصرية وتوكنات الألوان واتجاه RTL دون قيم hex خام", () => {
    expect(modalSrc).toContain("CelebrationParticles");
    expect(modalSrc).toContain("VICTORY_CREST_ASSET");
    expect(modalSrc).toContain("WEB_MODAL_SHEET_FRAME");
    expect(modalSrc).toContain("arabicRow()");
    expect(modalSrc).toContain("playLevelUp");
    expect(modalSrc).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
