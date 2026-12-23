# Royal Majlis Audio, VFX & Bespoke Art Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the complete «المجلس الفاخر + دراما اللحظات الحاسمة» sensory upgrade across 3 independently shippable PRs: (1) expanded Arabic/tactile soundscape + optional Majlis ambience, (2) 60fps Reanimated/SVG dramatic VFX, and (3) bespoke Pillow-optimized generated art assets for court cards, velvet felt tables, ornate card backs, and royal victory crests.

**Architecture:** Zero new native dependencies. Phase 1 synthesizes 9 MP3 SFX + 1 seamless ambient loop via Python/DSP + `ffmpeg` and wires state-diff sound routing inside `GameProvider` (`lib/tarneeb/game-context.tsx`) so solo, campaign, LAN, and RTC matches all share one consistent audio engine via `expo-audio`. Phase 2 adds pure UI/motion layers (`pointerEvents="none"`) using `react-native-reanimated` and `react-native-svg` driven by pure state helpers in `lib/tarneeb/table-ux.ts`. Phase 3 generates bespoke artwork via `generate_image`, downsizes/optimizes to exact 2x budgets via Pillow, and wires a shared `<TableFeltSurface>` across `GameTable`, `BiddingTableStage`, and `SettingsLivePreview`.

**Tech Stack:** Expo SDK 54, React Native 0.81, React 19, TypeScript, `expo-audio`, `react-native-reanimated`, `react-native-svg`, Vitest, Python 3.12 + Pillow + `ffmpeg` (asset generation scripts).

**Spec:** `docs/superpowers/specs/2026-12-23-royal-majlis-juice-design.md`

---

## Global Constraints

- **Package manager:** `pnpm` only (`pnpm check`, `pnpm lint`, `pnpm build`, `pnpm test`). Never add heavy native graphics/audio libraries (no Skia, no Lottie).
- **Asset size budget:** Total new generated assets across all 3 phases `≤ 750 KB`; optional ambient loop `majlis-ambience.mp3 ≤ 180 KB` (target `≤ 165 KB`); individual SFX `≤ 12–45 KB`; court emblems `≤ 128×128 px` and `≤ 12 KB` each (`≤ 50 KB` total); `felt-grain.png ≤ 45 KB`; `table-watermark.png ≤ 35 KB`; 4 card backs `140×204 px` and `≤ 22 KB` each (`≤ 90 KB` total); `victory-crest.png 160×160 px` and `≤ 30 KB`.
- **Non-blocking visuals & RTL contract:** Every new visual/motion overlay carries `pointerEvents="none"`. Preserve screen-root `direction: "ltr"` and `arabicRow()` (`tests/rtl-direction-contract.test.ts`). Never touch `cornerIndex` or `trumpBadge` (`★`) placement (`tests/table-ux-wave1.test.ts`).
- **Existing test contracts preserved verbatim:** `tests/game-sounds-assets.test.ts` (all 7 original sounds & hook names intact), `tests/image-assets.test.ts`, `tests/table-ux-wave1.test.ts`, `tests/bidding-ux.test.ts` & `tests/unified-bidding-stage.test.ts` (`TRUMP_REVEAL_DELAY_MS = 1000`, `TrumpRevealCard`), `tests/design-tokens.test.ts` (no raw hexes matching `APP_COLORS` tokens), `tests/settings-polish.test.ts`, and `hasCompletePlayerSeats` in `lib/tarneeb/engine.ts`.
- **User preferences respected:** All sounds obey `soundEnabled` & `soundProfile`; `ambientAudioEnabled` defaults to `false` and resets to `false` on `resetSettings`; all animations scale with `animationSpeed` (`motion = 1.25 / 1 / 0.72`).
- **Delivery cadence:** 3 independent PRs (`Phase 1` → `Phase 2` → `Phase 3`), each passing full verification (`pnpm check && pnpm lint && pnpm build && pnpm test`), merged to `main`, deployed to `https://tarneb.duckdns.org`, and live-verified on `360×800` with `0` console errors before starting the next phase.

---

## Review Focus

1. **Cold hydration & saved-match resume silence:** Hydrating a saved mid-round match or applying an initial network state snapshot must NOT trigger stale bid, trump-reveal, card-play, trick, or match-end sounds — verified by Task 4 tests on `resolveStateTransitionSounds`.
2. **Safe playback & optional `playbackRate` fallback:** Rapid consecutive plays or platforms where setting `playbackRate` / `setPlaybackRate` is unsupported or throws must degrade cleanly without unhandled promise rejections — verified by Task 2 tests in `tests/sound-playback.test.ts`.
3. **Ambient loop lifecycle (mute, background, unmount, reset):** Turning `soundEnabled` OFF, toggling `ambientAudioEnabled` OFF, resetting settings, or moving the app/tab to background (`AppState !== "active"` / `document.hidden`) must pause `majlis-ambience.mp3` immediately and resume only when active & enabled — verified by Task 2 & Task 3 tests.
4. **Simultaneous match-end + `LevelUpModal` sequencing & dismissal cleanup:** When match completion triggers `LevelUpModal` on the same render, `playLevelUp()` must defer by `1500ms` and cancel cleanly if the modal is dismissed early, while `RoundResult` victory particles wait until `!celebration` — verified by Task 4 & Task 6 tests.
5. **Court-card emblems & generated card backs across all card sizes and face colors:** `A / K / Q / J` emblems and artwork card backs must never obscure `cornerIndex`, `trumpBadge` (`★`), or `disabledOverlay` across `compact` / full cards, `emblemSize: "small" | "medium" | "large"`, and both `ivory` and `white` faces — verified by Task 8 & Task 9 tests.

---

## File Structure

