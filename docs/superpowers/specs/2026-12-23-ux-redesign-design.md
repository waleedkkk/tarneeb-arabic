# Tarneeb Arabic (طرنيب) — Design & UX Overhaul Specification

**Date:** 2026-12-23  
**Scope:** 4-Wave Unified Stage & Expressive UX Overhaul (PRs #26–#29)  
**Target Platforms:** Mobile portrait (`360×800`, `412×915`, Android APK) + Web/PWA (`https://tarneb.duckdns.org`, mobile & desktop)  
**Visual Direction:** Lively, expressive, high-clarity Arabic council card table (*طابع حيوي وتفاعلي قوي*) powered strictly by existing React Native + `react-native-reanimated` primitives (no new heavy graphics libraries).

---

## 1. Intent & Why

Tarneeb Arabic already has rock-solid rules, AI, progression, campaign, puzzles, leaderboard, and authentic Palestinian council chat. However, live mobile audits (`360×800`) and code reviews surfaced four major UX gaps that currently make the experience feel fragmented rather than seamless and alive:

1. **In-play table friction:** Left/right played cards (`playLeft: 22`) collide with the side opponent's tricks pill on `360px` screens; players must mentally sum individual seat badges to track team progress toward the contract; the player's own tricks pill (`0`) next to chat buttons has no label; trump cards in hand lack a quick visual badge; and key dramatic moments (trump cuts, trick sweeps, contract milestones) can feel much punchier.
2. **Screen-jump disconnect during Bidding & Trump Selection:** `Bidding` and `TrumpSelection` in `app/(tabs)/index.tsx` abandon the oval felt table for flat `ScrollView` pages with 4 text chips, require vertical scrolling to inspect suit strength, and display a misleading `"اسحب لمراجعة أوراقك"` hint on a non-interactive fan.
3. **Home, Web & Round Result polish gaps:** Home's top utility row duplicates `حسابي` and `إعدادات` (already present in the bottom tab bar), mixes Eastern (`١٣`) and Western (`31`, `+40 XP`) digits, and uses an oversized logo (`up to 220px`); on web, `<title data-rh="true"></title>` blanks out the browser tab title and wide desktop viewports stretch unframed; `RoundResult` lacks visual score progression toward `targetScore`.
4. **Settings & Rules discoverability:** Appearance settings have no live card/table preview, and `app/(tabs)/rules.tsx` still uses legacy terminology (`اللمّة`/`لممه`) and beta placeholder copy with zero visual illustrations.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Keep the player grounded on a **continuous, living table stage** from bidding through trump selection to playing tricks.
- Deliver **instant game-state legibility** at a glance (no overlapping cards/badges, clear team contract meter, labeled player tricks, trump markers in hand).
- Amplify **lively interactive feedback** for trump cuts, trick wins/sweeps, trump reveals, contract milestones, and round/match victory — scaled to `settings.animationSpeed`.
- Polish **Home, Web (tab title + desktop frame), Round Result, Settings (live preview), Rules (visual diagrams + unified `اللطوش` copy), and Stats (visual bars)**.
- Ship safely across **4 independent PR waves**, each verified locally (`pnpm check`, `pnpm lint`, `pnpm build`, `pnpm test`), deployed to VPS, and visually verified on `360×800`.

### Non-Goals
- Modifying core game rules (`lib/tarneeb/engine.ts`), AI logic (`lib/tarneeb/ai*.ts`), multiplayer protocol (`network-protocol.ts`), or database schema.
- Adding Lottie, Skia, WebGL, Canvas, or other heavy animation/rendering packages.
- Changing suit names or suit ordering (`spades` بستوني → `hearts` كبة → `clubs` سباتي → `diamonds` ديناري).
- Altering multiplayer action wiring (`requestBid`, `requestTrump`, `requestNextRound`, `startRtcMatch`, `startRoomMatch`).

### Anti-Goals (Failure Conditions)
- Any horizontal overflow (`scrollWidth > innerWidth`) or clipped card fan / bid controls on `360×800` or `412×915`.
- Breaking the RTL contract (`direction: "ltr"` on screen roots + `arabicRow()` / `rtlTextAlign()` verified by `tests/rtl-direction-contract.test.ts`).
- Introducing `"🏆"` into `components/tarneeb/table.tsx` (forbidden by `tests/trump-and-table-ui.test.ts`).
- Blocking player input with sluggish animations or ignoring `settings.animationSpeed`.
- Breaking `hasCompletePlayerSeats`, AI fairness, chat dialect/no-hardcoded-names, or PWA precache tests.

---

## 3. Technical Constraints

- **Stack:** Expo SDK 54, React Native 0.81, React 19, TypeScript, `react-native-reanimated`, `react-native-gesture-handler`, StyleSheet + NativeWind, Vitest (`pnpm` only).
- **RTL Contract:** Screen roots keep `direction: "ltr"`; Arabic horizontal rows use `arabicRow()`; `components/tarneeb/table.tsx` remains an isolated `ltr` island with explicit `writingDirection: "rtl"` on Arabic `<Text>`.
- **Tab Bar Visibility:** `isGamePhase(state.phase)` hides the bottom tab bar during `"bidding" | "trump" | "playing" | "trickResult" | "roundResult"` and restores it on `"home"`.
- **Android SafeArea Contract:** Tab screens (`settings.tsx`, `rules.tsx`, `stats.tsx`, and scrollable phases inside `index.tsx`) use `TAB_SCREEN_SAFE_EDGES` (`["top", "left", "right"]`) + `getTabScreenBottomPadding(...)`. Full-viewport table and Home retain `["top", "left", "right", "bottom"]`.
- **Test Contracts to Respect or Consciously Evolve:**
  - `tests/trump-and-table-ui.test.ts`: `trickArea.zIndex > playerSeat.zIndex`; `playTop > 26`, `playBottom > 6`, `playLeft > 10`, `playRight > 10`; no `"🏆"` in `table.tsx`; `MatchLogButton` stays available in Bidding and Trump phases (not in playing `tableAction`).
  - `tests/bidding-ux.test.ts`: `TRUMP_REVEAL_DELAY_MS === 1000`; `pendingTrump` highlights the revealed suit and announces bidder name; bidder title distinguishes partner (`يختار شريكك الطرنيب`) vs opponent (`يختار الخصم الطرنيب`); hand stays hidden during Trump phase when `!humanIsBidder`; `trumpBidKicker` remains prominent.
  - `tests/bidding-layout-android.test.ts` & `tests/bidding-frame-fit.test.ts`: SafeArea geometry and fan-fit math must be updated cleanly in Wave 2 to reflect the unified table stage while keeping zero clipping on `360×800` and `412×915`.
  - `tests/home-polish.test.ts` & `tests/settings-polish.test.ts`: Update specific obsolete assertions (`logoSize` factor, removed duplicate utility buttons) while keeping core invariants (`اجمع اللطوش`, no `اللمم`, `onStart`/`onLocal`, `justifyContent: "space-between"`, `settingsAccent` inside bounds).

---

## 4. Approaches Considered & Chosen Direction

### Approach 1 (Chosen): 4-Wave Unified Table Stage & Expressive Reanimated Feedback
Deliver all four pillars as 4 sequential, independently deployable PRs, upgrading Bidding & Trump Selection onto a shared oval table stage with live seat bid bubbles and expressive Reanimated feedback.
- **Why chosen:** Eliminates jarring screen jumps during a round, achieves the user's desired lively interactive feel with zero new dependencies, and keeps every PR tightly scoped, testable, and verifiable live on `360×800`.
- **Trade-offs:** Requires updating Bidding/Trump layout tests in Wave 2 and shipping 4 PRs sequentially instead of one monolithic PR.

### Approach 2 (Rejected): Conservative 2-PR Polish Keeping Separate Bidding ScrollView
Keep Bidding and Trump as separate flat ScrollView screens and only visually tweak them.
- **Why rejected:** Preserves the jarring transition between bidding and playing, falling short of the cohesive council-table experience the user chose.

### Approach 3 (Rejected): Heavy Canvas/Skia Particle Engine
Introduce Skia/Canvas shaders and full-screen particle engines.
- **Why rejected:** Bloats PWA web bundle size, risks frame drops on low-end Android devices, and complicates cross-platform web/APK parity.

---

## 5. Detailed Design by Wave

### Wave 1 — Live Playing Table & Expressive In-Play Feedback (PR #26)
**Primary files:** `components/tarneeb/table.tsx`, `components/tarneeb/card.tsx`, `components/tarneeb/card-fan.tsx`, `tests/trump-and-table-ui.test.ts`, new `tests/table-ux-wave1.test.ts`.

1. **Fix Side Card Overlap on Real `303px` Inner Felt (`360×800`) — *Engineering Call*:**
   - Actual inner `tableFelt` width at `360px` is `303px` (`360 - 24` screen padding `- 22` wood frame `- 11` gold trim).
   - For side seats (seat 1 Left and seat 3 Right), tuck the gold tricks badge (`cardCountPill`) onto the **bottom-outer corner of the circular avatar** (instead of inline next to the name in `seatInfoRow`) and cap `nameRow` `maxWidth: 66` (`numberOfLines={1}`), keeping both side seats strictly within `< 62px` of the left/right felt edges while keeping full `54×78` played cards intact.
   - Tighten `trickArea` to `width: 204` (`translateX: -102`), `playLeft: { left: 28, top: 76 }`, `playRight: { right: 28, top: 76 }`, `playTop: { top: 34, left: 75 }`, `playBottom: { bottom: 18, left: 75 }`. On `303px` felt, side card edges start at `49.5 + 28 = 77.5px` (`>= 15px` clear of the `< 62px` side seats!) while satisfying `playLeft > 10`, `playRight > 10`, `playTop > 26`, `playBottom > 6`, and `trickArea.zIndex > playerSeat.zIndex`.
2. **Live Contract Progress Meter (Top HUD / Under Crest):**
   - When `state.bidding.highestBid !== null && state.bidding.highestBidder !== null`, render a compact pill directly beneath the top score bar (above the top wood rim, height `22–24px` so table felt height stays generous):
     - Shows bidder team label (`طلبكم` or `طلب الخصم`), live trick count vs bid (`${bidderTeamTricks} / ${bid}`), and a slim progress fill bar (`height: 4px`, rounded).
     - Semantic states via `getContractMilestone` + remaining tricks:
       - **In progress (safe/neutral):** Gold fill (`APP_COLORS.gold`).
       - **One trick away (`bid - bidderTeamTricks === 1`):** Bright gold pulse (`APP_COLORS.goldBright`).
       - **Secured (`bidderTeamTricks >= bid`):** Emerald green (`#4ADE80`) + `✓` badge.
       - **Broken (`opponentTricks > 13 - bid`):** Crimson soft (`#FCA5A5`) + `✕` badge.
     - Pulses gently (`scale 1 -> 1.07 -> 1` via Reanimated) whenever `bidderTeamTricks` increments.
3. **Clearer Bottom Hand Controls & First-Tap Play Hint:**
   - Replace the unlabeled gold `0` pill in `handMeta` with a compact labeled pill: `لطوشك ${tricksBySeat[0]}` (keeping compact width so `[💬] [📜] [🔊] [لطوشك 0]` fits easily in one centered row).
   - Add a lightweight optional callback `onSelectedCardChange?: (card: Card | null) => void` on `CurvedCardHand`. When `humanTurn` is true and a card is lifted (`selectedCard !== null`), display a crisp floating micro-hint right above the hand header (e.g., `اضغط مجددًا لرمي ${cardLabel(selectedCard)}`) that disappears immediately on play or deselect — zero layout shift.
4. **Trump Badge on Cards in Hand — *Engineering Call*:**
   - Add optional `isTrump?: boolean` prop to `PlayingCard` and `trumpSuit?: Suit | null` to `CurvedCardHand` (passed from `GameTable` as `state.bidding.trumpSuit`).
   - Because `CurvedCardHand` stacks cards left-to-right exposing only `23.2px` (`360px`) to `27.5px` (`412px`) on each card's **left strip**, place the trump marker strictly in the **exposed left strip**:
     - A crisp `2.5px` gold accent bar along the left edge (`rgba(227, 179, 65, 0.92)`), plus a compact `13×13` gold `★` pip tucked in the **lower-left corner** (`left: 4, bottom: 5`, well below `y = 40px` where `cardPipSize = "large"` ends, leaving `cornerIndex` untouched for `tests/card-readability.test.ts`).
     - Dimmed naturally beneath `disabledOverlay` when a trump card is not currently legal.
5. **Lively Interactive Effects (Scaled to `animationSpeed`):**
   - **Trump Cut Burst:** When `isTrumpCutBySeat(seat)` is true on a played `TrickCard`, run an energetic scale-bounce (`1 -> 1.12 -> 1`) with an expanding crimson-gold ring and a brief floating micro-tag (`قطع!`) above the cut card for `900ms * motion`.
   - **Trick Winner Celebration:** When `state.phase === "trickResult"` and `state.lastTrick`, pulse a bright gold aura ring around the winning seat's avatar (including a subtle bottom gold glow on the player's `لطوشك` pill if seat `0` won) while the 4 cards sweep toward the winner.
   - **Expressive Contract Milestone Banner:** Upgrade `milestoneBanner` entrance from static fade to an energetic spring-like scale pop (`0.78 -> 1.04 -> 1`) with high-contrast subtitle (`+N` secured / contract broken). Never use `"🏆"` in `table.tsx` (use `★` / `✦` / `⚡`).

