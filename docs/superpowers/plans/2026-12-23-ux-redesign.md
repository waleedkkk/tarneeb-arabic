# Tarneeb Arabic (طرنيب) — 4-Wave Design & UX Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a cohesive, lively, modern Arabic card-table UX across 4 sequential PRs — upgrading the live playing table, unifying Bidding & Trump Selection onto the same felt table stage, polishing Home/Desktop-Web/RoundResult, and adding a pinned live Settings preview, illustrated Rules, and Stats bars.

**Architecture:** Extract pure layout/state logic into small testable helpers under `lib/tarneeb/` (`table-ux.ts`, `bidding-stage.ts`, `viewport-width.tsx`), build focused UI modules under `components/tarneeb/` (`bidding-table-stage.tsx`, `settings-live-preview.tsx`), and wire each wave into existing screens using `react-native-reanimated` without adding external graphics dependencies. Each wave ships as an independent PR verified by Vitest, Expo web build, VPS deployment, and live `360×800` browser inspection.

**Tech Stack:** Expo SDK 54, React Native 0.81, React 19, TypeScript, `react-native-reanimated`, `react-native-gesture-handler`, Expo Router, Vitest (`pnpm` only).

**Spec:** `docs/superpowers/specs/2026-12-23-ux-redesign-design.md`

---

## Global Constraints

- `pnpm` only (`pnpm check`, `pnpm lint`, `pnpm build`, `pnpm test`); clean `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web` before `pnpm check`.
- Zero new animation/graphics packages; all motion uses existing `react-native-reanimated` scaled by `animationSpeed` (`"هادئة"` = `1.28`, `"متوازنة"` = `1`, `"سريعة"` = `0.72`).
- RTL contract: screen roots keep `direction: "ltr"`; Arabic horizontal rows use `arabicRow()`; `components/tarneeb/table.tsx` stays an isolated `ltr` island with explicit `writingDirection: "rtl"` on Arabic `<Text>` (`tests/rtl-direction-contract.test.ts`).
- Suit order (`spades → hearts → clubs → diamonds`), suit names (`بستوني، كبة، سباتي، ديناري`), and unified trick terminology (`اللطوش` / `لطشة` — never `اللمّة` / `اللمم`) must be respected everywhere.
- Never include `"🏆"` in `components/tarneeb/table.tsx` (`tests/trump-and-table-ui.test.ts`).
- Never break `hasCompletePlayerSeats`, AI fairness, chat dialect / no-hardcoded-names, multiplayer action wiring (`requestBid`, `requestTrump`, `requestNextRound`), or `isGamePhase` tab-bar hiding.
- Zero horizontal overflow (`scrollWidth <= innerWidth`) on `360×800` and `412×915`.
- Never push directly to `main`; each wave ships in its own feature branch + PR (`PR #26`..`PR #29`) + CI + squash-merge + VPS deploy + live `360×800` browser verification.

## Review Focus

1. **Contract progress meter edge cases:** `bidderTeam === null` or `bid === null` returns `null` (hidden); `bidderTeamTricks > bid` clamps fill percentage to `100` with `"secured"` status; a `13`-bid immediately flips to `"broken"` as soon as the opposing team takes `1` trick. *(Pinned in Task 1)*
2. **Stale selected-card play hint:** When `humanTurn` turns `false`, the hand shrinks after a play, or multiplayer state advances, `CurvedCardHand` notifies `onSelectedCardChange?.(null)` so the floating `"اضغط مجددًا لرمي ..."` micro-hint never sticks on screen. *(Pinned in Task 2)*
3. **Unified Bidding/Trump waiting & phase transition safety:** When `!isHumanTurn` or `!humanIsBidder`, all interactive controls stay disabled, human hand remains hidden during opponent/partner trump selection, `قوة الأنواع ▾` popover auto-closes on phase change, and `TRUMP_REVEAL_DELAY_MS === 1000` still highlights `pendingTrump` cleanly. *(Pinned in Tasks 4 & 5)*
4. **Desktop web viewport framing across breakpoints:** `resolveEffectiveViewportWidth` returns raw `width` on native and on mobile web (`<= 520px`), clamps to `460px` on desktop web (`> 520px`), handles invalid/zero widths safely, and caps all portaled `<Modal>` inner cards to `maxWidth: 460` on web. *(Pinned in Task 6)*
5. **Zero-round stats & Android RTL rules safety:** `Stats` with `0` rounds / `0` attempts renders `0%` width safely (no `NaN`), and `Rules` maintains `direction: "ltr"` on `SafeAreaView` with zero `alignItems: "flex-end"` (`tests/bidding-layout-android.test.ts`) and zero legacy `اللمّة`/`لممه` terms. *(Pinned in Task 9)*

---

## File Structure Map

