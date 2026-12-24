import { beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorageMock from "@react-native-async-storage/async-storage";
import { analyzeHumanDecision, appendPlayStyleDecision, flushPlayStyleMemory, loadPlayStyleMemory, summarizePlayStyle, type HumanCardDecision } from "../lib/tarneeb/play-style-memory";
import { createHomeState, createRound } from "../lib/tarneeb/engine";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: vi.fn((key: string) => Promise.resolve(store.has(key) ? store.get(key)! : null)),
      setItem: vi.fn((key: string, value: string) => { store.set(key, value); return Promise.resolve(); }),
      removeItem: vi.fn((key: string) => { store.delete(key); return Promise.resolve(); }),
      __clear: () => store.clear(),
    },
  };
});

const storageMock = AsyncStorageMock as unknown as { setItem: ReturnType<typeof vi.fn>; __clear: () => void };

beforeEach(() => {
  storageMock.__clear();
  storageMock.setItem.mockClear();
});

describe("ذاكرة أسلوب اللعب الورقي (play-style-memory)", () => {
  it("يكتشف تفويت اللطش مع القدرة على الفوز", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      trick: {
        leaderId: 1,
        leadSuit: "spades",
        plays: [{ playerId: 1, card: { id: "s-10", suit: "spades", rank: 10 } }],
      },
    };

    const hand = [
      { id: "s-A", suit: "spades", rank: 14 } as const,
      { id: "s-4", suit: "spades", rank: 4 } as const,
    ];
    // اللاعب اختار رمي 4 رغم قدرته على الفوز بالـ A
    const played = { id: "s-4", suit: "spades", rank: 4 } as const;

    const decision = analyzeHumanDecision(played, state, hand);
    expect(decision.duckedTrick).toBe(true);
    expect(decision.ledTrump).toBe(false);
  });

  it("لا يسجل تفويت لطش عندما يكون الشريك رابحًا حاليًا", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      bidding: { ...state.bidding, trumpSuit: "hearts" },
      trick: {
        leaderId: 2,
        leadSuit: "spades",
        plays: [
          { playerId: 2, card: { id: "s-13", suit: "spades", rank: 13 } },
          { playerId: 3, card: { id: "s-5", suit: "spades", rank: 5 } },
        ],
      },
    };
    const hand = [
      { id: "s-A", suit: "spades", rank: 14 } as const,
      { id: "s-4", suit: "spades", rank: 4 } as const,
    ];
    const decision = analyzeHumanDecision({ id: "s-4", suit: "spades", rank: 4 }, state, hand, 0);
    expect(decision.duckedTrick).toBe(false);
  });

  it("لا يسجل تفويت لطش عندما يكون الخصم قد قطع اللطشة بالطرنيب", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      bidding: { ...state.bidding, trumpSuit: "hearts" },
      trick: {
        leaderId: 1,
        leadSuit: "spades",
        plays: [
          { playerId: 1, card: { id: "s-10", suit: "spades", rank: 10 } },
          { playerId: 2, card: { id: "s-3", suit: "spades", rank: 3 } },
          { playerId: 3, card: { id: "h-7", suit: "hearts", rank: 7 } },
        ],
      },
    };
    const hand = [
      { id: "s-A", suit: "spades", rank: 14 } as const,
      { id: "s-4", suit: "spades", rank: 4 } as const,
    ];
    const decision = analyzeHumanDecision({ id: "s-4", suit: "spades", rank: 4 }, state, hand, 0);
    expect(decision.duckedTrick).toBe(false);
  });

  it("يجمّع القرارات في الذاكرة ويكتبها دفعة واحدة عند التفريغ", async () => {
    const decision = (rank: number): HumanCardDecision => ({
      duckedTrick: false, ledTrump: false, rank, suit: "hearts", timestamp: 1,
    });

    appendPlayStyleDecision(decision(10));
    appendPlayStyleDecision(decision(11));
    appendPlayStyleDecision(decision(12));
    expect(storageMock.setItem).not.toHaveBeenCalled();

    await flushPlayStyleMemory();
    expect(storageMock.setItem).toHaveBeenCalledTimes(1);
    expect((await loadPlayStyleMemory()).filter((d): d is HumanCardDecision => "rank" in d).map((d) => d.rank)).toEqual([10, 11, 12]);

    await flushPlayStyleMemory();
    expect(storageMock.setItem).toHaveBeenCalledTimes(1);
  });

  it("يلخص أسلوب اللعب ويحدد مستوى الثقة بناءً على عدد العينات", () => {
    const decisions: HumanCardDecision[] = Array.from({ length: 20 }, (_, i) => ({
      duckedTrick: i % 4 === 0,
      ledTrump: i % 5 === 0,
      rank: 10,
      suit: "hearts",
      timestamp: 1,
    }));

    const summary = summarizePlayStyle(decisions);
    expect(summary.totalDecisions).toBe(20);
    expect(summary.confidenceLevel).toBe("medium");
    expect(summary.duckCount).toBe(5);
    expect(summary.duckRate).toBe(0.25);
  });

  it("يلخص المزايدات والطرنيب البشرية حتى في اللعب الشبكي فقط", () => {
    const summary = summarizePlayStyle([
      { kind: "bid", bid: 10, timestamp: 1 },
      { kind: "bid", bid: null, timestamp: 2 },
      { kind: "trump", suit: "hearts", timestamp: 3 },
      { kind: "trump", suit: "hearts", timestamp: 4 },
    ]);
    expect(summary.bidDecisionCount).toBe(2);
    expect(summary.averageBid).toBe(10);
    expect(summary.passRate).toBe(0.5);
    expect(summary.favoriteTrump).toBe("hearts");
    expect(summary.favoriteTrumpShare).toBe(1);
  });
});
