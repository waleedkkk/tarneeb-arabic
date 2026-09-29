# Short Room Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Join WSS-LAN and WebRTC rooms by typing a 6-digit numeric code, same UX as TCP rooms.

**Architecture:** Server-held short-code directory mapping `^\d{6}$` → full `RoomDescriptor` (30-min TTL, strict HTTP rate limiting, revoke on room close). Client resolves a 6-digit input via `GET by-code` then reuses the existing descriptor-join flow unchanged. QR/long descriptors keep working untouched.

**Tech Stack:** TypeScript, Express 4 (server), zod, vitest, React Native/Expo (client), `node:crypto` CSPRNG.

**Spec:** `docs/superpowers/specs/2026-09-29-short-room-codes-design.md`

## Global Constraints

- pnpm only (`pnpm check` = `tsc --noEmit` must be clean; `pnpm test` = `vitest run` all green; `pnpm lint` = `expo lint`).
- Arabic UI strings, RTL-first.
- AI fairness invariant untouched (no hidden-hand reads); no-cheating tests stay green.
- Short codes are exactly 6 ASCII digits (`^\d{6}$`); anything else is rejected with a unified error that never distinguishes missing/expired/forbidden.
- Code resolution (`GET by-code`) requires NO login; WSS room creation keeps requiring login as today.
- Never commit secrets, tokens, or room codes. Conventional commits in English.

## Review Focus

- Code enumeration via response side-channels on `GET by-code` — expect a uniform 404 shape for bad/expired/over-limit codes.
- Unauthenticated `POST /api/rtc/rooms` abused for memory exhaustion — expect maxRooms cap + TTL + strict per-IP rate limit.
- Guest resolves a code, host closes before join — expect graceful `HOST_REQUIRED`/`ROOM_NOT_FOUND` join error, not a hang.
- Same 6-digit code active in LAN and RTC scopes simultaneously — expect documented sequential resolution (LAN first) and a unified error, not a wrong-room join surfacing as success (pinned by Task 4 ordering test).
- Offline/server-unreachable RTC creation — expect fallback to client-generated descriptor without code via pure `chooseRtcDescriptor` helper (pinned by Task 4 fallback test).

---

## File Structure

- `server/game/short-code.ts` (new): CSPRNG 6-digit generator (single home; `room-manager.ts` adopts it).
- `server/game/short-code-directory.ts` (new): `ShortCodeDirectory` (issue/resolve/revokeByRoomId, TTL, cap).
- `server/game/http-rate-limit.ts` (new): tiny in-memory fixed-window limiter for the new HTTP routes.
- `server/game/lan-room-gateway.ts` (modify): `createLanRoomRegistration` returns `joinCode`; gateway revokes code when its room is deleted.
- `server/game/rtc-signaling-server.ts` (modify): revoke code when a room is deleted in `leave()`/expiry path.
- `server/_core/index.ts` (modify): `POST /api/lan/rooms` (+joinCode), `GET /api/lan/rooms/by-code/:code`, `POST /api/rtc/rooms`, `GET /api/rtc/rooms/by-code/:code`.
- `lib/tarneeb/network/short-code.ts` (new): `SHORT_CODE_RE`, `isShortCode`, `resolveShortCode`.
- `lib/tarneeb/local-room-context.tsx` (modify): capture/display WSS `joinCode`; numeric join path.
- `lib/tarneeb/rtc-room-context.tsx` (modify): server-issued RTC descriptor + `joinCode` state; numeric join path.
- `components/tarneeb/local-room-sheet.tsx` (modify): big numeric code display in WSS/RTC host lobbies + shared hint.
- Tests: `tests/short-code-directory.test.ts`, `tests/short-code-http.test.ts` (route-level with mocked req/res), `tests/short-code-client.test.ts`, additions to `tests/lan-room-gateway.test.ts`-adjacent RTC tests if present.

## Task 1: Short-code generator + directory (TDD)

**Files:**
- Create: `server/game/short-code.ts`, `server/game/short-code-directory.ts`
- Modify: `server/game/room-manager.ts` (adopt shared generator)
- Test: `tests/short-code-directory.test.ts`

**Interfaces:**
- Consumes: `RoomDescriptor` type from `lib/tarneeb/network/room-descriptor`; `randomInt` from `node:crypto`.
- Produces: `generateShortCode(length?: number): string` (default 6, digits `0-9`, CSPRNG); `ShortCodeDirectory` with `issue(descriptor): string | null` (null when full), `resolve(code: string): RoomDescriptor | null`, `revokeByRoomId(roomId: string): void`, `size: number`; constructor options `{ ttlMs?: number; maxEntries?: number; now?: () => number }` (defaults: 30min, 1000).

