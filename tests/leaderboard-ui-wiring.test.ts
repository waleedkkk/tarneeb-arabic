import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("ربط واجهة لوحة المتصدرين وعقد RTL", () => {
  it("LeaderboardSheet وLeaderboardCard يحافظان على عقد RTL", () => {
    const sheet = read("components/tarneeb/leaderboard-sheet.tsx");
    expect(sheet).toContain('direction: "ltr"');
    expect(sheet).toContain("arabicRow()");
    expect(sheet).toContain("rtlTextAlign()");
    expect(sheet).toContain("ترتيب المجلس");
    expect(sheet).toContain("المتصدرون عالميًا");

    const card = read("components/tarneeb/leaderboard-card.tsx");
    expect(card).toContain('direction: "ltr"');
    expect(card).toContain("arabicRow()");
    expect(card).toContain("rtlTextAlign()");
  });

  it("شاشة الإحصاءات والشاشة الرئيسية تربطان لوحة المتصدرين", () => {
    const stats = read("app/(tabs)/stats.tsx");
    expect(stats).toContain("LeaderboardCard");
    expect(stats).toContain("LeaderboardSheet");

    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("LeaderboardSheet");
    expect(home).toContain("councilRank");
  });
});
