import { describe, expect, it } from "vitest";
import { computeHumanFingerprint, neutralFingerprint, shadowGenomeFromFingerprint } from "../lib/tarneeb/human-fingerprint";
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

describe("بصمة أسلوب الإنسان (computeHumanFingerprint)", () => {
  it("بلا اسم أو سجل: بصمة محايدة", () => {
    expect(computeHumanFingerprint([], "أنت")).toEqual(neutralFingerprint());
    expect(computeHumanFingerprint([record({})], null)).toEqual(neutralFingerprint());
    expect(computeHumanFingerprint([record({})], "  ")).toEqual(neutralFingerprint());
  });

  it("يتجاهل مزايدات غير الإنسان ويحسب المتوسط والمبالغة والنجاح", () => {
    const fp = computeHumanFingerprint([
      record({ timestamp: 1, bid: 8, tricksTeam0: 8 }),
      record({ timestamp: 2, bidderName: "ليان", bidderTeam: 1, bid: 9, tricksTeam1: 9, madeContract: true }),
      record({ timestamp: 3, bid: 11, tricksTeam0: 7, madeContract: false, scoreChange0: -11, scoreChange1: 6 }),
    ], "أنت");
    expect(fp.roundsSampled).toBe(3);
    // مرجح زمنيًا: (8×0.93² + 11) / (0.93² + 1) ≈ 9.61 — الحديث أثقل
    expect(fp.avgBid).toBeCloseTo(9.61, 1);
    expect(fp.overbidRate).toBeCloseTo(0.5, 1);
    expect(fp.contractRate).toBeCloseTo(0.5, 1);
    expect(fp.breakRate).toBeCloseTo(0.5, 1);
    expect(fp.favoriteTrump).toBe("spades");
  });

  it("الطريف المفضل الأكثر تكرارًا", () => {
    const fp = computeHumanFingerprint([
      record({ timestamp: 1, trump: "hearts" }),
      record({ timestamp: 2, trump: "hearts" }),
      record({ timestamp: 3, trump: "clubs" }),
    ], "أنت");
    expect(fp.favoriteTrump).toBe("hearts");
  });

  it("الحديث يرجح على القديم (النسيان)", () => {
    const old = Array.from({ length: 10 }, (_, i) => record({ timestamp: i + 1, bid: 7, tricksTeam0: 7 }));
    const recent = record({ timestamp: 11, bid: 13, tricksTeam0: 13, scoreChange0: 13 });
    const fp = computeHumanFingerprint([...old, recent], "أنت");
    // متوسط مرجح يقترب من الحديث أكثر من الحسابي البسيط (7.5)
    expect(fp.avgBid).toBeGreaterThan(7.5);
  });

  it("رفع الضغط: طلبات الربع الأخير أعلى", () => {
    const recs = [
      record({ timestamp: 1, bid: 7, tricksTeam0: 7 }),
      record({ timestamp: 2, bid: 7, tricksTeam0: 7 }),
      record({ timestamp: 3, bid: 7, tricksTeam0: 7 }),
      record({ timestamp: 4, bid: 10, tricksTeam0: 10, scoreChange0: 10 }),
    ];
    const fp = computeHumanFingerprint(recs, "أنت");
    expect(fp.pressureLift).toBeCloseTo(3, 0);
  });

  it("يدمج جولات الضيف والاسم الجديد عبر aliasNames دون كسر رفض null", () => {
    const recs = [
      record({ timestamp: 1, bidderName: "أنت", bid: 8, tricksTeam0: 8 }),
      record({ timestamp: 2, bidderName: "أحمد", bid: 10, tricksTeam0: 10 }),
      record({ timestamp: 3, bidderName: "ليان", bidderTeam: 1, bid: 9, tricksTeam1: 9 }),
    ];
    const fp = computeHumanFingerprint(recs, "أحمد", { aliasNames: ["أنت"] });
    expect(fp.roundsSampled).toBe(3);
    expect(fp.avgBid).toBeGreaterThan(8.5);
    expect(fp.avgBid).toBeLessThan(10);
    expect(computeHumanFingerprint(recs, null, { aliasNames: ["أنت"] })).toEqual(neutralFingerprint());
  });
});

