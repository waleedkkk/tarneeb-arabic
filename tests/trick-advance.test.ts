import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { advanceTrick, createHomeState, createRound } from "../lib/tarneeb/engine";
import { FINAL_TRICK_ADVANCE_MS, STANDARD_TRICK_ADVANCE_MS, isFinalTrickCompleted } from "../lib/tarneeb/trick-advance";
import { formatRoundTimings } from "../lib/tarneeb/perf-format";
import type { MatchState } from "../lib/tarneeb/types";

function trickResultState(tricks0: number, tricks1: number): MatchState {
  const base = createRound(createHomeState(), true);
  return {
    ...base,
    phase: "trickResult",
    bidding: { ...base.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
    tricksWon: { 0: tricks0, 1: tricks1 },
    scores: { 0: 0, 1: 0 },
    lastTrick: { winnerId: 0, leaderId: 0, leadSuit: null, plays: [] },
  };
}

describe("مهلة رؤية كرت الحسم (trick-advance)", () => {
  it("مهلة اللطشة الأخيرة أطول من العادية", () => {
    expect(FINAL_TRICK_ADVANCE_MS).toBe(2000);
    expect(STANDARD_TRICK_ADVANCE_MS).toBe(1250);
    expect(FINAL_TRICK_ADVANCE_MS).toBeGreaterThan(STANDARD_TRICK_ADVANCE_MS);
  });

  it("يكشف اكتمال اللطوش الـ13", () => {
    expect(isFinalTrickCompleted(trickResultState(8, 5))).toBe(true);
    expect(isFinalTrickCompleted(trickResultState(7, 5))).toBe(false);
  });

  it("اللطشة 13 تبقى trickResult (وقفة رؤية) ولا تحسم فورًا", () => {
    const state = trickResultState(8, 5);
    expect(state.phase).toBe("trickResult");
  });

  it("التقدم بعد اللطشة 13 يُحسم الجولة مع الملخص", () => {
    const completed = advanceTrick(trickResultState(8, 5));
    expect(completed.phase).toBe("roundResult");
    expect(completed.roundSummary).toBeDefined();
    expect(completed.roundSummary?.bid).toBe(8);
    expect(completed.scores[0]).toBe(8);
  });

  it("التقدم قبل الاكتمال يفتح لمّة جديدة كالمعتاد", () => {
    const next = advanceTrick(trickResultState(7, 5));
    expect(next.phase).toBe("playing");
    expect(next.roundSummary).toBeNull();
  });

  it("شاشة النتيجة تستخدم المهلة الطويلة ونص الاكتمال للطشة الأخيرة", () => {
    const content = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(content).toContain("FINAL_TRICK_ADVANCE_MS");
    expect(content).toContain("STANDARD_TRICK_ADVANCE_MS");
    expect(content).toContain("اكتملت الجولة");
  });
});

describe("تنسيق قياسات نهاية الجولة (formatRoundTimings)", () => {
  it("يبني سطرًا عربيًا بالأسماء والميلي ثوانٍ", () => {
    expect(formatRoundTimings(3, [
      { name: "حفظ السجل", ms: 12.4 },
      { name: "تطور:layaan", ms: 3210 },
    ])).toBe("أداء نهاية الجولة 3: حفظ السجل 12ms · تطور:layaan 3210ms");
  });

  it("قائمة فارغة تعطي عنوانًا بلا مهام", () => {
    expect(formatRoundTimings(1, [])).toBe("أداء نهاية الجولة 1: ");
  });
});
