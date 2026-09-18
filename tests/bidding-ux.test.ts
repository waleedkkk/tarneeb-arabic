import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import {
  TRUMP_FEEDBACK_DURATION_MS,
  deriveTrumpFeedbackEvent,
  isTrumpFeedbackVisible,
} from "../lib/tarneeb/trump-feedback";
import { getHandStrengths } from "../lib/tarneeb/engine";
import { getTabBarMetrics, isGamePhase } from "../lib/tarneeb/tab-bar";
import type { GamePhase, Suit } from "../lib/tarneeb/types";

const aiBidder = (id: number, name: string) => ({ id, name, isHuman: false });
const humanBidder = (id: number, name: string) => ({ id, name, isHuman: true });

const trumpArgs = (trumpSuit: Suit | null, bidder: { id: number; name: string; isHuman: boolean } | null) => ({
  matchId: "m1",
  round: 1,
  trumpSuit,
  bidder,
});

describe("A/B/C: رؤية شريط التبويب حسب الطور", () => {
  it("A: كل أطوار اللعب تُخفي الشريط", () => {
    const gamePhases: GamePhase[] = ["bidding", "trump", "playing", "trickResult", "roundResult"];
    for (const phase of gamePhases) expect(isGamePhase(phase)).toBe(true);
  });

  it("B: الشاشات الرئيسية تُظهر الشريط", () => {
    expect(isGamePhase("home")).toBe(false);
  });

  it("C: الربط عبر خيارات التنقل (إخفاء/استعادة) موجود بشاشة اللعبة", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(src).toContain("navigation.setOptions");
    expect(src).toContain('display: "none"');
    expect(src).toContain("isGamePhase(state.phase)");
    // الاستعادة بنفس النمط المركزي (لا overlay ولا مساحة محجوزة).
    expect(src).toContain("tabBarVisibleStyle");
  });
});