describe("ظل الإنسان (shadowGenomeFromFingerprint)", () => {
  it("بلا عينة: null (سلوك محايد)", async () => {
    const { shadowGenomeFromFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    const { neutralFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    expect(shadowGenomeFromFingerprint(neutralFingerprint())).toBeNull();
  });

  it("يستنتج ظلًا أوليًا من قرارات الورق حتى قبل توفر سجل مزايدات", () => {
    const shadow = shadowGenomeFromFingerprint(neutralFingerprint(), {
      totalDecisions: 20,
      duckCount: 12,
      duckRate: 0.6,
      trumpLeadCount: 10,
      trumpLeadRate: 0.5,
      averageRank: 11,
      confidenceLevel: "medium",
    });
    expect(shadow).not.toBeNull();
    expect(shadow!.partnerSupportBias).toBeGreaterThan(0.5);
    expect(shadow!.trumpControlBias).toBeGreaterThan(0.5);
  });

  it("يستخدم مزايدات واختيارات الطرنيب المسجلة من اللعب الشبكي", () => {
    const shadow = shadowGenomeFromFingerprint(neutralFingerprint(), {
      totalDecisions: 40,
      duckCount: 0,
      duckRate: 0,
      trumpLeadCount: 0,
      trumpLeadRate: 0,
      averageRank: 0,
      cardDecisionCount: 0,
      averageBid: 13,
      bidDecisionCount: 20,
      passRate: 0,
      favoriteTrump: "hearts",
      favoriteTrumpShare: 1,
      trumpChoiceCount: 12,
      confidenceLevel: "high",
    });
    expect(shadow).not.toBeNull();
    expect(shadow!.bidBias).toBeGreaterThan(0.5);
    expect(shadow!.trumpLengthBias).toBeGreaterThan(0.5);
  });

  it("المبالغ المغامر: مزايدة موجبة ولا حفاظ على الطرنيب", async () => {
    const { computeHumanFingerprint, shadowGenomeFromFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    const fp = computeHumanFingerprint([
      record({ timestamp: 1, bid: 12, tricksTeam0: 8, madeContract: false, scoreChange0: -12, scoreChange1: 5 }),
      record({ timestamp: 2, bid: 11, tricksTeam0: 9, madeContract: false, scoreChange0: -11, scoreChange1: 4 }),
    ], "أنت");
    const shadow = shadowGenomeFromFingerprint(fp);
    expect(shadow).not.toBeNull();
    expect(shadow!.bidBias).toBeGreaterThan(0.5);
    expect(shadow!.preserveTrump).toBe(false);
  });

  it("الحذر الناجح: مزايدة سالبة وحفاظ وضغط فائز", async () => {
    const { computeHumanFingerprint, shadowGenomeFromFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    const fp = computeHumanFingerprint([
      record({ timestamp: 1, bid: 7, tricksTeam0: 8, trump: "hearts" }),
      record({ timestamp: 2, bid: 8, tricksTeam0: 8, trump: "hearts" }),
    ], "أنت");
    const shadow = shadowGenomeFromFingerprint(fp);
    expect(shadow).not.toBeNull();
    expect(shadow!.bidBias).toBeLessThan(0);
    expect(shadow!.preserveTrump).toBe(true);
    expect(shadow!.preferWinningPressure).toBe(true);
    expect(shadow!.trumpLengthBias).toBeGreaterThan(0.5);
  });

  it("الناتج دائمًا داخل الحدود الآمنة", async () => {
    const { computeHumanFingerprint, shadowGenomeFromFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    const { GENOME_BOUNDS } = await import("../lib/tarneeb/personas");
    const fp = computeHumanFingerprint([
      record({ timestamp: 1, bid: 13, tricksTeam0: 5, madeContract: false, scoreChange0: -13, scoreChange1: 8, trump: "clubs" }),
    ], "أنت");
    const shadow = shadowGenomeFromFingerprint(fp)!;
    expect(shadow.bidBias).toBeLessThanOrEqual(GENOME_BOUNDS.bidBias.max);
    expect(shadow.bidBias).toBeGreaterThanOrEqual(GENOME_BOUNDS.bidBias.min);
    expect(shadow.trumpLengthBias).toBeLessThanOrEqual(GENOME_BOUNDS.trumpLengthBias.max);
  });
});
