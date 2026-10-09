import { describe, expect, it } from "vitest";
import { getContractMilestone, isContractDecisiveTrick } from "../lib/tarneeb/contract-milestone";

describe("لحظة حسم العقد أثناء اللعب (getContractMilestone)", () => {
  it("طلبنا تحقق بجمع الطلب كاملًا → own-secured سار", () => {
    const m = getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 3 } });
    expect(m?.kind).toBe("own-secured");
    expect(m?.isGood).toBe(true);
  });

  it("كسرنا طلب الخصم (طلب 9، جمعنا 5) → opponent-broken سار", () => {
    const m = getContractMilestone({ bidderTeam: 1, bid: 9, tricksWon: { 0: 5, 1: 4 } });
    expect(m?.kind).toBe("opponent-broken");
    expect(m?.isGood).toBe(true);
  });

  it("طلبنا انكسر (طلب 8، الخصم جمع 6) → own-broken سيئ", () => {
    const m = getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 4, 1: 6 } });
    expect(m?.kind).toBe("own-broken");
    expect(m?.isGood).toBe(false);
  });

  it("الخصم ضمن طلبه (طلب 7، جمع 7) → opponent-secured سيئ", () => {
    const m = getContractMilestone({ bidderTeam: 1, bid: 7, tricksWon: { 0: 3, 1: 7 } });
    expect(m?.kind).toBe("opponent-secured");
    expect(m?.isGood).toBe(false);
  });

  it("لم يُحسم بعد → null", () => {
    expect(getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 5, 1: 4 } })).toBeNull();
    expect(getContractMilestone({ bidderTeam: 1, bid: 9, tricksWon: { 0: 3, 1: 3 } })).toBeNull();
  });

  it("الجولة مكتملة (13 لمّة) → null لأن شاشة النتيجة تغطيها", () => {
    expect(getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 5 } })).toBeNull();
  });

  it("بلا طلب بعد → null", () => {
    expect(getContractMilestone({ bidderTeam: null, bid: null, tricksWon: { 0: 0, 1: 0 } })).toBeNull();
  });

  it("يحدد اللمّة التي حققت الطلب لأول مرة", () => {
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 3 }, trick: { leaderId: 0, leadSuit: "spades", plays: [], winnerId: 2 } })).toBe(true);
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 9, 1: 3 }, trick: { leaderId: 0, leadSuit: "spades", plays: [], winnerId: 2 } })).toBe(false);
  });

  it("يحدد اللمّة التي كسرت الطلب لأول مرة", () => {
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 4, 1: 6 }, trick: { leaderId: 1, leadSuit: "hearts", plays: [], winnerId: 1 } })).toBe(true);
  });
});