describe("D: اختيار الخصم للحكم يولّد حدث تنبيه واحدًا بالضبط", () => {
  it("انتقال فارغ ← نوع من بوت = حدث واحد بالمفتاح الصحيح", () => {
    const first = deriveTrumpFeedbackEvent(null, trumpArgs(null, aiBidder(1, "جهاد")));
    expect(first.event).toBeNull();
    const second = deriveTrumpFeedbackEvent(first.seen, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(second.event).not.toBeNull();
    expect(second.event!.playerId).toBe(1);
    expect(second.event!.key).toBe("m1|1|hearts");
  });

  it("اختيار البشري نفسه لا يولّد حدثًا", () => {
    const first = deriveTrumpFeedbackEvent(null, trumpArgs(null, humanBidder(0, "أنت")));
    const second = deriveTrumpFeedbackEvent(first.seen, trumpArgs("spades", humanBidder(0, "أنت")));
    expect(second.event).toBeNull();
  });
});

describe("E: لا تكرار — نفس القيمة أو المزامنة لا تولّد حدثًا", () => {
  it("إعادة العرض بنفس القيمة = صفر أحداث", () => {
    const first = deriveTrumpFeedbackEvent(null, trumpArgs(null, aiBidder(1, "جهاد")));
    const chosen = deriveTrumpFeedbackEvent(first.seen, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(chosen.event).not.toBeNull();
    const repeat = deriveTrumpFeedbackEvent(chosen.seen, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(repeat.event).toBeNull();
  });

  it("أول مشاهدة والحكم معروف أصلًا (انضمام متأخر) صامتة", () => {
    const { event } = deriveTrumpFeedbackEvent(null, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(event).toBeNull();
  });

  it("الجولة الجديدة تعيد التسليح: نفس النوع مجددًا حدث جديد", () => {
    const r1 = deriveTrumpFeedbackEvent(null, trumpArgs(null, aiBidder(1, "جهاد")));
    const chosen = deriveTrumpFeedbackEvent(r1.seen, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(chosen.event).not.toBeNull();
    // جولة جديدة تبدأ بلا اختيار: صمت وإعادة تسليح.
    const fresh = deriveTrumpFeedbackEvent(chosen.seen, {
      matchId: "m1",
      round: 2,
      trumpSuit: null,
      bidder: aiBidder(1, "جهاد"),
    });
    expect(fresh.event).toBeNull();
    const again = deriveTrumpFeedbackEvent(fresh.seen, {
      matchId: "m1",
      round: 2,
      trumpSuit: "hearts",
      bidder: aiBidder(3, "ليان"),
    });
    expect(again.event).not.toBeNull();
    expect(again.event!.playerId).toBe(3);
  });

  it("مباراة جديدة لا تورّث", () => {
    const r1 = deriveTrumpFeedbackEvent(null, trumpArgs(null, aiBidder(1, "جهاد")));
    const chosen = deriveTrumpFeedbackEvent(r1.seen, trumpArgs("hearts", aiBidder(1, "جهاد")));
    expect(chosen.event).not.toBeNull();
    const fresh = deriveTrumpFeedbackEvent(chosen.seen, {
      matchId: "m2",
      round: 1,
      trumpSuit: null,
      bidder: aiBidder(1, "جهاد"),
    });
    expect(fresh.event).toBeNull();
  });
});

describe("F: محتوى الحدث (لاعب + نوع الحكم)", () => {
  it("يحمل الاسم والنوع", () => {
    const first = deriveTrumpFeedbackEvent(null, trumpArgs(null, aiBidder(2, "وليد")));
    const { event } = deriveTrumpFeedbackEvent(first.seen, trumpArgs("diamonds", aiBidder(2, "وليد")));
    expect(event).not.toBeNull();
    expect(event!.playerName).toBe("وليد");
    expect(event!.trumpSuit).toBe("diamonds");
  });
});

describe("G: انتهاء التنبيه بعد المدة المضبوطة", () => {
  it("المدة ثابت واحد = 1500ms والانتهاء حدّي", () => {
    expect(TRUMP_FEEDBACK_DURATION_MS).toBe(1500);
    expect(isTrumpFeedbackVisible(1000, 1000 + 1499)).toBe(true);
    expect(isTrumpFeedbackVisible(1000, 1000 + 1500)).toBe(false);
    expect(isTrumpFeedbackVisible(1000, 1000 + 5000)).toBe(false);
  });
});

describe("H: لا حسابات AI/حوار مكررة في شاشة المزايدة", () => {
  it("قوة اليد ثابتة المرجع لنفس مرجع اليد (بلا إعادة حساب)", () => {
    const hand = [
      { id: "spades-14", suit: "spades", rank: 14 },
      { id: "hearts-13", suit: "hearts", rank: 13 },
    ] as const;
    const handArray = [...hand] as unknown as Parameters<typeof getHandStrengths>[0];
    const first = getHandStrengths(handArray);
    const second = getHandStrengths(handArray);
    expect(second).toBe(first);
    expect(first).toHaveLength(4);
    expect(first.reduce((sum, s) => sum + s.score, 0)).toBeGreaterThan(0);
  });

  it("يد جديدة تعيد الحساب (لا قيم قديمة عالقة)", () => {
    const handA = [{ id: "spades-14", suit: "spades", rank: 14 }] as unknown as Parameters<
      typeof getHandStrengths
    >[0];
    const handB = [{ id: "clubs-2", suit: "clubs", rank: 2 }] as unknown as Parameters<
      typeof getHandStrengths
    >[0];
    expect(getHandStrengths(handB)).not.toBe(getHandStrengths(handA));
    expect(getHandStrengths(handA).find((s) => s.suit === "spades")!.score).toBeGreaterThan(
      getHandStrengths(handB).find((s) => s.suit === "spades")!.score,
    );
  });

  it("شاشة المزايدة لا تستدعي AI/حوار مباشرة (المحرك المركزي فقط)", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const biddingSection = src.slice(src.indexOf("function Bidding()"), src.indexOf("function TrumpSelection()"));
    expect(biddingSection).not.toContain("chooseAiBid");
    expect(biddingSection).not.toContain("chooseAiTrump");
    expect(biddingSection).not.toContain("evaluateBidMoment");
    expect(biddingSection).not.toContain("evaluateTrickMoment");
    expect(biddingSection).not.toContain("selectDialogueLine");
    // تنبيه الحكم يعيش فوق مبدّل الأطوار في GameScreen (لا داخل شاشة تنتهي فور الاختيار).
    expect(biddingSection).not.toContain("BidFeedbackToast");
    expect(src).toContain("TrumpFeedbackToast");
  });
});

describe("I: نصوص التبويب غير مقصوصة (حساب safe-area)", () => {
  it("الارتفاع يغطي دائمًا (أيقونة + نص + حشوة + inset)", () => {
    for (const bottom of [0, 8, 21, 34]) {
      const m = getTabBarMetrics(bottom);
      expect(m.paddingBottom).toBeGreaterThanOrEqual(bottom);
      expect(m.height).toBeGreaterThanOrEqual(23 + 15 + 7 + bottom);
      expect(m.itemPaddingBottom).toBe(0);
    }
  });

  it("الخط نفسه مقروء (11) مع سطر صريح يمنع القص", () => {
    const m = getTabBarMetrics(21);
    expect(m.labelFontSize).toBe(11);
    expect(m.labelLineHeight).toBe(15);
    expect(m.height).toBe(60 + 21);
  });

  it("التخطيط يستخدم المعادلة المركزية (لا أرقام مبعثرة)", () => {
    const layout = readFileSync(join(process.cwd(), "app/(tabs)/_layout.tsx"), "utf8");
    expect(layout).toContain("getTabBarMetrics");
    expect(layout).toContain("tabBarItemStyle");
    expect(layout).toContain("lineHeight");
    expect(layout).not.toMatch(/height: 58 \+/);
  });
});
