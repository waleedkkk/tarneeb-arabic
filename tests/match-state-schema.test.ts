import { describe, expect, it } from "vitest";

import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { MatchStateSchema } from "../lib/tarneeb/network-protocol";
import type { MatchState } from "../lib/tarneeb/types";

/**
 * BUG-20: سكيمة بنيوية حقيقية لحالة المباراة المنقولة — تُقبل الحالات
 * الحقيقية بكل الأطوار وتُرفض المشوهة قبل وصول معالج الحالة.
 */
describe("التحقق البنيوي من MatchState المنقولة", () => {
  it("حالة حقيقية من المحرك مقبولة", () => {
    const state = createRound(createHomeState(), true);
    expect(MatchStateSchema.safeParse(state).success).toBe(true);
  });

  it("حالة مشاهِد (أيدٍ مخفية) مقبولة", () => {
    const state = createRound(createHomeState(), true);
    const projected: MatchState = {
      ...state,
      players: state.players.map((player, index) => ({
        ...player,
        hand: index === 0 ? player.hand : [],
      })),
    };
    expect(MatchStateSchema.safeParse(projected).success).toBe(true);
  });

  it("الحقول الناقصة مرفوضة", () => {
    expect(MatchStateSchema.safeParse({ phase: "bidding" }).success).toBe(false);
    expect(MatchStateSchema.safeParse(null).success).toBe(false);
    expect(MatchStateSchema.safeParse("bidding").success).toBe(false);
  });

  it("الطور والحالة الخاطئان مرفوضان", () => {
    const state = createRound(createHomeState(), true);
    expect(MatchStateSchema.safeParse({ ...state, phase: "nope" }).success).toBe(false);
    expect(MatchStateSchema.safeParse({ ...state, status: "flying" }).success).toBe(false);
  });

  it("بنية اللاعبين والنقاط الخاطئة مرفوضة", () => {
    const state = createRound(createHomeState(), true);
    expect(MatchStateSchema.safeParse({ ...state, players: state.players.slice(0, 3) }).success).toBe(false);
    expect(MatchStateSchema.safeParse({ ...state, scores: [0, 0] }).success).toBe(false);
    expect(
      MatchStateSchema.safeParse({
        ...state,
        players: state.players.map((player) => ({ ...player, hand: [{ id: 1, suit: "x", rank: 99 }] })),
      }).success,
    ).toBe(false);
  });
});
