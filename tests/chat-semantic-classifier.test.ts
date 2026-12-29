import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHAT_LEXICON_INTENTS, type ChatLexiconConfig, type ChatLexiconIntent } from "../shared/chat-lexicon";
import {
  SEMANTIC_INTENT_PROTOTYPES,
  calibrateSemanticConfidence,
  createSemanticChatClassifier,
  l2Normalize,
} from "../server/chat-semantic-classifier";
import {
  resetChatDirector,
  upgradeFallbackReplyWithSemanticIntent,
} from "../lib/tarneeb/chat";
import { startZeroDelaySemanticRace } from "../lib/tarneeb/chat/semantic-race";
import type { MatchState, Seat } from "../lib/tarneeb/types";

/**
 * دالة تضمين حتمية للاختبارات: تضع كل نية على محور مستقل في فضاء متجهي (16 بُعدًا)،
 * وتتعرف على كلمات مفتاحية رمزية لتوجيه استعلامات الاختبار بدقة تامة دون أي شبكة.
 */
function makeSyntheticEmbedder(extraMap: Record<string, ChatLexiconIntent> = {}) {
  const intentIndex = new Map<ChatLexiconIntent, number>();
  CHAT_LEXICON_INTENTS.forEach((intent, idx) => intentIndex.set(intent, idx));
  const calls: string[][] = [];

  const textToIntent = (raw: string): ChatLexiconIntent | null => {
    const clean = raw.replace(/^(?:passage|query):\s*/i, "").trim();
    for (const [needle, intent] of Object.entries(extraMap)) {
      if (clean.includes(needle)) return intent;
    }
    for (const intent of CHAT_LEXICON_INTENTS) {
      if (SEMANTIC_INTENT_PROTOTYPES[intent].some((p) => clean === p)) {
        return intent;
      }
    }
    return null;
  };

  const embedTexts = async (texts: readonly string[]): Promise<Float32Array[]> => {
    calls.push([...texts]);
    return texts.map((text) => {
      const vec = new Float32Array(16);
      const intent = textToIntent(text);
      if (intent !== null) {
        const idx = intentIndex.get(intent)!;
        vec[idx] = 0.96;
        vec[15] = 0.1;
      } else {
        // نص خارج السياق: متجه متعامد تقريبًا مع كل النوايا
        vec[14] = 1;
      }
      return l2Normalize(vec);
    });
  };

  return { embedTexts, calls };
}

function makeConfig(partial: Partial<ChatLexiconConfig> = {}): ChatLexiconConfig {
  return {
    enabled: true,
    extraPhrases: {},
    extraReplies: [],
    semanticFallbackEnabled: true,
    semanticDailyLimit: 2000,
    ...partial,
  };
}

function makeState(): MatchState {
  const personas = ["walid", "hassan", "layaan", "humam"];
  return {
    matchId: "semantic-test-1",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      name: id === 0 ? "وليد خالد" : ["أنت", "حسن", "ليان", "همام"][id],
      isHuman: id === 0,
      personaId: id === 0 ? undefined : personas[id],
      hand: [{ id: `h-${id}`, suit: "hearts", rank: 14 }],
      handCount: 1,
    })),
    bidding: {
      currentPlayer: 0,
      highestBid: 8,
      highestBidder: 0,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "spades",
    },
    trick: { leaderId: 0, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 2, 1: 1 },
    scores: { 0: 10, 1: 8 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  } as MatchState;
}

