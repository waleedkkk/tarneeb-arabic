import { describe, expect, it } from "vitest";

import { currentSoloPersonas, selectSoloPersonas } from "../lib/tarneeb/personas";
import type { OpponentPersonaAssignments, Player } from "../lib/tarneeb/types";

const configured: OpponentPersonaAssignments = { 1: "layaan", 2: "walid", 3: "jihad" };

function player(id: 0 | 1 | 2 | 3, personaId?: string): Player {
  return {
    id,
    name: `player-${id}`,
    seat: id,
    team: id % 2 === 0 ? 0 : 1,
    hand: [],
    handCount: 0,
    isHuman: id === 0,
    personaId,
  };
}

describe("اختيار تشكيل شخصيات المباراة", () => {
  it("يختار عشوائيًا في الوضع الافتراضي", () => {
    const randomized: OpponentPersonaAssignments = { 1: "hassan", 2: "rania", 3: "humam" };
    expect(selectSoloPersonas("random", configured, null, () => randomized)).toEqual(randomized);
  });

  it("يستخدم التشكيل المختار في الوضع المخصص", () => {
    expect(selectSoloPersonas("custom", configured, null)).toEqual(configured);
  });

  it("يحافظ على التشكيل الحالي في الجولة التالية", () => {
    const players = [player(0), player(1, "hassan"), player(2, "partner-custom"), player(3, "humam")];
    expect(currentSoloPersonas(players, configured)).toEqual({
      1: "hassan",
      2: "partner-custom",
      3: "humam",
    });
  });

  it("يستخدم الإعداد عند غياب أي لاعب صالح", () => {
    expect(currentSoloPersonas([player(0)], configured)).toEqual(configured);
  });
});