| Wave | PR | Files Created | Files Modified |
|------|----|---------------|----------------|
| **Wave 1** | PR #26 | `lib/tarneeb/table-ux.ts`, `tests/table-ux-wave1.test.ts` | `components/tarneeb/card.tsx`, `components/tarneeb/card-fan.tsx`, `components/tarneeb/table.tsx`, `tests/trump-and-table-ui.test.ts` |
| **Wave 2** | PR #27 | `lib/tarneeb/bidding-stage.ts`, `components/tarneeb/bidding-table-stage.tsx`, `tests/unified-bidding-stage.test.ts` | `app/(tabs)/index.tsx`, `tests/bidding-ux.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/bidding-frame-fit.test.ts`, `tests/responsive-layout.test.ts` |
| **Wave 3** | PR #28 | `lib/tarneeb/viewport-width.tsx`, `tests/web-polish-and-result.test.ts` | `app/_layout.tsx`, `app/(tabs)/index.tsx`, `components/tarneeb/card-fan.tsx`, `components/tarneeb/table.tsx`, `components/tarneeb/speech-bubble.tsx`, `components/tarneeb/bidding-table-stage.tsx`, modal sheets (`local-room-sheet.tsx`, `chat-drawer.tsx`, `campaign-sheet.tsx`, `leaderboard-sheet.tsx`, `daily-puzzle-sheet.tsx`, `challenges-sheet.tsx`, `trick-history-modal.tsx`, `level-up-modal.tsx`, `account-management-section.tsx`, `profile-editor-sheet.tsx`), `tests/home-polish.test.ts` |
| **Wave 4** | PR #29 | `components/tarneeb/settings-live-preview.tsx`, `tests/rules-and-preview-wave4.test.ts` | `app/(tabs)/settings.tsx`, `app/(tabs)/rules.tsx`, `app/(tabs)/stats.tsx`, `tests/settings-polish.test.ts` |

---

# WAVE 1 — Live Playing Table & Expressive In-Play Feedback (PR #26)

Branch: `feat/ux-wave1-live-table`

### Task 1: Contract Progress Meter & Table Side-Clearance Pure Helper

**Files:**
- Create: `lib/tarneeb/table-ux.ts`
- Test: `tests/table-ux-wave1.test.ts`

**Interfaces:**
- Consumes: `TeamId` from `lib/tarneeb/types.ts`
- Produces:
  - `export type ContractMeterStatus = "active" | "one-away" | "secured" | "broken"`
  - `export interface ContractMeterState { bidderTeam: TeamId; label: string; current: number; target: number; progressPct: number; status: ContractMeterStatus; badge: string | null }`
  - `export function getContractMeterState(input: { bidderTeam: TeamId | null; bid: number | null; tricksWon: { 0: number; 1: number } }): ContractMeterState | null`
  - `export const TABLE_SIDE_SEAT_MAX_INTRUSION = 62`
  - `export const TRICK_AREA_WIDTH = 204`
  - `export const TRICK_SIDE_OFFSET = 28`
  - `export function computeInnerFeltSideClearance(screenWidth: number, horizontalPadding?: number): { innerFeltWidth: number; leftCardEdge: number; clearancePx: number }`

- [ ] **Step 1: Write the failing test in `tests/table-ux-wave1.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  computeInnerFeltSideClearance,
  getContractMeterState,
  TABLE_SIDE_SEAT_MAX_INTRUSION,
} from "../lib/tarneeb/table-ux";

describe("Wave 1: مؤشر تقدّم الطلب وهندسة البساط", () => {
  it("يعيد null عند غياب المتعهد أو الطلب", () => {
    expect(getContractMeterState({ bidderTeam: null, bid: 8, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
    expect(getContractMeterState({ bidderTeam: 0, bid: null, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
  });

  it("يحسب الحالات الأربع (active / one-away / secured / broken) ويثبت الحد الأعلى عند 100%", () => {
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 3, 1: 2 } })).toMatchObject({
      label: "طلبكم",
      current: 3,
      target: 8,
      progressPct: 38,
      status: "active",
      badge: null,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 7, 1: 2 } })).toMatchObject({
      status: "one-away",
      progressPct: 88,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 10, 1: 1 } })).toMatchObject({
      status: "secured",
      progressPct: 100,
      badge: "✓",
    });
    // طلب 13 ينكسر بمجرد لطشة واحدة للخصم
    expect(getContractMeterState({ bidderTeam: 1, bid: 13, tricksWon: { 0: 1, 1: 4 } })).toMatchObject({
      label: "طلب الخصم",
      status: "broken",
      badge: "✕",
    });
  });

  it("يضمن خلوصًا آمنًا لأوراق الجانبين على عرض 360px بلا تصادم مع مقاعد الخصوم", () => {
    const metrics = computeInnerFeltSideClearance(360, 12);
    expect(metrics.innerFeltWidth).toBe(303);
    expect(metrics.leftCardEdge).toBeGreaterThanOrEqual(77);
    expect(metrics.clearancePx).toBeGreaterThanOrEqual(15);
    expect(metrics.leftCardEdge - TABLE_SIDE_SEAT_MAX_INTRUSION).toBeGreaterThanOrEqual(15);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-ux-wave1.test.ts`
Expected: FAIL with module `../lib/tarneeb/table-ux` not found.

- [ ] **Step 3: Implement `lib/tarneeb/table-ux.ts`**

