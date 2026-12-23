import { describe, expect, it } from "vitest";
import {
  computeInnerFeltSideClearance,
  getContractMeterState,
  TABLE_SIDE_SEAT_MAX_INTRUSION,
} from "../lib/tarneeb/table-ux";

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
