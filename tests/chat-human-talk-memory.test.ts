import { describe, expect, it } from "vitest";

import {
  HUMAN_TALK_DECAY_GAME_TICKS,
  HUMAN_TALK_MAX_INTENTS,
  HUMAN_TALK_MISTAKE_WINDOW_TICKS,
  createFreshHumanTalkMemory,
  deriveReplyContext,
  deriveStreak,
  recordGameTick,
  recordHumanIntent,
} from "../lib/tarneeb/chat/human-talk-memory";

describe("human-talk short-term match memory (pure reducer)", () => {
  it("starts empty with zero streaks and no mistake/apology clocks", () => {
    const mem = createFreshHumanTalkMemory();
    expect(mem.lastIntents).toEqual([]);
    expect(mem.tauntStreak).toBe(0);
    expect(mem.praiseStreak).toBe(0);
    expect(mem.lastApologyClock).toBeNull();
    expect(mem.lastMistakeClock).toBeNull();
    expect(deriveStreak(mem, "taunt")).toBe("first");
    expect(deriveStreak(mem, "praise")).toBe("first");
    expect(deriveReplyContext(mem, "apology", 0)).toBeUndefined();
  });

  it("caps lastIntents at 6 most recent entries (FIFO)", () => {
    let mem = createFreshHumanTalkMemory();
    for (let i = 1; i <= 10; i += 1) {
      mem = recordHumanIntent(mem, {
        intent: i % 2 === 0 ? "praise" : "taunt",
        clock: i,
        target: i % 2 === 0 ? "partner" : "opponents",
      });
    }
    expect(mem.lastIntents).toHaveLength(HUMAN_TALK_MAX_INTENTS);
    expect(HUMAN_TALK_MAX_INTENTS).toBe(6);
    expect(mem.lastIntents[0]?.clock).toBe(5);
    expect(mem.lastIntents[5]?.clock).toBe(10);
  });

  it("escalates tauntStreak: 1st = first, 2nd = repeat, 3rd+ = escalated", () => {
    let mem = createFreshHumanTalkMemory();
    mem = recordHumanIntent(mem, { intent: "taunt", clock: 1, target: "opponents" });
    expect(mem.tauntStreak).toBe(1);
    expect(deriveStreak(mem, "taunt")).toBe("first");

    mem = recordHumanIntent(mem, { intent: "taunt", clock: 2, target: "opponents" });
    expect(mem.tauntStreak).toBe(2);
    expect(deriveStreak(mem, "taunt")).toBe("repeat");

    mem = recordHumanIntent(mem, { intent: "taunt", clock: 3, target: "opponents" });
    expect(mem.tauntStreak).toBe(3);
    expect(deriveStreak(mem, "taunt")).toBe("escalated");

    mem = recordHumanIntent(mem, { intent: "taunt", clock: 4, target: "opponents" });
    expect(mem.tauntStreak).toBe(4);
    expect(deriveStreak(mem, "taunt")).toBe("escalated");
  });

  it("resets tauntStreak after 4 game ticks without a taunt, and refreshes on a new taunt", () => {
    let mem = createFreshHumanTalkMemory();
    mem = recordHumanIntent(mem, { intent: "taunt", clock: 1, target: "opponents" });
    mem = recordHumanIntent(mem, { intent: "taunt", clock: 2, target: "opponents" });
    expect(mem.tauntStreak).toBe(2);

    // 3 game ticks: still active
    for (let t = 3; t <= 5; t += 1) {
      mem = recordGameTick(mem, { clock: t });
    }
    expect(mem.tauntStreak).toBe(2);
    expect(HUMAN_TALK_DECAY_GAME_TICKS).toBe(4);

    // 4th game tick without taunt: resets
    mem = recordGameTick(mem, { clock: 6 });
    expect(mem.tauntStreak).toBe(0);

    // Next taunt starts back at "first"
    mem = recordHumanIntent(mem, { intent: "taunt", clock: 7, target: "opponents" });
    expect(deriveStreak(mem, "taunt")).toBe("first");
  });

  it("escalates praiseStreak (1st = first, 2nd = repeat, 3rd+ = escalated) and decays after 4 game ticks", () => {
    let mem = createFreshHumanTalkMemory();
    mem = recordHumanIntent(mem, { intent: "praise", clock: 1, target: "partner" });
    expect(deriveStreak(mem, "praise")).toBe("first");
    mem = recordHumanIntent(mem, { intent: "praise", clock: 2, target: "partner" });
    expect(deriveStreak(mem, "praise")).toBe("repeat");
    mem = recordHumanIntent(mem, { intent: "praise", clock: 3, target: "partner" });
    expect(deriveStreak(mem, "praise")).toBe("escalated");

    for (let t = 4; t <= 7; t += 1) {
      mem = recordGameTick(mem, { clock: t });
    }
    expect(mem.praiseStreak).toBe(0);
  });

  it("recognizes apology within 2 game events of the sender team's mistake and expires after", () => {
    let mem = createFreshHumanTalkMemory();
    // Team 0 loses a trick at gameTick 1
    mem = recordGameTick(mem, { clock: 5, mistakeForTeam: 0 });
    expect(mem.lastMistakeClock).toBe(5);
    expect(HUMAN_TALK_MISTAKE_WINDOW_TICKS).toBe(2);

    // Immediately after (0 ticks elapsed): after_mistake for team 0, not for team 1
    expect(deriveReplyContext(mem, "apology", 0)).toBe("after_mistake");
    expect(deriveReplyContext(mem, "apology", 1)).toBeUndefined();
    expect(deriveReplyContext(mem, "praise", 0)).toBeUndefined();

    // 2 more game ticks (without mistake): still within window (delta === 2)
    mem = recordGameTick(mem, { clock: 6 });
    mem = recordGameTick(mem, { clock: 7 });
    expect(deriveReplyContext(mem, "apology", 0)).toBe("after_mistake");

    // 3rd game tick after mistake: expired (delta === 3 > 2)
    mem = recordGameTick(mem, { clock: 8 });
    expect(deriveReplyContext(mem, "apology", 0)).toBeUndefined();
  });

  it("records lastApologyClock and does not mutate previous memory objects", () => {
    const initial = createFreshHumanTalkMemory();
    const next = recordHumanIntent(initial, { intent: "apology", clock: 11, target: "partner" });
    expect(initial.lastIntents).toHaveLength(0);
    expect(initial.lastApologyClock).toBeNull();
    expect(next.lastApologyClock).toBe(11);
    expect(next.lastIntents).toHaveLength(1);
  });
});