Implement `getContractMeterState` (`progressPct = Math.min(100, Math.round((current / bid) * 100))`, `"secured"` if `current >= bid`, `"broken"` if `opponentTricks > 13 - bid`, `"one-away"` if `bid - current === 1`, else `"active"`; labels `"طلبكم"` for team 0 and `"طلب الخصم"` for team 1) and `computeInnerFeltSideClearance` (`innerFeltWidth = screenWidth - horizontalPadding * 2 - 22 - 11`, `leftCardEdge = (innerFeltWidth - TRICK_AREA_WIDTH) / 2 + TRICK_SIDE_OFFSET`, `clearancePx = leftCardEdge - TABLE_SIDE_SEAT_MAX_INTRUSION`).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/table-ux-wave1.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/table-ux.ts tests/table-ux-wave1.test.ts
git commit -m "feat(table): add contract meter state and felt side-clearance helper"
```

---

### Task 2: Left-Strip Trump Indicator on `PlayingCard` & Selection Callback on `CurvedCardHand`

**Files:**
- Modify: `components/tarneeb/card.tsx:9-115,231-252`
- Modify: `components/tarneeb/card-fan.tsx:12-136`
- Test: `tests/table-ux-wave1.test.ts`

**Interfaces:**
- Consumes: `Card`, `Suit` from `lib/tarneeb/types.ts`
- Produces:
  - `PlayingCard` prop `isTrump?: boolean` (renders left-edge gold bar `trumpEdgeBar` + lower-left `13×13` `★` pip `trumpBadge` at `left: 4, bottom: 5`, strictly below `cornerIndex` and beneath `disabledOverlay`)
  - `CurvedCardHand` props `trumpSuit?: Suit | null` and `onSelectedCardChange?: (card: Card | null) => void` (fires `null` whenever `selectedCardId` resets on turn end, hand length change, or play)

- [ ] **Step 1: Add tests for `PlayingCard` left-strip trump badge and `CurvedCardHand` selection sync to `tests/table-ux-wave1.test.ts`**

Append tests asserting:
- `components/tarneeb/card.tsx` accepts `isTrump`, renders `trumpEdgeBar` and `trumpBadge` (`★`) with `bottom: 5` and `left: 4` (never touching `cornerIndex` or top-right), placed before `disabledOverlay` so disabled trump cards dim naturally.
- `components/tarneeb/card-fan.tsx` accepts `trumpSuit` and `onSelectedCardChange`, passes `isTrump={trumpSuit === card.suit}` to `PlayingCard`, and calls `onSelectedCardChange?.(null)` when `selectedCardId` resets or card plays.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-ux-wave1.test.ts`
Expected: FAIL on missing `trumpEdgeBar` / `onSelectedCardChange`.

- [ ] **Step 3: Implement `isTrump` in `components/tarneeb/card.tsx` and `trumpSuit` + `onSelectedCardChange` in `components/tarneeb/card-fan.tsx`**

In `card.tsx`: add `isTrump = false` prop; when `isTrump` is true render `<View pointerEvents="none" style={styles.trumpEdgeBar} />` (`position: "absolute", left: 0, top: 6, bottom: 6, width: 2.5, borderTopRightRadius: 2, borderBottomRightRadius: 2, backgroundColor: APP_COLORS.gold`) and `<View pointerEvents="none" style={styles.trumpBadge}><Text style={styles.trumpBadgeText}>★</Text></View>` (`position: "absolute", left: 4, bottom: 5, width: 13, height: 13, borderRadius: 6.5, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center"`) BEFORE `disabledOverlay`.
In `card-fan.tsx`: add `trumpSuit = null` and `onSelectedCardChange` props; pass `isTrump={Boolean(trumpSuit && card.suit === trumpSuit)}` into `PlayingCard` (interactive & non-interactive); sync `useEffect(() => { onSelectedCardChange?.(cards.find((c) => c.id === selectedCardId) ?? null); }, [cards, onSelectedCardChange, selectedCardId]);` and ensure `setSelectedCardId(null)` runs on `[cards.length, dragEnabled]`.

- [ ] **Step 4: Run tests to verify pass and no regressions**

Run: `pnpm vitest run tests/table-ux-wave1.test.ts tests/card-readability.test.ts tests/card-fan-layout.test.ts tests/card-symbol-sizes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/card.tsx components/tarneeb/card-fan.tsx tests/table-ux-wave1.test.ts
git commit -m "feat(cards): add left-strip trump indicator and fan selection callback"
```

---

### Task 3: Live `GameTable` Upgrades — Side-Seat Clearance, Contract Meter, Labeled `لطوشك`, Play Hint & Lively Animations

**Files:**
- Modify: `components/tarneeb/table.tsx:1-70,370-550,645-851,990-1060`
- Modify: `tests/trump-and-table-ui.test.ts` (verify existing invariants stay green)
- Test: `tests/table-ux-wave1.test.ts`

**Interfaces:**
- Consumes: `getContractMeterState`, `TRICK_AREA_WIDTH`, `TRICK_SIDE_OFFSET` from `lib/tarneeb/table-ux.ts`; `trumpSuit`, `onSelectedCardChange` from `components/tarneeb/card-fan.tsx`
- Produces: Upgraded `GameTable` with zero prop breaking changes

- [ ] **Step 1: Add Wave 1 table wiring assertions to `tests/table-ux-wave1.test.ts`**

Assert that `components/tarneeb/table.tsx`:
- Renders `ContractProgressMeter` powered by `getContractMeterState`.
- Relocates side-seat tricks badge onto avatar corner (`sideAvatarBadge`) with `nameRowSide` (`maxWidth: 66`).
- Uses `TRICK_AREA_WIDTH` (`204`) and `playLeft: { left: 28` / `playRight: { right: 28` / `playTop: { top: 34` / `playBottom: { bottom: 18`.
- Displays labeled human tricks badge (`لطوشك`) and floating selected-card micro-hint (`اضغط مجددًا لرمي`).
- Passes `trumpSuit={trump}` and `onSelectedCardChange={setSelectedHandCard}` to `CurvedCardHand`.
- Shows animated `قطع!` micro-tag on trump cuts (`isTrumpCut`), pulses winner seat avatar aura (`trickWinnerPulse`) when `state.phase === "trickResult"`, and animates `milestoneBanner` with scale pop — while containing zero `"🏆"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/table-ux-wave1.test.ts`
Expected: FAIL on missing Wave 1 symbols in `table.tsx`.