### Phase 1 — Rich Arabic Soundscape & Majlis Ambience (PR #1)
- Create: `scripts/generate-game-sounds.py` — reproducible DSP/Karplus-Strong + `ffmpeg` generator for all 10 new MP3 assets
- Create: `assets/sounds/card-slam.mp3`, `trump-cut.mp3`, `bid-raise.mp3`, `bid-pass.mp3`, `trump-reveal.mp3`, `trick-loss.mp3`, `match-victory.mp3`, `match-defeat.mp3`, `level-up.mp3`, `majlis-ambience.mp3`
- Create: `lib/tarneeb/sound-events.ts` — pure state-transition sound classifier (`resolveStateTransitionSounds`) and level-up deferral helper (`shouldDeferLevelUpSound`)
- Create: `tests/sound-events.test.ts` — unit tests for state-diff routing, hydration silence, trump-reveal deduplication, and match-end + level-up delay policy
- Modify: `assets/sounds/ATTRIBUTION.md` — document generated sound assets
- Modify: `lib/tarneeb/sound-playback.ts` — add optional `playbackRate` safe-setter support + `syncLoopingPlayer` helper
- Modify: `lib/tarneeb/use-game-sounds.ts` — load all 10 new assets, expose 9 new callbacks, manage ambient loop with `AppState` / `document.visibilitychange`, extend `useWebAudioUnlock`
- Modify: `lib/tarneeb/types.ts` — add `ambientAudioEnabled: boolean` to `GameSettings`
- Modify: `lib/tarneeb/engine.ts` — add `ambientAudioEnabled: false` to `DEFAULT_SETTINGS`
- Modify: `lib/tarneeb/storage.ts` — sanitize & persist `ambientAudioEnabled` (default `false`)
- Modify: `lib/tarneeb/game-context.tsx` — wire state-driven audio observer (`resolveStateTransitionSounds`), pass `settings.ambientAudioEnabled`, expose `playLevelUp`, remove duplicate ad-hoc `playCard` calls where state observer handles all modes
- Modify: `components/tarneeb/level-up-modal.tsx` — trigger `playLevelUp()` with `1500ms` deferral + cleanup when `matchWinner` is active
- Modify: `app/(tabs)/settings.tsx` — add «أجواء المجلس الهادئة» toggle inside dimmed `!settings.soundEnabled` container
- Modify: `tests/game-sounds-assets.test.ts`, `tests/sound-playback.test.ts`, `tests/settings-polish.test.ts`, `tests/tarneeb-engine.test.ts`

### Phase 2 — Dramatic Visual & Motion VFX (PR #2)
- Create: `components/tarneeb/celebration-particles.tsx` — lightweight Reanimated particle burst (`victory` | `levelUp` | `contract13`)
- Create: `tests/table-vfx-wave2.test.ts` — unit & contract tests for `getActiveTrickStreak`, `getTrumpRevealMode`, `CelebrationParticles`, `TrumpCutImpact`, `FloatingTrickGain`, and leader badge
- Modify: `lib/tarneeb/table-ux.ts` — add `getActiveTrickStreak(tricks)` and `getTrumpRevealMode(bidderSeat, matchMode)` pure helpers
- Modify: `components/tarneeb/table.tsx` — add `TrumpRevealBurst` (full bloom+glide for human/network, crest-flash only for AI bidder), `TrumpCutImpact` (dual ring + 6 sparks + `±2.5px` trick-area micro-thump), `FloatingTrickGain` (`+1` glide to winner), Trick Leader `◈` chip, and Hot-Streak (`>= 3`) warm aura
- Modify: `app/(tabs)/index.tsx` — mount `CelebrationParticles` on `RoundResult` gated on `showVictoryParticles && !celebration`
- Modify: `components/tarneeb/level-up-modal.tsx` — mount `CelebrationParticles` (`variant="levelUp"`) behind modal card

### Phase 3 — Bespoke Generated Royal Art Assets (PR #3)
- Create: `assets/images/cards/court-ace.png`, `court-king.png`, `court-queen.png`, `court-jack.png` — 4 transparent royal Arabesque court emblems (`≤ 128×128 px`, `≤ 12 KB` each)
- Create: `assets/images/cards/back-emerald.jpg`, `back-arabesque.jpg`, `back-sadu.jpg`, `back-palace.jpg` — 4 generated ornate card backs (`140×204 px`, `≤ 22 KB` each)
- Create: `assets/images/table/felt-grain.png` (`≤ 45 KB`) and `assets/images/table/table-watermark.png` (`≤ 35 KB`)
- Create: `assets/images/badges/victory-crest.png` (`160×160 px`, `≤ 30 KB`)
- Create: `components/tarneeb/table-felt-surface.tsx` — shared `pointerEvents="none"` velvet grain + SVG `<RadialGradient>` spotlight/vignette + optional `showWatermark` medallion
- Create: `lib/tarneeb/card-art.ts` — typed static `require()` registries for court emblems (`getCourtEmblemAsset(rank)`) and card back art (`getCardBackArtAsset(key)`)
- Create: `tests/royal-art-assets.test.ts` — dimensions/size budgets + integration contract tests for court cards, card backs, `<TableFeltSurface>`, and victory crest
- Modify: `components/tarneeb/card.tsx` — render court emblem layer in `PlayingCard` (respecting `compact`, `emblemSize`, `ivory`/`white`) and generated artwork in `CardBack` (with gold border & `ط` medallion)
- Modify: `components/tarneeb/table.tsx` — replace flat felt interior with `<TableFeltSurface pack={pack} showWatermark />` + wood frame sheen
- Modify: `components/tarneeb/bidding-table-stage.tsx` — mount `<TableFeltSurface pack={pack} showWatermark={false} />` + wood frame sheen
- Modify: `components/tarneeb/settings-live-preview.tsx` — mount `<TableFeltSurface pack={pack} showWatermark={false} />`
- Modify: `components/tarneeb/level-up-modal.tsx` — replace `🎉`/`⭐` text with `victory-crest.png`
- Modify: `app/(tabs)/index.tsx` — render `victory-crest.png` crest header on `RoundResult` when `isMatchVictory`
- Modify: `tests/image-assets.test.ts` — enforce dimension & byte-size budgets for all new image directories

---

## PHASE 1 — Rich Arabic Soundscape & Majlis Ambience (PR #1)

### Task 1: Generate the 10 Audio Assets & Extend Asset Budget Tests

**Files:**
- Create: `scripts/generate-game-sounds.py`
- Create: `assets/sounds/card-slam.mp3`, `assets/sounds/trump-cut.mp3`, `assets/sounds/bid-raise.mp3`, `assets/sounds/bid-pass.mp3`, `assets/sounds/trump-reveal.mp3`, `assets/sounds/trick-loss.mp3`, `assets/sounds/match-victory.mp3`, `assets/sounds/match-defeat.mp3`, `assets/sounds/level-up.mp3`, `assets/sounds/majlis-ambience.mp3`
- Modify: `assets/sounds/ATTRIBUTION.md`
- Test: `tests/game-sounds-assets.test.ts`