---

### Wave 2 — Unified Table Stage for Bidding & Trump Selection (PR #27)
**Primary files:** new `components/tarneeb/bidding-table-stage.tsx`, `app/(tabs)/index.tsx`, `tests/bidding-ux.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/bidding-frame-fit.test.ts`, `tests/responsive-layout.test.ts`, new `tests/unified-bidding-stage.test.ts`.

1. **Shared Felt Table Stage (`BiddingTableStage`):**
   - Renders the same visual theme pack (`getThemePack(settings.themePack)`), wood rim, gold trim, oval felt, and 3 opponent seats (Top = Partner seat 2, Right = Opponent seat 3, Left = Opponent seat 1) with their real avatars and names — plus a compact top HUD containing `الجولة {round}`, phase pill (`المزايدة` / `اختيار الطرنيب`), highest bid readout, `MatchLogButton`, and `MatchActions`.
   - Active bidder seat displays the same animated gold `turnAuraRing` used on `GameTable`.
2. **Live Seat Bid Bubbles (Bidding Phase):**
   - Directly beneath/beside each player seat (and above the player's hand for seat 0), display their latest bid status from `state.bidding.bids` / `activeSeats`:
     - Highest bidder: glowing gold pill `طلب {bid} ★`
     - Passed seat: muted slate pill `مرّر`
     - Active thinking seat: pulsing pill `يفكّر…` (or `دورك!` for seat 0)
   - Center oval displays a crisp **Highest Bid Medallion** (`العرض الأعلى: 8 — ليان` or `بانتظار أول طلب`) so the auction status is readable at a single glance.
3. **Compact No-Scroll Bottom Control Dock + Collapsible Suit Strength:**
   - Below the oval felt sits a **unified bottom control dock** directly above the player's `CurvedCardHand` (keeping all 3 opponent seats 100% unobstructed on the felt!):
     - **During Bidding:** 2 compact rows of bid buttons `minBid..13` + a full-width row combining `مرّر (تمرير الدور)` and a compact toggle chip `قوة الأنواع ▾` (visible when `settings.showStrengthIndicator` is true).
     - When `قوة الأنواع` is toggled open, it floats as an absolute popover over the lower felt (matching the floating emote picker pattern) showing the 4 `SuitStrengthCard`s + `StrengthInfoButton` + `الأقوى: {suitName}` — **zero layout shift and zero scrolling on `360×800`**.
     - Directly below the dock sits the player's `CurvedCardHand` (`compactLayout`, `interactive={false}`) with accurate header text `أوراقك لهذه الجولة` (removing the misleading `"اسحب لمراجعة أوراقك"` string).
   - Preserves all existing bidding dispatch wiring (`rtc.requestBid`, `room.requestBid`, `game.submitHumanBid`) and memoized `getHandStrengths(biddingHand)`.
4. **Unified Trump Selection in the Same Bottom Control Dock (`phase === "trump"` — *User Decision*):**
   - Uses the exact same `BiddingTableStage` so `"bidding"` → `"trump"` → `"playing"` stays on one continuous table!
   - Center oval displays `trumpBidKicker` (`fontSize: 22`, `"الطلب {highestBid}"`) and partner-vs-opponent heading (`"اختر الطرنيب"` / `"يختار شريكك الطرنيب"` / `"يختار الخصم الطرنيب"`), keeping all 3 seats completely visible.
   - **When `humanIsBidder`:** The 4 interactive suit buttons (`♠ ♥ ♣ ♦`, styled as a crisp 4-column or compact 2×2 dock inside the **bottom control dock** right above `CurvedCardHand`, keeping every touch target `>= 48px` tall) swap smoothly into the exact slot previously occupied by the bid grid, with the toggleable `قوة الأنواع ▾` popover available without shifting the table.
   - **When `!humanIsBidder`:** Player hand remains hidden (preserving existing fairness/clarity invariant), and the 4 suit indicators remain visible/dimmed in the dock.
   - **Dramatic Trump Reveal (`pendingTrump`):** When partner or opponent chooses trump (`TRUMP_REVEAL_DELAY_MS = 1000`), highlight the chosen suit button (`suitButtonSelected`, undimmed) AND animate a bold glowing center-table **Trump Reveal Card** (`scale 0.72 -> 1.06 -> 1`, gold halo) showing the large suit symbol and `{revealerName} اختار {suitName(revealedSuit)}`.
5. **SafeArea & Test Alignment:**
   - Maintain Android SafeArea clearance on `360×800`, `412×915`, and Redmi 14C (`insets.bottom = 24..36`) with zero clipping. Update `tests/bidding-ux.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/bidding-frame-fit.test.ts`, and `tests/responsive-layout.test.ts` cleanly to enforce the unified stage + compact dock geometry.

---

### Wave 3 — Home Polish, Full Desktop Web Framing & Expressive Round Result (PR #28)
**Primary files:** new `lib/tarneeb/viewport-width.tsx`, `app/_layout.tsx`, `app/(tabs)/index.tsx`, `components/tarneeb/card-fan.tsx`, `components/tarneeb/table.tsx`, `components/tarneeb/speech-bubble.tsx`, `components/tarneeb/bidding-table-stage.tsx`, plus modal sheet containers (`local-room-sheet.tsx`, `chat-drawer.tsx`, `campaign-sheet.tsx`, `leaderboard-sheet.tsx`, `daily-puzzle-sheet.tsx`, `challenges-sheet.tsx`, `trick-history-modal.tsx`, `level-up-modal.tsx`, `account-management-section.tsx`, `profile-editor-sheet.tsx`), `tests/home-polish.test.ts`, new `tests/web-polish-and-result.test.ts`.

1. **Home Screen De-Duplication & Balance (`app/(tabs)/index.tsx`):**
   - Remove the redundant `حسابي` and `إعدادات` buttons from `homeUtilityRow` (both are permanently accessible in the bottom tab bar). Keep `مجلس طرنيب` on the right and `🏅 #{councilRank}` leaderboard pill on the left.
   - Unify digits: change `homeRoundNumber` from `"١٣"` to `"13"` so every number on Home uses consistent Western Arabic digits (`13`, `40 XP`, `0/10`, `#1`).
   - Tune `logoSize` to `Math.min(188, Math.max(136, Math.round(height * 0.22)))` so the Home screen fits cleanly within `360×800` with comfortable breathing room and no cramped scroll.
2. **Web Browser Tab Title & Complete `460px` Desktop Portrait Framing — *User Decision*:**
   - **Tab Title (`app/_layout.tsx`):** On `Platform.OS === "web"`, sync `document.title = "طرنيب — لعبة الورق العربية"` on mount and on `usePathname()` route transitions, removing/overriding any empty `<title data-rh="true">` so the browser tab never evaluates to `""`.
   - **Effective Viewport Width Provider (`lib/tarneeb/viewport-width.tsx`):** Export `DESKTOP_FRAME_MAX_WIDTH = 460`, `DESKTOP_FRAME_BREAKPOINT = 520`, and `useEffectiveViewportWidth()` (returns `Math.min(width, DESKTOP_FRAME_MAX_WIDTH)` on `Platform.OS === "web"` when `width > DESKTOP_FRAME_BREAKPOINT`, and raw `width` on mobile web & native).
   - **Framed Shell (`app/_layout.tsx`):** On desktop web (`width > 520`), wrap the app inside a centered `width: "100%"`, `maxWidth: 460`, `overflow: "hidden"` portrait frame with subtle gold hairline side borders and ambient emerald-night `#04140E` backdrop. Mobile (`<= 520px`) remains 100% edge-to-edge.
   - **Layout Consumers:** Switch `card-fan.tsx`, `table.tsx`, `speech-bubble.tsx`, `bidding-table-stage.tsx`, and `index.tsx` width reads to `useEffectiveViewportWidth()` so the card fan, speech bubbles, and bid grids never expand past `460px` on desktop.
   - **Framed Modals/Sheets:** Cap all portaled `<Modal>` sheet/dialog inner containers across the app (`local-room-sheet`, `chat-drawer`, `campaign-sheet`, `leaderboard-sheet`, `daily-puzzle-sheet`, `challenges-sheet`, `trick-history-modal`, `level-up-modal`, `personaCard`, `gameMenuSheet`, `logSheet`, `account-management-section`, `profile-editor-sheet`) with `maxWidth: DESKTOP_FRAME_MAX_WIDTH`, `width: "100%"`, `alignSelf: "center"` on web so nothing stretches across a 1440px desktop viewport.
3. **Expressive Round Result & Match Celebration (`RoundResult` in `app/(tabs)/index.tsx`):**
   - Add an animated entrance (Reanimated `FadeIn` / scale-pop on the victory/loss badge + pulsing star accents when `matchWinner === "فريقك"`).
   - Add a **Target Score Progress Card** directly inside `finalScore` showing both teams' progress bars toward `state.targetScore` (e.g., `فريقك: 18 / 31` vs `الخصم: 9 / 31`) with smooth animated width fill and high-contrast `+N` / `-N` round delta pills.
   - Add a compact **Contract Recap Pill** (`{bidderName} طلب {bid} {suitSymbol} · اللطوش {tricks0}–{tricks1}`) so players immediately see why points changed without opening the log modal.
   - Preserve all existing actions (`الجولة التالية`, `إعادة اللعب`, `خروج سريع`, `MatchLogButton`, campaign stage progression, `LevelUpModal`, and `DevTranscriptGate`).

---

### Wave 4 — Pinned Live Settings Preview, Visual Rules & Stats Polish (PR #29)
**Primary files:** new `components/tarneeb/settings-live-preview.tsx`, `app/(tabs)/settings.tsx`, `app/(tabs)/rules.tsx`, `app/(tabs)/stats.tsx`, `tests/settings-polish.test.ts`, new `tests/rules-and-preview-wave4.test.ts`.

1. **Pinned Compact Live Visual Preview in Settings (`SettingsLivePreview` — *User Decision*):**
   - Hoisted **above the `ScrollView`** (pinned/sticky) whenever `activeTab === "appearance"` ("المظهر والطاولة") inside `app/(tabs)/settings.tsx`, replacing the old scrollable `AppearancePreview`.
   - Compact height (`104px`, plus subtle `8px` margin) so on `360×800` there remains `~420px` of comfortable scroll area below the header + preview while **every** appearance control (`themePack`, `cardFaceColor`, `cardBackOverride`, `cardPipSize`, `cardEmblemSize`, `cardFanCurve`, and `tableTextSize`) visibly updates in real time on tap!
   - Renders a mini oval felt slice styled with live `getThemePack(settings.themePack)` felt gradient/color + gold trim, containing:
     - 3 overlapping compact `PlayingCard`s (`A♠` with `isTrump`, `K♥`, `10♦`) using live `cardFace`, `cardPipSize`, `cardEmblemSize`, and `cardFanCurve` spread.
     - 1 live `CardBack` using `effectiveCardBack(pack, settings.cardBackOverride)`.
     - 1 compact sample player name/tricks pill reflecting `tableTextSize` (`normal` vs `large`).
   - Preserves all existing `tests/settings-polish.test.ts` invariants (`settingsAccent`, `snapshotValue`, `workspaceKickerBar`, `modeLabel`, `updateSettings({ themePack })`).
2. **Visual Illustrated Rules Screen (`app/(tabs)/rules.tsx`):**
   - Replace legacy terms (`حسم اللمّة`, `لممه`) with unified terminology (`حسم اللطشة`, `لطشاته`, `اللطوش`).
   - Replace draft copy (`قواعد النسخة المحلية` / `يمكن تكييف سياسة النقاط لاحقًا`) with clean production copy (`قواعد لعبة الطرنيب` / `دليل سريع ومصوّر لقواعد اللعب وحساب النقاط داخل المجلس.`).
   - Add 3 compact, pure-RN visual illustration blocks inside the relevant rule cards (maintaining `direction: "ltr"` on `SafeAreaView` and zero `alignItems: "flex-end"` on `rules.tsx` as guarded by `tests/bidding-layout-android.test.ts`):
     1. **قوة الأوراق (Rank Ladder):** Mini card chips from strongest to weakest (`A ← K ← Q ← J ← 10 … 2`) with red/black suit accents.
     2. **مثال القطع بالطرنيب (Trump Cut Visual):** Mini trick comparison showing `A♥` (مقاد) defeated by `2♠` (طرنيب `♠`) with a gold winner badge.
     3. **مثال النقاط (Scoring Visual):** Two side-by-side mini outcome pills: `طلب 8 ← جمع 9 = +9` (أخضر) vs `طلب 8 ← جمع 6 = -8` (أحمر، والخصم `+7`).
3. **Stats Screen Visual Polish (`app/(tabs)/stats.tsx`):**
   - Add a sleek mini progress bar inside the `نجاح طلباتك` metric card (`0%..100%`) and a proportional two-tone tricks bar (`team0` emerald vs `team1` muted crimson) inside each `RoundHistoryCard` for instant visual scannability.

---

## 6. Engineering Calls Made & Decisions Left to the Builder

### Engineering Calls Recorded
1. **Side-seat badge relocation (Wave 1):** Relocate side-seat `cardCountPill` onto the avatar's outer bottom corner with `nameRow` `maxWidth: 66` so `54×78` played cards sit comfortably inside the `303px` inner felt on `360×800` without collision or shrinking.
2. **Left-strip trump indicator (Wave 1):** Render the gold trump bar + `13×13` `★` pip on the exposed lower-left strip (`left: 4, bottom: 5`) of `PlayingCard` so overlapping cards in a 13-card hand never hide the trump marker and `cornerIndex` remains unchanged.

### Decisions Left to the Builder
- Exact Reanimated easing curves, millisecond fine-tuning (scaled by `motionFactor`), border opacities, and minor spacing adjustments within each wave so long as `360×800` and `412×915` have zero overflow and all unit + visual checks pass.
- Internal helper decomposition (e.g., pure geometry helpers under `lib/tarneeb/` for easy Vitest coverage of Wave 1/Wave 2 layout bounds and contract meter state).
- Exact copy refinements for micro-hints as long as copy is natural Arabic and strictly follows the unified `اللطوش` / `لطشة` terminology.

---

## 7. Verification Strategy (Per Wave)

1. Local checks: `rm -f expo-env.d.ts && rm -rf .expo/types .expo/web && pnpm check && pnpm lint && pnpm build && pnpm test`.
2. PR opened against `main`, CI `verify` passes, squash-merged, VPS deploy (`Deploy to VPS container` / `Fast deploy`) succeeds.
3. Live mobile browser verification (`360×800`) on `https://tarneb.duckdns.org` with host-verified screenshot inspection via `view_file` confirming visual polish, zero horizontal overflow, and zero console errors.
