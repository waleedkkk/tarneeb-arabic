import { beforeEach, describe, expect, it } from "vitest";
import {
  CAMPAIGN_STAGE_DIALOGUE,
  buildTrickContext,
  campaignBossSpeakerBonus,
  candidateSpeakers,
  commitSpokenLine,
  evaluateTrickMoment,
  getCampaignOpeningReaction,
  isCallbackActive,
  memory,
  primaryCategoryFor,
  registerSpokenTurn,
  relationshipImportanceBonus,
  resetChatDirector,
  scheduleBanterReply,
  syncLifecycle,
} from "../lib/tarneeb/chat";
import { CAMPAIGN_STAGE_IDS } from "../lib/tarneeb/campaign/stages";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, ResolvedTrick } from "../lib/tarneeb/types";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"] as const;

function makeState(overrides: Partial<MatchState> = {}, personas = { 1: "hassan", 2: "walid", 3: "jihad" }): MatchState {
  const base = createRound(createHomeState({ matchId: overrides.matchId ?? "b2-match" }), true, personas);
  return {
    ...base,
    phase: "trickResult",
    bidding: {
      ...base.bidding,
      highestBid: 8,
      highestBidder: 0,
      trumpSuit: "spades",
    },
    tricksWon: { 0: 3, 1: 3 },
    ...overrides,
  };
}