- [ ] **Step 3: Implement all 5 Wave 1 upgrades in `components/tarneeb/table.tsx`**

1. **Side-seat clearance:** In `PlayerSeat`, when `isSideSeat`, render `cardCountPill` inside `avatarWrapper` at bottom-outer corner (`sideAvatarBadgeLeft` / `sideAvatarBadgeRight`), keep `nameRow` capped at `maxWidth: 66` (`nameRowSide`), and pass `isTrickWinner={state.phase === "trickResult" && state.lastTrick?.winnerId === seatId}` to pulse a bright gold Reanimated ring around the winning seat's avatar. Update `trickArea` (`width: 204`, `translateX: -102`), `playLeft: { left: 28, top: 76 }`, `playRight: { right: 28, top: 76 }`, `playTop: { top: 34, left: 75 }`, `playBottom: { bottom: 18, left: 75 }`.
2. **Contract Progress Meter:** Render memoized `ContractProgressMeter` directly beneath `topHudContainer` (`height: 22`, Reanimated `pulse` on `meter.current` increment, semantic bar colors: gold `#E3B341`, bright gold `#FBBF24`, emerald `#4ADE80`, soft crimson `#FCA5A5`).
3. **Labeled `لطوشك` + Floating Play Hint:** Replace bare `tricksBySeat[0]` badge with `<View style={[styles.cardCountPill, styles.humanTricksPill, isHumanTrickWinner && styles.humanTricksPillWin]}><Text style={styles.cardCountText}>لطوشك {tricksBySeat[0]}</Text></View>` (preserving `cardCountText: { color: APP_COLORS.moss, fontSize: 12, ... }` for `tests/trump-and-table-ui.test.ts`!). Track `selectedHandCard` via `useState<Card | null>(null)` cleared when `!humanTurn`; when `humanTurn && selectedHandCard && !showEmotePicker`, render an absolute floating pill (`bottom: "100%", marginBottom: 4, pointerEvents: "none"`) with `اضغط مجددًا لرمي ${cardLabel(selectedHandCard)}`.
4. **Trump badge pass-through:** Pass `trumpSuit={trump}` and `onSelectedCardChange={setSelectedHandCard}` to `CurvedCardHand`.
5. **Lively Cut & Milestone Effects:** In `TrickCard`, amplify trump-cut impact with an expanding ring + floating `قطع!` pill (`opacity: cutTag.value`, visible `900ms * motion`). Upgrade `milestoneBanner` with Reanimated scale pop (`0.78 -> 1.04 -> 1` via `withSequence`) — zero `"🏆"`.

- [ ] **Step 4: Run full Wave 1 verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: Clean exit 0, all tests passing.

- [ ] **Step 5: Commit, open PR #26, merge after CI, deploy & visually verify live on `360×800`**

