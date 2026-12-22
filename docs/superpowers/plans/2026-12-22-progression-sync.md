# Progression Server Sync (Plan C) Implementation Plan

> **For agentic workers:** execute task-by-task with TDD (red → green → verify → ship).

**Goal:** Sync `ProgressionState` (XP, streaks, challenges, personal bests, dedup keys, and chosen `avatarFrame`) with the MySQL backend via tRPC, while keeping local storage as the source of truth during play and making zero network calls for anonymous guests.

**Architecture:**
- Add `avatarFrame: AvatarFrameId | null` to `ProgressionState` (default `null`) and pure `mergeProgression(local, remote)` in `lib/tarneeb/progression/state.ts`.
- Create a pure zod validation schema `lib/tarneeb/progression/schema.ts` (no React Native / AsyncStorage imports so Node `esbuild` bundles it cleanly) enforcing `MAX_PROGRESS_BYTES = 16 * 1024`, bounds, valid calendar/week keys, known challenge IDs, and strict objects.
- Add `player_progress` table in `drizzle/schema.ts` (`userId` PK, `data` JSON text, `totalXp` int, `updatedAt`) with generated migration `drizzle/0002_*.sql`, DB helpers `getPlayerProgress`/`upsertPlayerProgress` in `server/db.ts`, and protected tRPC routes `tarneeb.getProgress` and `tarneeb.saveProgress` in `server/routers.ts`.
- Extend `lib/tarneeb/account-sync.ts` with `getProgress`/`saveProgress`, `pullProgressFromCloud`, and `pushProgressToCloud`.
- Add `lib/tarneeb/progression/sync.ts` (`createDebouncedProgressPusher`, 2s default), push events (`match`/`levelUp`/`frame`/`reset`) and `applyMerged`/`setAvatarFrame` on `ProgressionController` & `ProgressionContext`.
- Mount `<ProgressionSyncBridge />` in `app/_layout.tsx` beside `<CosmeticsGuard />`, strictly gated on `getUserInfo()` (and `getSessionToken()` on native) so guests make 0 network requests.
- Pull progression alongside `pullAccountData` in `hooks/useAccountController.ts` on login/refresh.
- Update `DataResetSection` copy in `app/(tabs)/settings.tsx` to note progression is cleared locally and restored from the server when signed in.

**Spec:** `docs/superpowers/specs/2026-12-22-progression-system-design.md` §4.9, §9.

## Merge Rules (`mergeProgression`)
- `totalXp = max(local, remote)`; `bestStreak = max(local, remote, mergedStreak)`; `bests` takes max of `bestBidMade`, `bestRoundWinStreak`, `mostXpInDay`.
- Newer `lastActiveDay` wins `lastActiveDay`, `streak`, `freezeWeek`, `currentRoundWinStreak`, and `avatarFrame`.
- Same `lastActiveDay`: keeps higher `streak`, keeps non-null `freezeWeek` (no free freeze refund), tie-breaks primary by higher `totalXp`.
- Daily challenges: newer `day.key` wins; same `day.key` takes per-challenge `max(progress)` (recomputing `completed`) and `max(day.xp)`.
- Weekly challenge: newer `week.key` wins; same `week.key` and same challenge ID takes `max(progress)` (recomputing `completed`).
- `countedRoundKeys`/`countedMatchIds`: deduplicated union keeping primary's tail, capped at `MAX_COUNTED_ROUND_KEYS` (50) and `MAX_COUNTED_MATCH_IDS` (20).
- `seededAt`: earliest non-null timestamp.
- `avatarFrame`: taken from winning primary side (respecting explicit `null` unequip on newer device), and nulled if locked at the merged level.

## Tasks
1. **Pure `avatarFrame` + `mergeProgression` + storage normalization** (`tests/progression-merge.test.ts`).
2. **Pure zod schema** (`lib/tarneeb/progression/schema.ts`).
3. **Drizzle table + migration + `server/db.ts` + `server/routers.ts`** (`tests/progression-sync-server.test.ts`).
4. **Client sync + debouncer + controller push events + `ProgressionSyncBridge` + `useAccountController` + reset copy** (`tests/progression-sync-client.test.ts`).
5. **Verify**: `pnpm check`, `pnpm build`, `pnpm lint`, `pnpm test`.
6. **Ship**: PR → CI → merge → `deploy-vps` full rebuild → `curl` health & 401 check → live browser check at 360×800.
