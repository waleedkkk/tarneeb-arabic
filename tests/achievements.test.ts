import { describe, expect, it } from "vitest";
import { evaluateAchievements, isRoundWinForUser } from "../lib/tarneeb/achievements";
import type { RoundRecord } from "../lib/tarneeb/types";

const record = (patch: Partial<RoundRecord>): RoundRecord => ({
  roundNumber: 1,
  bid: 8,
  bidderName: "أنت",
  bidderTeam: 0,
  trump: "spades",
  madeContract: true,
  tricksTeam0: 8,
  tricksTeam1: 5,
  scoreChange0: 8,
  scoreChange1: 0,
  timestamp: 1,
  ...patch,
});

const byId = (states: ReturnType<typeof evaluateAchievements>) =>
  Object.fromEntries(states.map((s) => [s.id, s]));

describe("تقييم الأوسمة (evaluateAchievements)", () => {
  it("سجل فارغ: كل الأوسمة مقفلة", () => {
    const states = byId(evaluateAchievements([], false));
    expect(Object.values(states).every((s) => !s.unlocked)).toBe(true);
    expect(states["first-round"].progress).toBe(0);
  });

  it("أول جولة تفتح وسام البداية", () => {
    const states = byId(evaluateAchievements([record({})], false));
    expect(states["first-round"].unlocked).toBe(true);
    expect(states["persistent"].progress).toBe(1);
  });

  it("طلب 13 محقق يفتح ملك المزايدة", () => {
    const win = record({ bid: 13, tricksTeam0: 13, tricksTeam1: 0, scoreChange0: 13, timestamp: 2 });
    const states = byId(evaluateAchievements([record({}), win], false));
    expect(states["bid-king"].unlocked).toBe(true);
    // والكبوة أيضًا (13 لمّة)
    expect(states["kabwa"].unlocked).toBe(true);
  });

  it("طلب 13 فاشل لا يفتح ملك المزايدة", () => {
    const fail = record({ bid: 13, madeContract: false, tricksTeam0: 9, tricksTeam1: 4, scoreChange0: -13, scoreChange1: 4, timestamp: 2 });
    expect(byId(evaluateAchievements([fail], false))["bid-king"].unlocked).toBe(false);
  });

  it("كسر طلب الخصم 5 مرات يفتح كسّار الطلبات مع تقدم تدريجي", () => {
    const breaks = Array.from({ length: 5 }, (_, i) =>
      record({ bidderTeam: 1, bidderName: "ليان", madeContract: false, tricksTeam0: 5, tricksTeam1: 8, scoreChange0: 5, scoreChange1: -9, timestamp: 10 + i }),
    );
    const states = byId(evaluateAchievements(breaks, false));
    expect(states["contract-breaker"].progress).toBe(5);
    expect(states["contract-breaker"].unlocked).toBe(true);
    const partial = byId(evaluateAchievements(breaks.slice(0, 3), false));
    expect(partial["contract-breaker"].progress).toBe(3);
    expect(partial["contract-breaker"].unlocked).toBe(false);
  });

  it("كسر طلب 10+ يفتح الدفاع الصلب", () => {
    const big = record({ bidderTeam: 1, bid: 10, madeContract: false, tricksTeam0: 4, tricksTeam1: 9, scoreChange0: 4, scoreChange1: -10, timestamp: 5 });
    expect(byId(evaluateAchievements([big], false))["iron-defense"].unlocked).toBe(true);
  });

  it("سلسلة 5 انتصارات متتالية تفتح السلسلة النارية وتنكسر بالخسارة", () => {
    const wins = Array.from({ length: 5 }, (_, i) => record({ timestamp: 20 + i }));
    expect(byId(evaluateAchievements(wins, false))["streak"].unlocked).toBe(true);
    const loss = record({ bidderTeam: 0, madeContract: false, tricksTeam0: 5, tricksTeam1: 8, scoreChange0: -8, scoreChange1: 8, timestamp: 23 });
    const broken = byId(evaluateAchievements([...wins.slice(0, 2), loss, ...wins.slice(2)], false));
    expect(broken["streak"].unlocked).toBe(false);
    expect(broken["streak"].progress).toBe(3);
  });

  it("الشريك المخصص يفتح صانع الشراكات", () => {
    expect(byId(evaluateAchievements([], true))["partner-maker"].unlocked).toBe(true);
    expect(byId(evaluateAchievements([], false))["partner-maker"].unlocked).toBe(false);
  });

  it("حتمية: نفس السجل بترتيب مختلف يعطي نفس النتيجة", () => {
    const a = [record({ timestamp: 1 }), record({ bid: 9, timestamp: 2 })];
    const b = [...a].reverse();
    expect(evaluateAchievements(a, false)).toEqual(evaluateAchievements(b, false));
  });
});

describe("فوز الجولة من منظور المستخدم (isRoundWinForUser)", () => {
  it("طلبنا تحقق → فوز", () => expect(isRoundWinForUser(record({}))).toBe(true));
  it("طلبنا انكسر → خسارة", () =>
    expect(isRoundWinForUser(record({ madeContract: false }))).toBe(false));
  it("طلب الخصم انكسر → فوز", () =>
    expect(isRoundWinForUser(record({ bidderTeam: 1, madeContract: false }))).toBe(true));
  it("طلب الخصم تحقق → خسارة", () =>
    expect(isRoundWinForUser(record({ bidderTeam: 1, madeContract: true }))).toBe(false));
});
