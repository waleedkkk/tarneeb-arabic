# Living Lobby & Simulated Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a server-authoritative Living Lobby («مجالس طرنيب») with realistic simulated rooms (`4/4` display-only + `1/4–3/4` open), seamless `1–4` human + bot online rooms with zero bot leaks, dual invites (external link/code/QR + in-app available players), server-side Arabic bot chat, uniform room XP, and live Admin Dashboard enable/disable & customization controls.

**Architecture:** Extend the existing `RoomManager` / `MatchManager` / `GameSession` / `/ws` server core with an opt-in `mode: "lobby"` (leaving all legacy `BUG-01..06` LAN/WS invariants untouched). Add a lightweight 5s-tick `LobbySimulator`, an isolated per-room `ServerMatchRunner` + `ServerRoomChatCoordinator`, and a dedicated `WSS /ws/lobby` + `/api/lobby/*` layer for lobby presence and invites, feeding lazy-loaded Arabic RTL client sheets (`OnlineLobbySheet`, `OnlineRoomStaging`) and `admin-web` LiveOps controls.

**Tech Stack:** TypeScript, Expo SDK 54, React Native 0.81, React 19, Express, `ws`, tRPC + Zod, Vitest, Vite (`admin-web`), pnpm 9.12.0.

**Spec:** [docs/superpowers/specs/2026-12-29-living-lobby-simulated-rooms-design.md](../specs/2026-12-29-living-lobby-simulated-rooms-design.md)

## Global Constraints

- Package manager: `pnpm` only (`pnpm-lock.yaml`). Before merging each wave: `pnpm check`, `pnpm lint`, and `pnpm test` must pass with 0 errors.
- UI Language & RTL Contract: Arabic UI strings; screen roots keep `direction: "ltr"` and horizontal rows use `arabicRow()` from `lib/rtl-style.ts` (enforced by `tests/rtl-direction-contract.test.ts`).
- Theme Contract: Every UI surface and text consumes `useAppTheme()` tokens (`placeholderTextColor={appTheme.colors.mint}` on every `TextInput`); no binary `"emerald"`/`"sapphire"`/`"ishraqa"` checks (enforced by `tests/theme-leak-guard.test.ts`).
- AI Fairness & Safety: Keep `hasCompletePlayerSeats` guard in `lib/tarneeb/engine.ts`; server AI (`chooseAiBid`, `chooseAiTrump`, `chooseAiCard`) reads visible match knowledge only.
- Zero Bot-Leak Contract: Client payloads from `/api/lobby/*`, `/ws/lobby`, and online `/ws` (`matchMode: "onlineRoom"`) never expose `isVirtual`, `presence: "bot"`, `bot-*` IDs, or `personaId`; `tarneeb.getPublicConfig` never returns `lobbySimulation`.
- Legacy Test Compatibility: Default `RoomManager` / `WsTransport` behavior (`mode !== "lobby"`) preserves `BUG-01..06` tests verbatim; `RoomMemberSchema.isVirtual` stays intact for LAN/RTC.
- Web Boot Budget: All new lobby sheets/modals are loaded via `React.lazy` so initial `__common` bundle size stays slim.

## Review Focus

1. **Bot identity leakage across every client boundary** — `/api/lobby/snapshot`, `/ws/lobby`, `/ws` `room_state` & `game_state`, and `tarneeb.getPublicConfig` must never contain `isVirtual`, `presence: "bot"`, `bot-*`, `personaId`, or `lobbySimulation` (pinned in Tasks 1 & 4).
2. **Seat race between real human join and bot auto-fill / reserved seats** — a real human joining at the exact tick a bot auto-fill timer fires must win the seat (or displace a non-invited bot while waiting), and bots must never claim a `reserved` seat (pinned in Task 3).
3. **Host permanent disconnect or all-human departure stalling match or leaking timers** — `trickResult` (`1400ms`), `roundResult` (`5000ms`), host migration, and `30s`/`90s` idle cleanup must run deterministically with zero dangling `setTimeout`/`setInterval` handles (pinned in Task 4).
4. **Duplicate bot chat or cross-room chat memory bleed** — client bot chat director must stay disabled when `matchMode === "onlineRoom"`, and two concurrent server rooms must maintain isolated `ServerRoomChatCoordinator` state without touching the global `lib/tarneeb/chat/state.ts` singleton (pinned in Tasks 7 & 9).
5. **Admin live hot-reload & capacity starvation** — toggling `simulationEnabled: false` or changing `customRoomNames`/`customBotNames`/min-max counts must reconcile simulated rooms immediately without restart, never terminate human matches, and exclude simulated rooms from `limits.maxConcurrentRooms` (pinned in Task 10).

---

## Wave 1 — Server Core & Protocols

### Task 1: Admin `lobbySimulation` Config Schema & `getPublicConfig` Redaction

**Files:**
- Modify: `shared/game-admin-config.ts`
- Modify: `server/routers.ts:423-429`
- Test: `tests/lobby-admin-config.test.ts`

