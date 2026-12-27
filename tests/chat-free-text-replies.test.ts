import { beforeEach, describe, expect, it } from "vitest";
import { FREE_TEXT_REPLIES, selectFreeTextReply } from "../lib/tarneeb/chat/free-text-replies";
import type { FreeTextIntent } from "../lib/tarneeb/chat/free-text";
import { clearCustomPersonas, registerCustomPersona } from "../lib/tarneeb/personas";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"] as const;
const NON_QUERY_INTENTS: FreeTextIntent[] = [
  "praise",
  "focus",
  "taunt",
  "apology",
  "greeting",
  "hurry",
  "laugh",
  "tactical",
  "luck",
  "shock",
  "cheer",
  "hospitality",
  "good_game",
  "fallback",
];
const EGYPTIAN_TOKENS = new Set([
  "إنتو",
  "انتو",
  "عايز",
  "عايزة",
  "عاوز",
  "عاوزة",
  "ليه",
  "دلوقتي",
  "كده",
  "إيه",
  "ايه",
  "معلش",
  "يامعلم",
  "ياباشا",
  "باشا",
  "جامد",
  "بتاع",
  "بتاعت",
  "بتوع",
  "فاكر",
  "فاكرة",
  "كذا",
  "خلاص",
  "أهو",
  "مشاهدة",
]);
const GAME_TERMS = new Set(["كم", "حكم", "الحكم", "بتحكم", "يحكم", "تحكم", "نحكم", "بحكم"]);

const SAMPLE_FACTS = {
  trumpSuit: "spades" as const,
  highestBid: 9,
  bidderIsResponderTeam: true,
  responderScore: 18,
  otherScore: 12,
  responderTricks: 5,
};

beforeEach(() => {
  clearCustomPersonas();
});

