import { beforeEach, describe, expect, it } from "vitest";

import {
  CHAT_LEXICON_INTENTS,
  DEFAULT_CHAT_LEXICON,
  chatLexiconConfigSchema,
  normalizeChatLexiconConfig,
  renderReplyPreview,
  validateCustomReplyLine,
  type ChatLexiconConfig,
} from "../shared/chat-lexicon";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
} from "../shared/game-admin-config";
import { evaluateEmojiMoment, resetChatDirector, setChatDensity } from "../lib/tarneeb/chat";
import { analyzeFreeTextMessage } from "../lib/tarneeb/chat/free-text";
import { FREE_TEXT_REPLIES, selectFreeTextReply } from "../lib/tarneeb/chat/free-text-replies";
import { compileChatLexicon, normalizeLexiconPhrase } from "../lib/tarneeb/chat/lexicon";
import { buildUnmatchedChatItem } from "../lib/tarneeb/chat/unmatched-report";
import { createHomeState } from "../lib/tarneeb/engine";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const UNKNOWN_PHRASE = "زبطت معنا الطبخة";

function makeState(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["walid", "hassan", "layaan", "humam"];
  return {
    matchId: "lexicon-flow-1",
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
    tricksWon: { 0: 1, 1: 1 },
    scores: { 0: 6, 1: 14 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
    ...overrides,
  } as MatchState;
}

function lexiconWith(partial: Partial<ChatLexiconConfig>): ChatLexiconConfig {
  return { ...DEFAULT_CHAT_LEXICON, extraPhrases: {}, extraReplies: [], ...partial };
}

beforeEach(() => {
  resetChatDirector();
  setChatDensity("متوازن");
});

describe("chat lexicon config schema & backward compatibility", () => {
  it("ships an enabled, empty default and keeps old configs (without chatLexicon) valid", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.content.chatLexicon).toEqual({
      enabled: true,
      extraPhrases: {},
      extraReplies: [],
      semanticFallbackEnabled: false,
      semanticDailyLimit: 2000,
    });
    const legacy = JSON.parse(JSON.stringify(DEFAULT_GAME_ADMIN_CONFIG));
    delete legacy.content.chatLexicon;
    const parsed = gameAdminConfigSchema.parse(legacy);
    expect(parsed.content.chatLexicon.enabled).toBe(true);
    expect(normalizeGameAdminConfig(legacy).content.chatLexicon.extraReplies).toEqual([]);
  });

  it("defensively drops corrupt entries instead of discarding the whole lexicon", () => {
    const normalized = normalizeChatLexiconConfig({
      enabled: "yes",
      extraPhrases: { praise: ["كفو عليك", 42, "كفو عليك", "x".repeat(80)], bogus: ["هلا"] },
      extraReplies: [
        { voice: "walid", intent: "praise", audience: "partner", text: "تسلم إيدك يا {name}" },
        { voice: "rania", intent: "praise", audience: "any", text: "أنا جاهز دايمًا" },
        { voice: "nobody", intent: "praise", audience: "any", text: "هلا" },
      ],
    });
    expect(normalized.enabled).toBe(true);
    expect(normalized.extraPhrases).toEqual({ praise: ["كفو عليك"] });
    expect(normalized.extraReplies).toHaveLength(1);
    expect(normalized.extraReplies[0]?.voice).toBe("walid");
  });

  it("rejects replies that break the guards at schema level (server-side enforcement)", () => {
    const bad = chatLexiconConfigSchema.safeParse(
      lexiconWith({ extraReplies: [{ voice: "layaan", intent: "praise", audience: "any", text: "حلو كتير 🔥" }] }),
    );
    expect(bad.success).toBe(false);
    const good = chatLexiconConfigSchema.safeParse(
      lexiconWith({ extraReplies: [{ voice: "layaan", intent: "praise", audience: "any", text: "حلوة كتير، كملي هيك" }] }),
    );
    expect(good.success).toBe(true);
  });

  it("never exposes game_query or fallback as a phrase intent", () => {
    expect(CHAT_LEXICON_INTENTS).not.toContain("game_query");
    expect(CHAT_LEXICON_INTENTS).not.toContain("fallback");
  });
});

describe("custom reply guards", () => {
  it("accepts a clean Palestinian line with known placeholders", () => {
    expect(validateCustomReplyLine({ voice: "walid", text: "يا {name}، الطرنيب {trump} معنا" })).toEqual([]);
  });

  it("rejects Egyptian tokens, -كم suffix, unknown placeholders and overlong rendered text", () => {
    expect(validateCustomReplyLine({ voice: "walid", text: "ليه كده يا شباب" }).join(" ")).toContain("غير فلسطينية");
    expect(validateCustomReplyLine({ voice: "walid", text: "الله معكم يا شباب" }).join(" ")).toContain("-كو");
    expect(validateCustomReplyLine({ voice: "walid", text: "شو بدك {foo}" }).join(" ")).toContain("غير معروفة");
    const long = `يا {name} ${"ا".repeat(40)}`;
    expect(renderReplyPreview(long).length).toBeGreaterThan(50);
    expect(validateCustomReplyLine({ voice: "walid", text: long }).join(" ")).toContain("أطول");
  });

  it("allows game terms ending in كم (حكم، بتحكم)", () => {
    expect(validateCustomReplyLine({ voice: "hassan", text: "الحكم عالطاولة للورق" })).toEqual([]);
  });

  it("rejects masculine self-reference for female voices and emoji for calm voices", () => {
    expect(validateCustomReplyLine({ voice: "rania", text: "أنا جاهز للجولة" }).join(" ")).toContain("مذكّرة");
    expect(validateCustomReplyLine({ voice: "walid", text: "أنا جاهز للجولة" })).toEqual([]);
    expect(validateCustomReplyLine({ voice: "abdulsalam", text: "على مهلك 👌" }).join(" ")).toContain("إيموجي");
    expect(validateCustomReplyLine({ voice: "humam", text: "على مهلك 👌" })).toEqual([]);
  });
});

