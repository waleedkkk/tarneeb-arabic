import { describe, expect, it } from "vitest";
import {
  getActiveTrickStreak,
  getTrumpRevealMode,
} from "../lib/tarneeb/table-ux";

describe("getActiveTrickStreak", () => {
  it("returns null when no tricks have been won yet", () => {
    expect(getActiveTrickStreak([])).toBeNull();
  });

  it("counts two consecutive team 0 tricks as not hot", () => {
    expect(getActiveTrickStreak([{ winnerId: 0 }, { winnerId: 2 }])).toEqual({
      team: 0,
      count: 2,
      isHot: false,
    });
  });

  it("marks three consecutive team 0 tricks at the tail as hot", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 1 },
        { winnerId: 0 },
        { winnerId: 2 },
        { winnerId: 0 },
      ]),
    ).toEqual({
      team: 0,
      count: 3,
      isHot: true,
    });
  });

  it("resets streak count when broken by team 1", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 0 },
        { winnerId: 2 },
        { winnerId: 0 },
        { winnerId: 3 },
      ]),
    ).toEqual({
      team: 1,
      count: 1,
      isHot: false,
    });
  });

  it("marks a team 1 streak of four tricks as hot", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 0 },
        { winnerId: 1 },
        { winnerId: 3 },
        { winnerId: 1 },
        { winnerId: 3 },
      ]),
    ).toEqual({
      team: 1,
      count: 4,
      isHot: true,
    });
  });
});

describe("getTrumpRevealMode", () => {
  it("returns full-burst when the human chooses trump in solo mode", () => {
    expect(getTrumpRevealMode(0, "solo")).toBe("full-burst");
  });

  it("returns crest-flash when an AI seat chose trump in solo mode", () => {
    expect(getTrumpRevealMode(2, "solo")).toBe("crest-flash");
  });

  it("returns full-burst in localRoom mode regardless of bidder seat", () => {
    expect(getTrumpRevealMode(2, "localRoom")).toBe("full-burst");
  });

  it("returns full-burst when bidderSeat is null", () => {
    expect(getTrumpRevealMode(null, "solo")).toBe("full-burst");
  });
});
