# Custom Free-Text Chat Understanding & Replies — Design Spec

**Date:** 2026-12-27
**Status:** Approved

## 1. Intent & Why

When a human player opens the in-game chat drawer during a Tarneeb match and types a custom Arabic message—such as praising a play (`لعيب`, `لعيييب`, `فنان`, `أنت معلم`), asking their partner to focus (`ركز معي`, `صحصح`), or provoking opponents (`انتو ضعاف`, `ما بتعرفو تلعبو`, `تعلمو اللعب`)—the current chat director treats every custom message as a generic `"💬"` (`"neutral"`) event. As a result, bots either stay silent (due to quiet-persona thresholds or burst collapse) or answer with unrelated generic lines (`"هههه، ضحكتني 😂"`), and opponents never fire back at provocations if the partner wins the speaker score.

We want the table to feel genuinely alive and attentive: bots must understand natural Arabic dialect and stretched letters locally in `< 1ms`, route the message to the right addressee (partner, opponents, a named bot, or the table), and reply in their authentic Palestinian persona voice with awareness of the live score.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Local Arabic Free-Text Analyzer (`lib/tarneeb/chat/free-text.ts`):**
   - Normalize Arabic tashkeel, tatweel, hamza/alif variants, ta-marbuta, alif-maqsura, trailing plural verb alif (`تعلموا -> تعلمو`), and human letter-stretching (`لعيييب -> لعيب`, `انتووو ضعاااف -> انتو ضعاف`) without corrupting natural double letters (`اللعب`, `والله`, `ممتاز`).
   - Extract embedded emojis inside typed text.
   - Detect the intended **Addressee**:
     - Specific seat when named (`يا همام`, `يا رانيا`, or a custom partner's name).
     - Opponents only (`Seats 1 & 3` relative to Seat 0) on plural/opponent taunts and challenges (`انتو ضعاف`, `ما بتعرفو تلعبو`, `تعلمو اللعب`, `بنجيبكم`).
     - Partner only (`Seat 2` relative to Seat 0) on focus/scold requests (`ركز معي`, `صحصح`), tactical card suggestions (`العب كبة`, `اسحب الطرنيب`), explicit `"شريك"`, and default praise/apology.
     - Whole table (partner-prioritized, or current-turn AI prioritized on `"hurry"`) on greetings, laughter, hurry, and general remarks.
   - Classify into **9 table intents** with a `confidence` score (`0..1`) so the boundary remains ready for optional future hybrid extensions:
     `praise`, `focus`, `taunt`, `apology`, `greeting`, `hurry`, `laugh`, `tactical`, `fallback`.
2. **Persona-Authentic, Score-Aware Reply Bank (`lib/tarneeb/chat/free-text-replies.ts`):**
   - Dedicated Palestinian Arabic reply bank across all 7 persona voice libraries (`walid`, `jihad`, `layaan`, `hassan`, `rania`, `abdulsalam`, `humam`), resolved via `resolveDialogueVoiceKey(personaId)` so both catalog personas and evolved Custom Partners inherit matching voices.
   - Score-aware opponent taunt comebacks (`ahead` vs `behind_or_tied`) so opponents leading on points or tricks call out the scoreboard while trailing opponents vow a comeback.
   - First-name substitution (`{name}` via `extractSpokenFirstName`, skipping guest `"أنت"`).
3. **Guaranteed Reply on Typed Custom Messages:**
   - Custom typed messages (`emoji === "💬"` / `isCustomText: true`) bypass quick-emoji burst collapse and quiet-persona speech thresholds (`ليان` and `عبد السلام` reply in their concise, serious character rather than ignoring the player), while still respecting local chat mute, admin moderation, rate limiting, and human-seat boundaries in multiplayer rooms.

### Non-Goals
- No cloud LLM calls, no `Qwen2.5-0.5B` model weights bundled in APK or running on the shared Docker VPS, and no multi-paragraph open-domain conversation outside the card table.

### Anti-Goals
- **Never violate AI card-play fairness:** tactical chat messages (`العب كبة`, `معي شيخ البستوني`) must never alter AI card or bid decisions; they receive only a verbal in-character deflection.
- **Never break gender agreement or Palestinian dialect:** female personas and female custom partners (`rania`, `layaan`) must never emit masculine self-references; bot replies must contain zero `EGYPTIAN_TOKENS`, zero `-كم`/`-يكم` suffixes (use Palestinian `-كو`), max `50` characters per bubble, and zero emojis on `calm`/`serious` lines for `layaan` and `abdulsalam`.
- **Never impersonate human players in multiplayer rooms:** if the addressed seat(s) are human players (`isHuman === true`), no bot may reply in their place.

## 3. Approaches Considered

1. **Local Arabic Intent & Addressee Engine + Score-Aware Persona Replies (Selected):**
   - *Pros:* Works 100% offline (APK & PWA), `< 1ms` classification so the `1200ms` reply reliably lands before the `1250ms` auto-trick advance, zero server RAM/API cost, 100% dialect and gender safety, exposes `confidence` for future extensibility.
   - *Trade-off:* Off-topic non-game sentences receive a playful "keep your eyes on the cards" table fallback rather than open-world Q&A.
2. **Cloud LLM Generation per Message:**
   - *Rejected:* Fails offline on Android APK, `1.5–3s` network latency misses trick transitions, adds recurring API cost and dialect drift.
3. **Hybrid Local Engine + `Qwen2.5-0.5B` Fallback:**
   - *Rejected for now:* `Qwen2.5-0.5B` (~380 MB GGUF / ~650 MB RAM) degrades Levantine dialect quality and risks hallucinations if used for generation, and adds unnecessary weight to the APK or shared CPU VPS compared to deterministic intent rules.

## 4. Architecture & Integration Summary

- **`lib/tarneeb/chat/free-text.ts`:** Pure analyzer (`normalizeArabicChatInput`, `analyzeFreeTextMessage`) handling normalization, negation awareness (`مش لعيب`, `ما بتعرفو`), named-seat matching, addressee routing, and 9-intent scoring.
- **`lib/tarneeb/chat/free-text-replies.ts`:** Structured reply lines per voice key (`FREE_TEXT_REPLIES`) + `selectFreeTextReply` selector enforcing audience (`partner` vs `opponent` vs `any`), live score context (`ahead` vs `behind_or_tied`), `{name}` eligibility, and `recentTexts` deduplication.
- **`lib/tarneeb/chat/social.ts` & `components/tarneeb/table.tsx`:** Extend `EmojiMomentInput` with `isCustomText?: boolean` (auto-detected when `emoji === "💬"` and `text` is non-empty, and explicitly passed from `handleSendChatText`). Keep quick-emote chip behavior 100% unchanged while routing custom text through the free-text analyzer and reply bank, opening normal banter threads so a third seat can occasionally chime in naturally.