```bash
git add components/tarneeb/table.tsx tests/table-ux-wave1.test.ts
git commit -m "feat(table): fix side-card clearance, add contract meter, trump cues, and lively effects"
```
Push branch → `gh pr create` (PR #26) → watch CI → squash-merge → watch VPS deploy → inspect live `https://tarneb.duckdns.org` at `360×800` via browser subagent and verify screenshot via `view_file`.

---

# WAVE 2 — Unified Table Stage for Bidding & Trump Selection (PR #27)

Branch: `feat/ux-wave2-unified-bidding-stage`

### Task 4: Pure Auction Seat Status & Compact Dock Layout Helper

**Files:**
- Create: `lib/tarneeb/bidding-stage.ts`
- Test: `tests/unified-bidding-stage.test.ts`

**Interfaces:**
- Consumes: `BiddingState`, `PlayerId`, `Suit` from `lib/tarneeb/types.ts`
- Produces:
  - `export type SeatBidBadgeKind = "highest" | "bid" | "passed" | "thinking" | "waiting"`
  - `export interface SeatBidBadge { seat: PlayerId; kind: SeatBidBadgeKind; text: string; isActive: boolean }`
  - `export function getSeatBidBadge(bidding: BiddingState, seat: PlayerId): SeatBidBadge`
  - `export function getCompactSuitDockMetrics(screenWidth: number): { buttonWidth: number; buttonHeight: number; gap: number }`

- [ ] **Step 1: Write the failing test in `tests/unified-bidding-stage.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { getCompactSuitDockMetrics, getSeatBidBadge } from "../lib/tarneeb/bidding-stage";

describe("Wave 2: حالات مقاعد المزايدة ومقاسات حوض الطرنيب الموحّد", () => {
  it("يميز أعلى مزايد والممرّر واللاعب النشط والمنتظر بدقة", () => {
    const bidding = {
      bids: [
        { playerId: 1 as const, bid: 8 },
        { playerId: 2 as const, bid: null },
      ],
      highestBid: 8,
      highestBidder: 1 as const,
      currentPlayer: 3 as const,
      activeSeats: [true, true, false, true] as [boolean, boolean, boolean, boolean],
      trumpSuit: null,
    };
    expect(getSeatBidBadge(bidding, 1)).toEqual({ seat: 1, kind: "highest", text: "طلب 8 ★", isActive: false });
    expect(getSeatBidBadge(bidding, 2)).toEqual({ seat: 2, kind: "passed", text: "مرّر", isActive: false });
    expect(getSeatBidBadge(bidding, 3)).toEqual({ seat: 3, kind: "thinking", text: "يفكّر…", isActive: true });
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "waiting", text: "انتظار", isActive: false });
  });

  it("يعرض «دورك!» للمقعد البشري عند دوره في المزايدة", () => {
    const bidding = {
      bids: [],
      highestBid: null,
      highestBidder: null,
      currentPlayer: 0 as const,
      activeSeats: [true, true, true, true] as [boolean, boolean, boolean, boolean],
      trumpSuit: null,
    };
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "thinking", text: "دورك!", isActive: true });
  });

  it("يحسب أزرار الأنواع الأربعة بحيث تلائم 360px بصف واحد وبهدف لمس ≥ 48px", () => {
    const m360 = getCompactSuitDockMetrics(360);
    expect(m360.buttonHeight).toBeGreaterThanOrEqual(52);
    expect(m360.buttonWidth * 4 + m360.gap * 3).toBeLessThanOrEqual(360 - 24);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unified-bidding-stage.test.ts`
Expected: FAIL with missing module `../lib/tarneeb/bidding-stage`.

- [ ] **Step 3: Implement `lib/tarneeb/bidding-stage.ts`**

Implement `getSeatBidBadge` (checks passed first -> `"مرّر"`, then `currentPlayer === seat` -> `seat === 0 ? "دورك!" : "يفكّر…"`, then `highestBidder === seat && highestBid !== null` -> `"طلب ${highestBid} ★"`, then latest numeric bid for seat -> `"طلب ${lastBid}"`, else `"انتظار"`) and `getCompactSuitDockMetrics(screenWidth)` returning 4 equal buttons fitting within `screenWidth - 24` with `gap: 8` and `buttonHeight: 58`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unified-bidding-stage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/bidding-stage.ts tests/unified-bidding-stage.test.ts
git commit -m "feat(bidding): add seat bid badge and compact trump dock helpers"
```

---

### Task 5: Unified `BiddingTableStage` Component & Wire `Bidding` + `TrumpSelection` in `app/(tabs)/index.tsx`

**Files:**
- Create: `components/tarneeb/bidding-table-stage.tsx`
- Modify: `app/(tabs)/index.tsx:365-580,825-920`
- Modify: `tests/bidding-ux.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/bidding-frame-fit.test.ts`, `tests/responsive-layout.test.ts`, `tests/unified-bidding-stage.test.ts`

**Interfaces:**
- Consumes: `getSeatBidBadge`, `getCompactSuitDockMetrics` (`lib/tarneeb/bidding-stage.ts`), `getThemePack`, `effectiveCardBack` (`lib/tarneeb/themes.ts`), `getAiPersona` (`lib/tarneeb/personas.ts`), `CurvedCardHand` (`components/tarneeb/card-fan.tsx`), `getBidGridLayout` (`lib/tarneeb/responsive-layout.ts`)
- Produces: `export function BiddingTableStage(props: BiddingTableStageProps)` rendering the continuous felt table + 3 seated avatars + center medallion / animated trump reveal card + unified bottom control dock + floating `قوة الأنواع ▾` popover + non-interactive `CurvedCardHand`.

- [ ] **Step 1: Add integration & contract assertions to `tests/unified-bidding-stage.test.ts`**

Assert:
- `components/tarneeb/bidding-table-stage.tsx` renders the oval felt (`tableWoodFrame` / `tableGoldTrim` / `tableFelt`), 3 opponent seats with avatars + `getSeatBidBadge`, floating `قوة الأنواع` popover (`position: "absolute"`), bottom dock swapping smoothly between bid buttons (`minBid..13` + `مرّر (تمرير الدور)`) and the 4 suit buttons (`♠ ♥ ♣ ♦`), and animated `TrumpRevealCard` when `revealedSuit !== null`.
- `app/(tabs)/index.tsx` renders `BiddingTableStage` in both `Bidding` and `TrumpSelection`, keeps `MatchLogButton` + `MatchActions`, preserves `trumpBidKicker` (`fontSize: 22`), `"يختار شريكك الطرنيب"`, `"يختار الخصم الطرنيب"`, `humanIsBidder` hand-visibility guard, `pendingTrump` reveal, and removes `"اسحب لمراجعة أوراقك"` in favor of `"أوراقك لهذه الجولة"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unified-bidding-stage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `components/tarneeb/bidding-table-stage.tsx` and wire into `Bidding` and `TrumpSelection` in `app/(tabs)/index.tsx`**

Key layout geometry (guaranteed zero scrolling on `360×800` and `412×915`):
- Root uses `SafeAreaView edges={TAB_SCREEN_SAFE_EDGES}` with `paddingBottom: getTabScreenBottomPadding(insets.bottom, 10)` and `flex: 1` (plus `direction: "ltr"`).
- Top HUD (`height ~44px`): `الجولة {round}` + phase label (`المزايدة` / `اختيار الطرنيب`) + `MatchLogButton compact` + `MatchActions`.
- Oval felt stage (`flex: 1`, `minHeight: 250`): renders seats 2 (top), 3 (left), 1 (right) with avatars, active `turnAuraRing`, and live `SeatBidBadge` pills. Center medallion shows highest bid (`العرض الأعلى`) in bidding, or `trumpBidKicker` (`fontSize: 22`) + partner/opponent title in trump phase, upgrading into a glowing Reanimated scale-pop `TrumpRevealCard` (`scale 0.72 -> 1.06 -> 1`) when `revealedSuit !== null`.
- Bottom Control Dock (`position: "relative"`, `overflow: "visible"`):
  - Floating popover (`position: "absolute", bottom: "100%"`) for `قوة الأنواع` when toggled open (auto-resets closed when `phase` changes!).
  - In `phase === "bidding"`: 2 compact bid rows (`minBid..13`) + row containing `مرّر (تمرير الدور)` and `قوة الأنواع ▾` chip (when `showStrengthIndicator`).
  - In `phase === "trump"`: 4-column compact suit dock (`getCompactSuitDockMetrics(width)`, `>= 52px` tall) + optional `قوة الأنواع ▾` chip (when `humanIsBidder && showStrengthIndicator`); non-chosen suits dimmed when `!humanIsBidder`, `revealedSuit` brightly highlighted (`suitButtonSelected`).
- Bottom Hand Area (`styles.biddingHand`): visible during bidding AND during trump when `humanIsBidder`, hidden when `!humanIsBidder`; label reads `"أوراقك لهذه الجولة"` / `"أوراقك"`.
- Update `tests/bidding-ux.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/bidding-frame-fit.test.ts`, and `tests/responsive-layout.test.ts` to assert the new unified stage contracts cleanly.

- [ ] **Step 4: Run full Wave 2 verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: Clean exit 0, all tests passing.

- [ ] **Step 5: Commit, open PR #27, merge after CI, deploy & visually verify live on `360×800`**

```bash
git add lib/tarneeb/bidding-stage.ts components/tarneeb/bidding-table-stage.tsx app/\(tabs\)/index.tsx tests/
git commit -m "feat(bidding): unify bidding and trump selection onto the felt table stage"
```
Push branch → `gh pr create` (PR #27) → watch CI → squash-merge → watch VPS deploy → visually verify Bidding + Trump Selection + Playing transition live on `https://tarneb.duckdns.org` at `360×800`.

---

# WAVE 3 — Home Polish, Full `460px` Desktop Web Framing & Expressive Round Result (PR #28)

Branch: `feat/ux-wave3-home-desktop-round-result`

### Task 6: Effective Viewport Width Provider, Web Tab Title Sync & Complete `460px` Desktop Framing

**Files:**
- Create: `lib/tarneeb/viewport-width.tsx`
- Modify: `app/_layout.tsx`
- Modify: `components/tarneeb/card-fan.tsx`, `components/tarneeb/table.tsx`, `components/tarneeb/speech-bubble.tsx`, `components/tarneeb/bidding-table-stage.tsx`, `app/(tabs)/index.tsx`
- Modify modal sheet containers: `components/tarneeb/local-room-sheet.tsx`, `components/tarneeb/chat-drawer.tsx`, `components/tarneeb/campaign-sheet.tsx`, `components/tarneeb/leaderboard-sheet.tsx`, `components/tarneeb/daily-puzzle-sheet.tsx`, `components/tarneeb/challenges-sheet.tsx`, `components/tarneeb/trick-history-modal.tsx`, `components/tarneeb/level-up-modal.tsx`, `components/account/account-management-section.tsx`, `components/account/profile-editor-sheet.tsx`
- Test: `tests/web-polish-and-result.test.ts`

**Interfaces:**
- Produces:
  - `export const DESKTOP_FRAME_MAX_WIDTH = 460`
  - `export const DESKTOP_FRAME_BREAKPOINT = 520`
  - `export const WEB_DOCUMENT_TITLE = "طرنيب — لعبة الورق العربية"`
  - `export function resolveEffectiveViewportWidth(rawWidth: number, platformOS: string): { width: number; isDesktopFramed: boolean }`
  - `export function useEffectiveViewportWidth(): { width: number; height: number; isDesktopFramed: boolean }`
  - `export const WEB_MODAL_SHEET_FRAME = Platform.OS === "web" ? { width: "100%" as const, maxWidth: DESKTOP_FRAME_MAX_WIDTH, alignSelf: "center" as const } : undefined`

- [ ] **Step 1: Write the failing tests in `tests/web-polish-and-result.test.ts`**

Test `resolveEffectiveViewportWidth`:
- `android` / `ios` at `800px` → `{ width: 800, isDesktopFramed: false }`.
- `web` at `360px` and `520px` → `{ width: 360/520, isDesktopFramed: false }`.
- `web` at `521px` and `1440px` → `{ width: 460, isDesktopFramed: true }`.
- `web` at `0` / `NaN` → safe fallback `{ width: 360, isDesktopFramed: false }`.
Assert `app/_layout.tsx` sets `document.title = WEB_DOCUMENT_TITLE`, cleans empty `<title data-rh="true">`, and wraps desktop web (`isDesktopFramed`) in centered `maxWidth: DESKTOP_FRAME_MAX_WIDTH` + `overflow: "hidden"`.
Assert `card-fan.tsx`, `table.tsx`, `speech-bubble.tsx`, `bidding-table-stage.tsx`, and all 10 modal sheet files consume `useEffectiveViewportWidth` or `WEB_MODAL_SHEET_FRAME`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/web-polish-and-result.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/tarneeb/viewport-width.tsx`, update `app/_layout.tsx`, layout consumers, and modal sheet containers**

In `app/_layout.tsx`: use `usePathname()` + `useEffect` on `Platform.OS === "web"` to remove empty `title[data-rh="true"]` elements and set `document.title = WEB_DOCUMENT_TITLE`; wrap root app shell in desktop portrait frame (`backgroundColor: "#04140E"`, centered inner `maxWidth: DESKTOP_FRAME_MAX_WIDTH`, `overflow: "hidden"`, gold hairline borders) when `isDesktopFramed` is true.
Replace `useWindowDimensions().width` in `card-fan.tsx`, `table.tsx`, `speech-bubble.tsx`, `bidding-table-stage.tsx`, and `index.tsx` with `useEffectiveViewportWidth().width`, and apply `WEB_MODAL_SHEET_FRAME` to every modal sheet/card container.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/web-polish-and-result.test.ts tests/rtl-direction-contract.test.ts tests/card-fan-layout.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/viewport-width.tsx app/_layout.tsx components/ app/\(tabs\)/index.tsx tests/web-polish-and-result.test.ts
git commit -m "feat(web): sync Arabic page title and frame desktop web and modals at 460px"
```

---

### Task 7: Home Screen Polish & Expressive `RoundResult` Score Progress

**Files:**
- Modify: `app/(tabs)/index.tsx:189-315,578-690,780-835`
- Modify: `tests/home-polish.test.ts`, `tests/web-polish-and-result.test.ts`

**Interfaces:**
- Consumes: `determineRoundOutcome`, `formatScoreChange`, `suitSymbol`, `suitName`
- Produces: Clean Home utility bar (`مجلس طرنيب` + `🏅 #N`), unified Western digits (`13`), balanced `logoSize`, and upgraded `RoundResult` with animated target-score progress bars + contract recap pill.

- [ ] **Step 1: Update `tests/home-polish.test.ts` and add `RoundResult` assertions to `tests/web-polish-and-result.test.ts`**

Assert:
- `Home` removes duplicate `فتح حسابي` and `فتح الإعدادات` utility buttons from `homeUtilityRow` (keeping `🏅` leaderboard pill), displays `"13"` (not `"١٣"`), and uses `Math.round(height * 0.22)`.
- `RoundResult` renders target score progress bars (`roundProgressTrack` / `roundProgressFill`) against `state.targetScore`, contract recap pill (`roundContractRecap`), and animated badge entrance.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/home-polish.test.ts tests/web-polish-and-result.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Home polish & expressive `RoundResult` in `app/(tabs)/index.tsx`**

1. In `Home`: remove the two duplicate `حسابي`/`إعدادات` buttons from `homeUtilityActions` (keeping only the `🏅 #{councilRank}` button); update `homeRoundNumber` text to `"13"`; update `logoSize = Math.min(188, Math.max(136, Math.round(height * 0.22)))`.
2. In `RoundResult`: wrap the outcome badge in an animated `Animated.View` (Reanimated spring/scale-pop + celebratory `✦` flare when `matchWinner === "فريقك"`); add `roundContractRecap` pill (`{bidderName} طلب {summary.bid} {suitSymbol(summary.trump)} · اللطوش {summary.roundTricks[0]}–{summary.roundTricks[1]}`); add animated dual progress bars inside `finalScore` showing each team's `score / state.targetScore` clamped to `0..100%`.

- [ ] **Step 4: Run full Wave 3 verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: Clean exit 0, all tests passing.

- [ ] **Step 5: Commit, open PR #28, merge after CI, deploy & visually verify live on `360×800` and `1280×800`**

```bash
git add app/\(tabs\)/index.tsx tests/home-polish.test.ts tests/web-polish-and-result.test.ts
git commit -m "feat(home,result): clean up home chrome and add expressive round score bars"
```
Push branch → `gh pr create` (PR #28) → watch CI → squash-merge → watch VPS deploy → verify live `document.title === "طرنيب — لعبة الورق العربية"`, clean Home on `360×800`, and `460px` desktop framing on `1280×800`.

---

# WAVE 4 — Pinned Live Settings Preview, Illustrated Rules & Stats Polish (PR #29)

Branch: `feat/ux-wave4-settings-preview-rules-stats`

### Task 8: Pinned Compact `SettingsLivePreview` in Appearance Tab

**Files:**
- Create: `components/tarneeb/settings-live-preview.tsx`
- Modify: `app/(tabs)/settings.tsx:135-250,600-700`
- Modify: `tests/settings-polish.test.ts` (keep all existing checks green)
- Create: `tests/rules-and-preview-wave4.test.ts`

**Interfaces:**
- Consumes: `PlayingCard`, `CardBack` (`components/tarneeb/card.tsx`), `getThemePack`, `effectiveCardBack`, `resolveCardFace` (`lib/tarneeb/themes.ts`)
- Produces: `export function SettingsLivePreview(props: { themePack: ThemePackId; cardBackOverride: CardBackPattern | null; cardFaceColor: CardFaceColor; cardPipSize: CardSymbolSize; cardEmblemSize: CardSymbolSize; cardFanCurve: CardFanCurve; tableTextSize: TableTextSize })`

- [ ] **Step 1: Write failing tests in `tests/rules-and-preview-wave4.test.ts`**

Assert:
- `components/tarneeb/settings-live-preview.tsx` renders 3 live `PlayingCard`s (`A♠` with `isTrump`, `K♥`, `10♦`) + 1 `CardBack` + sample table label pill driven by all 7 appearance settings (`themePack`, `cardBackOverride`, `cardFaceColor`, `cardPipSize`, `cardEmblemSize`, `cardFanCurve`, `tableTextSize`), with compact height `104`.
- `app/(tabs)/settings.tsx` renders `<SettingsLivePreview` **outside and directly above** `<ScrollView` whenever `activeTab === "appearance"` (pinned/sticky), removing the old scrollable `<AppearancePreview`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/rules-and-preview-wave4.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `components/tarneeb/settings-live-preview.tsx` and pin it in `app/(tabs)/settings.tsx`**

Build a crisp `104px`-tall mini felt frame with `pack.table` + `pack.border`, showing 3 compact `PlayingCard`s fanned with slight rotation driven by `cardFanCurve` (`gentle: ±4deg`, `balanced: ±8deg`, `deep: ±13deg`), `CardBack`, and a compact Arabic sample pill (`أنت · 4 لطوش`) scaled by `tableTextSize`. In `settings.tsx`, render `{activeTab === "appearance" && <View style={styles.pinnedPreviewWrap}><SettingsLivePreview ... /></View>}` directly between `</View>` (header) and `<ScrollView` so it remains pinned while scrolling all appearance sections. Clean up unused `AppearancePreview` if no longer referenced.

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm vitest run tests/rules-and-preview-wave4.test.ts tests/settings-polish.test.ts tests/settings-theme-picker.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/settings-live-preview.tsx app/\(tabs\)/settings.tsx tests/rules-and-preview-wave4.test.ts
git commit -m "feat(settings): pin compact live table and card preview in appearance tab"
```

---

### Task 9: Visual Illustrated Rules (`اللطوش`) & Stats Ratio Bars

**Files:**
- Modify: `app/(tabs)/rules.tsx`
- Modify: `app/(tabs)/stats.tsx`
- Modify: `tests/rules-and-preview-wave4.test.ts`

**Interfaces:**
- Consumes: `SectionCard`, `arabicRow`, `TAB_SCREEN_SAFE_EDGES`, `getTabScreenBottomPadding`
- Produces: Illustrated `RulesScreen` with unified `اللطوش` copy and 3 pure-RN diagrams + `StatsScreen` with safe clamped progress bars (`0..100%`).

- [ ] **Step 1: Add Rules & Stats assertions to `tests/rules-and-preview-wave4.test.ts`**

Assert:
- `app/(tabs)/rules.tsx` uses title `"قواعد لعبة الطرنيب"`, contains zero legacy `"اللمّة"` / `"لممه"` / `"قواعد النسخة المحلية"`, preserves `direction: "ltr"` on `SafeAreaView` and zero `alignItems: "flex-end"`, and includes the 3 visual diagram blocks (`rankLadder`, `trumpCutDemo`, `scoringDemo`).
- `app/(tabs)/stats.tsx` renders `rateBarTrack` / `rateBarFill` (clamped safely to `0%` when `ownContractAttempts === 0`) and `tricksRatioBar` inside `RoundHistoryCard`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/rules-and-preview-wave4.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement illustrated `app/(tabs)/rules.tsx` and visual bars in `app/(tabs)/stats.tsx`**

1. In `rules.tsx`: update title & intro, unify all rule text to `لطشة` / `اللطوش` / `لطشاته`, and render 3 clean pure-RN illustration strips inside their corresponding cards:
   - `rankLadder`: `A`, `K`, `Q`, `J`, `10`, `…`, `2` mini chips ordered right-to-left via `arabicRow()`.
   - `trumpCutDemo`: `A♥` (مقاد) vs `2♠` (طرنيب `♠` — `يفوز ✓`).
   - `scoringDemo`: `طلب 8 ← 9 لطوش = +9` (أخضر) vs `طلب 8 ← 6 لطوش = -8` (أحمر، والخصم `+7`).
   - Respect Android RTL contract (`safe` has `direction: "ltr"`, zero `alignItems: "flex-end"`).
2. In `stats.tsx`: add a compact horizontal progress bar inside the `نجاح طلباتك` `Metric` (`width: "${summary.ownContractAttempts === 0 ? 0 : Math.min(100, Math.max(0, summary.ownContractRate))}%"`) and a two-tone tricks split bar inside `RoundHistoryCard` (`tricksTeam0 / 13` emerald vs remaining muted crimson).

- [ ] **Step 4: Run full Wave 4 verification suite**

Run: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`
Expected: Clean exit 0, all tests passing.

- [ ] **Step 5: Commit, open PR #29, merge after CI, deploy & visually verify live on `360×800`**

```bash
git add app/\(tabs\)/rules.tsx app/\(tabs\)/stats.tsx tests/rules-and-preview-wave4.test.ts
git commit -m "feat(rules,stats): add illustrated tarneeb rules and stats visual bars"
```
Push branch → `gh pr create` (PR #29) → watch CI → squash-merge → watch VPS deploy → visually verify Settings pinned preview, Rules diagrams, and Stats bars live on `https://tarneb.duckdns.org` at `360×800`.

---

## Self-Review Checklist
- **Spec coverage:** Every item across Waves 1–4 in `docs/superpowers/specs/2026-12-23-ux-redesign-design.md` maps directly to Tasks 1–9.
- **Type consistency:** `getContractMeterState`, `TRICK_AREA_WIDTH`, `TRICK_SIDE_OFFSET`, `isTrump`, `trumpSuit`, `onSelectedCardChange`, `getSeatBidBadge`, `getCompactSuitDockMetrics`, `BiddingTableStage`, `resolveEffectiveViewportWidth`, `useEffectiveViewportWidth`, `WEB_MODAL_SHEET_FRAME`, and `SettingsLivePreview` use identical names and signatures across producers, consumers, and tests.
- **Review Focus coverage:** All 5 uncovered failure modes have explicit pinning tests in Tasks 1, 2, 4/5, 6, and 9.
- **Proportion & Ambiguity:** Concise, unambiguous signatures + exact spec values + checkable test assertions per step; no redundant full-file transcripts.
