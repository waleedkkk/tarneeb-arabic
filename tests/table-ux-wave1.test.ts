import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  computeInnerFeltSideClearance,
  getContractMeterState,
  TABLE_SIDE_SEAT_MAX_INTRUSION,
} from "../lib/tarneeb/table-ux";

const cardSource = () => readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
const cardFanSource = () => readFileSync(join(process.cwd(), "components/tarneeb/card-fan.tsx"), "utf8");

describe("Wave 1: مؤشر تقدّم الطلب وهندسة البساط", () => {
  it("يعيد null عند غياب المتعهد أو الطلب", () => {
    expect(getContractMeterState({ bidderTeam: null, bid: 8, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
    expect(getContractMeterState({ bidderTeam: 0, bid: null, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
  });

  it("يحسب الحالات الأربع (active / one-away / secured / broken) ويثبت الحد الأعلى عند 100%", () => {
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 3, 1: 2 } })).toMatchObject({
      label: "طلبكم",
      current: 3,
      target: 8,
      progressPct: 38,
      status: "active",
      badge: null,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 7, 1: 2 } })).toMatchObject({
      status: "one-away",
      progressPct: 88,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 10, 1: 1 } })).toMatchObject({
      status: "secured",
      progressPct: 100,
      badge: "✓",
    });
    // طلب 13 ينكسر بمجرد لطشة واحدة للخصم
    expect(getContractMeterState({ bidderTeam: 1, bid: 13, tricksWon: { 0: 1, 1: 4 } })).toMatchObject({
      label: "طلب الخصم",
      status: "broken",
      badge: "✕",
    });
  });

  it("يضمن خلوصًا آمنًا لأوراق الجانبين على عرض 360px بلا تصادم مع مقاعد الخصوم", () => {
    const metrics = computeInnerFeltSideClearance(360, 12);
    expect(metrics.innerFeltWidth).toBe(303);
    expect(metrics.leftCardEdge).toBeGreaterThanOrEqual(77);
    expect(metrics.clearancePx).toBeGreaterThanOrEqual(15);
    expect(metrics.leftCardEdge - TABLE_SIDE_SEAT_MAX_INTRUSION).toBeGreaterThanOrEqual(15);
  });
});

describe("Wave 1: شارة الطرنيب على الشريط الأيسر للبطاقة ومزامنة التحديد في المروحة", () => {
  it("PlayingCard يقبل isTrump ويعرض trumpEdgeBar وtrumpBadge (★) في أسفل اليسار قبل disabledOverlay دون مساس بـ cornerIndex", () => {
    const src = cardSource();
    expect(src).toMatch(/isTrump\?:\s*boolean/);
    expect(src).toContain("isTrump = false");

    // يعرض الشريط الذهبي وشارة النجمة عند isTrump قبل disabledOverlay كي يخفتان معًا عند التعطيل
    const edgeBarRenderIdx = src.indexOf("style={styles.trumpEdgeBar}");
    const badgeRenderIdx = src.indexOf("style={styles.trumpBadge}");
    const disabledOverlayRenderIdx = src.indexOf("style={styles.disabledOverlay}");
    expect(edgeBarRenderIdx).toBeGreaterThan(-1);
    expect(badgeRenderIdx).toBeGreaterThan(-1);
    expect(disabledOverlayRenderIdx).toBeGreaterThan(-1);
    expect(edgeBarRenderIdx).toBeLessThan(disabledOverlayRenderIdx);
    expect(badgeRenderIdx).toBeLessThan(disabledOverlayRenderIdx);
    expect(src).toMatch(/<Text style=\{styles\.trumpBadgeText\}>★<\/Text>/);

    // موضع الشريط الأيسر وشارة أسفل اليسار (left: 4, bottom: 5) دون لمس الزاوية العلوية أو اليمنى
    const trumpEdgeBarStyle = src.match(/trumpEdgeBar:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(trumpEdgeBarStyle).toContain('position: "absolute"');
    expect(trumpEdgeBarStyle).toContain("left: 0");
    expect(trumpEdgeBarStyle).toContain("top: 6");
    expect(trumpEdgeBarStyle).toContain("bottom: 6");
    expect(trumpEdgeBarStyle).toContain("width: 2.5");
    expect(trumpEdgeBarStyle).toContain("backgroundColor: APP_COLORS.gold");

    const trumpBadgeStyle = src.match(/trumpBadge:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(trumpBadgeStyle).toContain('position: "absolute"');
    expect(trumpBadgeStyle).toContain("left: 4");
    expect(trumpBadgeStyle).toContain("bottom: 5");
    expect(trumpBadgeStyle).toContain("width: 13");
    expect(trumpBadgeStyle).toContain("height: 13");
    expect(trumpBadgeStyle).toContain("borderRadius: 6.5");
    expect(trumpBadgeStyle).toContain("backgroundColor: APP_COLORS.gold");
    expect(trumpBadgeStyle).not.toContain("top:");
    expect(trumpBadgeStyle).not.toContain("right:");

    // الحفاظ على عقد cornerIndex دون تعديل
    expect(src).toContain(
      'cornerIndex: { position: "absolute", top: 1, left: 3, alignItems: "flex-start", minWidth: 14 }',
    );
  });

  it("CurvedCardHand يقبل trumpSuit وonSelectedCardChange ويمرر isTrump لكلا المسارين ويصفّر التحديد عند الإعادة والرمي", () => {
    const src = cardFanSource();
    expect(src).toMatch(/trumpSuit\?:\s*Suit\s*\|\s*null/);
    expect(src).toMatch(/onSelectedCardChange\?:\s*\(card:\s*Card\s*\|\s*null\)\s*=>\s*void/);
    expect(src).toContain("trumpSuit = null");

    // تمرير isTrump لكلا مساري العرض (غير التفاعلي + التفاعلي عبر FanCardSlot)
    expect(src).toContain("isTrump={Boolean(trumpSuit && card.suit === trumpSuit)}");
    const matches = [...src.matchAll(/isTrump=\{Boolean\(trumpSuit && card\.suit === trumpSuit\)\}/g)];
    expect(matches).toHaveLength(2);
    const playingCardCalls = [...src.matchAll(/<PlayingCard[^]*?\/>/g)].map((m) => m[0]);
    expect(playingCardCalls).toHaveLength(2);
    for (const call of playingCardCalls) {
      expect(call).toMatch(/isTrump=/);
    }

    // مزامنة التحديد وإرسال null عند تغير الطول أو انتهاء الدور أو تأكيد الرمي
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setSelectedCardId\(null\);\s*\}, \[cards\.length, dragEnabled\]\);/);
    expect(src).toMatch(
      /useEffect\(\(\) => \{\s*onSelectedCardChange\?\.\(cards\.find\(\(c\) => c\.id === selectedCardId\) \?\? null\);\s*\}, \[cards, onSelectedCardChange, selectedCardId\]\);/,
    );
    expect(src).toMatch(/handleConfirmedPlay[\s\S]*?setSelectedCardId\(null\);[\s\S]*?onSelectedCardChange\?\.\(null\);/);
  });
});

