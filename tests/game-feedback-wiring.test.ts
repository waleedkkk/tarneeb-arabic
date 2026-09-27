import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const src = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("ربط أحداث التغذية الراجعة في سير اللعب", () => {
  it("game-context يستخدم المشغّل الموحد ولا يبقى على الأصوات القديمة", () => {
    const ctx = src("lib/tarneeb/game-context.tsx");
    expect(ctx).toContain("useGameFeedback(settings)");
    expect(ctx).not.toContain("useGameSounds");
    expect(ctx).not.toContain("sounds.playCard(");
    expect(ctx).not.toContain("sounds.playShuffle(");
  });

  it("game-context يطلق أحداث اللعب الرئيسية", () => {
    const ctx = src("lib/tarneeb/game-context.tsx");
    for (const id of ["cardPlayed", "opponentPlayed", "cardDealt", "trickWon", "trickLost", "roundWon", "roundLost", "matchWon", "matchLost", "timerWarning"]) {
      expect(ctx, `حدث ${id} مفعّل في game-context (قد يكون داخل ternary)`).toContain(`"${id}"`);
    }
    expect(ctx).toContain("fx.fire(");
  });

  it("game-context يكشف النتيجة وفق منطق العقد (فريق الطالب يصنعه أو الأخرون يسقطونه)", () => {
    const ctx = src("lib/tarneeb/game-context.tsx");
    expect(ctx).toContain("madeContract");
    expect(ctx).toContain("bidderTeam");
  });

  it("شاشة اللعب تطلق bidPlaced وtrumpSelected وbuttonPress", () => {
    const index = src("app/(tabs)/index.tsx");
    expect(index).toContain('fire("bidPlaced")');
    expect(index).toContain('fire("trumpSelected")');
    expect(index).toContain('fire("buttonPress")');
  });

  it("الرمي غير القانوني يطلق illegalMove في نقطة الرفض الحقيقية (handleCardPress)", () => {
    const index = src("app/(tabs)/index.tsx");
    expect(index).toContain('game.fx.fire("illegalMove")');
    expect(index).toContain("legalCards");
  });
});