**Interfaces:**
- Produces:
  - `features.livingLobbyEnabled: boolean` (default `true`) in `GameAdminConfig` (publicly exposed in `tarneeb.getPublicConfig`)
  - `LobbySimulationConfig` Zod schema & type in `shared/game-admin-config.ts`:
    - `simulationEnabled: boolean` (default `true`)
    - `botChatEnabled: boolean` (default `true`)
    - `allowGuestLobby: boolean` (default `true`)
    - `simulatedInGameRoomsMin: number` (`0..15`, default `4`)
    - `simulatedInGameRoomsMax: number` (`0..15`, default `7`)
    - `simulatedOpenRoomsMin: number` (`0..8`, default `2`)
    - `simulatedOpenRoomsMax: number` (`0..8`, default `4`)
    - `simulatedAvailablePlayersMin: number` (`0..20`, default `6`)
    - `simulatedAvailablePlayersMax: number` (`0..20`, default `10`)
    - `autoFillGraceSeconds: number` (`2..60`, default `8`)
    - `autoFillStaggerSeconds: number` (`2..30`, default `5`)
    - `botInviteAcceptRatePct: number` (`0..100`, default `85`)
    - `customRoomNames: string[]` (max `40` entries, each trimmed `1..30` chars, default `[]`)
    - `customBotNames: string[]` (max `60` entries, each trimmed `1..24` chars, default `[]`)
  - `stripPrivateConfigForPublic(config: GameAdminConfig): Omit<GameAdminConfig, "lobbySimulation">` helper exported from `shared/game-admin-config.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/lobby-admin-config.test.ts` asserting:
- `DEFAULT_GAME_ADMIN_CONFIG.features.livingLobbyEnabled === true` and `DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation` matches all defaults above.
- `normalizeGameAdminConfig` clamps out-of-range numbers, enforces `max >= min` for all three min/max pairs, trims/deduplicates `customRoomNames` & `customBotNames`, and caps array sizes at `40` / `60`.
- `stripPrivateConfigForPublic(DEFAULT_GAME_ADMIN_CONFIG)` omits `lobbySimulation` while preserving `features.livingLobbyEnabled`.
- `server/routers.ts` `getPublicConfig` calls `stripPrivateConfigForPublic(config)` and never spreads raw `lobbySimulation`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/lobby-admin-config.test.ts`
Expected: FAIL (`lobbySimulation` / `stripPrivateConfigForPublic` not defined).

- [ ] **Step 3: Implement `lobbySimulation`, `features.livingLobbyEnabled`, and `stripPrivateConfigForPublic`**

Update `shared/game-admin-config.ts` schema, defaults, and normalizer (ensuring `max >= min` clamping and safe string sanitization). Update `server/routers.ts` `getPublicConfig` to return `{ ...stripPrivateConfigForPublic(config), version, musicCatalog }`. Keep `admin.getGameConfig` / `admin.updateGameConfig` returning the full config including `lobbySimulation`.

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm vitest run tests/lobby-admin-config.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add shared/game-admin-config.ts server/routers.ts tests/lobby-admin-config.test.ts
git commit -m "feat: add admin lobbySimulation config and redact from public config"
```

---

### Task 2: `SimulatedPlayerPool` & HMAC `GuestToken`

**Files:**
- Create: `server/game/simulated-player-pool.ts`
- Create: `server/game/guest-token.ts`
- Test: `tests/simulated-player-pool.test.ts`

**Interfaces:**
- Produces in `server/game/simulated-player-pool.ts`:
  - `interface SimulatedIdentity { publicId: string; name: string; avatarKey: string; gender: "male" | "female"; level: number; title: string; personaId: AiPersonaId }`
  - `class SimulatedPlayerPool`:
    - `constructor(options?: { customNames?: string[]; rng?: () => number })`
    - `setCustomNames(names: string[]): void`
    - `acquire(opts?: { excludeIds?: Iterable<string>; preferredGender?: "male" | "female" }): SimulatedIdentity | null`
    - `release(publicId: string): void`
    - `get(publicId: string): SimulatedIdentity | undefined`
    - `get activeCount(): number`
- Produces in `server/game/guest-token.ts`:
  - `interface GuestIdentity { playerId: string; name: string; avatarKey?: string; issuedAt: number }`
  - `mintGuestToken(input: { playerId?: string; name: string; avatarKey?: string }, secret?: string): { token: string; identity: GuestIdentity }`
  - `verifyGuestToken(token: string, secret?: string): GuestIdentity | null`

- [ ] **Step 1: Write the failing test**

Create `tests/simulated-player-pool.test.ts` asserting:
- Built-in pool provides at least `48` distinct identities with `publicId` matching `/^p_[0-9a-f]{8}$/` (never `bot-*`), levels in `3..38`, valid title labels from `PLAYER_TITLE_DEFS`, valid `personaId` in the 7 base personas, and non-empty `avatarKey`.
- Acquiring `40` identities yields zero duplicate `publicId` values; releasing returns them to the pool for reuse.
- `setCustomNames(["أبو فهد", "نور القمر"])` injects those names into newly acquired identities while preserving uniqueness and valid gender-matched avatars.
- `mintGuestToken` produces `playerId` matching `/^g_[0-9a-f]{12}$/`, `verifyGuestToken` round-trips cleanly, rejects tampered signatures with `null`, and preserves `playerId` when renewing with an existing valid `playerId`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/simulated-player-pool.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement `SimulatedPlayerPool` and `guest-token.ts`**