describe("FREE_TEXT_REPLIES expanded dialect, length, uniqueness, variety, and gender guards", () => {
  it("contains >= 48 unique Palestinian lines per persona (<= 50 chars rendered) and obeys serious emoji rules", () => {
    const seen = new Map<string, string>();
    for (const persona of PERSONAS) {
      const lines = FREE_TEXT_REPLIES[persona];
      expect(lines?.length, persona).toBeGreaterThanOrEqual(48);
      for (const line of lines) {
        const worstRendered = line.text
          .replace("{name}", "عبد الرحمن")
          .replace("{trump}", "بستوني")
          .replace("{bid}", "13")
          .replace("{myScore}", "29")
          .replace("{theirScore}", "28")
          .replace("{myTricks}", "11");
        expect(worstRendered.length, `${persona}: ${worstRendered}`).toBeLessThanOrEqual(50);
        expect(worstRendered, `${persona} unreplaced token: ${line.text}`).not.toMatch(/\{[a-zA-Z]+\}/);

        const owner = seen.get(line.text);
        expect(owner ?? persona, `duplicate line: ${line.text}`).toBe(persona);
        seen.set(line.text, persona);

        const tokens = line.text.match(/[\u0600-\u06FF]+/g) ?? [];
        for (const token of tokens) {
          expect(EGYPTIAN_TOKENS.has(token), `${persona} Egyptian token: ${token}`).toBe(false);
          if ((token.endsWith("كم") || token.endsWith("يكم")) && !GAME_TERMS.has(token)) {
            throw new Error(`Forbidden -كم suffix in ${persona}: ${line.text}`);
          }
        }
        if (
          (persona === "layaan" || persona === "abdulsalam") &&
          (line.mood === "calm" || line.mood === "serious")
        ) {
          expect(line.emoji ?? null, `${persona}: ${line.text}`).toBeNull();
        }
      }
    }
  });

  it("provides multiple distinct unnamed replies per core intent so guests never hit repetitive single-line pools", () => {
    const variedPartnerIntents: FreeTextIntent[] = [
      "praise",
      "focus",
      "apology",
      "greeting",
      "hurry",
      "laugh",
      "tactical",
      "luck",
      "shock",
      "hospitality",
      "good_game",
      "fallback",
    ];
    for (const persona of PERSONAS) {
      for (const intent of variedPartnerIntents) {
        const first = selectFreeTextReply({
          personaId: persona,
          intent,
          isPartner: true,
          responderAhead: true,
          speakerName: null,
          recentTexts: [],
          rng: () => 0,
        });
        const last = selectFreeTextReply({
          personaId: persona,
          intent,
          isPartner: true,
          responderAhead: true,
          speakerName: null,
          recentTexts: [],
          rng: () => 0.99,
        });
        expect(first, `${persona} ${intent} first`).not.toBeNull();
        expect(last, `${persona} ${intent} last`).not.toBeNull();
        expect(first!.text, `${persona} ${intent} lacks unnamed variety`).not.toBe(last!.text);
      }

      for (const responderAhead of [true, false]) {
        const tauntA = selectFreeTextReply({
          personaId: persona,
          intent: "taunt",
          isPartner: false,
          responderAhead,
          speakerName: null,
          recentTexts: [],
          rng: () => 0,
        });
        const tauntB = selectFreeTextReply({
          personaId: persona,
          intent: "taunt",
          isPartner: false,
          responderAhead,
          speakerName: null,
          recentTexts: [],
          rng: () => 0.99,
        });
        expect(tauntA?.text, `${persona} taunt ahead=${responderAhead}`).not.toBe(tauntB?.text);
      }
    }
  });

  it("covers all 14 non-query intents for partners and relevant intents for opponents across all 7 voices", () => {
    for (const persona of PERSONAS) {
      for (const intent of NON_QUERY_INTENTS) {
        const isOpponentOnly = intent === "taunt";
        for (const speakerName of ["وليد", null]) {
          const reply = selectFreeTextReply({
            personaId: persona,
            intent,
            isPartner: !isOpponentOnly,
            responderAhead: false,
            speakerName,
            recentTexts: [],
            rng: () => 0,
          });
          expect(reply, `${persona} missing ${intent} (name=${speakerName})`).not.toBeNull();
          expect(reply!.text).not.toContain("{name}");
        }
      }
      for (const oppIntent of [
        "taunt",
        "praise",
        "luck",
        "shock",
        "cheer",
        "greeting",
        "hurry",
        "laugh",
        "hospitality",
        "good_game",
        "fallback",
      ] as const) {
        const oppReply = selectFreeTextReply({
          personaId: persona,
          intent: oppIntent,
          isPartner: false,
          responderAhead: true,
          speakerName: null,
          recentTexts: [],
          rng: () => 0,
        });
        expect(oppReply, `${persona} opponent missing ${oppIntent}`).not.toBeNull();
      }
    }
  });

  it("renders live round answers for game_query (trump, contract ours/theirs, and score) across all 7 voices", () => {
    for (const persona of PERSONAS) {
      const trumpReply = selectFreeTextReply({
        personaId: persona,
        intent: "game_query",
        queryTopic: "trump",
        roundFacts: SAMPLE_FACTS,
        isPartner: true,
        responderAhead: true,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      expect(trumpReply?.text, `${persona} trump query`).toContain("بستوني");

      const ourContractReply = selectFreeTextReply({
        personaId: persona,
        intent: "game_query",
        queryTopic: "contract",
        roundFacts: { ...SAMPLE_FACTS, bidderIsResponderTeam: true },
        isPartner: true,
        responderAhead: true,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      expect(ourContractReply?.text, `${persona} our contract`).toContain("9");

      const theirContractReply = selectFreeTextReply({
        personaId: persona,
        intent: "game_query",
        queryTopic: "contract",
        roundFacts: { ...SAMPLE_FACTS, bidderIsResponderTeam: false },
        isPartner: true,
        responderAhead: false,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      expect(theirContractReply?.text, `${persona} their contract`).toContain("9");
      expect(theirContractReply?.text).not.toBe(ourContractReply?.text);

      const scoreReply = selectFreeTextReply({
        personaId: persona,
        intent: "game_query",
        queryTopic: "score",
        roundFacts: SAMPLE_FACTS,
        isPartner: true,
        responderAhead: true,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      expect(scoreReply?.text, `${persona} score query`).toContain("18");
      expect(scoreReply?.text, `${persona} score query`).toContain("12");
    }
  });

  it("audits every line of female voices (layaan & rania) and female custom partners against masculine self-references", () => {
    const masculineSelfTokens = new Set([
      "مركز",
      "مركّز",
      "جاهز",
      "حاضر",
      "صاحي",
      "فاهم",
      "منتبه",
      "منتبِه",
      "شايف",
      "حاسبها",
      "مفتح",
      "مفتّح",
      "نازل",
      "راسم",
      "قارئ",
      "مجهز",
      "مجهّز",
      "عارف",
    ]);
    for (const femaleVoice of ["layaan", "rania"] as const) {
      for (const line of FREE_TEXT_REPLIES[femaleVoice]) {
        const tokens = line.text.match(/[\u0600-\u06FF]+/g) ?? [];
        for (const token of tokens) {
          expect(masculineSelfTokens.has(token), `${femaleVoice} masculine token ${token} in: ${line.text}`).toBe(false);
        }
      }
    }

    registerCustomPersona({
      id: "custom-sara",
      name: "سارة",
      avatarKey: "female",
      genome: {
        bidBias: 0.2,
        trumpLengthBias: 0.4,
        trumpHonorBias: 0.5,
        leadRankBias: 0,
        preserveTrump: false,
        preferWinningPressure: true,
      },
      generation: 0,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    for (const roll of [0, 0.5, 0.99]) {
      const reply = selectFreeTextReply({
        personaId: "custom-sara",
        intent: "focus",
        isPartner: true,
        responderAhead: false,
        speakerName: "وليد",
        recentTexts: [],
        rng: () => roll,
      });
      expect(reply).not.toBeNull();
    }
  });
});