**Interfaces:**
- Consumes: none (standalone asset generation)
- Produces: 10 validated MP3 files under `assets/sounds/` matching the exact filenames and byte ceilings in Spec §4.1 (`card-slam.mp3 ≤ 20KB`, `trump-cut.mp3 ≤ 25KB`, `bid-raise.mp3 ≤ 15KB`, `bid-pass.mp3 ≤ 12KB`, `trump-reveal.mp3 ≤ 28KB`, `trick-loss.mp3 ≤ 18KB`, `match-victory.mp3 ≤ 45KB`, `match-defeat.mp3 ≤ 32KB`, `level-up.mp3 ≤ 25KB`, `majlis-ambience.mp3 ≤ 180KB`)

- [ ] **Step 1: Add failing asset existence and size-budget tests to `tests/game-sounds-assets.test.ts`**

Add a `describe("مكتبة أصوات المجلس التفاعلية")` block verifying every one of the 10 new MP3 files exists, is `> 1024` bytes, starts with valid MP3/ID3 frame bytes, and stays within its exact byte budget from Spec §4.1 (and total new audio `≤ 380 KB`). Keep the existing two tests completely untouched.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/game-sounds-assets.test.ts`
Expected: FAIL because the 10 new MP3 files do not exist yet.

- [ ] **Step 3: Ensure `ffmpeg` is available and implement `scripts/generate-game-sounds.py`**

Install `ffmpeg` if absent (`sudo apt-get update && sudo apt-get install -y ffmpeg`). Implement a pure-Python deterministic DSP script (`math`, `wave`, `struct`, `random`, `subprocess`) using Karplus-Strong plucked oud/qanun strings (Arabic Hijaz/Bayati-friendly intervals), filtered noise bursts + wooden low-pass body resonances for card/pass foley, gentle fade-in/fade-out anti-click envelopes, peak normalization (`-1 dBFS`), and seamless cross-fade loop assembly for `majlis-ambience.mp3` (`~18s`, encoded at `48–64 kbps` MP3; SFX at `64–96 kbps` mono MP3). Run `python3 scripts/generate-game-sounds.py` and document the synthesized assets in `assets/sounds/ATTRIBUTION.md`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/game-sounds-assets.test.ts`
Expected: PASS (all 10 new MP3 files exist, non-empty, within strict byte budgets).

- [ ] **Step 5: Commit**

```bash
git add scripts/generate-game-sounds.py assets/sounds/ tests/game-sounds-assets.test.ts
git commit -m "feat(audio): generate 9 interactive SFX and optional majlis ambience loop"
```

---

### Task 2: Expand `sound-playback.ts` and `use-game-sounds.ts` (SFX + Ambient Loop Lifecycle)

**Files:**
- Modify: `lib/tarneeb/sound-playback.ts`
- Modify: `lib/tarneeb/use-game-sounds.ts`
- Test: `tests/sound-playback.test.ts`, `tests/game-sounds-assets.test.ts`

**Interfaces:**
- Consumes: all 17 audio files in `assets/sounds/` (7 existing + 10 from Task 1)
- Produces:
  - `lib/tarneeb/sound-playback.ts`:
    - `replayPlayerSound(player: ReplayablePlayer, volume: number, playbackRate?: number): void`
    - `syncLoopingPlayer(player: LoopingPlayer, shouldPlay: boolean, volume: number): void`
  - `lib/tarneeb/use-game-sounds.ts`:
    - `useGameSounds(enabled: boolean, profile: SoundProfile, ambientEnabled?: boolean)` returning `{ playShuffle, playCard, playCardSlam, playTrumpCut, playBidRaise, playBidPass, playTrumpReveal, playTrick, playTrickLoss, playTimerAlert, playContractSuccess, playContractFailure, playBubblePop, playMatchVictory, playMatchDefeat, playLevelUp }`

- [ ] **Step 1: Add failing tests in `tests/sound-playback.test.ts` and `tests/game-sounds-assets.test.ts`**

