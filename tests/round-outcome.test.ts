import { describe, expect, it } from "vitest";
import { determineRoundOutcome } from "../lib/tarneeb/round-outcome";

describe("تحديد مآل الجولة بصرياً ومعنوياً (determineRoundOutcome)", () => {
  const defaultTricks = { 0: 7, 1: 6 };
  const defaultScoreChange = { 0: 7, 1: 6 };

  it("1. فوز فريق اللاعب بتحقيق طلبه: يعتبر مكسباً (isWin = true)", () => {
    const res = determineRoundOutcome({
      bidderTeam: 0,
      madeContract: true,
      bid: 8,
      roundTricks: { 0: 9, 1: 4 },
      scoreChange: { 0: 9, 1: 0 },
      matchWinner: null,
    });
    expect(res.isWin).toBe(true);
    expect(res.title).toContain("حققتم الطلب");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.badge).toBe("✨");
    expect(res.iconName).toBe("crown");
  });

  it("2. خسارة فريق اللاعب بكسر طلبه: يعتبر خسارة (isWin = false)", () => {
    const res = determineRoundOutcome({
      bidderTeam: 0,
      madeContract: false,
      bid: 9,
      roundTricks: { 0: 6, 1: 7 },
      scoreChange: { 0: -9, 1: 7 },
      matchWinner: null,
    });
    expect(res.isWin).toBe(false);
    expect(res.title).toContain("خسر الطلب");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.badge).toBe("⚠️");
    expect(res.iconName).toBe("shield-crack");
  });

  it("3. كسر طلب الخصم وفشله: يعتبر مكسباً لفريق اللاعب (isWin = true)", () => {
    const res = determineRoundOutcome({
      bidderTeam: 1,
      madeContract: false,
      bid: 9,
      roundTricks: { 0: 5, 1: 8 },
      scoreChange: { 0: 5, 1: -9 },
      matchWinner: null,
    });
    expect(res.isWin).toBe(true);
    expect(res.title).toContain("كسرتم طلب الخصم");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.badge).toBe("🔥");
    expect(res.iconName).toBe("flame");
  });

  it("4. نجاح الخصم في تحقيق طلبه: يعتبر خسارة/تراجعاً للاعب (isWin = false)", () => {
    const res = determineRoundOutcome({
      bidderTeam: 1,
      madeContract: true,
      bid: 8,
      roundTricks: { 0: 4, 1: 9 },
      scoreChange: { 0: 0, 1: 9 },  // فريق 0 يأخذ 0 عند نجاح الخصم
      matchWinner: null,
    });
    expect(res.isWin).toBe(false);
    expect(res.title).toContain("نجح الخصم");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.badge).toBe("🛡️");
    expect(res.iconName).toBe("shield");
  });

  it("5. حسم المباراة بفوز فريقك (matchWinner = فريقك): isWin = true", () => {
    const res = determineRoundOutcome({
      bidderTeam: 0,
      madeContract: true,
      bid: 8,
      roundTricks: { 0: 8, 1: 5 },
      scoreChange: { 0: 8, 1: 0 },
      matchWinner: "فريقك",
    });
    expect(res.isWin).toBe(true);
    expect(res.title).toContain("مبروك! فاز فريقك");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.iconName).toBe("trophy");
  });

  it("6. حسم المباراة بفوز الخصم (matchWinner = الفريق المنافس): isWin = false", () => {
    const res = determineRoundOutcome({
      bidderTeam: 1,
      madeContract: true,
      bid: 8,
      roundTricks: { 0: 4, 1: 9 },
      scoreChange: { 0: 0, 1: 9 },
      matchWinner: "الفريق المنافس",
    });
    expect(res.isWin).toBe(false);
    expect(res.title).toContain("فوز الخصم");
    expect(res.title).not.toMatch(/[🎉👏💔🎯🏆✨⚠️🛡🔥]/u);
    expect(res.iconName).toBe("shield-crack");
  });
});
