import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("progression UI contracts", () => {
  it("uses arabicRow() and avoids literal flexDirection row in progression components", () => {
    for (const file of [
      "components/tarneeb/progression-card.tsx",
      "components/tarneeb/challenges-sheet.tsx",
      "components/tarneeb/level-up-modal.tsx",
    ]) {
      const content = read(file);
      expect(content, file).toContain("arabicRow()");
      expect(content, file).not.toMatch(/flexDirection:\s*["']row["']/);
    }
  });

  it("integrates ProgressionCard, ChallengesSheet, and LevelUpModal into home/roundResult without breaking polish anchors", () => {
    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain("ProgressionCard");
    expect(index).toContain("ChallengesSheet");
    expect(index).toContain("LevelUpModal");
    expect(index).toContain('justifyContent: "space-between"');
    expect(index).toContain("homeFooter");
    expect(index).toContain("bounces={false}");
    expect(index).toMatch(/homeContent:\s*\{[^}]*flexGrow:\s*1/);
  });

  it("exposes expected Arabic labels and accessibility labels on ProgressionCard and sheet/modal", () => {
    const card = read("components/tarneeb/progression-card.tsx");
    expect(card).toContain("المستوى");
    expect(card).toContain("يوم");
    expect(card).toContain("تحديات اليوم");
    expect(card).toContain("accessibilityLabel");

    const heightMatch = card.match(/PROGRESSION_CARD_HEIGHT\s*=\s*(\d+)/);
    expect(heightMatch).not.toBeNull();
    expect(Number(heightMatch![1])).toBeLessThanOrEqual(96);

    const sheet = read("components/tarneeb/challenges-sheet.tsx");
    expect(sheet).toContain("تحديات اليوم");
    expect(sheet).toContain("تحدي الأسبوع");
    expect(sheet).toContain("مكتمل ✓");
    expect(sheet).toContain("accessibilityLabel");

    const modal = read("components/tarneeb/level-up-modal.tsx");
    expect(modal).toContain("ارتقيت إلى المستوى");
    expect(modal).toContain("فتحت:");
    expect(modal).toContain("أكملت تحدي:");
    expect(modal).toContain("accessibilityLabel");
  });

  it("integrates ProgressionSection into stats screen with personal bests and rewards", () => {
    const section = read("components/tarneeb/progression-section.tsx");
    expect(section).toContain("أفضل أرقامي");
    expect(section).toContain("يُفتح بالمستوى");
    expect(section).toContain("arabicRow()");
    expect(section).not.toMatch(/flexDirection:\s*["']row["']/);

    const stats = read("app/(tabs)/stats.tsx");
    expect(stats).toContain("ProgressionSection");
    expect(stats).toContain("تقدّمك وملخص جولاتك على هذا الجهاز.");
  });
});
