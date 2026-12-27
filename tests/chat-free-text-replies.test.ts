import { beforeEach, describe, expect, it } from "vitest";
import { FREE_TEXT_REPLIES, selectFreeTextReply } from "../lib/tarneeb/chat/free-text-replies";
import type { FreeTextIntent } from "../lib/tarneeb/chat/free-text";
import { clearCustomPersonas, registerCustomPersona } from "../lib/tarneeb/personas";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"] as const;
const INTENTS: FreeTextIntent[] = [
  "praise",
  "focus",
  "taunt",
  "apology",
  "greeting",
  "hurry",
  "laugh",
  "tactical",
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

beforeEach(() => {
  clearCustomPersonas();
});

describe("FREE_TEXT_REPLIES dialect, length, uniqueness, and gender guards", () => {
  it("obeys Palestinian dialect, <= 50 chars, unique texts, and serious-persona emoji rules", () => {
    const seen = new Map<string, string>();
    for (const persona of PERSONAS) {
      const lines = FREE_TEXT_REPLIES[persona];
      expect(lines?.length, persona).toBeGreaterThanOrEqual(18);
      for (const line of lines) {
        expect(line.text.length, `${persona}: ${line.text}`).toBeLessThanOrEqual(50);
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

  it("covers every intent for partners (with and without speakerName) and opponent intents across all 7 voices", () => {
    for (const persona of PERSONAS) {
      for (const intent of INTENTS) {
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
      for (const oppIntent of ["taunt", "praise", "greeting", "hurry", "laugh", "fallback"] as const) {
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

  it("selects score-aware opponent taunt replies when ahead vs behind", () => {
    for (const persona of PERSONAS) {
      const ahead = selectFreeTextReply({
        personaId: persona,
        intent: "taunt",
        isPartner: false,
        responderAhead: true,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      const behind = selectFreeTextReply({
        personaId: persona,
        intent: "taunt",
        isPartner: false,
        responderAhead: false,
        speakerName: null,
        recentTexts: [],
        rng: () => 0,
      });
      expect(ahead?.text, persona).not.toBe(behind?.text);
    }
  });

  it("keeps female custom partners strictly in feminine/neutral voice (Review Focus #4)", () => {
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
    registerCustomPersona({
      id: "custom-salma",
      name: "سلمى",
      avatarKey: "female",
      genome: {
        bidBias: -0.25,
        trumpLengthBias: 0.4,
        trumpHonorBias: 0.5,
        leadRankBias: 0,
        preserveTrump: true,
        preferWinningPressure: false,
      },
      generation: 0,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const masculineTokens = new Set(["مركز", "مركّز", "جاهز", "حاضر", "صاحي", "فاهم", "منتبه"]);
    for (const customId of ["custom-sara", "custom-salma"]) {
      for (const intent of ["focus", "praise", "tactical"] as const) {
        const reply = selectFreeTextReply({
          personaId: customId,
          intent,
          isPartner: true,
          responderAhead: false,
          speakerName: "وليد",
          recentTexts: [],
          rng: () => 0,
        });
        expect(reply).not.toBeNull();
        const tokens = reply!.text.match(/[\u0600-\u06FF]+/g) ?? [];
        for (const token of tokens) {
          expect(masculineTokens.has(token), `masculine token ${token} in ${reply!.text}`).toBe(false);
        }
      }
    }
  });
});
