import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import {
  BID_FEEDBACK_DURATION_MS,
  buildBidsSignature,
  deriveBidFeedbackEvents,
  isBidFeedbackVisible,
} from "../lib/tarneeb/bid-feedback";
import { getHandStrengths } from "../lib/tarneeb/engine";
import { TRUMP_REVEAL_DELAY_MS } from "../lib/tarneeb/trump-reveal";
import { getTabBarMetrics, isGamePhase } from "../lib/tarneeb/tab-bar";
import type { GamePhase } from "../lib/tarneeb/types";

const players = [
  { id: 0, name: "أنت", isHuman: true },
  { id: 1, name: "جهاد", isHuman: false },
  { id: 2, name: "وليد", isHuman: false },
  { id: 3, name: "ليان", isHuman: false },
];

const args = (bids: { playerId: number; bid: number | null }[]) => ({
  matchId: "m1",
  round: 1,
  bids,
  players,
  trumpSuit: null as null,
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

describe("D: مزايدة الخصم تولّد حدث تنبيه واحدًا بالضبط", () => {
  it("مزايدة جديدة من بوت = حدث واحد بالمفتاح الصحيح", () => {
    const prev = buildBidsSignature("m1", 1, [{ playerId: 0, bid: 8 }]);
    const { signature, events } = deriveBidFeedbackEvents(
      prev,
      args([{ playerId: 0, bid: 8 }, { playerId: 1, bid: 9 }]),
    );
    expect(events).toHaveLength(1);
    expect(events[0].playerId).toBe(1);
    expect(signature).toContain("m1|1|");
  });

  it("تمرير الخصم حدث أيضًا (معلومة انتقال الدور)", () => {
    const prev = buildBidsSignature("m1", 1, []);
    const { events } = deriveBidFeedbackEvents(prev, args([{ playerId: 2, bid: null }]));
    expect(events).toHaveLength(1);
    expect(events[0].bid).toBeNull();
  });
});

describe("E: لا تكرار — نفس التوقيع أو المزامنة لا يولّد حدثًا", () => {
  it("إعادة العرض بنفس المحتوى = صفر أحداث", () => {
    const bids = [{ playerId: 0, bid: 8 }, { playerId: 1, bid: 9 }];
    const sig = buildBidsSignature("m1", 1, bids);
    expect(deriveBidFeedbackEvents(sig, args(bids)).events).toHaveLength(0);
  });

  it("أول مشاهدة (تركيب/انضمام متأخر) صامتة", () => {
    const { signature, events } = deriveBidFeedbackEvents(
      "",
      args([{ playerId: 1, bid: 9 }, { playerId: 3, bid: 10 }]),
    );
    expect(events).toHaveLength(0);
    expect(signature.length).toBeGreaterThan(0);
  });

  it("مزامنة لا تمتد السابق (إعادة اتصال بمحتوى مختلف) = صمت وإعادة اعتماد", () => {
    const prev = buildBidsSignature("m1", 1, [{ playerId: 0, bid: 8 }]);
    // حالة بديلة لا تمتد السابق (مثلاً بعد إعادة اتصال بترتيب مختلف).
    const { signature, events } = deriveBidFeedbackEvents(prev, args([{ playerId: 1, bid: 9 }]));
    expect(events).toHaveLength(0);
    // واللاحق عليها يعمل طبيعيًا.
    const next = deriveBidFeedbackEvents(
      signature,
      args([{ playerId: 1, bid: 9 }, { playerId: 2, bid: 10 }]),
    );
    expect(next.events).toHaveLength(1);
    expect(next.events[0].playerId).toBe(2);
  });

  it("جولة أو مباراة جديدة لا تورّث أحداث القديمة", () => {
    const prev = buildBidsSignature("m1", 1, [{ playerId: 1, bid: 9 }]);
    const nextRound = { matchId: "m1", round: 2, bids: [{ playerId: 1, bid: 9 }], players, trumpSuit: null as null };
    expect(deriveBidFeedbackEvents(prev, nextRound).events).toHaveLength(0);
    const nextMatch = { matchId: "m2", round: 1, bids: [{ playerId: 1, bid: 9 }], players, trumpSuit: null as null };
    expect(deriveBidFeedbackEvents(prev, nextMatch).events).toHaveLength(0);
  });
});

describe("F: محتوى الحدث (لاعب + قيمة + حكم)", () => {
  it("يحمل الاسم والقيمة، ويتجاهل فعل البشري نفسه", () => {
    const prev = buildBidsSignature("m1", 1, []);
    const { events } = deriveBidFeedbackEvents(
      prev,
      args([{ playerId: 0, bid: 8 }, { playerId: 1, bid: 9 }]),
    );
    // فعل البشري (0) مُتجاهل، وحدث البوت (1) فقط.
    expect(events).toHaveLength(1);
    expect(events[0].playerName).toBe("جهاد");
    expect(events[0].bid).toBe(9);
    expect(events[0].trumpSuit).toBeNull();
  });

  it("ينقل trumpSuit عند توفره", () => {
    const prev = buildBidsSignature("m1", 1, []);
    const { events } = deriveBidFeedbackEvents(prev, {
      matchId: "m1",
      round: 1,
      bids: [{ playerId: 1, bid: 12 }],
      players,
      trumpSuit: "hearts",
    });
    expect(events[0].trumpSuit).toBe("hearts");
  });
});

describe("J: إظهار اختيار الخصم للحكم قبل انتقال الطور", () => {
  it("المهلة ثابت واحد = 1000ms", () => {
    expect(TRUMP_REVEAL_DELAY_MS).toBe(1000);
  });

  it("السياق يحسب الاختيار أولًا ثم يرسله بعد المهلة (لا إرسال فوري)", () => {
    const src = readFileSync(join(process.cwd(), "lib/tarneeb/game-context.tsx"), "utf8");
    const trumpBlock = src.slice(src.indexOf("if (isAiTrumpTurn) {"), src.indexOf("const timeout = setTimeout"));
    // الحساب والإعلان قبل المؤقت، والإرسال داخله.
    expect(trumpBlock).toContain("chooseAiTrump");
    expect(trumpBlock).toContain("setPendingTrump({ suit, playerId })");
    expect(trumpBlock).toContain("TRUMP_REVEAL_DELAY_MS");
    expect(trumpBlock).toContain('dispatch({ type: "TRUMP", playerId, suit })');
    expect(trumpBlock.indexOf("setPendingTrump({ suit, playerId })")).toBeLessThan(
      trumpBlock.indexOf('dispatch({ type: "TRUMP"'),
    );
    // تنظيف يمنع التعليق: إلغاء المؤقت وتصفير المعلن.
    expect(trumpBlock).toContain("clearTimeout(revealTimer)");
  });

  it("شاشة الحكم تظلل النوع المختار وتعلن الاسم", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const trumpSection = src.slice(src.indexOf("function TrumpSelection()"), src.indexOf("function RoundResult()"));
    expect(trumpSection).toContain("game.pendingTrump");
    expect(trumpSection).toContain("revealedSuit === suit && styles.suitButtonSelected");
    expect(trumpSection).toContain("اختار");
    expect(trumpSection).toContain("suitButtonSelected");
    expect(trumpSection).toContain("trumpRevealText");
  });

  it("GameContextValue يعرّض pendingTrump للمكونات", () => {
    const src = readFileSync(join(process.cwd(), "lib/tarneeb/game-context.tsx"), "utf8");
    expect(src).toContain("pendingTrump: PendingTrumpChoice | null");
    expect(src).toContain("pendingTrump,");
  });
});

describe("G: انتهاء التنبيه بعد المدة المضبوطة", () => {
  it("المدة ثابت واحد = 1200ms والانتهاء حدّي", () => {
    expect(BID_FEEDBACK_DURATION_MS).toBe(1200);
    expect(isBidFeedbackVisible(1000, 1000 + 1199)).toBe(true);
    expect(isBidFeedbackVisible(1000, 1000 + 1200)).toBe(false);
    expect(isBidFeedbackVisible(1000, 1000 + 5000)).toBe(false);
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
