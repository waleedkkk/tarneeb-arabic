import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("ربط واجهة الألغاز اليومية وعقد RTL", () => {
  it("DailyPuzzleSheet يحافظ على عقد RTL (direction ltr + arabicRow + rtlTextAlign)", () => {
    const sheet = read("components/tarneeb/daily-puzzle-sheet.tsx");
    expect(sheet).toContain('direction: "ltr"');
    expect(sheet).toContain("arabicRow()");
    expect(sheet).toContain("rtlTextAlign()");
    expect(sheet).toContain("لغز اليوم");
    expect(sheet).toContain("أرشيف الألغاز");
  });

  it("الشاشة الرئيسية والجذر يربطان DailyPuzzleSheet وPuzzleProvider", () => {
    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("DailyPuzzleSheet");
    expect(home).toContain("لغز اليوم");
    expect(home).toContain("usePuzzles");

    const layout = read("app/_layout.tsx");
    expect(layout).toContain("PuzzleProvider");
    expect(layout.indexOf("<ProgressionProvider>")).toBeLessThan(layout.indexOf("<PuzzleProvider>"));
    expect(layout.indexOf("<PuzzleProvider>")).toBeLessThan(layout.indexOf("<GameProvider>"));
  });

  it("يدعم أوراق الألوان الأربعة ويعزل شارات +XP باتجاه LTR", () => {
    const sheet = read("components/tarneeb/daily-puzzle-sheet.tsx");
    expect(sheet).toContain("useOptionalGame");
    expect(sheet).toContain("FOUR_COLOR_SUIT_TOKENS");
    expect(sheet).toContain("FOUR_COLOR_ON_DARK_TOKENS");
    expect(sheet).toContain("fourColorDeck={fourColorDeck}");
    expect(sheet).toContain("!summary.dailySolved && styles.ltrToken");
    expect(sheet).toContain("!solved && styles.ltrToken");
    expect(sheet).toMatch(/ltrToken:\s*\{\s*writingDirection:\s*"ltr"/);
    expect(sheet).toMatch(/xpAwardPill:\s*\{[^}]*writingDirection:\s*"ltr"/);
  });
});
