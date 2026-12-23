import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { getHandStrengths } from "../lib/tarneeb/engine";
import { TRUMP_REVEAL_DELAY_MS } from "../lib/tarneeb/trump-reveal";
import { getTabBarMetrics, isGamePhase } from "../lib/tarneeb/tab-bar";
import type { GamePhase } from "../lib/tarneeb/types";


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
    const stageSrc = readFileSync(join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    const trumpSection = src.slice(src.indexOf("function TrumpSelection()"), src.indexOf("function RoundResult("));
    expect(trumpSection).toContain("game.pendingTrump");
    expect(trumpSection).toContain("<BiddingTableStage");
    expect(stageSrc).toContain("revealedSuit === suit && styles.suitButtonSelected");
    expect(stageSrc).toContain("اختار");
    expect(stageSrc).toContain("suitButtonSelected");
    expect(stageSrc).toContain("trumpRevealText");
  });

  it("GameContextValue يعرّض pendingTrump للمكونات", () => {
    const src = readFileSync(join(process.cwd(), "lib/tarneeb/game-context.tsx"), "utf8");
    expect(src).toContain("pendingTrump: PendingTrumpChoice | null");
    expect(src).toContain("pendingTrump,");
  });

  it("النوع المختار يتجاوز التعتيم (واضح تمامًا) وغيره يبقى معتمًا", () => {
    const stageSrc = readFileSync(join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    expect(stageSrc).toContain("revealedSuit !== suit && styles.buttonDisabled");
    expect(stageSrc).not.toContain("!humanIsBidder && styles.buttonDisabled, revealedSuit");
  });

  it("العنوان يميز الشريك عن الخصم", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const trumpSection = src.slice(src.indexOf("function TrumpSelection()"), src.indexOf("function RoundResult("));
    expect(trumpSection).toContain("يختار شريكك الطرنيب");
    expect(trumpSection).toContain("يختار الخصم الطرنيب");
    expect(trumpSection).toContain("bidderIsPartner");
  });

  it("رقم الطلب كبير وواضح بنمط مستقل", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const stageSrc = readFileSync(join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    expect(src).toContain("trumpBidKicker");
    expect(src).toContain("fontSize: 22");
    expect(stageSrc).toContain("trumpBidKicker");
    expect(stageSrc).toContain("fontSize: 22");
  });

  it("أوراق اليد مخفية عندما لا يكون صاحب الطلب بشريًا", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const stageSrc = readFileSync(join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    const trumpSection = src.slice(src.indexOf("function TrumpSelection()"), src.indexOf("function RoundResult("));
    expect(trumpSection).toContain("showHand={humanIsBidder}");
    expect(stageSrc).toContain('const shouldShowHand = showHand ?? (phase === "bidding" || humanIsBidder);');
    expect(stageSrc).toContain("{shouldShowHand && (");
    expect(stageSrc).toContain("styles.biddingHand");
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
