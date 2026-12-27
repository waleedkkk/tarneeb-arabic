# Custom Free-Text Chat Replies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable AI partners (random and custom) and AI opponents to accurately understand human custom Arabic chat messages (including dialect variations and stretched letters) and reply in authentic Palestinian persona voices with score awareness.

**Architecture:** Add a pure, `< 1ms` local Arabic intent and addressee analyzer (`lib/tarneeb/chat/free-text.ts`) paired with a dedicated, dialect-verified 7-persona reply bank (`lib/tarneeb/chat/free-text-replies.ts`), and route custom typed messages (`emoji === "💬"` / `isCustomText: true`) through `evaluateEmojiMoment` in `lib/tarneeb/chat/social.ts` while leaving quick-emote chip behavior untouched.

**Tech Stack:** TypeScript, Expo / React Native, Vitest (`pnpm test`, `pnpm check`, `pnpm lint`).

**Spec:** `docs/superpowers/specs/2026-12-27-custom-chat-replies-design.md`

## Global Constraints

- Commands use `pnpm` only (`pnpm test`, `pnpm check`, `pnpm lint`).
- Zero external/cloud LLM calls and zero new runtime dependencies; classification runs locally in `O(1)` / `< 1ms`.
- All bot reply lines must obey `tests/chat-dialect.test.ts` invariants: Palestinian Arabic, zero `EGYPTIAN_TOKENS` (`انتو`, `إنتو`, `معلش`, `خلاص`, `ليه`, `دلوقتي`, `كده`, `ايه`, `إيه`, `جامد`, `باشا`, `يامعلم`, etc.), zero `-كم`/`-يكم` plural suffixes (use `-كو` except game terms `حكم/الحكم/كم`), length `<= 50` characters, unique `text` across all 7 persona keys, and zero `emoji` on `calm`/`serious` lines for `layaan` and `abdulsalam`.
- Do NOT alter `CONTEXTUAL_DIALOGUE_LINES` line counts in `lib/tarneeb/persona-dialogue.ts` (pinned at `429` by `tests/chat-dialect.test.ts`); store free-text reply lines in `lib/tarneeb/chat/free-text-replies.ts` keyed by `resolveDialogueVoiceKey(personaId)`.
- Never mutate `MatchState` or influence AI bidding/card-play decisions from chat messages (AI fairness invariant).
- Never allow a bot to reply on behalf of a seat where `state.players[seat]?.isHuman === true`.

## Review Focus

1. **Negated praise (`مش لعيب`, `ما بتعرف تلعب`, `ما بتعرفوا تلعبوا`):** Must never classify as `"praise"`; negation before skill/play words routes plural/opponent forms to `"taunt"` (`opponents`) and singular/partner forms to `"focus"` (`partner`).
2. **Stretched letters vs. natural Arabic double letters (`لعيييب`, `فناان`, `انتوو ضعااف` vs. `تعلمو اللعب`, `والله ممتاز`):** Normalization collapses human elongation without corrupting natural geminate consonants (`لل` in `اللعب`/`والله`, `مم` in `ممتاز`).
3. **Multiplayer rooms with human partner or human opponents:** When Seat 2 is a human player (`isHuman: true`) and Seat 0 sends `ركز معي`, no AI opponent may hijack or impersonate the human partner (`shouldSpeak: false`).
4. **Female custom partner gender agreement:** When Seat 2 is a female custom partner (`resolveCustomPartnerGender` → `"female"`, mapped to `rania` or `layaan`), replies to `ركز معي`, `لعيييب`, and `العب كبة` must never contain masculine self-references (`مركّز`, `جاهز`, `حاضر`).
5. **Tactical suit/card coaching (`العب كبة`, `اسحب الطرنيب`, `قص بستوني`):** Must classify as `"tactical"` (`partner`) rather than `"hurry"` (`العب`), returning a verbal table deflection while leaving `MatchState` untouched.

---