describe("الدفعة 2 — ذاكرة العلاقات، زعماء الحملة، مشغّل الخطأ، وتوسعة المكتبة", () => {
  beforeEach(() => {
    resetChatDirector();
  });

  it("تحتفظ ذاكرة العلاقات بكسر العقد وإنقاذات الشريك عبر الجولات وتُصفّر مع مباراة جديدة", () => {
    const r1 = makeState({
      matchId: "rel-match-1",
      round: 1,
      bidding: {
        currentPlayer: 0,
        highestBid: 8,
        highestBidder: 0,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "spades",
      },
      // فريق 1 كسر عقد فريق 0 للتو (neededToBreak = 14 - 8 = 6)
      tricksWon: { 0: 3, 1: 6 },
    });
    const breakTrick: ResolvedTrick = {
      leaderId: 0,
      leadSuit: "hearts",
      winnerId: 1,
      plays: [
        { playerId: 0, card: { id: "hearts-10", suit: "hearts", rank: 10 } },
        { playerId: 1, card: { id: "spades-9", suit: "spades", rank: 9 } },
        { playerId: 2, card: { id: "hearts-7", suit: "hearts", rank: 7 } },
        { playerId: 3, card: { id: "hearts-5", suit: "hearts", rank: 5 } },
      ],
    };

    evaluateTrickMoment({ state: r1, lastTrick: breakTrick }, () => 0.1);
    expect(memory.relationship.brokenByTeam[1]).toBe(1);
    expect(memory.relationship.lastRoundBreakerTeam).toBe(1);
    expect(memory.relationship.rivalryHeat).toBeGreaterThanOrEqual(1);

    // الانتقال للجولة 2 في نفس المباراة يحفظ الذاكرة ويفعّل مكافأة الثأر وcallback التنافس
    const r2 = makeState({
      matchId: "rel-match-1",
      round: 2,
      bidding: {
        currentPlayer: 0,
        highestBid: 9,
        highestBidder: 1,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "clubs",
      },
      tricksWon: { 0: 2, 1: 2 },
    });
    const revengeTrick: ResolvedTrick = {
      leaderId: 1,
      leadSuit: "hearts",
      winnerId: 2,
      plays: [
        { playerId: 1, card: { id: "hearts-14", suit: "hearts", rank: 14 } },
        { playerId: 2, card: { id: "clubs-8", suit: "clubs", rank: 8 } },
        { playerId: 3, card: { id: "hearts-6", suit: "hearts", rank: 6 } },
        { playerId: 0, card: { id: "hearts-4", suit: "hearts", rank: 4 } },
      ],
    };

    const revengeCtx = buildTrickContext(r2, revengeTrick);
    expect(relationshipImportanceBonus(memory.relationship, revengeCtx)).toBeGreaterThanOrEqual(6);
    expect(isCallbackActive(r2, 45)).toBe(true);

    evaluateTrickMoment({ state: r2, lastTrick: revengeTrick }, () => 0.1);
    expect(memory.relationship.partnerSaves).toBe(1);

    // مباراة جديدة تصفّر ذاكرة العلاقات بالكامل
    const newMatch = makeState({ matchId: "rel-match-2", round: 1 });
    evaluateTrickMoment({ state: newMatch, lastTrick: revengeTrick }, () => 0.1);
    expect(memory.relationship.brokenByTeam[1]).toBe(0);
    expect(memory.relationship.lastRoundBreakerTeam).toBeNull();
  });

  it("تغطي حوارات «رحلة المجلس» المراحل العشر بلهجة فلسطينية سليمة وتبرز زعماء 8–10", () => {
    const egyptian = new Set(["إنتو", "انتو", "عايز", "ليه", "دلوقتي", "كده", "ايه", "معلش", "باشا", "جامد", "بتاع", "فاكر", "كذا", "خلاص"]);
    for (const stageId of CAMPAIGN_STAGE_IDS) {
      const lines = CAMPAIGN_STAGE_DIALOGUE[stageId];
      expect(lines).toBeDefined();
      for (const entry of [lines.intro, lines.pressure, lines.broken]) {
        expect(entry.text.length).toBeGreaterThan(4);
        expect(entry.text.length).toBeLessThanOrEqual(50);
        for (const token of entry.text.match(/[\u0600-\u06FF]+/g) ?? []) {
          expect(egyptian.has(token), `${stageId}: ${entry.text}`).toBe(false);
        }
      }
    }

    const stage10State = makeState(
      { matchId: "camp-10", round: 1 },
      { 1: "abdulsalam", 2: "walid", 3: "humam" },
    );
    const intro = getCampaignOpeningReaction("stage-10", stage10State);
    expect(intro).not.toBeNull();
    expect(intro?.speaker).toBe(1);
    expect(intro?.text).toBe(CAMPAIGN_STAGE_DIALOGUE["stage-10"].intro.text);

    // لا تعليق افتتاحي في الجولة الثانية
    const round2Intro = getCampaignOpeningReaction("stage-10", { ...stage10State, round: 2 });
    expect(round2Intro).toBeNull();

    // مكافأة حضور الزعيم في مراحل الزعماء فقط (8–10)
    expect(campaignBossSpeakerBonus("stage-10", "abdulsalam")).toBeGreaterThan(0);
    expect(campaignBossSpeakerBonus("stage-10", "walid")).toBe(0);
    expect(campaignBossSpeakerBonus("stage-1", "layaan")).toBe(0);
  });

  it("يرصد مشغّل mistake خسارة الآص بالقص أو هدر حكم عالٍ ويفتح رد تشجيع الشريك", () => {
    const state = makeState(
      { matchId: "mistake-test", round: 1, tricksWon: { 0: 3, 1: 2 } },
      { 1: "layaan", 2: "walid", 3: "humam" },
    );
    // المقعد 3 (همام) رمى آص كبة فانقصّ عليه بطرنيب البشري (المقعد 0)
    const aceCutTrick: ResolvedTrick = {
      leaderId: 3,
      leadSuit: "hearts",
      winnerId: 0,
      plays: [
        { playerId: 3, card: { id: "hearts-14", suit: "hearts", rank: 14 } },
        { playerId: 0, card: { id: "spades-9", suit: "spades", rank: 9 } },
        { playerId: 1, card: { id: "hearts-6", suit: "hearts", rank: 6 } },
        { playerId: 2, card: { id: "hearts-4", suit: "hearts", rank: 4 } },
      ],
    };

    const ctx = buildTrickContext(state, aceCutTrick);
    expect(ctx.trick.mistakeSeat).toBe(3);

    const candidates = candidateSpeakers(ctx, state);
    const mistakeCand = candidates.find((c) => c.seat === 3);
    expect(mistakeCand?.role).toBe("mistake");
    expect(primaryCategoryFor(ctx, "mistake", 3)).toBe("mistake");

    // هدر طرنيب عالٍ (بنت طرنيب 12 خسرت أمام آص طرنيب 14) يُرصد كذلك كخطأ
    const wastedTrumpTrick: ResolvedTrick = {
      leaderId: 2,
      leadSuit: "spades",
      winnerId: 0,
      plays: [
        { playerId: 2, card: { id: "spades-5", suit: "spades", rank: 5 } },
        { playerId: 3, card: { id: "spades-12", suit: "spades", rank: 12 } },
        { playerId: 0, card: { id: "spades-14", suit: "spades", rank: 14 } },
        { playerId: 1, card: { id: "spades-7", suit: "spades", rank: 7 } },
      ],
    };
    expect(buildTrickContext(state, wastedTrumpTrick).trick.mistakeSeat).toBe(3);

    // عند نطق سطر mistake من المقعد 3، يمكن لشريكه (المقعد 1 أو همام) أو غيره متابعة التشجيع عند التفعيل
    const mistakeState = makeState(
      { matchId: "mistake-banter", round: 1, tricksWon: { 0: 2, 1: 3 } },
      { 1: "humam", 2: "walid", 3: "jihad" },
    );
    // المقعد 2 (وليد) خسر آصه للخصم 1
    const walidMistakeTrick: ResolvedTrick = {
      leaderId: 2,
      leadSuit: "hearts",
      winnerId: 1,
      plays: [
        { playerId: 2, card: { id: "hearts-14", suit: "hearts", rank: 14 } },
        { playerId: 3, card: { id: "hearts-5", suit: "hearts", rank: 5 } },
        { playerId: 0, card: { id: "hearts-4", suit: "hearts", rank: 4 } },
        { playerId: 1, card: { id: "spades-10", suit: "spades", rank: 10 } },
      ],
    };
    const mCtx = buildTrickContext(mistakeState, walidMistakeTrick);
    expect(mCtx.trick.mistakeSeat).toBe(2);

    // تسجيل فقاعة خطأ من جهاد (3) → شريكه همام (1) يردّ بتشجيع ENCOURAGE
    const stateWithLast = { ...mistakeState, lastTrick: aceCutTrick };
    syncLifecycle(stateWithLast);
    commitSpokenLine(3, "mistake", "أنا شو عملت؟ 😂", 1);
    registerSpokenTurn(3, "mistake", 1, "REMARK", 50, stateWithLast);
    const cheer = scheduleBanterReply({ state: stateWithLast }, () => 0);
    expect(cheer).not.toBeNull();
    expect(cheer?.speaker).toBe(1);
    expect(cheer?.intent).toBe("ENCOURAGE");
  });

  it("تمتلك كل شخصية 37+ سطرًا سياقيًا مع 3+ سطور mistake وسطر callback واحد على الأقل", () => {
    for (const persona of PERSONAS) {
      const lib = getPersonaLibrary(persona);
      expect(lib.length, persona).toBeGreaterThanOrEqual(37);
      expect(lib.filter((l) => l.category === "mistake").length, `${persona} mistake`).toBeGreaterThanOrEqual(3);
      expect(lib.filter((l) => l.isCallback === true).length, `${persona} callback`).toBeGreaterThanOrEqual(1);
    }
  });
});