beforeEach(() => {
  resetChatDirector();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("local semantic chat classifier (Step 4)", () => {
  it("stays completely inert when semanticFallbackEnabled is false", async () => {
    const { embedTexts, calls } = makeSyntheticEmbedder({ "لعبك ذهب": "praise" });
    const classifier = createSemanticChatClassifier({ embedTexts });

    const res = await classifier.classify("لعبك ذهب صافي", makeConfig({ semanticFallbackEnabled: false }));
    expect(res.intent).toBeNull();
    expect(res.source).toBe("disabled");
    expect(calls).toHaveLength(0);
  });

  it("classifies semantically matching phrases, rejects low-similarity noise, and learns admin extraPhrases immediately", async () => {
    const { embedTexts } = makeSyntheticEmbedder({
      "لعبك ذهب": "praise",
      "فنجان هيل": "hospitality",
    });
    const classifier = createSemanticChatClassifier({ embedTexts });

    const matched = await classifier.classify("والله لعبك ذهب صافي", makeConfig());
    expect(matched.intent).toBe("praise");
    expect(matched.confidence).toBeGreaterThanOrEqual(0.7);
    expect(matched.source).toBe("semantic");

    const noise = await classifier.classify("الطقس اليوم غائم شوي", makeConfig());
    expect(noise.intent).toBeNull();
    expect(noise.source).toBe("low_confidence");

    // Admin adds a new phrase in Step 2 -> prototype index rebuilds and serves the new intent immediately
    const upgraded = await classifier.classify(
      "صبّلنا فنجان هيل ساخن",
      makeConfig({ extraPhrases: { hospitality: ["صبّلنا فنجان هيل"] } }),
    );
    expect(upgraded.intent).toBe("hospitality");
    expect(upgraded.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it("uses LRU cache without incrementing dailyRequests and enforces dailyLimit with UTC midnight reset", async () => {
    let clockMs = Date.UTC(2026, 11, 28, 23, 59, 0);
    const { embedTexts, calls } = makeSyntheticEmbedder({
      "مثال اول": "praise",
      "مثال تاني": "taunt",
      "مثال تالت": "cheer",
    });
    const classifier = createSemanticChatClassifier({
      embedTexts,
      now: () => clockMs,
      cacheTtlMs: 60_000,
    });
    const cfg = makeConfig({ semanticDailyLimit: 2 });

    const r1 = await classifier.classify("مثال اول حلو", cfg);
    expect(r1.source).toBe("semantic");
    expect(r1.intent).toBe("praise");

    // Second call for the same text hits cache and does NOT increment dailyRequests
    const callCountAfterFirst = calls.length;
    const r1Cached = await classifier.classify("مثال اول حلو", cfg);
    expect(r1Cached.source).toBe("cache");
    expect(r1Cached.intent).toBe("praise");
    expect(calls.length).toBe(callCountAfterFirst);

    // Second unique request reaches the daily cap (2/2)
    const r2 = await classifier.classify("مثال تاني قوي", cfg);
    expect(r2.source).toBe("semantic");
    expect(classifier.getStatus().dailyRequests).toBe(2);

    // Third unique request is blocked by daily cap
    const r3 = await classifier.classify("مثال تالت جديد", cfg);
    expect(r3.source).toBe("daily_limit");
    expect(r3.intent).toBeNull();

    // Advance past UTC midnight -> daily counter resets cleanly
    clockMs += 120_000;
    const r3NextDay = await classifier.classify("مثال تالت جديد", cfg);
    expect(r3NextDay.source).toBe("semantic");
    expect(r3NextDay.intent).toBe("cheer");
    expect(classifier.getStatus().dailyRequests).toBe(1);
  });

  it("masks URLs/phones/emails before embedding and handles timeouts/errors gracefully", async () => {
    const seenQueries: string[] = [];
    const slowClassifier = createSemanticChatClassifier({
      timeoutMs: 40,
      embedTexts: async (texts) => {
        seenQueries.push(...texts);
        await new Promise((resolve) => setTimeout(resolve, 120));
        return texts.map(() => new Float32Array(16));
      },
    });
    const timedOut = await slowClassifier.classify(
      "تواصل معي على https://evil.test ورقم 0599123456",
      makeConfig(),
    );
    expect(timedOut.intent).toBeNull();
    expect(timedOut.source).toBe("timeout");
    expect(seenQueries.join(" ")).not.toContain("evil.test");
    expect(seenQueries.join(" ")).not.toContain("0599123456");

    const brokenClassifier = createSemanticChatClassifier({
      embedTexts: async () => {
        throw new Error("ONNX crash");
      },
    });
    const failed = await brokenClassifier.classify("كلام عشوائي للاختبار", makeConfig());
    expect(failed.intent).toBeNull();
    expect(failed.source).toBe("unavailable");
  });

  it("calibrates confidence strictly using similarity threshold and top-2 margin", () => {
    expect(calibrateSemanticConfidence(0.75, 0.2)).toBe(0);
    expect(calibrateSemanticConfidence(0.9, 0.01)).toBe(0);
    expect(calibrateSemanticConfidence(0.88, 0.08)).toBeGreaterThanOrEqual(0.7);
  });

  it("logs recent decisions with top-3 candidates, supports non-destructive admin inspect(), and caps/clears log", async () => {
    const { embedTexts } = makeSyntheticEmbedder({
      "لعبك ذهب": "praise",
      "ورقنا ضايع": "luck",
    });
    const classifier = createSemanticChatClassifier({ embedTexts });

    // Live player classify
    await classifier.classify("والله لعبك ذهب يا شريك", makeConfig());
    // Cache hit preserves topCandidates
    await classifier.classify("والله لعبك ذهب يا شريك", makeConfig());
    expect(classifier.getStatus().dailyRequests).toBe(1);

    // Admin inspect works without incrementing dailyRequests or cacheSize
    const cacheBefore = classifier.getStatus().cacheSize;
    const inspected = await classifier.inspect("ورقنا ضايع اليوم");
    expect(inspected.intent).toBe("luck");
    expect(inspected.source).toBe("semantic");
    expect(inspected.confidence).toBeGreaterThanOrEqual(0.7);
    expect(inspected.bestScore).toBeGreaterThan(0.9);
    expect(inspected.margin).toBeGreaterThan(0.5);
    expect(inspected.topCandidates).toHaveLength(3);
    expect(inspected.topCandidates[0]?.intent).toBe("luck");
    expect(classifier.getStatus().dailyRequests).toBe(1);
    expect(classifier.getStatus().cacheSize).toBe(cacheBefore);

    const log = classifier.getRecentDecisions(10);
    expect(log).toHaveLength(3);
    // Newest first: admin test -> cache hit -> initial semantic classify
    expect(log[0]?.isAdminTest).toBe(true);
    expect(log[0]?.intent).toBe("luck");
    expect(log[0]?.topCandidates).toHaveLength(3);
    expect(log[1]?.isAdminTest).toBe(false);
    expect(log[1]?.source).toBe("cache");
    expect(log[1]?.topCandidates).toHaveLength(3);
    expect(log[2]?.isAdminTest).toBe(false);
    expect(log[2]?.source).toBe("semantic");
    expect(classifier.getStatus().recentDecisionCount).toBe(3);

    classifier.clearRecentDecisions();
    expect(classifier.getRecentDecisions()).toHaveLength(0);
    expect(classifier.getStatus().recentDecisionCount).toBe(0);
  });
});

describe("zero-delay client upgrade race & local reply synthesis", () => {
  it("never delays bubble emission beyond 1200ms and upgrades only when classification arrives in time", async () => {
    vi.useFakeTimers();

    // Case 1: fast classification (150ms) -> upgraded at 1200ms
    const onEmitFast = vi.fn();
    startZeroDelaySemanticRace({
      localDelayMs: 1200,
      requestTimeoutMs: 900,
      classify: () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ intent: "praise", confidence: 0.86 }), 150),
        ),
      onEmit: onEmitFast,
    });
    await vi.advanceTimersByTimeAsync(1199);
    expect(onEmitFast).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onEmitFast).toHaveBeenCalledTimes(1);
    expect(onEmitFast).toHaveBeenCalledWith({ intent: "praise", confidence: 0.86 });

    // Case 2: slow classification (1000ms > 900ms timeout) -> emits null at exactly 1200ms
    const onEmitSlow = vi.fn();
    startZeroDelaySemanticRace({
      localDelayMs: 1200,
      requestTimeoutMs: 900,
      classify: () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ intent: "taunt", confidence: 0.91 }), 1000),
        ),
      onEmit: onEmitSlow,
    });
    await vi.advanceTimersByTimeAsync(1200);
    expect(onEmitSlow).toHaveBeenCalledTimes(1);
    expect(onEmitSlow).toHaveBeenCalledWith(null);
  });

  it("synthesizes a local Palestinian reply for semantic upgrades and never impersonates a human partner", () => {
    const state = makeState();
    const upgraded = upgradeFallbackReplyWithSemanticIntent(
      { state, senderId: 0, humanName: "وليد خالد" },
      "praise",
      () => 0,
    );
    expect(upgraded).not.toBeNull();
    expect(upgraded?.speaker).toBe(2); // partner layaan
    expect(upgraded?.category).toBe("partner");

    const mpState = makeState();
    mpState.players[2] = { ...mpState.players[2], isHuman: true, personaId: undefined, name: "صديقي" };
    const blocked = upgradeFallbackReplyWithSemanticIntent(
      { state: mpState, senderId: 0 },
      "praise",
      () => 0,
    );
    expect(blocked).toBeNull();
  });
});