### Task 1: Local Arabic Free-Text Normalizer, Addressee Detector & 9-Intent Classifier

**Files:**
- Create: `lib/tarneeb/chat/free-text.ts`
- Test: `tests/chat-free-text-analyzer.test.ts`

**Interfaces:**
- Consumes: `MatchState`, `Seat` from `lib/tarneeb/types.ts`; `extractSpokenFirstName` from `lib/tarneeb/chat/lines.ts`; `getPersona` from `lib/tarneeb/personas.ts`
- Produces:
  - `export type FreeTextIntent = "praise" | "focus" | "taunt" | "apology" | "greeting" | "hurry" | "laugh" | "tactical" | "fallback"`
  - `export type FreeTextAddressee = { kind: "seat"; seat: Seat } | { kind: "partner" } | { kind: "opponents" } | { kind: "table"` }
  - `export interface FreeTextAnalysis { normalized: string; intent: FreeTextIntent; addressee: FreeTextAddressee; confidence: number; embeddedEmoji: string | null }`
  - `export function normalizeArabicChatInput(raw: string): string`
  - `export function analyzeFreeTextMessage(raw: string, state: MatchState, senderId?: Seat): FreeTextAnalysis`

- [ ] **Step 1: Write the failing analyzer tests in `tests/chat-free-text-analyzer.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { analyzeFreeTextMessage, normalizeArabicChatInput } from "../lib/tarneeb/chat/free-text";
import type { MatchState, Seat } from "../lib/tarneeb/types";

function makeTableState(): MatchState {
  return {
    matchId: "ft-1",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [
      { id: 0, seat: 0, team: 0, name: "وليد خالد", isHuman: true, hand: [], handCount: 10 },
      { id: 1, seat: 1, team: 1, name: "همام", isHuman: false, personaId: "humam", hand: [], handCount: 10 },
      { id: 2, seat: 2, team: 0, name: "أبو العز", isHuman: false, personaId: "custom-1", hand: [], handCount: 10 },
      { id: 3, seat: 3, team: 1, name: "رانيا", isHuman: false, personaId: "rania", hand: [], handCount: 10 },
    ],
    bidding: { currentPlayer: 0, highestBid: 8, highestBidder: 0, activeSeats: { 0: true, 1: true, 2: true, 3: true }, bids: [], trumpSuit: "hearts" },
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
  };
}

describe("normalizeArabicChatInput", () => {
  it("collapses stretched letters without corrupting natural double letters (Review Focus #2)", () => {
    expect(normalizeArabicChatInput("لعيييب")).toBe("لعيب");
    expect(normalizeArabicChatInput("فناااان")).toBe("فنان");
    expect(normalizeArabicChatInput("انتووو ضعاااف")).toBe("انتو ضعاف");
    expect(normalizeArabicChatInput("تعلّموا اللعب")).toBe("تعلمو اللعب");
    expect(normalizeArabicChatInput("والله ممتاز")).toBe("والله ممتاز");
    expect(normalizeArabicChatInput("هههههه")).toBe("هه");
  });
});

describe("analyzeFreeTextMessage", () => {
  const state = makeTableState();

  it("classifies praise with stretched letters and defaults addressee to partner", () => {
    for (const msg of ["لعيب", "لعيييب", "فناان", "أنت معلم", "والله وحش 👏"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent).toBe("praise");
      expect(res.addressee).toEqual({ kind: "partner" });
      expect(res.confidence).toBeGreaterThanOrEqual(0.8);
    }
  });

  it("routes named player messages directly to that seat", () => {
    const toOpponent = analyzeFreeTextMessage("لعيييب يا همام", state, 0 as Seat);
    expect(toOpponent.intent).toBe("praise");
    expect(toOpponent.addressee).toEqual({ kind: "seat", seat: 1 });

    const toCustomPartner = analyzeFreeTextMessage("ركز يا أبو العز", state, 0 as Seat);
    expect(toCustomPartner.intent).toBe("focus");
    expect(toCustomPartner.addressee).toEqual({ kind: "seat", seat: 2 });
  });

  it("classifies partner focus requests", () => {
    for (const msg of ["ركز معي", "صحصح", "انتبه للورق", "شو بتلعب"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent).toBe("focus");
      expect(res.addressee).toEqual({ kind: "partner" });
    }
  });

  it("classifies opponent taunts and routes strictly to opponents", () => {
    for (const msg of ["انتو ضعاف", "ما بتعرفو تلعبو", "تعلموا اللعب", "سهلين والله", "بنكسركم"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent).toBe("taunt");
      expect(res.addressee).toEqual({ kind: "opponents" });
    }
  });

  it("handles negated praise without misclassifying as praise (Review Focus #1)", () => {
    const singularNeg = analyzeFreeTextMessage("مش لعيب", state, 0 as Seat);
    expect(singularNeg.intent).toBe("focus");
    expect(singularNeg.addressee).toEqual({ kind: "partner" });

    const pluralNeg = analyzeFreeTextMessage("ما بتعرفوا تلعبوا", state, 0 as Seat);
    expect(pluralNeg.intent).toBe("taunt");
    expect(pluralNeg.addressee).toEqual({ kind: "opponents" });
  });

  it("classifies tactical card/suit coaching as tactical rather than hurry (Review Focus #5)", () => {
    for (const msg of ["العب كبة", "اسحب الطرنيب", "قص بستوني", "افتح ديناري"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent).toBe("tactical");
      expect(res.addressee).toEqual({ kind: "partner" });
    }
  });

  it("covers apology, greeting, hurry, laugh, and low-confidence fallback", () => {
    expect(analyzeFreeTextMessage("آسف غلطتي", state, 0).intent).toBe("apology");
    expect(analyzeFreeTextMessage("مساء الخير شباب", state, 0).intent).toBe("greeting");
    expect(analyzeFreeTextMessage("يلا العبوا بسرعة", state, 0).intent).toBe("hurry");
    expect(analyzeFreeTextMessage("هههههه حلوة", state, 0).intent).toBe("laugh");

    const unknown = analyzeFreeTextMessage("شو رأيكم بالجو اليوم", state, 0);
    expect(unknown.intent).toBe("fallback");
    expect(unknown.confidence).toBeLessThan(0.5);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test tests/chat-free-text-analyzer.test.ts`