Use the 42 avatar keys from `lib/tarneeb/personas.ts` (copied as pure string keys so server files never import React Native image assets), `PLAYER_TITLE_DEFS` from `lib/tarneeb/player-titles.ts`, and `node:crypto` (`createHmac`, `timingSafeEqual`, `randomBytes`) in `guest-token.ts` using `ENV.cookieSecret` (falling back to a per-process ephemeral CSPRNG secret when `NODE_ENV !== "production"` and `cookieSecret` is empty).

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm vitest run tests/simulated-player-pool.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/game/simulated-player-pool.ts server/game/guest-token.ts tests/simulated-player-pool.test.ts
git commit -m "feat: add simulated Arabic player pool and signed guest tokens"
```

---

### Task 3: `RoomManager` `"lobby"` Mode & `LobbySimulator` 5s Tick

**Files:**
- Modify: `server/game/room-manager.ts`
- Create: `server/game/lobby-simulator.ts`
- Test: `tests/lobby-simulator.test.ts`

**Interfaces:**
- Consumes: `LobbySimulationConfig` (Task 1), `SimulatedPlayerPool` & `SimulatedIdentity` (Task 2).
- Produces in `server/game/room-manager.ts`:
  - Optional fields on `RoomSeatMember`: `avatarKey?: string`, `gender?: "male" | "female"`, `level?: number`, `title?: string`, `invitedBot?: boolean`
  - Optional `presence` value `"reserved"` (locked empty seat for friend invite)
  - Optional fields on `GameRoom`: `mode?: "legacy" | "lobby"`, `visibility?: "public" | "private"`, `title?: string`, `isSimulated?: boolean`, `autoFillNextAt?: number | null`, `autoStartAt?: number | null`
  - `createLobbyRoom(input: { hostPlayerId: string; hostName: string; hostProfile?: { avatarKey?: string; gender?: "male" | "female"; level?: number; title?: string }; title?: string; visibility: "public" | "private"; targetScore: 31 | 41 | 61; roomId?: string; prefillBots?: SimulatedIdentity[] }): GameRoom`
  - `setSeatReserved(roomId: string, requesterPlayerId: string, seat: Seat, reserved: boolean): { success: boolean; error?: string }`
  - `addBotToSeat(roomId: string, bot: SimulatedIdentity, opts?: { seat?: Seat; invited?: boolean }): Seat | null` (never claims `"reserved"` or human seat)
  - `joinLobbyRoom(room: GameRoom, player: { playerId: string; name: string; avatarKey?: string; gender?: "male" | "female"; level?: number; title?: string }, opts?: { key?: string; bypassKeyForPublic?: boolean }): { success: boolean; seat?: Seat; displacedBotId?: string; error?: string }` (displaces a non-invited bot if waiting room is full `4/4` so humans always win the race)
  - `migrateHostIfNeeded(roomId: string): string | null`
  - `leaveLobbyRoom(roomId: string, playerId: string): { removed: boolean; roomClosed: boolean; newHostId?: string; releasedBotIds: string[] }`
  - `canStart(roomId: string)` returns `humanCount >= 1` when `room.mode === "lobby"` and stays `humanCount >= 2` when `mode !== "lobby"`.
- Produces in `server/game/lobby-simulator.ts`:
  - `interface PublicLobbyRoomSummary { roomId: string; title: string; targetScore: 31 | 41 | 61; status: "open" | "in_game"; occupiedCount: number; round: number; scores: [number, number]; seats: PublicLobbySeat[]; createdAt: number; joinable: boolean }`
  - `class LobbySimulator`:
    - `start(): void`, `stop(): void`, `tick(now?: number): void`
    - `applyConfig(config: LobbySimulationConfig): void`
    - `getPublicRooms(): PublicLobbyRoomSummary[]`
    - `getAvailableSimulatedPlayers(targetCount?: number): SimulatedIdentity[]`
    - `upgradeSimulatedRoomForHuman(roomId: string, human: { playerId: string; name: string; avatarKey?: string; gender?: "male" | "female"; level?: number; title?: string }): { room: GameRoom; seat: Seat } | null`
    - `listAdminSimulatedRooms(): ActiveRoomSummary[]`
    - `onUpdate(listener: () => void): () => void`

- [ ] **Step 1: Write the failing test**

Create `tests/lobby-simulator.test.ts` asserting:
- Legacy `createRoom()` + `canStart()` + `leaveRoom()` continue passing existing invariants (`bot-1..3`, `humanCount >= 2`, seat 0 close).
- `createLobbyRoom({ visibility: "public" })` leaves seats `1..3` as `null` (open), allows `canStart()` with `1` human, and blocks `addBotToSeat` on a `reserved` seat.
- Human joining a `4/4` waiting public room containing a non-invited bot succeeds and returns `displacedBotId` while leaving invited bots and humans untouched.
- Host leaving a `"lobby"` room with another connected human migrates `hostPlayerId` instead of closing the room.
- `LobbySimulator.tick()` maintains `4–7` `in_game` (`4/4`) rooms with arithmetic score/round progression and `2–4` open rooms (`1/4–3/4`); respects `customRoomNames`; upgrades an open simulated room into a real `GameRoom` on `upgradeSimulatedRoomForHuman`; and clears all display-only/unoccupied simulated rooms immediately when `applyConfig({ ...cfg, simulationEnabled: false })`.
- `getPublicRooms()` JSON contains zero occurrences of `isVirtual`, `personaId`, or `bot-`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/lobby-simulator.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `RoomManager` `"lobby"` mode and `LobbySimulator`**

Keep all legacy methods untouched in behavior when `room.mode !== "lobby"`. Include 24+ Arabic majlis names in `lobby-simulator.ts` (merged with `config.customRoomNames`). Ensure `autoFillGraceSeconds` (`8s`), `autoFillStaggerSeconds` (`5s`), and `3s` auto-start countdown work deterministically using injectable `now` timestamps.

- [ ] **Step 4: Run tests (including legacy room security tests)**

Run: `pnpm vitest run tests/lobby-simulator.test.ts tests/server-room-security.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/game/room-manager.ts server/game/lobby-simulator.ts tests/lobby-simulator.test.ts
git commit -m "feat: add lobby room mode with bot yield and lightweight LobbySimulator"
```

---

### Task 4: Protocol Extensions, `ServerMatchRunner`, `LobbyWsServer`, HTTP Endpoints & Zero Bot-Leak Guard

**Files:**
- Modify: `lib/tarneeb/network-protocol.ts`
- Create: `server/game/server-match-runner.ts`
- Create: `server/game/lobby-ws.ts`
- Modify: `server/game/ws-transport.ts`
- Modify: `server/_core/index.ts`
- Modify: `scripts/serve-web.mjs`
- Test: `tests/server-match-runner.test.ts`
- Test: `tests/lobby-ws-and-leak-guard.test.ts`

**Interfaces:**
- Consumes: Task 1 config, Task 2 `SimulatedPlayerPool` + `guest-token`, Task 3 `RoomManager` `"lobby"` mode + `LobbySimulator`.
- Produces in `lib/tarneeb/network-protocol.ts`:
  - `MatchStateSchema.matchMode` extended to `z.enum(["solo", "localRoom", "onlineRoom"])`
  - Optional neutral fields on `PlayerSchema`: `avatarKey?: string`, `gender?: "male" | "female"`, `level?: number`, `title?: string`
  - New `OnlineRoomMemberSchema` (NO `isVirtual`): `{ seat, name, seatState: "occupied" | "open" | "reserved", connected, avatarKey?, gender?, level?, title? }`
  - New client intents: `readyNextRound`, `reserveSeat` (`{ seat, reserved }`), `rematch`
  - New client/server chat messages: `chat_send` (`{ type, requestId, text?, emoteId? }`) & `chat_message` (`{ type, id, seat, senderName, text?, emoteId?, timestamp }`)
  - `sanitizeOnlineMatchState(state: MatchState, members: Record<Seat, RoomSeatMember | null>): MatchState` (forces `matchMode: "onlineRoom"`, masks `isHuman: true`, strips `personaId`, attaches neutral profile fields)
  - `sanitizeOnlineRoomMembers(room: GameRoom): OnlineRoomMember[]` (zero `isVirtual` / `bot-*` / `personaId`)
- Produces in `server/game/server-match-runner.ts`:
  - `class ServerMatchRunner`:
    - `attachRoom(roomId: string, session: GameSession): void`
    - `onStateChange(roomId: string, state: MatchState): void` (schedules fair AI turns `900–2400ms` bid/trump, `700–1900ms` play; `1400ms` `trickResult` auto-advance; `5000ms` `roundResult` auto-advance; `45s` reconnect takeover)
    - `markHumanReadyNextRound(roomId: string, seat: Seat): void`
    - `rematch(roomId: string): GameSession | null` (spawns fresh `GameSession`, keeps completed session frozen per `BUG-06`)
    - `scheduleIdleCleanup(roomId: string, delayMs: number): void`
    - `detachRoom(roomId: string): void`
    - `destroy(): void`
- Produces in `server/game/lobby-ws.ts`:
  - `LOBBY_WS_PATH = "/ws/lobby"`
  - `class LobbyWsServer` handling `lobby_hello`, `lobby_snapshot`, `invite_player`, `invite_received`, `invite_response`, presence tracking, and HTTP helpers registered in `server/_core/index.ts`:
    - `POST /api/lobby/guest-session`
    - `GET /api/lobby/snapshot`
    - `POST /api/lobby/rooms` (`5` rooms/min rate limit, enforces `features.livingLobbyEnabled` & `allowGuestLobby` & `limits.maxConcurrentRooms` for real rooms only)
    - `POST /api/lobby/rooms/:roomId/join`
    - `GET /api/lobby/resolve/:code` (`requiresKey: true` for private rooms unless matching `k` query param)

- [ ] **Step 1: Write the failing tests**

Create `tests/server-match-runner.test.ts`:
- `1` human + `3` bots plays a full round automatically using fair AI (`chooseAiBid`, `chooseAiTrump`, `chooseAiCard`) with fake timers.
- `trickResult` auto-advances after `1400ms` and `roundResult` auto-advances after `5000ms` (or immediately when all connected humans send `readyNextRound`).
- When the sole human disconnects permanently, timers clean up cleanly after `30s` and `detachRoom` leaves zero pending timers.
- `rematch` creates a new `GameSession` with fresh `matchId` while the previous completed session rejects `nextRound` (`BUG-06`).

Create `tests/lobby-ws-and-leak-guard.test.ts`:
- `sanitizeOnlineMatchState` and `sanitizeOnlineRoomMembers` strip `isVirtual`, `personaId`, and `bot-*`, force `isHuman: true`, and preserve neutral `avatarKey`/`gender`/`level`/`title`.
- `GET /api/lobby/resolve/:code` returns `{ requiresKey: true }` for a private room when `k` is missing/wrong (`BUG-01` preserved), and succeeds with valid `k`.
- `POST /api/lobby/rooms` rejects guests with `403` when `allowGuestLobby === false` and allows them when `true`.
- End-to-end JSON payload sweep over `/api/lobby/snapshot`, `room_state`, and `game_state` finds zero occurrences of `"isVirtual"`, `"personaId"`, `"bot-"`, or `"lobbySimulation"`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/server-match-runner.test.ts tests/lobby-ws-and-leak-guard.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement protocol extensions, `ServerMatchRunner`, `LobbyWsServer`, `WsTransport` lobby routing, and `scripts/serve-web.mjs` WS upgrade proxy**

In `server/game/ws-transport.ts`, activate `ServerMatchRunner` and `sanitizeOnlineMatchState` / `sanitizeOnlineRoomMembers` only when `room.mode === "lobby"`. In `scripts/serve-web.mjs`, add an HTTP `upgrade` listener that forwards `/ws` and `/ws/lobby` raw sockets cleanly to `${apiHost}:${apiPort}`. Register `LobbyWsServer` in `server/_core/index.ts`.

- [ ] **Step 4: Run tests (including all legacy server & protocol suites)**

Run: `pnpm vitest run tests/server-match-runner.test.ts tests/lobby-ws-and-leak-guard.test.ts tests/server-room-security.test.ts tests/server-ws-lifecycle.test.ts tests/server-game-guards.test.ts tests/server-game-e2e.test.ts tests/network-protocol.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/network-protocol.ts server/game/server-match-runner.ts server/game/lobby-ws.ts server/game/ws-transport.ts server/_core/index.ts scripts/serve-web.mjs tests/server-match-runner.test.ts tests/lobby-ws-and-leak-guard.test.ts
git commit -m "feat: add ServerMatchRunner, /ws/lobby server, and zero bot-leak sanitization"
```

---

## Wave 2 — Client Living Lobby UI & Gameplay Handoff

### Task 5: `OnlineLobbyProvider`, `"onlineRoom"` Mode & Uniform Room XP

**Files:**
- Modify: `lib/tarneeb/types.ts` (`MatchMode`, optional neutral `Player` fields)
- Modify: `lib/tarneeb/progression/events.ts`
- Create: `lib/tarneeb/online-lobby-context.tsx`
- Test: `tests/online-lobby-context.test.ts`

**Interfaces:**
- Consumes: Task 4 protocol types & `/api/lobby/*`, `/ws/lobby`, `/ws`.
- Produces:
  - `MatchMode = "solo" | "localRoom" | "onlineRoom"` in `lib/tarneeb/types.ts`
  - Optional `avatarKey?: string`, `gender?: "male" | "female"`, `level?: number`, `title?: string` on `Player`
  - `resolveModeAndLevel` returns `{ mode: "room", aiLevel: null }` for ALL `state.matchMode === "onlineRoom"` matches (uniform XP regardless of hidden bot count)
  - `OnlineLobbyProvider` + `useOnlineLobby()` hook managing:
    - guest token persistence (`AsyncStorage` / `localStorage`)
    - `/ws/lobby` lifecycle & live `rooms` + `availablePlayers`
    - `createRoom`, `joinRoom`, `joinByCode`, `leaveRoom`, `toggleSeatReserve`, `startNow`, `sendBid`, `chooseTrump`, `playCard`, `readyNextRound`, `rematch`
    - `chatMessages` + `sendChat(text?, emoteId?)`
    - `incomingInvite` + `sendInvite(targetPlayerId)` + `respondToInvite(inviteId, accept)`

- [ ] **Step 1: Write the failing test**

Create `tests/online-lobby-context.test.ts` asserting:
- `roundEventFromState` and `matchEventFromState` award `mode: "room"` (`aiLevel: null`) for `matchMode: "onlineRoom"` even if only seat 0 has a human.
- Solo matches and 1-human `localRoom` matches still return `mode: "solo"`.
- `OnlineLobbyProvider` gracefully parses `onlineRoom` `MatchState` with neutral display metadata and ignores malformed WS payloads without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/online-lobby-context.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `types.ts`, `progression/events.ts`, and `online-lobby-context.tsx`**

Check `hasCompletePlayerSeats` and all `MatchMode` switches (`pnpm check` will catch any exhaustive switch).

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm vitest run tests/online-lobby-context.test.ts tests/progression-xp.test.ts && pnpm check`
Expected: PASS (0 TS errors).

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/types.ts lib/tarneeb/progression/events.ts lib/tarneeb/online-lobby-context.tsx tests/online-lobby-context.test.ts
git commit -m "feat: add OnlineLobbyProvider, onlineRoom mode, and uniform room XP"
```

---

### Task 6: Lazy-Loaded `OnlineLobbySheet` & `OnlineRoomStaging`

**Files:**
- Create: `components/tarneeb/online-lobby-sheet.tsx`
- Create: `components/tarneeb/online-room-staging.tsx`
- Test: `tests/online-lobby-ui.test.ts`

**Interfaces:**
- Consumes: `useOnlineLobby()` (Task 5), `useAppTheme()`, `arabicRow()`.
- Produces:
  - `OnlineLobbySheet({ visible: boolean; onClose: () => void; onOpenLocalRoom: () => void; initialJoinCode?: string | null; initialJoinKey?: string | null })`
  - `OnlineRoomStaging({ onLeave: () => void; onOpenAvailablePlayers: () => void })`

- [ ] **Step 1: Write the failing test**

Create `tests/online-lobby-ui.test.ts` verifying:
- Both files consume `useAppTheme()` and `arabicRow()`, include `placeholderTextColor={appTheme.colors.mint}` on every `TextInput`, and avoid binary theme checks.
- Neither file renders the word «بوت» or `"bot"` badge in player-facing JSX.
- `OnlineLobbySheet` includes filter tabs («الكل», «مفتوحة», «قيد اللعب»), room creation (`عامة`/`خاصة`, `31`/`41`/`61`), code join input, and «غرفة محلية (Wi-Fi / LAN)» fallback button.
- `OnlineRoomStaging` includes seat reserve/lock toggle, direct link share (`/?join=`), QR code, and «ابدأ المباراة الآن».

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/online-lobby-ui.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `OnlineLobbySheet` and `OnlineRoomStaging`**

Follow the ASCII mockup in the spec using `useAppTheme()` tokens, `QRCode` (already installed in `components/tarneeb/local-room-sheet.tsx`), `Share` API, and `Clipboard` copy for invite URLs.

- [ ] **Step 4: Run tests (including theme & RTL guards)**

Run: `pnpm vitest run tests/online-lobby-ui.test.ts tests/theme-leak-guard.test.ts tests/rtl-direction-contract.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/online-lobby-sheet.tsx components/tarneeb/online-room-staging.tsx tests/online-lobby-ui.test.ts
git commit -m "feat: add lazy-loaded Living Lobby sheet and room staging UI"
```

---

### Task 7: Home Entry Wiring, `/?join=CODE` Deep-Link & Online Table Handoff

**Files:**
- Modify: `app/(tabs)/index.tsx`
- Modify: `components/tarneeb/table.tsx`
- Modify: `components/tarneeb/bidding-table-stage.tsx`
- Test: `tests/online-table-handoff.test.ts`

**Interfaces:**
- Consumes: `OnlineLobbyProvider` / `useOnlineLobby` (Task 5), `OnlineLobbySheet` (Task 6).
- Produces:
  - Lazy-loaded `OnlineLobbySheet` opened from Home multiplayer button («مجالس طرنيب · غرف اللعب») when `features.livingLobbyEnabled !== false`, falling back to `LocalRoomSheet` otherwise.
  - Web URL query parser reading `/?join=CODE` (and optional `&k=KEY`) on startup and opening `OnlineLobbySheet` directly to join.
  - Uniform online player card (avatar + name + level + title) in `table.tsx` replacing `PersonaInfoCard` when `state.matchMode === "onlineRoom"`.
  - Complete suppression of client-side bot chat triggers (`evaluateTrickMoment`, `evaluateBidMoment`, `scheduleEmojiReaction`, `emitRoundMomentBubble`) when `state.matchMode === "onlineRoom"`.

- [ ] **Step 1: Write the failing test**

Create `tests/online-table-handoff.test.ts` verifying:
- `app/(tabs)/index.tsx` lazy-imports `OnlineLobbySheet` (no static import bloating `__common`), wires `/?join=` URL detection, and preserves `LocalRoomSheet` fallback.
- `components/tarneeb/table.tsx` checks `matchMode === "onlineRoom"` to suppress client-side bot chat moments and avoid rendering AI-training/tendency `PersonaInfoCard` fields.
- `components/tarneeb/bidding-table-stage.tsx` resolves player avatars/gender from `player.avatarKey` / `player.gender` when `personaId` is absent.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/online-table-handoff.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement wiring in `index.tsx`, `table.tsx`, and `bidding-table-stage.tsx`**

Mount `OnlineLobbyProvider` lazily or at root safely (keeping `__common` lean), pass `onlineLobby.matchState` through the same `GameTable` / `BiddingTableStage` rendering path as `rtc.isActive`, and ensure `RoundResult` exposes «الجولة التالية» (`readyNextRound`) and «مباراة جديدة» (`rematch`).

- [ ] **Step 4: Run tests (including boot performance & layout guards)**

Run: `pnpm vitest run tests/online-table-handoff.test.ts tests/boot-performance.test.ts tests/theme-leak-guard.test.ts tests/rtl-direction-contract.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/\(tabs\)/index.tsx components/tarneeb/table.tsx components/tarneeb/bidding-table-stage.tsx tests/online-table-handoff.test.ts
git commit -m "feat: wire Living Lobby, deep-link join, and online table handoff"
```

---

## Wave 3 — In-App Invites & Online Server Bot Chat

### Task 8: `LobbyInviteManager`, «لاعبون متاحون الآن» & Incoming Invite Banner

**Files:**
- Create: `server/game/lobby-invites.ts`
- Modify: `server/game/lobby-ws.ts`
- Create: `components/tarneeb/lobby-available-players.tsx`
- Create: `components/tarneeb/lobby-invite-toast.tsx`
- Modify: `app/(tabs)/index.tsx`
- Test: `tests/lobby-invites.test.ts`

**Interfaces:**
- Consumes: `LobbySimulator` (Task 3), `LobbyWsServer` (Task 4), `useOnlineLobby` (Task 5).
- Produces:
  - `class LobbyInviteManager`:
    - `sendInvite({ fromPlayer, room, targetPlayerId, acceptRatePct }): { ok: boolean; error?: string; inviteId?: string }` (rate limit `8/min`, `30s` cooldown after decline, `25s` TTL)
    - `respondInvite({ inviteId, targetPlayerId, accept }): { ok: boolean; joinTicket?: { roomId: string; joinKey: string } }`
    - Simulated target schedules accept/decline in `1.8–4.5s` using `acceptRatePct` (`85%` default) and inserts bot as `invited: true` on accept with a short greeting.
  - `LobbyAvailablePlayers` modal/drawer component and `LobbyInviteToast` banner (suppressed while player is inside an active match).

- [ ] **Step 1: Write the failing test**

Create `tests/lobby-invites.test.ts` asserting:
- Inviting a real online human pushes `invite_received` with `25s` expiry; accepting returns a valid seat ticket; declining imposes a `30s` cooldown before re-inviting the same player.
- Inviting a simulated player resolves within `1.8–4.5s`: joins the room with `invited: true` when `rng < acceptRatePct/100`, or returns polite decline message otherwise.
- Rate limit rejects the 9th invite within 60 seconds.
- `LobbyInviteToast` is hidden during active gameplay phases and respects `useAppTheme()`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/lobby-invites.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `LobbyInviteManager`, wire into `LobbyWsServer`, and add client invite UI**

Ensure `LobbyAvailablePlayers` shows online humans + simulated available players uniformly with no bot indicator.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run tests/lobby-invites.test.ts tests/theme-leak-guard.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/game/lobby-invites.ts server/game/lobby-ws.ts components/tarneeb/lobby-available-players.tsx components/tarneeb/lobby-invite-toast.tsx app/\(tabs\)/index.tsx tests/lobby-invites.test.ts
git commit -m "feat: add dual in-app lobby invites for humans and simulated players"
```

---

### Task 9: Per-Room `ServerRoomChatCoordinator` & Online Chat UI

**Files:**
- Create: `server/game/server-room-chat.ts`
- Modify: `server/game/ws-transport.ts`
- Create: `components/tarneeb/online-room-chat.tsx`
- Modify: `components/tarneeb/online-room-staging.tsx`
- Test: `tests/server-room-chat.test.ts`

**Interfaces:**
- Consumes: stateless analyzers from `lib/tarneeb/chat/free-text.ts` (+ `free-text-replies.ts`) and optional `server/chat-semantic-classifier.ts` ONNX classifier.
- Produces:
  - `class ServerRoomChatCoordinator` (instantiated **per room**, zero mutation of `lib/tarneeb/chat/state.ts` singleton):
    - `handleHumanMessage(roomId, seat, senderName, text, emoteId?, botSeats, enabled): { broadcast; scheduledBotReply? }` (`<= 160` chars, `3` msgs / `10s` per player)
    - `handleMatchMoment(roomId, moment, botSeats, enabled): ScheduledReply | null` (cooldown enforced, `1.2–3.0s` delay)
    - `destroyRoom(roomId): void`
  - `OnlineRoomChat` compact RTL chat panel used in staging and wired to table speech bubbles during gameplay.

- [ ] **Step 1: Write the failing test**

Create `tests/server-room-chat.test.ts` asserting:
- Two concurrent rooms have isolated cooldowns and chat histories (sending in Room A never affects Room B or global `lib/tarneeb/chat/state.ts`).
- `botChatEnabled: false` broadcasts human messages cleanly while scheduling `0` bot replies.
- Sending a 4th message within `10s` triggers rate-limiting error; messages `> 160` chars are rejected/truncated safely.
- Bot replies fire after `1.2–3.0s` delay and include no `bot-*` / `isVirtual` fields.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/server-room-chat.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `ServerRoomChatCoordinator`, wire into `WsTransport`, and add `OnlineRoomChat`**

Reuse the existing `FloatingSpeechBubbles` presentation for in-game online `chat_message` events.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run tests/server-room-chat.test.ts tests/theme-leak-guard.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/game/server-room-chat.ts server/game/ws-transport.ts components/tarneeb/online-room-chat.tsx components/tarneeb/online-room-staging.tsx tests/server-room-chat.test.ts
git commit -m "feat: add isolated per-room server chat coordinator with bot replies"
```

---

## Wave 4 — Admin Dashboard LiveOps Controls & Monitoring

### Task 10: Admin `RoomsTab.tsx` Simulation Controls, Real-vs-Simulated Monitor & Live Hot-Reload

**Files:**
- Modify: `server/game/active-rooms.ts`
- Modify: `server/game/room-registry.ts`
- Modify: `server/admin-db.ts`
- Modify: `server/_core/index.ts`
- Modify: `admin-web/src/tabs/RoomsTab.tsx`
- Modify: `admin-web/src/lib/trpc.ts`
- Test: `tests/admin-lobby-liveops.test.ts`

**Interfaces:**
- Consumes: `LobbySimulationConfig` (Task 1), `LobbySimulator` (Task 3), `admin.getGameConfig` / `admin.updateGameConfig` / `admin.listActiveRooms` / `admin.closeActiveRoom`.
- Produces:
  - Extended `ActiveRoomSummary` optional admin-only fields: `isSimulated?: boolean`, `humanCount?: number`, `botCount?: number`, `visibility?: "public" | "private"`, `title?: string`
  - Extended `ActiveRoomsTotals`: `simulated: number` (excluded from `countActiveRooms()` / `limits.maxConcurrentRooms`)
  - `LiveRoomInfrastructure.lobbySimulator: LobbySimulator | null` in `server/game/room-registry.ts`
  - Live hot-reload hook inside `server/admin-db.ts` `updateGameConfig` calling `liveRoomInfrastructure.lobbySimulator?.applyConfig(next.lobbySimulation)` immediately on save
  - Admin UI section **«إعدادات الردهة الحيّة والمحاكاة»** in `admin-web/src/tabs/RoomsTab.tsx` with:
    - Toggles: `livingLobbyEnabled`, `simulationEnabled`, `botChatEnabled`, `allowGuestLobby`
    - Number controls: `simulatedInGameRoomsMin/Max`, `simulatedOpenRoomsMin/Max`, `simulatedAvailablePlayersMin/Max`, `autoFillGraceSeconds`, `autoFillStaggerSeconds`, `botInviteAcceptRatePct`
    - Editable textareas (one name per line): `customRoomNames`, `customBotNames`
    - Save button wired to `adminApi.admin.updateGameConfig.mutate` + live Active Rooms badges showing **«حقيقية · X بشر / Y بوت»** vs **«محاكاة»**

- [ ] **Step 1: Write the failing test**

Create `tests/admin-lobby-liveops.test.ts` asserting:
- `countActiveRooms()` excludes simulated rooms so `limits.maxConcurrentRooms` only counts real human rooms (WS + LAN + RTC).
- `listActiveRooms()` includes both real rooms (with `humanCount`/`botCount`) and simulated rooms (marked `isSimulated: true`), with zero secrets (`roomKey`, `reconnectToken`, `ip`).
- Updating `lobbySimulation` invokes `lobbySimulator.applyConfig` live without restart.
- `admin-web/src/tabs/RoomsTab.tsx` renders «إعدادات الردهة الحيّة والمحاكاة», all 4 toggles, all numeric fields, `customRoomNames`/`customBotNames` editors, and «محاكاة» vs «حقيقية» badges.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/admin-lobby-liveops.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement server registry/hot-reload and `admin-web/src/tabs/RoomsTab.tsx` UI**

Match existing `admin-web` CSS classes (`adm-card`, `adm-mini-grid`, `adm-input`, `adm-btn`) and preserve all existing Active Rooms close/audit flows.

- [ ] **Step 4: Run full verification (server, app, and standalone admin build)**

Run: `pnpm check && pnpm lint && pnpm test && pnpm build:admin` (or exact admin build script in `package.json`)
Expected: PASS (0 errors).

- [ ] **Step 5: Commit**

```bash
git add server/game/active-rooms.ts server/game/room-registry.ts server/admin-db.ts server/_core/index.ts admin-web/src/tabs/RoomsTab.tsx admin-web/src/lib/trpc.ts tests/admin-lobby-liveops.test.ts
git commit -m "feat: add Admin LiveOps controls and real-vs-simulated room monitor"
```

---

## Self-Review Checklist
- Spec coverage: All 4 waves, zero bot-leak contract, dual invites, uniform XP, guest signed tokens, private/public room lifecycles, host migration, `BUG-01..06` preservation, `serve-web.mjs` WS proxy, and Admin LiveOps enable/disable + customization controls are mapped 1:1 to Tasks 1–10.
- Consistency: Phase name uses `"trump"` (matching `network-protocol.ts`), `matchMode` uses `"onlineRoom"`, admin procedures use `admin.getGameConfig` / `admin.updateGameConfig` / `admin.listActiveRooms` / `admin.closeActiveRoom`, secret uses `ENV.cookieSecret`.
- Review Focus: All 5 critical failure modes are explicitly pinned by task-level tests.