describe("compileChatLexicon", () => {
  it("returns undefined when disabled or empty so behaviour stays byte-identical", () => {
    expect(compileChatLexicon(undefined)).toBeUndefined();
    expect(compileChatLexicon(lexiconWith({}))).toBeUndefined();
    expect(
      compileChatLexicon(lexiconWith({ enabled: false, extraPhrases: { praise: ["كفو عليك"] } })),
    ).toBeUndefined();
  });

  it("normalizes phrases, drops stop-words/short ones, de-duplicates and memoizes by reference", () => {
    const config = lexiconWith({
      extraPhrases: { praise: ["كفو عليييك", "يا", "انا"], taunt: ["كفو عليك"] },
    });
    const compiled = compileChatLexicon(config);
    expect(compiled?.phrases).toEqual([{ intent: "praise", phrase: "كفو عليك" }]);
    expect(compileChatLexicon(config)).toBe(compiled);
    expect(normalizeLexiconPhrase("هو").ok).toBe(false);
  });
});

describe("analyzer + replies with admin lexicon", () => {
  const state = createHomeState();

  it("maps a previously-unknown phrase to the admin intent only when the lexicon is provided", () => {
    expect(analyzeFreeTextMessage(UNKNOWN_PHRASE, state, 0).intent).toBe("fallback");
    const lexicon = compileChatLexicon(lexiconWith({ extraPhrases: { praise: [UNKNOWN_PHRASE] } }));
    const analysis = analyzeFreeTextMessage(UNKNOWN_PHRASE, state, 0, lexicon);
    expect(analysis.intent).toBe("praise");
    expect(analysis.fromLexicon).toBe(true);
    expect(analysis.addressee).toEqual({ kind: "partner" });
  });

  it("never overrides the built-in lexicon", () => {
    const lexicon = compileChatLexicon(lexiconWith({ extraPhrases: { taunt: ["مرحبا يا شباب"] } }));
    expect(analyzeFreeTextMessage("مرحبا يا شباب", state, 0, lexicon).intent).toBe("greeting");
  });

  it("stops reporting learned phrases as unmatched", () => {
    const lexicon = compileChatLexicon(lexiconWith({ extraPhrases: { laugh: [UNKNOWN_PHRASE] } }));
    expect(buildUnmatchedChatItem(UNKNOWN_PHRASE, analyzeFreeTextMessage(UNKNOWN_PHRASE, state, 0))).not.toBeNull();
    expect(buildUnmatchedChatItem(UNKNOWN_PHRASE, analyzeFreeTextMessage(UNKNOWN_PHRASE, state, 0, lexicon))).toBeNull();
  });

  it("merges admin reply lines into the persona bank with the same anti-repeat", () => {
    const custom = "تسلم إيدك، هيك اللعب الصح";
    const lexicon = compileChatLexicon(
      lexiconWith({ extraReplies: [{ voice: "layaan", intent: "praise", audience: "partner", text: custom }] }),
    );
    const reply = selectFreeTextReply({
      personaId: "layaan",
      intent: "praise",
      isPartner: true,
      responderAhead: false,
      speakerName: null,
      recentTexts: FREE_TEXT_REPLIES.layaan.map((line) => line.text),
      rng: () => 0,
      extraLinesByVoice: lexicon?.repliesByVoice,
    });
    expect(reply?.text).toBe(custom);
    expect(reply?.mood).toBe("calm");

    const otherVoice = selectFreeTextReply({
      personaId: "humam",
      intent: "praise",
      isPartner: true,
      responderAhead: false,
      speakerName: null,
      recentTexts: [],
      rng: () => 0,
      extraLinesByVoice: lexicon?.repliesByVoice,
    });
    expect(otherVoice?.text).not.toBe(custom);
  });

  it("end-to-end: a learned phrase makes the partner reply in the learned intent", () => {
    const lexicon = compileChatLexicon(lexiconWith({ extraPhrases: { praise: [UNKNOWN_PHRASE] } }));
    const res = evaluateEmojiMoment(
      { state: makeState(), emoji: "💬", text: UNKNOWN_PHRASE, senderId: 0, isCustomText: true, lexicon },
      () => 0,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2);
    expect(res.category).toBe("partner");
  });
});