Expected: FAIL (`Cannot find module '../lib/tarneeb/chat/free-text'`)

- [ ] **Step 3: Implement `normalizeArabicChatInput` and `analyzeFreeTextMessage` in `lib/tarneeb/chat/free-text.ts`**

Implement normalization rules:
1. Strip tashkeel/tatweel `[\u064B-\u065F\u0670\u0640]`, map `[أإآٱ] -> ا`, `ة -> ه`, `ى -> ي`, `ؤ -> و`, `ئ -> ي`.
2. Collapse `ه{2,} -> هه`, collapse any character repeated 3+ times `(.)\1{2,} -> $1`, collapse stretched long vowels `([اوي])\1+ -> $1`, and normalize trailing plural `وا\b -> و` on multi-letter tokens (`length >= 4`, excluding `او`/`لو`/`شو`/`مو`/`هو`) so `تعلموا -> تعلمو`, `انتوا -> انتو`, `بتعرفوا -> بتعرفو`, `العبوا -> العبو` while keeping `اللعب`, `والله`, `ممتاز` intact.
3. Extract first embedded emoji if present; detect named seat (matching normalized full name, first name, or persona display name of any seat `!== senderId`), explicit partner/opponent markers, negation tokens (`ما`, `مش`, `مو`, `لا`, `بلاش`), and classify in priority order: `tactical` → `taunt` → `focus` → `praise` (blocked when negated) → `apology` → `greeting` → `hurry` → `laugh` → emoji-fallback → `"fallback"` (`confidence: 0.25`).

- [ ] **Step 4: Run tests to verify Task 1 passes**