- [ ] **Step 1: Write the failing test** — `tests/short-code-directory.test.ts`: issue returns 6-digit code resolving to the descriptor; 200 issued codes unique; resolve rejects `"12"`, `"abcdef"`, `"1234567"`, `"../../.."`; expired entries (injected `now`) resolve null; full directory issues null; `revokeByRoomId` removes.
- [ ] **Step 2: Run it** — Run: `./node_modules/.bin/vitest run tests/short-code-directory.test.ts` Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `generateShortCode` in `server/game/short-code.ts` and `ShortCodeDirectory` in `server/game/short-code-directory.ts` per signatures above; `room-manager.ts` imports it (delete its local copy).
- [ ] **Step 4: Run tests** — Run: `./node_modules/.bin/vitest run tests/short-code-directory.test.ts tests/server-room-security.test.ts` Expected: PASS.
- [ ] **Step 5: Commit** — `git add server/game/short-code.ts server/game/short-code-directory.ts server/game/room-manager.ts tests/short-code-directory.test.ts && git commit -m "feat: short-code generator and directory for room invites"`

## Task 2: LAN HTTP wiring + rate limit (TDD)

**Files:**
- Create: `server/game/http-rate-limit.ts`
- Modify: `server/game/lan-room-gateway.ts`, `server/_core/index.ts`
- Test: `tests/short-code-http.test.ts`

**Interfaces:**
- Consumes: `ShortCodeDirectory` from Task 1; `createLanRoomRegistration` return `{roomId, hostPeerId, secret, expiresAt, descriptor}`.
- Produces: `createHttpRateLimiter({windowMs, max, now?}): (ip: string) => boolean`; `POST /api/lan/rooms` → 200 `{descriptor, joinCode, expiresAt}`; `GET /api/lan/rooms/by-code/:code` → 200 `{descriptor}` or 404 `{error}` (identical shape for every failure); gateway calls `revokeByRoomId` when it deletes a room.

- [ ] **Step 1: Write the failing test** — `tests/short-code-http.test.ts`: limiter allows N then denies within window, resets after; registration response contains a `^\d{6}$` joinCode resolving via directory to the descriptor; resolve handler returns 404-shape for bad/expired/unknown codes; revoke-on-delete removes resolution. (Test handlers as extracted pure functions with mocked req/res — do not boot express.)
- [ ] **Step 2: Run it** — Run: `./node_modules/.bin/vitest run tests/short-code-http.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** limiter, registration `joinCode` (issue from a shared directory instance; if full → 503 like gateway-unavailable), `GET by-code` route with limiter (10/min/IP, `Retry-After` on 429), revoke wiring in gateway room-deletion paths.
- [ ] **Step 4: Run tests** — Run: `./node_modules/.bin/vitest run tests/short-code-http.test.ts tests/lan-room-gateway.test.ts tests/lan-room-adapters.test.ts` Expected: PASS.
- [ ] **Step 5: Commit** — `git add server/game/http-rate-limit.ts server/game/lan-room-gateway.ts server/_core/index.ts tests/short-code-http.test.ts && git commit -m "feat: short-code HTTP API for WSS-LAN rooms"`

## Task 3: RTC issuance + resolution (TDD)

**Files:**
- Modify: `server/game/rtc-signaling-server.ts`, `server/_core/index.ts`
- Test: extend `tests/short-code-http.test.ts` (RTC section) or `tests/rtc-room-integration.test.ts` if it covers the server.

**Interfaces:**
- Consumes: `ShortCodeDirectory`, limiter, route patterns from Task 2.
- Produces: `POST /api/rtc/rooms` (no auth; strict limit 10/min/IP) → 200 `{descriptor, joinCode, expiresAt}` with server-generated `roomId`/`secret` (same derivation as `createLanRoomRegistration`: signaling URL `wss://<host>/ws/rtc/v2`); `GET /api/rtc/rooms/by-code/:code` → 200/404 same contract as LAN; revoke on room deletion in `leave()`/expiry path.

- [ ] **Step 1: Write the failing test** — issuance returns descriptor + 6-digit code; code resolves to the same descriptor; unknown/exhausted store → 503-shape; revoke after `leave()` deletes resolution.
- [ ] **Step 2: Run it** — Run: `./node_modules/.bin/vitest run tests/short-code-http.test.ts` Expected: FAIL on new RTC cases.
- [ ] **Step 3: Implement** per signatures above.
- [ ] **Step 4: Run tests** — Run: `./node_modules/.bin/vitest run tests/short-code-http.test.ts tests/rtc-room-integration.test.ts` Expected: PASS.
- [ ] **Step 5: Commit** — `git add server/game/rtc-signaling-server.ts server/_core/index.ts tests/short-code-http.test.ts && git commit -m "feat: short-code issuance and resolution for RTC rooms"`

## Task 4: Client resolve + join plumbing (TDD)