In `tests/sound-playback.test.ts`:
- Test `replayPlayerSound(player, 0.7, 1.15)` applies `playbackRate` when `setPlaybackRate` exists, and still plays cleanly without throwing when `setPlaybackRate` throws or is undefined (Review Focus #2).
- Test `syncLoopingPlayer(player, true, 0.2)` sets `loop = true`, `volume = 0.2`, and calls `play()`; calling `syncLoopingPlayer(player, false, 0.2)` calls `pause()` cleanly without throwing (Review Focus #3).
In `tests/game-sounds-assets.test.ts`:
- Assert `use-game-sounds.ts` requires all 10 new MP3 files, includes all interactive players in `useWebAudioUnlock`, computes ascending `playbackRate` (`0.94..1.24`) in `playBidRaise(bid)`, and pauses ambient playback on `AppState` background or `document.hidden`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/sound-playback.test.ts tests/game-sounds-assets.test.ts`
Expected: FAIL (`syncLoopingPlayer` not exported, new hooks/imports missing).

- [ ] **Step 3: Implement playback helpers and expand `useGameSounds`**

- In `lib/tarneeb/sound-playback.ts`: extend `ReplayablePlayer` with optional `setPlaybackRate?(rate: number): void` and `playbackRate?: number`, apply `playbackRate` inside its own `try/catch` in `replayPlayerSound`, and export `LoopingPlayer` + `syncLoopingPlayer`.
- In `lib/tarneeb/use-game-sounds.ts`:
  - Keep existing 7 `require()` lines and `playTrick = useCallback(() => replay(trickPlayer, enabled, profile), ...)` exact syntax for contract compatibility.
  - Add the 10 new `require()` calls and `useAudioPlayer` hooks.
  - Include all interactive players (excluding the ambient loop when `ambientEnabled` is false) in `useWebAudioUnlock` without fixed hardcoded dependency indices so every player unlocks cleanly on first user gesture.
  - Implement `playBidRaise(bid?: number)` computing `rate = bid ? Math.min(1.24, Math.max(0.94, 0.94 + (bid - 7) * 0.05)) : 1`.
  - Track foreground state (`AppState` listener + web `document.addEventListener("visibilitychange", ...)`), compute `ambientVolume = SOUND_VOLUME[profile] * 0.28` (`~0.12..0.27`), sync ambient player via `syncLoopingPlayer(ambientPlayer, enabled && ambientEnabled && isForeground, ambientVolume)`, and pause on unmount cleanup.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/sound-playback.test.ts tests/game-sounds-assets.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/sound-playback.ts lib/tarneeb/use-game-sounds.ts tests/sound-playback.test.ts tests/game-sounds-assets.test.ts
git commit -m "feat(audio): expand useGameSounds with 9 SFX callbacks and lifecycle-safe ambient loop"
```

---

### Task 3: Add `ambientAudioEnabled` Setting, Persistence, and Settings UI Toggle

**Files:**
- Modify: `lib/tarneeb/types.ts`
- Modify: `lib/tarneeb/engine.ts`
- Modify: `lib/tarneeb/storage.ts`
- Modify: `app/(tabs)/settings.tsx`
- Test: `tests/settings-polish.test.ts`, `tests/tarneeb-engine.test.ts`

**Interfaces:**
- Consumes: `GameSettings` (`lib/tarneeb/types.ts`), `DEFAULT_SETTINGS` (`lib/tarneeb/engine.ts`)
- Produces: `GameSettings.ambientAudioEnabled: boolean` (default `false`, sanitized in `loadStoredSettings`, reset to `false` on `resetSettings`, toggled in Settings Audio tab)

- [ ] **Step 1: Add failing tests for `ambientAudioEnabled` default, storage sanitization, and Settings UI**

- In `tests/tarneeb-engine.test.ts`: assert `DEFAULT_SETTINGS.ambientAudioEnabled === false`.
- In `tests/settings-polish.test.ts`: assert `settings.tsx` renders `label="أجواء المجلس الهادئة"` inside the `!settings.soundEnabled && styles.subControlDisabled` wrapper and updates `ambientAudioEnabled` (Review Focus #3).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/tarneeb-engine.test.ts tests/settings-polish.test.ts`
Expected: FAIL (`ambientAudioEnabled` missing).

- [ ] **Step 3: Implement `ambientAudioEnabled` across `types.ts`, `engine.ts`, `storage.ts`, and `settings.tsx`**

- Add `ambientAudioEnabled: boolean;` to `GameSettings` (`lib/tarneeb/types.ts`).
- Add `ambientAudioEnabled: false,` to `DEFAULT_SETTINGS` (`lib/tarneeb/engine.ts`).
- Parse `const ambientAudioEnabled = typeof parsed.ambientAudioEnabled === "boolean" ? parsed.ambientAudioEnabled : false;` and include it in the returned object in `loadStoredSettings` (`lib/tarneeb/storage.ts`).
- Add `<ToggleRow label="أجواء المجلس الهادئة" description="نغم عود هادئ جدًا يضفي دفء المجلس في الخلفية؛ متوقف افتراضيًا." value={settings.ambientAudioEnabled} onChange={(ambientAudioEnabled) => updateSettings({ ambientAudioEnabled })} />` inside the `!settings.soundEnabled && styles.subControlDisabled` block in `app/(tabs)/settings.tsx`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/tarneeb-engine.test.ts tests/settings-polish.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/types.ts lib/tarneeb/engine.ts lib/tarneeb/storage.ts app/'(tabs)'/settings.tsx tests/tarneeb-engine.test.ts tests/settings-polish.test.ts
git commit -m "feat(settings): add opt-in ambientAudioEnabled setting with dimmed sub-control"
```

---

### Task 4: Pure State-Driven Sound Router + `GameProvider` / `LevelUpModal` Wiring + Phase 1 Ship (PR #1)

**Files:**
- Create: `lib/tarneeb/sound-events.ts`
- Modify: `lib/tarneeb/game-context.tsx`
- Modify: `components/tarneeb/level-up-modal.tsx`
- Test: `tests/sound-events.test.ts`

**Interfaces:**
- Consumes: `MatchState`, `Suit`, `Seat`, `GameSettings.ambientAudioEnabled` (Task 3), `teamOf` (`lib/tarneeb/engine.ts`), `useGameSounds` callbacks (Task 2)
- Produces:
  - `lib/tarneeb/sound-events.ts`:
    - `export type SoundCue = { type: "bidRaise"; bid: number } | { type: "bidPass" } | { type: "trumpReveal" } | { type: "cardPlay" } | { type: "cardSlam" } | { type: "trumpCut" } | { type: "trickWin" } | { type: "trickLoss" } | { type: "matchVictory" } | { type: "matchDefeat" }`
    - `export function resolveStateTransitionSounds(prev: MatchState | null, next: MatchState, context: { hydrated: boolean; prevPendingTrumpSuit: Suit | null; nextPendingTrumpSuit: Suit | null; lastRevealedRoundKey: string | null }): { cues: SoundCue[]; nextRevealedRoundKey: string | null }`
    - `export const LEVEL_UP_WITH_MATCH_END_DELAY_MS = 1500;`
    - `export function shouldDeferLevelUpSound(phase: MatchState["phase"], scores: MatchState["scores"], targetScore: number): boolean`
  - `lib/tarneeb/game-context.tsx`: exposes `playLevelUp: () => void` on `GameContextValue`

- [ ] **Step 1: Write failing unit tests in `tests/sound-events.test.ts`**

Cover all state transitions and Review Focus #1 & #4:
- Cold hydration (`hydrated: false` or `prev === null`) returns `{ cues: [] }` even when `next` is mid-round, has `lastTrick`, or is on `roundResult` with a `matchWinner` (Review Focus #1).
- New bid `bid: 9` emits `{ type: "bidRaise", bid: 9 }`; `bid: null` emits `{ type: "bidPass" }`.
- AI `pendingTrump` appearing emits `{ type: "trumpReveal" }` and records `nextRevealedRoundKey = "${matchId}-${round}"`; subsequent commit of `bidding.trumpSuit` in the same round does NOT emit a second `trumpReveal`.
- Human/network `bidding.trumpSuit` committing directly (no `pendingTrump`) emits `{ type: "trumpReveal" }` once.
- Card play priority: trump cut (`trumpSuit && card.suit === trumpSuit && leadSuit && leadSuit !== trumpSuit`) → `trumpCut`; Ace/King or non-cut trump → `cardSlam`; regular card → `cardPlay` (including the 4th card that moves into `lastTrick.plays`).
- New `lastTrick` emits `trickWin` when `teamOf(winnerId) === 0`, else `trickLoss`.
- Entering `roundResult` with `scores[0] >= targetScore` emits `matchVictory`; `scores[1] >= targetScore` emits `matchDefeat`; non-final round emits neither.
- `shouldDeferLevelUpSound("roundResult", { 0: 31, 1: 12 }, 31) === true`, while mid-match returns `false`.
- Source contract test on `components/tarneeb/level-up-modal.tsx` asserting `playLevelUp` is scheduled with `LEVEL_UP_WITH_MATCH_END_DELAY_MS` when `shouldDeferLevelUpSound(...)` is true and cleared in `useEffect` cleanup (`clearTimeout`) (Review Focus #4).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/sound-events.test.ts`
Expected: FAIL (`sound-events.ts` does not exist yet).

- [ ] **Step 3: Implement `lib/tarneeb/sound-events.ts` and wire `game-context.tsx` + `level-up-modal.tsx`**

- Implement `resolveStateTransitionSounds` and `shouldDeferLevelUpSound` in `lib/tarneeb/sound-events.ts`.
- In `lib/tarneeb/game-context.tsx`:
  - Pass `settings.ambientAudioEnabled` to `useGameSounds(settings.soundEnabled, settings.soundProfile, settings.ambientAudioEnabled)`.
  - Run a single state-diff `useEffect` tracking `prevAudioStateRef`, `prevPendingTrumpRef`, and `lastRevealedRoundKeyRef` that calls `resolveStateTransitionSounds(...)` and dispatches each cue to the matching `sounds.*` callback (keeping existing `playContractSuccess` / `playContractFailure` on decisive trick with a `180ms` offset when `trumpCut` fired on the same transition, and clearing that timer on cleanup).
  - Remove the redundant direct `sounds.playCard()` calls in `playHumanCard`, AI play timeout, and `playNetworkCard` so every card play fires exactly once with the right tier (`cardPlay` / `cardSlam` / `trumpCut`).
  - Expose `playLevelUp: sounds.playLevelUp` on `GameContextValue`.
- In `components/tarneeb/level-up-modal.tsx`:
  - Trigger `playLevelUp()` inside the existing celebration `useEffect` — immediately when `!shouldDeferLevelUpSound(state.phase, state.scores, state.targetScore)`, or via `setTimeout(..., LEVEL_UP_WITH_MATCH_END_DELAY_MS)` cleared on unmount/dismissal when a match just ended.

- [ ] **Step 4: Run full verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: 0 TypeScript errors, 0 lint errors, clean build, all tests PASS.

- [ ] **Step 5: Commit, ship PR #1, deploy live, and verify on `360×800`**

- Commit changes on branch `feat/phase1-royal-soundscape`, push, open PR, wait for `verify` CI, squash-merge to `main`, watch live deploy on `https://tarneb.duckdns.org`.
- Run browser subagent (`Model: "flash"`) on `https://tarneb.duckdns.org/?nocache=phase1` at `360×800`: verify Settings → «الصوت» shows «أجواء المجلس الهادئة» OFF by default and dimmed when «المؤثرات الصوتية» is OFF; toggle it ON, enter a quick match, complete bidding/trump/1 trick, verify 0 console/page errors, and inspect screenshots via `view_file`.

---

## PHASE 2 — Dramatic Visual & Motion VFX (PR #2)

### Task 5: Pure VFX State Helpers (`getActiveTrickStreak` & `getTrumpRevealMode`)

**Files:**
- Modify: `lib/tarneeb/table-ux.ts`
- Test: `tests/table-vfx-wave2.test.ts`

**Interfaces:**
- Consumes: `TrickLogEntry`, `Team`, `Seat`, `MatchMode` (`lib/tarneeb/types.ts`), `teamOf` (`lib/tarneeb/engine.ts`)
- Produces:
  - `export interface TrickStreakState { team: Team; count: number; isHot: boolean }`
  - `export function getActiveTrickStreak(tricks: ReadonlyArray<{ winnerId: Seat }>): TrickStreakState | null`
  - `export type TrumpRevealMode = "full-burst" | "crest-flash"`
  - `export function getTrumpRevealMode(bidderSeat: Seat | null, matchMode: MatchMode): TrumpRevealMode`

- [ ] **Step 1: Write failing tests in `tests/table-vfx-wave2.test.ts`**

- `getActiveTrickStreak([])` → `null`.
- `[seat0, seat2]` (team 0 × 2) → `{ team: 0, count: 2, isHot: false }`.
- `[seat1, seat0, seat2, seat0]` (team 0 × 3 at tail) → `{ team: 0, count: 3, isHot: true }`.
- `[seat0, seat2, seat0, seat3]` (broken by team 1) → `{ team: 1, count: 1, isHot: false }`.
- `getTrumpRevealMode(0, "solo")` → `"full-burst"` (human chose trump).
- `getTrumpRevealMode(2, "solo")` → `"crest-flash"` (AI already showed `TrumpRevealCard`).
- `getTrumpRevealMode(2, "localRoom")` → `"full-burst"` (network round).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-vfx-wave2.test.ts`
Expected: FAIL (`getActiveTrickStreak` and `getTrumpRevealMode` not exported).

- [ ] **Step 3: Implement both helpers in `lib/tarneeb/table-ux.ts`**

Walk `tricks` backward from the last entry counting consecutive `teamOf(winnerId) === lastTeam`; `isHot = count >= 3`. In `getTrumpRevealMode`, return `"crest-flash"` only when `matchMode === "solo" && bidderSeat !== null && bidderSeat !== 0`, otherwise `"full-burst"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/table-vfx-wave2.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/table-ux.ts tests/table-vfx-wave2.test.ts
git commit -m "feat(vfx): add pure trick streak and trump reveal mode helpers"
```

---

### Task 6: Shared `CelebrationParticles` Component + `RoundResult` & `LevelUpModal` Integration

**Files:**
- Create: `components/tarneeb/celebration-particles.tsx`
- Modify: `app/(tabs)/index.tsx`
- Modify: `components/tarneeb/level-up-modal.tsx`
- Test: `tests/table-vfx-wave2.test.ts`

**Interfaces:**
- Consumes: `AnimationSpeed` (`lib/tarneeb/types.ts`), `APP_COLORS` (`lib/tarneeb/theme-tokens.ts`), `useProgression` (`celebration`)
- Produces:
  - `export type CelebrationVariant = "victory" | "levelUp" | "contract13"`
  - `export function CelebrationParticles(props: { active: boolean; variant: CelebrationVariant; animationSpeed?: AnimationSpeed; triggerKey?: string }): JSX.Element | null`

- [ ] **Step 1: Add failing contract tests in `tests/table-vfx-wave2.test.ts`**

- Verify `CelebrationParticles` uses `pointerEvents="none"`, deterministic 18-particle burst (`✦`, `♠`, `♥`, `♣`, `♦`, gold dots), single-shot `~1800ms * motion` Reanimated trajectory (no infinite loop), and respects `APP_COLORS` tokens (`tests/design-tokens.test.ts`).
- Verify `app/(tabs)/index.tsx` mounts `<CelebrationParticles` on `RoundResult` gated by `active={showVictoryParticles && !celebration}` (Review Focus #4), where `showVictoryParticles` is true on `isMatchVictory` or `(summary.bid === 13 && summary.madeContract && summary.bidderTeam === 0)`.
- Verify `components/tarneeb/level-up-modal.tsx` mounts `<CelebrationParticles active={Boolean(celebration)} variant="levelUp"` behind the modal card.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-vfx-wave2.test.ts`
Expected: FAIL (`celebration-particles.tsx` missing).

- [ ] **Step 3: Implement `components/tarneeb/celebration-particles.tsx` and wire `index.tsx` + `level-up-modal.tsx`**

- Build 18 deterministic Reanimated particle items (radial fountain + gentle gravity drift + fade out over `1800ms * motion`) inside an absolute `pointerEvents="none"` overlay that mounts only while active/animating and resets on `triggerKey`.
- Mount in `RoundResult` (`app/(tabs)/index.tsx`) consuming `const { celebration } = useProgression()` so victory particles wait until `!celebration`, and mount in `LevelUpModal` (`components/tarneeb/level-up-modal.tsx`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/table-vfx-wave2.test.ts tests/design-tokens.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/celebration-particles.tsx app/'(tabs)'/index.tsx components/tarneeb/level-up-modal.tsx tests/table-vfx-wave2.test.ts
git commit -m "feat(vfx): add royal CelebrationParticles for match victory, 13-bid sweeps, and level-up"
```

---

### Task 7: Table Dramatic VFX (`TrumpRevealBurst`, `TrumpCutImpact`, `FloatingTrickGain`, Leader Chip & Hot Streak) + Phase 2 Ship (PR #2)

**Files:**
- Modify: `components/tarneeb/table.tsx`
- Test: `tests/table-vfx-wave2.test.ts`, `tests/table-ux-wave1.test.ts`, `tests/bidding-ux.test.ts`, `tests/unified-bidding-stage.test.ts`

**Interfaces:**
- Consumes: `getActiveTrickStreak`, `getTrumpRevealMode` (`lib/tarneeb/table-ux.ts`)
- Produces: internal memoized `TrumpRevealBurst`, `TrumpCutImpact`, `FloatingTrickGain` components inside `components/tarneeb/table.tsx` + `isLeader` and `isHotStreak` props on `PlayerSeat`

- [ ] **Step 1: Add failing contract tests in `tests/table-vfx-wave2.test.ts`**

Verify in `components/tarneeb/table.tsx`:
- `TrumpRevealBurst` consumes `getTrumpRevealMode(state.bidding.highestBidder, state.matchMode)`, triggers once per `${state.matchId}-${state.round}-${trump}`, skips center bloom when mode is `"crest-flash"`, and pulses the top `crestShield` with a golden flash (`crestFlashStyle`).
- `TrumpCutImpact` renders dual expanding shockwave rings + 6 radial diamond sparks on `isTrumpCut` inside `TrickCard` and triggers a subtle `±2.5px` (`180ms * motion`) micro-thump on `trickArea`.
- `FloatingTrickGain` displays `+1` gliding from trick center toward `state.lastTrick.winnerId` (`pointerEvents="none"`).
- `PlayerSeat` renders subtle leader chip `◈` when `isLeader` (`state.phase === "playing" && state.trick.leaderId === seat`) and warm hot-streak pulse halo when `isHotStreak` (`streak?.isHot && teamOf(seat) === streak.team`), preserving all `tests/table-ux-wave1.test.ts` elevation/zIndex rules.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-vfx-wave2.test.ts`
Expected: FAIL because new VFX components are not yet in `table.tsx`.

- [ ] **Step 3: Implement all 5 VFX additions in `components/tarneeb/table.tsx`**

Implement `TrumpRevealBurst` (`top: "20%"`, `pointerEvents="none"`), `TrumpCutImpact` (dual ring + 6 sparks + `trickArea` Reanimated `translateX` micro-thump triggered by `trumpCutPulseKey`), `FloatingTrickGain` (`+1` pill animating toward seat `0/1/2/3`), leader chip `◈` (next to name row, never exceeding `nameRowSide` budget), and hot-streak warm halo ring (no Android `elevation` on ring layers per `tests/table-ux-wave1.test.ts`).

- [ ] **Step 4: Run full verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: 0 TypeScript errors, 0 lint errors, clean build, all tests PASS (including `table-ux-wave1`, `bidding-ux`, `unified-bidding-stage`, `design-tokens`).

- [ ] **Step 5: Ship PR #2, deploy live, and verify on `360×800`**

- Commit, push branch `feat/phase2-dramatic-vfx`, open PR, wait for `verify` CI, squash-merge to `main`, watch live deploy on `https://tarneb.duckdns.org`.
- Run browser subagent (`Model: "flash"`) on `https://tarneb.duckdns.org/?nocache=phase2` at `360×800`: bid & select trump as human (verify `TrumpRevealBurst` + leader `◈` badge), play tricks (verify `+1` floating trick gain, trump cut impact when triggered, clean zero overlap on `360×800`, 0 console errors), and inspect screenshots via `view_file`.

---

## PHASE 3 — Bespoke Generated Royal Art Assets (PR #3)

### Task 8: Generate & Optimize All 11 Bespoke Artwork Assets + Asset Budget Tests

**Files:**
- Create: `assets/images/cards/court-ace.png`, `assets/images/cards/court-king.png`, `assets/images/cards/court-queen.png`, `assets/images/cards/court-jack.png`
- Create: `assets/images/cards/back-emerald.jpg`, `assets/images/cards/back-arabesque.jpg`, `assets/images/cards/back-sadu.jpg`, `assets/images/cards/back-palace.jpg`
- Create: `assets/images/table/felt-grain.png`, `assets/images/table/table-watermark.png`
- Create: `assets/images/badges/victory-crest.png`
- Create: `lib/tarneeb/card-art.ts`
- Modify: `tests/image-assets.test.ts`
- Test: `tests/image-assets.test.ts`

**Interfaces:**
- Consumes: `Rank`, `CardBackKey` (`lib/tarneeb/types.ts` / `lib/tarneeb/themes.ts`)
- Produces:
  - `lib/tarneeb/card-art.ts`:
    - `export function getCourtEmblemAsset(rank: Rank): ImageSourcePropType | null` (returns asset for `14 | 13 | 12 | 11`, else `null`)
    - `export function getCardBackArtAsset(pattern: CardBackKey): ImageSourcePropType | null` (returns generated art for `"emerald" | "arabesque" | "sadu" | "palace"`, else `null`)
    - `export const TABLE_FELT_GRAIN_ASSET: ImageSourcePropType`
    - `export const TABLE_WATERMARK_ASSET: ImageSourcePropType`
    - `export const VICTORY_CREST_ASSET: ImageSourcePropType`

- [ ] **Step 1: Add failing asset dimension and byte-budget tests to `tests/image-assets.test.ts`**

Verify using existing `pngDimensions` & `jpegDimensions` helpers:
- 4 court emblems under `assets/images/cards/court-*.png`: each `≤ 128×128 px`, each `≤ 12 KB`, combined `≤ 50 KB`.
- 4 card backs under `assets/images/cards/back-*.jpg`: each `≤ 140×204 px`, each `≤ 22 KB`, combined `≤ 90 KB`.
- `assets/images/table/felt-grain.png`: `≤ 256×256 px`, `≤ 45 KB`; `assets/images/table/table-watermark.png`: `≤ 256×256 px`, `≤ 35 KB`.
- `assets/images/badges/victory-crest.png`: `≤ 160×160 px`, `≤ 30 KB`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/image-assets.test.ts`
Expected: FAIL because the new art files do not exist yet.

- [ ] **Step 3: Generate artwork with `generate_image`, visually inspect each asset, optimize with Pillow, and create `lib/tarneeb/card-art.ts`**

- Call `generate_image` to create bespoke royal Arabic artwork for:
  1. 4 royal court emblems (`court-king` ornate Arabic crown, `court-queen` Andalusian crescent-jewel diadem, `court-jack` 8-point Arabesque knight star, `court-ace` circular golden-filigree laurel wreath) on clean solid backdrop → use Pillow to extract clean alpha transparency (preserving anti-aliased gold/filigree edges), trim, resize to `128×128 px`, quantize/optimize PNG (`≤ 12 KB` each).
  2. 4 ornate card backs (`back-emerald` royal emerald & gold filigree, `back-arabesque` warm desert terracotta & turquoise arabesque, `back-sadu` traditional Levantine/Arabian Sadu geometric weave, `back-palace` midnight/indigo & gold Andalusian palace arch) → crop `2:3` aspect ratio, resize to `140×204 px`, save optimized JPEG (`quality=82`, `≤ 22 KB` each).
  3. `table-watermark.png` (subtle golden 8-point Arabesque central medallion, alpha-extracted, `256×256 px`, `≤ 35 KB`) + `felt-grain.png` (subtle seamless fine woven billiard-velvet noise texture with low-alpha monochrome weave via Pillow, `256×256 px`, `≤ 45 KB`).
  4. `victory-crest.png` (bespoke golden Arabic trophy/royal medallion crest, alpha-extracted, `160×160 px`, `≤ 30 KB`).
- Inspect generated images with `view_file` to verify art quality & clean transparent edges before saving final optimized assets.
- Create `lib/tarneeb/card-art.ts` exporting static `require()` lookup helpers.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/image-assets.test.ts`
Expected: PASS (every asset exists and meets exact dimension & KB budgets).

- [ ] **Step 5: Commit**

```bash
git add assets/images/cards/ assets/images/table/ assets/images/badges/ lib/tarneeb/card-art.ts tests/image-assets.test.ts
git commit -m "feat(art): generate and optimize royal court emblems, card backs, felt grain, and victory crest"
```

---

### Task 9: Wire Royal Court Emblems & Generated Card Backs into `components/tarneeb/card.tsx`

**Files:**
- Modify: `components/tarneeb/card.tsx`
- Create: `tests/royal-art-assets.test.ts`

**Interfaces:**
- Consumes: `getCourtEmblemAsset`, `getCardBackArtAsset` (`lib/tarneeb/card-art.ts`)
- Produces: upgraded visual rendering in `PlayingCard` (`A/K/Q/J` emblem layer behind center suit symbol) and `CardBack` (artwork image beneath crisp gold inner border and `ط` medallion)

- [ ] **Step 1: Write failing tests in `tests/royal-art-assets.test.ts`**

- Unit tests on `getCourtEmblemAsset`: returns non-null for ranks `14, 13, 12, 11`, and `null` for `2..10`.
- Unit tests on `getCardBackArtAsset`: returns non-null for `"emerald" | "arabesque" | "sadu" | "palace"` and `null` for CSS-patterned keys (`"royal" | "navy" | "walnut" | "majesty"`).
- Contract tests on `components/tarneeb/card.tsx` (Review Focus #5):
  - `PlayingCard` renders court emblem `<Image` with `pointerEvents="none"` BEFORE `cornerIndex` and BEFORE `trumpBadge` and `disabledOverlay` so it never blocks corners, `★`, or disabled dimming, and scales cleanly for `compact` and `emblemSize`.
  - `CardBack` renders `<Image source={backArt}` inside `backInner` beneath `backMedallion` when `getCardBackArtAsset(pattern)` is non-null, falling back to `<BackPattern>` otherwise.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/royal-art-assets.test.ts`
Expected: FAIL because `card.tsx` does not consume `card-art.ts` yet.

- [ ] **Step 3: Update `PlayingCard` and `CardBack` in `components/tarneeb/card.tsx`**

- In `PlayingCard`: look up `const courtArt = getCourtEmblemAsset(card.rank);`. When present, render a subtle golden-tinted royal filigree `<Image>` centered in `centerEmblem` (opacity `~0.34` behind/framing the suit symbol for `A`, and refined medallion framing for `K/Q/J` scaled for `compact` vs full and `emblemSize`) with `pointerEvents="none"`, preserving `cornerIndex`, `trumpBadge`, and `disabledOverlay` contracts untouched.
- In `CardBack`: look up `const backArt = getCardBackArtAsset(pattern);`. When present, render `<Image source={backArt} resizeMode="cover" style={StyleSheet.absoluteFillObject} />` inside `backInner` (with a thin dark-gold contrast scrim behind `backMedallion` so «ط» remains ultra-legible at both full and compact opponent sizes).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/royal-art-assets.test.ts tests/table-ux-wave1.test.ts tests/card-readability.test.ts tests/card-symbol-sizes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/card.tsx tests/royal-art-assets.test.ts
git commit -m "feat(art): render royal Arabic court emblems on A/K/Q/J and ornate generated card backs"
```

---

### Task 10: Shared `<TableFeltSurface>` + Royal Victory Crest + Phase 3 Ship (PR #3)

**Files:**
- Create: `components/tarneeb/table-felt-surface.tsx`
- Modify: `components/tarneeb/table.tsx`
- Modify: `components/tarneeb/bidding-table-stage.tsx`
- Modify: `components/tarneeb/settings-live-preview.tsx`
- Modify: `components/tarneeb/level-up-modal.tsx`
- Modify: `app/(tabs)/index.tsx`
- Modify: `tests/royal-art-assets.test.ts`

**Interfaces:**
- Consumes: `ThemePack` (`lib/tarneeb/themes.ts`), `TABLE_FELT_GRAIN_ASSET`, `TABLE_WATERMARK_ASSET`, `VICTORY_CREST_ASSET` (`lib/tarneeb/card-art.ts`)
- Produces:
  - `export function TableFeltSurface(props: { pack: ThemePack; borderRadius: number; showWatermark?: boolean }): JSX.Element`

- [ ] **Step 1: Add failing contract tests in `tests/royal-art-assets.test.ts`**

- Verify `TableFeltSurface` carries `pointerEvents="none"`, renders an SVG `<RadialGradient>` spotlight + edge vignette, overlays `TABLE_FELT_GRAIN_ASSET`, and conditionally renders `TABLE_WATERMARK_ASSET` (`opacity: 0.14`) only when `showWatermark` is true.
- Verify `<TableFeltSurface` is mounted in `components/tarneeb/table.tsx` (`showWatermark`), `components/tarneeb/bidding-table-stage.tsx` (`showWatermark={false}`), and `components/tarneeb/settings-live-preview.tsx` (`showWatermark={false}`).
- Verify `components/tarneeb/level-up-modal.tsx` uses `VICTORY_CREST_ASSET` instead of `🎉` / `⭐` text emojis, and `app/(tabs)/index.tsx` renders `VICTORY_CREST_ASSET` on `RoundResult` when `isMatchVictory`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/royal-art-assets.test.ts`
Expected: FAIL (`table-felt-surface.tsx` missing and modals still use emojis).

- [ ] **Step 3: Implement `TableFeltSurface` and integrate across table, bidding, preview, and victory screens**

- Create `components/tarneeb/table-felt-surface.tsx` using `react-native-svg` (`Svg`, `Defs`, `RadialGradient`, `Stop`, `Rect`) for a warm overhead spotlight (`rgba(255,244,206,0.16)` center → transparent mid → `rgba(0,0,0,0.34)` outer vignette), clipped cleanly with `borderRadius` and `overflow: "hidden"` inside an absolute `pointerEvents="none"` wrapper (preserving `tableFelt`'s own `overflow: "visible"` so seats/cards outside the felt clip stay unaffected!), plus `TABLE_FELT_GRAIN_ASSET` (`opacity: 0.16`) and optional centered `TABLE_WATERMARK_ASSET` (`opacity: 0.14`).
- Wire `<TableFeltSurface pack={pack} borderRadius={166} showWatermark />` in `table.tsx`, `<TableFeltSurface pack={pack} borderRadius={166} showWatermark={false} />` in `bidding-table-stage.tsx`, and `<TableFeltSurface pack={pack} borderRadius={22} showWatermark={false} />` in `settings-live-preview.tsx`, plus a subtle inner wooden highlight rim on `tableWoodFrame`.
- Replace emoji icon in `LevelUpModal` with `<Image source={VICTORY_CREST_ASSET} ... />` and add the crest emblem above the victory badge on `RoundResult` when `isMatchVictory`.

- [ ] **Step 4: Run full verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: 0 TypeScript errors, 0 lint errors, clean build, all tests PASS (including `image-assets`, `royal-art-assets`, `table-ux-wave1`, `unified-bidding-stage`, `rules-and-preview-wave4`, `rtl-direction-contract`, `design-tokens`).

- [ ] **Step 5: Ship PR #3, deploy live, and verify on `360×800`**

- Commit, push branch `feat/phase3-royal-art-assets`, open PR, wait for `verify` CI, squash-merge to `main`, watch live deploy on `https://tarneb.duckdns.org`.
- Run browser subagent (`Model: "flash"`) on `https://tarneb.duckdns.org/?nocache=phase3` at `360×800`:
  1. Settings → «المظهر»: capture live preview showing velvet lighting + royal court emblems (`A/K` in preview fan!) + ornate generated card backs (`emerald`, `arabesque`, `sadu`, `palace`) on both `عاجي` and `أبيض` faces.
  2. Bidding stage & Gameplay table: verify seamless velvet/spotlight transition between bidding and playing, central watermark visible cleanly under played cards, court emblems crisp on `A/K/Q/J` without crowding corners or `★`, 0 console errors.
  3. Inspect all screenshots via `view_file` before reporting Phase 3 complete!