Run: `pnpm test tests/chat-free-text-analyzer.test.ts`
Expected: PASS

---

### Task 2: Palestinian Persona Reply Bank & Score-Aware Selector

**Files:**
- Create: `lib/tarneeb/chat/free-text-replies.ts`
- Test: `tests/chat-free-text-replies.test.ts`

**Interfaces:**
- Consumes: `FreeTextIntent` from `lib/tarneeb/chat/free-text.ts`; `resolveDialogueVoiceKey` from `lib/tarneeb/persona-dialogue.ts`; `DialogueMood` from `lib/tarneeb/chat-types.ts`; `DirectorRng` from `lib/tarneeb/chat/state.ts`
- Produces:
  - `export type FreeTextAudience = "partner" | "opponent" | "any"`
  - `export type FreeTextScoreContext = "ahead" | "behind_or_tied" | "any"`
  - `export interface FreeTextReplyLine { text: string; intent: FreeTextIntent; audience: FreeTextAudience; scoreContext?: FreeTextScoreContext; mood: DialogueMood; emoji?: string }`
  - `export const FREE_TEXT_REPLIES: Record<string, readonly FreeTextReplyLine[]>`
  - `export interface SelectFreeTextReplyInput { personaId?: string; intent: FreeTextIntent; isPartner: boolean; responderAhead: boolean; speakerName: string | null; recentTexts: readonly string[]; rng?: DirectorRng }`
  - `export function selectFreeTextReply(input: SelectFreeTextReplyInput): { text: string; mood: DialogueMood; emoji?: string } | null`

