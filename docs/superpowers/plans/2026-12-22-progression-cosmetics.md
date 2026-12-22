# Progression Cosmetics (Plan B) Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (red → green → commit).

**Goal:** Make the level rewards from Plan A usable: 3 new card backs, 4 avatar frames, 2 lockable theme packs, 4 level titles.

**Architecture:** One pure module `lib/tarneeb/progression/cosmetics.ts` maps reward IDs (single source of levels = `rewards.ts`) to concrete cosmetic keys and answers "is X unlocked at level L". Two new settings fields (`cardBackOverride`, `avatarFrame`) are normalized for *shape* in `loadStoredSettings`; *lock* enforcement happens in one place, `<CosmeticsGuard />`, which sits inside both providers and resets any locked selection once progression is hydrated (covers clear-data and tampered storage). Rendering uses `effectiveCardBack(pack, override)`.

**Spec:** `docs/superpowers/specs/2026-12-22-progression-system-design.md` §3, §9.

## Rulings (decided during planning)
- Concrete names: `back-arabesque` → `arabesque` (نقشة عربية), `back-second` → `sadu` (سدو), `back-third` → `palace` (القصر). `theme-desert` → pack `desert` (صحراء), `theme-second` → pack `andalus` (الأندلس).
- Desert pack uses the `arabesque` back (Lv5 < Lv10), Andalus uses `sadu` (Lv12 < Lv20) — a locked back is never reachable through a cheaper pack.
- Existing 4 packs and 5 base backs stay free.
- Seat 0 on the table has no avatar today, so frames render on the account profile and the settings picker only (no `table.tsx` change beyond the card-back line).
- Titles: `rising`, `table-owner`, `master`, `sheikh` added to `PLAYER_TITLE_DEFS`; `getUnlockedTitles(career, level = 1)` keeps old callers/tests valid.
- `avatarFrame` lives in `GameSettings` for now; Plan C adds it to the synced payload.

## Tasks
1. **cosmetics.ts (pure) + tests** — `AVATAR_FRAMES`, `COSMETIC_CARD_BACK_REWARDS`, `isCardBackUnlocked`, `isThemePackUnlocked`, `isAvatarFrameUnlocked`, `cosmeticUnlockLevel`, `lockedCosmeticsPatch(settings, level)`.
2. **themes.ts** — add `desert`/`andalus` packs (`rewardId`), add `arabesque`/`sadu`/`palace` keys, `effectiveCardBack()`. Update `theme-packs`/`settings-theme-picker` count assertions deliberately.
3. **card.tsx** — `CARD_BACK_THEMES` entries + pattern mapping for the 3 new backs.
4. **types/engine defaults/storage** — `cardBackOverride`, `avatarFrame` (`null` default), shape normalization + tests.
5. **player-titles.ts** — 4 level titles + tests; account page passes progression level.
6. **CosmeticsGuard** — mounted in `_layout.tsx` inside `GameProvider`; tests via source contract + pure patch tests.
7. **Rendering** — `effectiveCardBack` in `table.tsx`, Home bidding/round (`index.tsx`), settings preview.
8. **Settings UI** — locked theme cards (🔒 «يُفتح بالمستوى N»), «ظهر الورق» picker («حسب الثيم» + all backs), «إطار الصورة» picker («بلا إطار» + 4 frames). `AvatarFrameRing` component used on account profile.
9. **Verify** — `pnpm check`, `pnpm lint`, `pnpm test`; review; PR; deploy; live check.