**Files:**
- Create: `lib/tarneeb/network/short-code.ts`
- Modify: `lib/tarneeb/local-room-context.tsx`, `lib/tarneeb/rtc-room-context.tsx`
- Test: `tests/short-code-client.test.ts`

**Interfaces:**
- Consumes: HTTP contract from Tasks 2–3 (`GET {apiBase}/api/{lan,rtc}/rooms/by-code/{code}` → `{descriptor}`); existing `joinWssRoom`/`joinRtcRoom` descriptor flow (unchanged).
- Produces: `SHORT_CODE_RE = /^\d{6}$/`; `isShortCode(value: string): boolean` (trims first); `resolveShortCode(apiBaseUrl, scope: "lan" | "rtc", code): Promise<RoomDescriptor | null>` (null on any failure, never throws); `resolveShortCodeAny(apiBaseUrl, code): Promise<{ scope: "lan" | "rtc"; descriptor: RoomDescriptor } | null>` (tries `lan` then `rtc`); `chooseRtcDescriptor(server: RoomDescriptor | null, fallback: RoomDescriptor): RoomDescriptor`; contexts expose `roomJoinCode: string | null` (WSS) / `rtcJoinCode: string | null`; numeric input joins via `resolveShortCodeAny`, else unified Arabic error «الرمز غير صحيح أو انتهت الغرفة»; RTC creation prefers server-issued descriptor, falling back via `chooseRtcDescriptor` when unreachable.

- [ ] **Step 1: Write the failing test** — `tests/short-code-client.test.ts`: `isShortCode` accepts `"102873"`/trims spaces, rejects letters/lengths/empty; `resolveShortCode` returns descriptor on 200 and null on 404/network-throw/non-JSON (mock global `fetch`); join helper tries `lan` scope before `rtc`; `chooseRtcDescriptor(server, fallback)` prefers server result, falls back to client descriptor when null.
- [ ] **Step 2: Run it** — Run: `./node_modules/.bin/vitest run tests/short-code-client.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** `lib/tarneeb/network/short-code.ts`; wire numeric path into `joinWssRoom`/`joinRtcRoom` (or their callers), joinCode state, RTC server-first creation with fallback.
- [ ] **Step 4: Run tests** — Run: `./node_modules/.bin/vitest run tests/short-code-client.test.ts tests/rtc-room-integration.test.ts` Expected: PASS.
- [ ] **Step 5: Commit** — `git add lib/tarneeb/network/short-code.ts lib/tarneeb/local-room-context.tsx lib/tarneeb/rtc-room-context.tsx tests/short-code-client.test.ts && git commit -m "feat: resolve 6-digit codes to room descriptors on the client"`

## Task 5: Host lobby code display (sheet UI)

**Files:**
- Modify: `components/tarneeb/local-room-sheet.tsx`
- Test: extend source-content assertions (same pattern as `tests/custom-partner-play.test.ts`, e.g. new `tests/short-code-sheet.test.ts` reading the sheet source).

**Interfaces:**
- Consumes: `roomJoinCode` / `rtcJoinCode` from Task 4.
- Produces: WSS + RTC host lobbies show the 6-digit code large with label «رمز الغرفة (أرقام فقط)» + hint «شاركه فقط مع لاعبيك» + keep existing QR; no code shown to guests.

- [ ] **Step 1: Write the failing test** — source contains the Arabic label, renders `roomJoinCode`/`rtcJoinCode`, and keeps QR rendering.
- [ ] **Step 2: Run it** — Run: `./node_modules/.bin/vitest run tests/short-code-sheet.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** display in `HostLobby` (secure branch) and `RtcHostLobby`.
- [ ] **Step 4: Run tests** — Run: `./node_modules/.bin/vitest run tests/short-code-sheet.test.ts` Expected: PASS.
- [ ] **Step 5: Commit** — `git add components/tarneeb/local-room-sheet.tsx tests/short-code-sheet.test.ts && git commit -m "feat: display 6-digit room code in WSS and RTC host lobbies"`

## Task 6: Full verification

- [ ] **Step 1: Type check** — Run: `./node_modules/.bin/tsc --noEmit` Expected: clean.
- [ ] **Step 2: Full suite** — Run: `./node_modules/.bin/vitest run` Expected: all green (note count).
- [ ] **Step 3: Lint** — Run: `./node_modules/.bin/expo lint` Expected: clean.
- [ ] **Step 4: Manual acceptance notes** — append to CHANGELOG under an Unreleased/1.0.40 heading: guest PWA without login joins via 6 digits on both paths; old QR still works; dead code gives the unified error. (Docs-only; commit with the verification.)
- [ ] **Step 5: Commit** — `git add CHANGELOG.md && git commit -m "docs: short room codes acceptance notes"`