- [ ] **Step 1: Write the failing reply-bank and dialect-guard tests in `tests/chat-free-text-replies.test.ts`**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { FREE_TEXT_REPLIES, selectFreeTextReply } from "../lib/tarneeb/chat/free-text-replies";
import type { FreeTextIntent } from "../lib/tarneeb/chat/free-text";
import { clearCustomPersonas, registerCustomPersona } from "../lib/tarneeb/personas";
import { DEFAULT_PARTNER_GENOME } from "../lib/tarneeb/partner-evolution";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"] as const;
const INTENTS: FreeTextIntent[] = ["praise", "focus", "taunt", "apology", "greeting", "hurry", "laugh", "tactical", "fallback"];
const EGYPTIAN_TOKENS = new Set([
  "إنتو", "انتو", "عايز", "عايزة", "عاوز", "عاوزة", "ليه", "دلوقتي",
  "كده", "إيه", "ايه", "معلش", "يامعلم", "ياباشا", "باشا", "جامد",
  "بتاع", "بتاعت", "بتوع", "فاكر", "فاكرة", "كذا", "خلاص", "أهو", "مشاهدة",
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
      expect(lines?.length).toBeGreaterThanOrEqual(18);
      for (const line of lines) {
        expect(line.text.length).toBeLessThanOrEqual(50);
        const owner = seen.get(line.text);
        expect(owner ?? persona).toBe(persona);
        seen.set(line.text, persona);

        const tokens = line.text.match(/[\u0600-\u06FF]+/g) ?? [];
        for (const token of tokens) {
          expect(EGYPTIAN_TOKENS.has(token)).toBe(false);
          if ((token.endsWith("كم") || token.endsWith("يكم")) && !GAME_TERMS.has(token)) {
            throw new Error(`Forbidden -كم suffix in ${persona}: ${line.text}`);
          }
        }
        if ((persona === "layaan" || persona === "abdulsalam") && (line.mood === "calm" || line.mood === "serious")) {
          expect(line.emoji ?? null).toBeNull();
        }
      }
    }
  });

  it("covers every intent for partners and relevant intents for opponents across all 7 voices", () => {
    for (const persona of PERSONAS) {
      for (const intent of INTENTS) {
        const isOpponentOnly = intent === "taunt";
        const reply = selectFreeTextReply({
          personaId: persona,
          intent,
          isPartner: !isOpponentOnly,
          responderAhead: false,
          speakerName: "وليد",
          recentTexts: [],
          rng: () => 0,
        });
        expect(reply, `${persona} missing ${intent}`).not.toBeNull();
      }
    }
  });

  it("selects score-aware opponent taunt replies when ahead vs behind", () => {
    const ahead = selectFreeTextReply({
      personaId: "hassan",
      intent: "taunt",
      isPartner: false,
      responderAhead: true,
      speakerName: null,
      recentTexts: [],
      rng: () => 0,
    });
    const behind = selectFreeTextReply({
      personaId: "hassan",
      intent: "taunt",
      isPartner: false,
      responderAhead: false,
      speakerName: null,
      recentTexts: [],
      rng: () => 0,
    });
    expect(ahead?.text).not.toBe(behind?.text);
  });

  it("keeps female custom partners strictly in feminine/neutral voice (Review Focus #4)", () => {
    registerCustomPersona({
      id: "custom-sara",
      name: "سارة",
      avatarId: "woman-1",
      gender: "female",
      genome: { ...DEFAULT_PARTNER_GENOME, bidBias: 0.2 },
    } as never);
    const masculineTokens = new Set(["مركز", "مركّز", "جاهز", "حاضر", "صاحي", "فاهم"]);
    for (const intent of ["focus", "praise", "tactical"] as const) {
      const reply = selectFreeTextReply({
        personaId: "custom-sara",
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
        expect(masculineTokens.has(token)).toBe(false);
      }
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test tests/chat-free-text-replies.test.ts`
Expected: FAIL (`Cannot find module '../lib/tarneeb/chat/free-text-replies'`)

- [ ] **Step 3: Implement `FREE_TEXT_REPLIES` and `selectFreeTextReply` in `lib/tarneeb/chat/free-text-replies.ts`**

Author concise, vivid Palestinian lines (`<= 50` chars, `-كو` plural, unique across all 7 voices) for each of `walid`, `jihad`, `layaan`, `hassan`, `rania`, `abdulsalam`, and `humam` covering:
- `praise` (`audience: "partner"` and `audience: "opponent"`)
- `focus` (`audience: "partner"`)
- `taunt` (`audience: "opponent"`, split into `scoreContext: "ahead"` and `scoreContext: "behind_or_tied"`, plus `"partner"` backup if player explicitly named partner)
- `apology` (`audience: "partner"`)
- `greeting` (`audience: "any"`)
- `hurry` (`audience: "any"`)
- `laugh` (`audience: "any"`)
- `tactical` (`audience: "partner"` — verbal table deflections like `"اتركها عليّ، شايف الطاولة 😉"`, `"حاسبتها، لا تشغل بالك 😌"`, `"القرار عالطاولة، اطمئن."`)
- `fallback` (`audience: "any"` — playful table redirects like `"خلّينا بالورق هسا يا {name} 😂"`, `"ركّز باللطشة وبعدين بنحكي 😉"`, `"خلّي الحكي لبعد الجولة."`)

In `selectFreeTextReply`, resolve voice via `resolveDialogueVoiceKey(input.personaId)`, filter by `intent`, `audience` (`line.audience === "any" || line.audience === (input.isPartner ? "partner" : "opponent")`), `scoreContext` (preferring exact `"ahead"` / `"behind_or_tied"` before `"any"`), `{name}` presence (`!line.text.includes("{name}") || input.speakerName !== null`), and non-membership in `recentTexts` (falling back to allowing `recentTexts` only if every candidate was recently used), then substitute `{name}`.

- [ ] **Step 4: Run tests to verify Task 2 passes**

Run: `pnpm test tests/chat-free-text-replies.test.ts`
Expected: PASS

---

### Task 3: Chat Director & Table Integration for Custom Typed Messages

**Files:**
- Modify: `lib/tarneeb/chat/social.ts`
- Modify: `lib/tarneeb/chat/index.ts`
- Modify: `components/tarneeb/table.tsx:614-693`
- Test: `tests/chat-custom-message-flow.test.ts`

**Interfaces:**
- Consumes: `analyzeFreeTextMessage`, `FreeTextIntent`, `FreeTextAddressee`, `FreeTextAnalysis`, `normalizeArabicChatInput` from `lib/tarneeb/chat/free-text.ts`; `selectFreeTextReply`, `FREE_TEXT_REPLIES` from `lib/tarneeb/chat/free-text-replies.ts`
- Produces:
  - Extended `EmojiMomentInput` in `lib/tarneeb/chat/social.ts` with `isCustomText?: boolean`
  - Re-exports in `lib/tarneeb/chat/index.ts`: `analyzeFreeTextMessage`, `normalizeArabicChatInput`, `selectFreeTextReply`, `FREE_TEXT_REPLIES`, and their types
  - Updated `triggerHumanEmote` / `handleSendChatText` in `components/tarneeb/table.tsx` passing `isCustomText: true` for free-text submissions

- [ ] **Step 1: Write the failing end-to-end custom-chat flow tests in `tests/chat-custom-message-flow.test.ts`**

```ts
import { beforeEach, describe, expect, it } from "vitest";
import {
  commitSpokenLine,
  evaluateEmojiMoment,
  resetChatDirector,
  scheduleEmojiReaction,
} from "../lib/tarneeb/chat";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const zero = () => 0;

function makeState(overrides: Partial<MatchState> = {}, personas = ["walid", "hassan", "layaan", "humam"]): MatchState {
  return {
    matchId: "custom-flow-1",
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
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("custom free-text message flow through Chat Director", () => {
  it("guarantees a reply even from reserved partners (layaan/abdulsalam) on trick 1 and uses first name", () => {
    const state = makeState();
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "ركز معي", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2);
    expect(res.category).toBe("contract");
    expect(res.text).not.toContain("وليد خالد");
  });

  it("routes opponent taunts strictly to opponent seats (1 or 3) with score awareness", () => {
    const state = makeState({ scores: { 0: 4, 1: 18 } });
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect([1, 3]).toContain(res.speaker);
    expect(res.category).toBe("teasing");
  });

  it("replies to two consecutive custom messages in the same trick pause without burst-collapse silence", () => {
    const state = makeState();
    const first = scheduleEmojiReaction(
      { state, emoji: "💬", text: "لعيييب", senderId: 0, isCustomText: true },
      zero,
    );
    expect(first).not.toBeNull();
    commitSpokenLine(first!.speaker, first!.category, first!.text, state.round);

    const second = scheduleEmojiReaction(
      { state, emoji: "💬", text: "انتو ضعاف", senderId: 0, isCustomText: true },
      zero,
    );
    expect(second).not.toBeNull();
    expect([1, 3]).toContain(second!.speaker);
  });

  it("never lets an AI hijack or impersonate a real human partner in multiplayer rooms (Review Focus #3)", () => {
    const mpState = makeState();
    mpState.players[2] = { ...mpState.players[2], isHuman: true, personaId: undefined, name: "صديقي" };
    const res = evaluateEmojiMoment(
      { state: mpState, emoji: "💬", text: "ركز معي يا شريك", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(false);
    expect(res.speaker).toBeNull();
  });

  it("deflects tactical suit coaching verbally without mutating MatchState (Review Focus #5)", () => {
    const state = makeState();
    const snapshot = JSON.stringify(state);
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "العب كبة واسحب الطرنيب", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2);
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test tests/chat-custom-message-flow.test.ts`
Expected: FAIL (`res.shouldSpeak` is `false` on reserved partner / opponent taunt routed wrong / burst collapse silences second message)

- [ ] **Step 3: Wire custom free-text handling in `lib/tarneeb/chat/social.ts`, `lib/tarneeb/chat/index.ts`, and `components/tarneeb/table.tsx`**

1. In `lib/tarneeb/chat/social.ts`:
   - Add `isCustomText?: boolean` to `EmojiMomentInput`.
   - Detect custom text mode via `const isCustom = Boolean((input.isCustomText || input.emoji === "💬") && input.text && input.text.trim().length > 0)`.
   - When `isCustom` is `false`, execute the existing quick-emote logic unchanged.
   - When `isCustom` is `true`:
     - Increment `memory.clock += 1` (do NOT abort on `lastEmojiGameClock` burst collapse, and only silence if an `EPIC` game event `recentGame.importance >= 90` fired within `<= 1` clock).
     - Run `const analysis = analyzeFreeTextMessage(input.text!, input.state, input.senderId)`.
     - Filter AI candidate seats (`seat !== senderSeat && !input.state.players[seat]?.isHuman`) according to `analysis.addressee` (`seat` → exact seat; `partner` → `[partnerSeat]`; `opponents` → opposing team seats; `table` → all AI seats). If no AI seat matches (e.g., addressed seat is human), return `silent(importance)`.
     - Score candidates:
       - For `opponents` / `taunt`: `profile.chatFrequency + profile.teasing * 0.5 + profile.excitement * 0.3 + (continuesThread ? 2 : 0) - recencyPenaltyFor(speakerCool)`.
       - Otherwise: `profile.chatFrequency + (isPartner ? 3 : 0) + (continuesThread ? 2 : 0) + (isCurrentTurnSeat && analysis.intent === "hurry" ? 2.5 : 0) + profile.humor * 0.2 - recencyPenaltyFor(speakerCool)`.
     - Compute `responderAhead`: `(responderScore > senderScore) || (responderScore === senderScore && responderRoundTricks > senderRoundTricks)`.
     - Pick first-name via `eligibleSpeakerName(isTargetHuman, input.humanName, rng, 0.5)` (bypassing `NAMED_LINE_COOLDOWN_EVENTS` only when `memory.lastNamedClock < 0` or normal cooldown passes).
     - Map `analysis.intent` to `DialogueCategory`: `praise -> (isPartner ? "partner" : "social")`, `focus -> "contract"`, `taunt -> "teasing"`, `apology -> "partner"`, `greeting -> "greeting"`, `hurry -> "social"`, `laugh -> "humor"`, `tactical -> "contract"`, `fallback -> "social"`.
     - Call `selectFreeTextReply` and return `DirectorResult` (`shouldSpeak: true`, `importance: Math.max(importance, 44)`).
2. Re-export `free-text.ts` and `free-text-replies.ts` public APIs from `lib/tarneeb/chat/index.ts`.
3. In `components/tarneeb/table.tsx`:
   - Extend `triggerHumanEmote(text, emoji, options?: { bypassCooldown?: boolean; isCustomText?: boolean })`, pass `isCustomText: options?.isCustomText` to `scheduleEmojiReaction`, and pass `{ bypassCooldown: true, isCustomText: true }` in `handleSendChatText`.

- [ ] **Step 4: Run full verification suite**

Run: `pnpm check && pnpm test && pnpm lint`
Expected: `pnpm check` 0 errors, all Vitest suites PASS (including all existing `tests/chat-*.test.ts` and the 3 new suites), `pnpm lint` 0 errors.

- [ ] **Step 5: Commit changes (do not push/merge unless requested)**

```bash
git add docs/superpowers/specs/2026-12-27-custom-chat-replies-design.md \
        docs/superpowers/plans/2026-12-27-custom-chat-replies.md \
        lib/tarneeb/chat/free-text.ts \
        lib/tarneeb/chat/free-text-replies.ts \
        lib/tarneeb/chat/social.ts \
        lib/tarneeb/chat/index.ts \
        components/tarneeb/table.tsx \
        tests/chat-free-text-analyzer.test.ts \
        tests/chat-free-text-replies.test.ts \
        tests/chat-custom-message-flow.test.ts
git commit -m "feat(chat): add Arabic free-text intent analyzer and persona replies"
```
