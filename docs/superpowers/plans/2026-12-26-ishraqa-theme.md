# «إشراقة» (Ishraqa) Full Visual Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add **«إشراقة» (`ishraqa`)** as a third full visual identity (sunlit limestone calm + playful tactile 3D-ledge card-game craft) across the entire Tarneeb Arabic app, live game table, standalone `/admin` SPA, and cold-boot loaders while upgrading the theme engine from color-only swaps to structural design grammars.

**Architecture:** Extend `AppThemeDefinition` in `lib/tarneeb/app-themes.ts` with a structural `style: AppThemeStyleGrammar` (`scheme: "dark" | "light"`, `styleFamily: "royal" | "tactile"`, borders, bottom ledges, tab-bar/CTA/logo/header variants) so shared UI components branch only on capability fields (never on `appTheme.id`). Pair this with a new free sunlit table pack (`THEME_PACKS.ishraqa` with `screenScheme: "light"`), a custom terracotta geometric card back (`back-ishraqa.jpg`), a complete ~45-file foreground token sweep permanently enforced by CI Guard 6, idempotent LiveOps auto-enable rollout on existing DBs, and zero-flash sunlit boot in both web game and standalone admin.

**Tech Stack:** Expo SDK 54, React Native 0.81, React 19, TypeScript, React Native Reanimated, react-native-svg, Vitest, Zod, Express/tRPC, standalone Vite/esbuild Admin SPA (`admin-web/`), pnpm (`pnpm@9.12.0`).

**Spec:** `docs/superpowers/specs/2026-12-26-ishraqa-theme-design.md`

---

## Global Constraints

- **Strict copy & imagery anti-goal:** Zero explicit text, names, symbols, flags, landmarks, or folkloric clichés hinting at Bilad al-Sham anywhere in UI copy, identifiers, art assets, or `accessibilityLabel`/`alt` text.
- **Zero regressions on existing themes:** `emerald` and `sapphire` must retain their exact Royal Majlis visuals (`styleFamily: "royal"`, `scheme: "dark"`).
- **Theme contract (`tests/theme-leak-guard.test.ts`):** No `=== "emerald" | "sapphire" | "ishraqa"` or `!==` theme-ID branching in `app/` or `components/` (Guard 3); WCAG AA `>= 4.5:1` contrast across all 3 themes (Guard 2); parity across `APP_THEME_IDS`, `APP_THEMES`, `ui-art.ts`, `app/+html.tsx`, `admin.css`, `UiBrandingTab.tsx` (Guard 4); zero-flash `/api/boot-theme.js` boot (Guard 5); zero unguarded static light foreground tokens (Guard 6).
- **RTL direction contract (`tests/rtl-direction-contract.test.ts`):** Screen roots keep `direction: "ltr"`, use `arabicRow()` (`"row-reverse"`), `table.tsx` stays an isolated `ltr` island, and never introduce `alignItems: "flex-start"` in `account.tsx` or `royal-screen-shell.tsx`.
- **Card readability & "عاجي vs أبيض" invariant (`tests/theme-packs.test.ts`):** Every pack keeps `black: "#000000"`, `red: "#C81E1E"`, warm ivory `r >= g > b` with RGB Euclidean distance `>= 55` from `#FFFFFF` (`ishraqa` uses `#F2E4C8`, distance `62.6`).
- **Asset & bundle budgets:** `home-majlis-bg-ishraqa.jpg` `<= 720×1280` & `<= 120 KB`; `tarneeb-home-logo-ishraqa.png` `<= 440×440` transparent PNG & `<= 120 KB` (no baked Arabic text); `back-ishraqa.jpg` `<= 140×204` & `<= 22 KB` with combined `assets/images/cards/` backs `<= 160 KB`; standalone `/admin` initial gzip JS `< 140 KB`.
- **No APK build & no version bump:** Do not bump `app.config.ts` version/versionCode or build an APK; use `pnpm` only.

## Review Focus

1. **Idempotent LiveOps auto-enable rollout:** Existing persisted DB configs predating `ishraqa` (no `ui.home.themeAssets.ishraqa` key, `enabledThemes: ["emerald", "sapphire"]`, `allowPlayerSwitch: true`, `defaults.appTheme: "sapphire"`) must auto-append `"ishraqa"` once without touching `defaults.appTheme`; if an admin later saves with `"ishraqa"` removed (so `themeAssets.ishraqa` exists), it must stay disabled; and locked single-theme or `allowPlayerSwitch: false` configs must never auto-append `"ishraqa"`. *(Pinned in Task 1)*
2. **4-way `(appTheme × themePack)` contrast cross-pairing:** Choosing `themePack: "ishraqa"` (`screen: "#EFE4D1"`) while on `emerald`/`sapphire` must never render bare light text on sandstone in `ThemePackCard`, `BiddingTableStage`, `GameTable`, or `MatchActions`, and choosing dark table packs while on `appTheme: "ishraqa"` must keep porcelain HUD pills readable. *(Pinned in Task 5 & Task 6)*
3. **Zero-flash boot under stale `localStorage` or restricted storage:** Cold-loading `/` or `/admin` when `/api/boot-theme.js` returns `"ishraqa"` must paint sunlit `#FAF4E8` immediately (even if `localStorage` previously cached `"emerald"` or throws in private mode), without breaking `tests/pwa-update.test.ts` or `tests/design-tokens.test.ts`. *(Pinned in Task 3 & Task 8)*
4. **Invisible white-on-cream text in modals/sheets/gates:** All ~45 TSX files in `app/` and `components/` (including sheets/modals like `chat-drawer`, `trick-history-modal`, `local-room-sheet`, `membership-auth-sheet`, `welcome-auth-gate`, `daily-puzzle-sheet`, `campaign-sheet`) must consume dynamic `appTheme.colors.*` foregrounds, pinned statically by Guard 6. *(Pinned in Task 7)*
5. **Android `360×800` / `412×915` fit & reduced-motion tactile press:** The in-flow floating-capsule tab bar and 4px tactile card ledges must preserve `getTabBarMetrics`, `TAB_SCREEN_SAFE_EDGES`, zero Arabic tab-label clipping, and `reduceMotion` compliance. *(Pinned in Task 4)*

---

## File Structure Map

- **Shared schema & rollout:** `lib/tarneeb/types.ts`, `shared/game-admin-config.ts`
- **Core theme engine & table packs:** `lib/tarneeb/app-themes.ts`, `lib/tarneeb/themes.ts`, `app/_layout.tsx`
- **Assets & boot:** `assets/images/home-majlis-bg-ishraqa.jpg`, `assets/images/tarneeb-home-logo-ishraqa.png`, `assets/images/cards/back-ishraqa.jpg`, `lib/tarneeb/ui-art.ts`, `lib/tarneeb/card-art.ts`, `app/+html.tsx`, `lib/tarneeb/remote-config.tsx`
- **Home & floating capsule tab bar:** `components/tarneeb/home-majlis-stage.tsx`, `components/tarneeb/progression-card.tsx`, `components/ui/royal-tab-bar.tsx`, `components/ui/tab-icons.tsx`, `lib/tarneeb/tab-bar.ts`, `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`, `components/tarneeb/announcement-banner.tsx`, `components/pwa-install-banner.tsx`
- **Live table, card back & bidding:** `components/tarneeb/card.tsx`, `components/tarneeb/table-felt-surface.tsx`, `components/tarneeb/table.tsx`, `components/tarneeb/bidding-table-stage.tsx`, `components/tarneeb/speech-bubble.tsx`, `components/tarneeb/chat-drawer.tsx`, `components/tarneeb/trick-history-modal.tsx`
- **Inner screens & shared shell:** `components/ui/royal-screen-shell.tsx`, `components/ui/section-card.tsx`, `app/(tabs)/stats.tsx`, `app/(tabs)/settings.tsx`, `app/(tabs)/rules.tsx`, `app/(tabs)/account.tsx`, `components/tarneeb/progression-section.tsx`, `components/account/account-management-section.tsx`
- **Modals, sheets & gates sweep:** Remaining TSX files in `components/tarneeb/` and `components/account/` (~20 files)
- **Standalone Admin SPA:** `admin-web/src/lib/admin-theme.ts`, `admin-web/src/styles/admin.css`, `admin-web/src/tabs/UiBrandingTab.tsx`, `admin-web/src/tabs/GameConfigTab.tsx`, `scripts/build-admin-web.mjs`
- **Tests & guards:** `tests/app-themes.test.ts`, `tests/theme-packs.test.ts`, `tests/image-assets.test.ts`, `tests/royal-art-assets.test.ts`, `tests/royal-tab-bar.test.ts`, `tests/theme-leak-guard.test.ts`, `tests/admin-v4-batch3-progression-content.test.ts`

---

### Task 1: Shared Admin Config Contract, Idempotent Auto-Enable Rollout & `BANNER_TONE_IDS`

**Files:**
- Modify: `lib/tarneeb/types.ts:1-40`
- Modify: `shared/game-admin-config.ts:60-76,150-165,265-285,378-435,612-625,1050-1060,1110-1120,1625-1645,1698-1706,1814-1840,1900-1915`
- Test: `tests/app-themes.test.ts`, `tests/admin-v4-batch3-progression-content.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `APP_THEME_IDS = ["emerald", "sapphire", "ishraqa"] as const` and `AppThemeId = (typeof APP_THEME_IDS)[number]`
  - `BANNER_TONE_IDS = ["gold", "theme", "emerald", "sapphire", "ishraqa", "warning"] as const`
  - `THEME_PACK_IDS` containing `"ishraqa"` and `CARD_BACK_IDS` containing `"ishraqa"`
  - `ui.home.themeAssets.ishraqa: { customLogoUrl: string | null; customBackdropUrl: string | null }`
  - `normalizeGameAdminConfig(raw)` idempotently appending `"ishraqa"` for legacy pre-Ishraqa configs without mutating `defaults.appTheme`

- [ ] **Step 1: Write failing tests in `tests/app-themes.test.ts` for schema enums and idempotent rollout**

Add assertions covering:
1. `APP_THEME_IDS` equals `["emerald", "sapphire", "ishraqa"]` and `BANNER_TONE_IDS` includes `"ishraqa"`.
2. `DEFAULT_GAME_ADMIN_CONFIG.defaults.appTheme === "emerald"`, `enabledThemes` equals `["emerald", "sapphire", "ishraqa"]`, and `ui.home.themeAssets.ishraqa` equals `{ customLogoUrl: null, customBackdropUrl: null }`.
3. `normalizeGameAdminConfig` on a legacy saved payload (`defaults: { appTheme: "sapphire" }`, `ui: { home: { themeAssets: { emerald: {}, sapphire: {} } }, appThemePolicy: { allowPlayerSwitch: true, enabledThemes: ["emerald", "sapphire"] } }`) returns `defaults.appTheme === "sapphire"` AND `enabledThemes` equals `["emerald", "sapphire", "ishraqa"]`.
4. `normalizeGameAdminConfig` when `ui.home.themeAssets.ishraqa` IS present and `enabledThemes: ["emerald", "sapphire"]` keeps `enabledThemes` as `["emerald", "sapphire"]` (respecting explicit admin opt-out).
5. `normalizeGameAdminConfig` when legacy payload has `enabledThemes: ["sapphire"]` OR `allowPlayerSwitch: false` does NOT append `"ishraqa"`.
6. `resolveEffectiveAppThemeId("ishraqa", "sapphire", { allowPlayerSwitch: true, enabledThemes: ["emerald", "sapphire", "ishraqa"] })` returns `"ishraqa"`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `pnpm test tests/app-themes.test.ts`
Expected: FAIL on missing `"ishraqa"` in `APP_THEME_IDS`, `BANNER_TONE_IDS`, `themeAssets`, and rollout assertions.

- [ ] **Step 3: Update `lib/tarneeb/types.ts` and `shared/game-admin-config.ts`**

1. In `lib/tarneeb/types.ts`, update `export type AppThemeId = "emerald" | "sapphire" | "ishraqa";` (or import directly from `shared/game-admin-config` if circular-free).
2. In `shared/game-admin-config.ts`:
   - Update `APP_THEME_IDS = ["emerald", "sapphire", "ishraqa"] as const` and `BANNER_TONE_IDS = ["gold", "theme", "emerald", "sapphire", "ishraqa", "warning"] as const`.
   - Append `"ishraqa"` to `THEME_PACK_IDS` and `CARD_BACK_IDS`.
   - Use `z.enum(APP_THEME_IDS)` for `defaults.appTheme` and `z.array(z.enum(APP_THEME_IDS)).min(1).max(APP_THEME_IDS.length)` for `uiAppThemePolicySchema.enabledThemes`.
   - Replace hardcoded `"emerald" || "sapphire"` checks in `normalizeEnabledThemesList` and `resolveEffectiveAppThemeId` with `(APP_THEME_IDS as readonly string[]).includes(item)`.
   - Add `ishraqa: uiHomeThemeAssetOverrideSchema` to `uiHomeThemeAssetsSchema`, `resolveHomeCustomAssetsForTheme`, `DEFAULT_GAME_ADMIN_CONFIG`, and `normalizeGameAdminConfig`.
   - In `normalizeGameAdminConfig`, implement the exact idempotent rollout check:
     ```ts
     const hadIshraqaAssetSlot = Object.prototype.hasOwnProperty.call(uiThemeAssets, "ishraqa");
     const normalizedEnabled = normalizeEnabledThemesList(uiThemePolicy.enabledThemes);
     const effectiveAllowSwitch = pickBool(uiThemePolicy.allowPlayerSwitch, defaults.ui.appThemePolicy.allowPlayerSwitch);
     const upgradedEnabledThemes =
       !hadIshraqaAssetSlot &&
       effectiveAllowSwitch &&
       normalizedEnabled.length === 2 &&
       normalizedEnabled.includes("emerald") &&
       normalizedEnabled.includes("sapphire")
         ? [...normalizedEnabled, "ishraqa" as const]
         : normalizedEnabled;
     ```
   - Update `tests/admin-v4-batch3-progression-content.test.ts` if it asserts the exact count/list of `THEME_PACK_IDS` or `CARD_BACK_IDS`.

- [ ] **Step 4: Run targeted tests and typecheck**

Run: `pnpm test tests/app-themes.test.ts tests/admin-v4-batch3-progression-content.test.ts && pnpm check`
Expected: PASS on the new schema/rollout tests (note: `tests/app-themes.test.ts` assertions about `APP_THEMES.ishraqa` will be completed in Task 2 if any fail due to `APP_THEMES` missing `ishraqa`; if `app-themes.ts` needs a temporary placeholder check, run `pnpm test tests/admin-v4-batch3-progression-content.test.ts` and complete `app-themes.ts` immediately in Task 2).

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/types.ts shared/game-admin-config.ts tests/admin-v4-batch3-progression-content.test.ts
git commit -m "feat(theme): extend shared admin config and rollout policy for Ishraqa"
```

---

### Task 2: Design-Grammar Theme Engine (`AppThemeStyleGrammar`), `APP_THEMES.ishraqa` & `THEME_PACKS.ishraqa`

**Files:**
- Modify: `lib/tarneeb/app-themes.ts:1-224`
- Modify: `lib/tarneeb/themes.ts:1-165`
- Modify: `app/_layout.tsx:248-258`
- Test: `tests/app-themes.test.ts`, `tests/theme-packs.test.ts`

**Interfaces:**
- Consumes: `APP_THEME_IDS`, `AppThemeId` from Task 1
- Produces:
  - `AppThemeStyleGrammar` interface + `style: AppThemeStyleGrammar` field on every `AppThemeDefinition` (`emerald` & `sapphire`: `scheme: "dark"`, `styleFamily: "royal"`; `ishraqa`: `scheme: "light"`, `styleFamily: "tactile"`)
  - Full `APP_THEMES.ishraqa` with exact spec colors, surfaces, chrome, and `recommendedTablePack: "ishraqa"`
  - `ThemePackId` including `"ishraqa"`, `CARD_BACK_KEYS` including `"ishraqa"`, optional `screenScheme?: "dark" | "light"` on `ThemePack` (`"light"` on `THEME_PACKS.ishraqa`)
  - `THEME_PACKS.ishraqa` (`screen: "#EFE4D1"`, `table: "#2B6B5A"`, `border: "#A87643"`, `accent: "#B83E25"`, `cardFace: { bg: "#F2E4C8", black: "#000000", red: "#C81E1E" }`, `cardBack: { key: "ishraqa" }`)
  - Dynamic `<StatusBar style={activeAppTheme.style.scheme === "light" ? "dark" : "light"} />` in `app/_layout.tsx`

- [ ] **Step 1: Write failing tests in `tests/app-themes.test.ts` and `tests/theme-packs.test.ts`**

1. In `tests/app-themes.test.ts`:
   - Assert `APP_THEME_IDS` equals `["emerald", "sapphire", "ishraqa"]`.
   - Assert every theme defines `style` with matching keys (`scheme`, `styleFamily`, `cardRadius`, `cardBorderWidth`, `cardBottomLedgeWidth`, `cardBorderColor`, `cardLedgeColor`, `dailyPuzzleBg`, `showTopSheen`, `showInnerRim`, `showAmbientMotes`, `showCardCrestFinial`, `tabBarVariant`, `tabActivePillBg`, `tabActiveTint`, `tabInactiveTint`, `ctaVariant`, `logoStageVariant`, `headerOrnament`).
   - Assert `APP_THEMES.emerald.style.styleFamily === "royal"`, `APP_THEMES.sapphire.style.styleFamily === "royal"`, `APP_THEMES.ishraqa.style.styleFamily === "tactile"`, `APP_THEMES.ishraqa.style.scheme === "light"`, and `APP_THEMES.ishraqa.recommendedTablePack === "ishraqa"`.
   - Assert `buildAppThemePatch("ishraqa", "classic")` returns `{ appTheme: "ishraqa", themePack: "ishraqa" }`, `buildAppThemePatch("sapphire", "ishraqa")` returns `{ appTheme: "sapphire", themePack: "midnight" }`, and `buildAppThemePatch("ishraqa", "cafe")` preserves `{ appTheme: "ishraqa" }`.
   - Assert WCAG AA `>= 4.5:1` contrast for all 11 verified pairs on `APP_THEMES.ishraqa` (including `cream` on `moss`, `tabInactiveTint` on `tabBarTop`, `tabActiveTint` on `tabActivePillBg`).
2. In `tests/theme-packs.test.ts`:
   - Update pack keys list to `["classic", "cafe", "midnight", "majesty", "desert", "andalus", "ishraqa"]`.
   - Assert `THEME_PACKS.ishraqa.screenScheme === "light"`, `THEME_PACKS.ishraqa.rewardId === undefined` (free/unlocked), and existing readability invariants (`#000000`, `#C81E1E`, RGB distance `>= 55` from `#FFFFFF`, `r >= g > b`) pass for `ishraqa`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test tests/app-themes.test.ts tests/theme-packs.test.ts`
Expected: FAIL because `ishraqa` and `AppThemeStyleGrammar` are not yet defined.

- [ ] **Step 3: Implement `AppThemeStyleGrammar`, `APP_THEMES.ishraqa`, `THEME_PACKS.ishraqa`, and `<StatusBar>`**

1. In `lib/tarneeb/app-themes.ts`:
   - Import `APP_THEME_IDS` from `../../shared/game-admin-config` (or keep in sync with `["emerald", "sapphire", "ishraqa"] as const`).
   - Add `export interface AppThemeStyleGrammar` with the exact 18 fields from Spec §5.
   - Update `recommendedTablePack` type to `"classic" | "midnight" | "ishraqa"`.
   - Add `style` blocks to `emerald` and `sapphire` (`scheme: "dark"`, `styleFamily: "royal"`, `tabBarVariant: "docked"`, `ctaVariant: "royal-metallic"`, `logoStageVariant: "royal-halo"`, `headerOrnament: "royal-diamond"`, `showTopSheen: true`, `showInnerRim: true`, `showAmbientMotes: true`, `showCardCrestFinial: true`, `tabActiveTint: TAB_BAR_ACTIVE_TINT`, `tabInactiveTint: TAB_BAR_INACTIVE_TINT`, `tabActivePillBg: "transparent"`).
   - Add `APP_THEMES.ishraqa` with the exact verified colors, surfaces, chrome, and `style` values from Spec §4 and §5 (`label: "إشراقة"`, `shortLabel: "إشراقة"`, `description: "دفء مشمس وبطاقات ملموسة بروح عصرية مرحة"`, `swatchPrimary: "#FAF4E8"`, `swatchSecondary: "#2B6B5A"`, `swatchAccent: "#B83E25"`).
2. In `lib/tarneeb/themes.ts`:
   - Add `"ishraqa"` to `ThemePackId` and `CARD_BACK_KEYS`.
   - Add `screenScheme?: "dark" | "light";` to `ThemePack`.
   - Add `THEME_PACKS.ishraqa` with exact values from Spec §7.1 (`#EFE4D1`, `#2B6B5A`, `#A87643`, `#B83E25`, `#F2E4C8`, `#000000`, `#C81E1E`, `cardBack: { key: "ishraqa" }`, `screenScheme: "light"`).
3. In `app/_layout.tsx:253`:
   - Change `<StatusBar style="light" />` to `<StatusBar style={activeAppTheme.style.scheme === "light" ? "dark" : "light"} />`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/app-themes.test.ts tests/theme-packs.test.ts && pnpm check`
Expected: `tests/app-themes.test.ts` passes (`tests/theme-packs.test.ts` `CARD_BACK_THEMES.ishraqa` check passes once Task 5 adds `card.tsx` — temporarily note that or verify all other assertions pass; even better: add the minimal `ishraqa` entry to `CARD_BACK_THEMES` in Task 5, or verify `tests/app-themes.test.ts` passes 100% here).
*Note for implementer:* To keep every task green at commit time, add the `ishraqa` style block to `CARD_BACK_THEMES` in `components/tarneeb/card.tsx` right here OR keep `tests/theme-packs.test.ts` `ishraqa` card-back check in Task 5. Prefer adding the `ishraqa` terracotta-cream fallback entry to `CARD_BACK_THEMES` in Task 2 so `pnpm test tests/theme-packs.test.ts` is 100% GREEN at Task 2's commit!

- [ ] **Step 5: Commit**

```bash
git add lib/tarneeb/app-themes.ts lib/tarneeb/themes.ts components/tarneeb/card.tsx app/_layout.tsx tests/app-themes.test.ts tests/theme-packs.test.ts
git commit -m "feat(theme): add Design-Grammar theme engine, Ishraqa tokens, and sunlit table pack"
```

---

### Task 3: Committed Optimized Raster Assets, Art Loaders & Zero-Flash Web Cold Boot

**Files:**
- Create: `assets/images/home-majlis-bg-ishraqa.jpg` (`720×1280` JPEG, `<= 120 KB`)
- Create: `assets/images/tarneeb-home-logo-ishraqa.png` (`400×400` transparent PNG, `<= 120 KB`, no baked Arabic text)
- Create: `assets/images/cards/back-ishraqa.jpg` (`140×204` JPEG, `<= 22 KB`)
- Modify: `lib/tarneeb/ui-art.ts:144-162`
- Modify: `lib/tarneeb/card-art.ts:33-55`
- Modify: `app/+html.tsx:36-103`
- Modify: `lib/tarneeb/remote-config.tsx:85-185`
- Test: `tests/image-assets.test.ts`, `tests/royal-art-assets.test.ts`, `tests/pwa-update.test.ts`, `tests/design-tokens.test.ts`

**Interfaces:**
- Consumes: `AppThemeId` and `CardBackKey` including `"ishraqa"` from Tasks 1–2
- Produces:
  - `getHomeMajlisBgAsset("ishraqa")` → `assets/images/home-majlis-bg-ishraqa.jpg`
  - `getHomeLogoAsset("ishraqa")` → `assets/images/tarneeb-home-logo-ishraqa.png`
  - `getCardBackArtAsset("ishraqa")` → `assets/images/cards/back-ishraqa.jpg`
  - Zero-flash `html[data-app-theme="ishraqa"]` CSS and inline resolver entry (`ishraqa:"#FAF4E8"`) in `app/+html.tsx`

- [ ] **Step 1: Write failing asset & boot tests**

1. In `tests/image-assets.test.ts`:
   - Add `"back-ishraqa.jpg"` to the card backs array (`<= 140×204px`, each `<= 22 KB`, combined total `<= 160 KB`).
   - Add assertions for `assets/images/tarneeb-home-logo-ishraqa.png` (`<= 440×440px`, `<= 120 KB`) and `assets/images/home-majlis-bg-ishraqa.jpg` (`<= 720×1280px`, `<= 120 KB`).
2. In `tests/royal-art-assets.test.ts`:
   - Add `["ishraqa", "../../assets/images/cards/back-ishraqa.jpg"]` to `expectedBackAssets`.
3. In `tests/app-themes.test.ts`:
   - Add tests verifying `app/+html.tsx` includes `ishraqa:"#FAF4E8"`, `html[data-app-theme="ishraqa"]`, and `enabled=["emerald","sapphire","ishraqa"]`, and does not break zero-backtick inline boot script.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test tests/image-assets.test.ts tests/royal-art-assets.test.ts tests/app-themes.test.ts`
Expected: FAIL because the 3 image files and loader entries do not exist yet.

- [ ] **Step 3: Generate & optimize the 3 raster assets and wire loaders + cold-boot HTML**

1. Generate artwork via `generate_image` (or crisp Pillow/Cairo rendering matching the approved hybrid mockups — strictly zero text baked into the logo, zero Levantine symbols/landmarks/clichés!):
   - `home-majlis-bg-ishraqa.jpg`: warm sunlit limestone cream gradient (`#FAF4E8` → `#F2E7D3`) with whisper-thin modern geometric tile lines, resized to `720×1280` JPEG (`quality=82`, verify `< 120 KB`).
   - `tarneeb-home-logo-ishraqa.png`: cheerful playful tilted pair of Aces (Ace of Hearts in `#B83E25`, Ace of Spades in `#1F2421`) over a soft sunlit apricot-cream circle (`#FCE6C2`) with tiny geometric sparkles on a **true transparent background**, resized to `400×400` PNG (verify `< 120 KB`).
   - `assets/images/cards/back-ishraqa.jpg`: contemporary geometric ceramic-tile diamond lattice in terracotta pomegranate (`#B83E25`) and warm cream (`#FAF4E8`) with refined warm border, resized to `140×204` JPEG (`quality=80`, verify `<= 22 KB` and total `assets/images/cards/back-*.jpg <= 160 KB`).
2. In `lib/tarneeb/ui-art.ts`: add `ishraqa` entries to `HOME_MAJLIS_BG_LOADERS` and `HOME_LOGO_LOADERS`.
3. In `lib/tarneeb/card-art.ts`: add `case "ishraqa": return loadStaticAsset(() => require("../../assets/images/cards/back-ishraqa.jpg"));` in `getCardBackArtAsset`.
4. In `app/+html.tsx`:
   - In the head inline script (keep ZERO backticks and keep `APP_COLORS.ink` concatenation so `tests/pwa-update.test.ts` and `tests/design-tokens.test.ts` pass!): extend `m` to `{emerald:"' + APP_COLORS.ink + '",sapphire:"#0B1B34",ishraqa:"#FAF4E8"}` and fallback `enabled=["emerald","sapphire","ishraqa"]`.
   - Add complete `html[data-app-theme="ishraqa"]` boot CSS rules:
     - `html[data-app-theme="ishraqa"],html[data-app-theme="ishraqa"] body{background:#FAF4E8;color:#1F2421}`
     - `html[data-app-theme="ishraqa"] #boot-loader{background:radial-gradient(ellipse 84% 60% at 50% 38%,#FFFDF9 0%,#FAF4E8 54%,#F2E7D3 100%);color:#1F2421}`
     - `html[data-app-theme="ishraqa"] #boot-loader::before{border-color:rgba(51,41,34,.14);box-shadow:none}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-glow{background:radial-gradient(circle,rgba(233,164,50,.28) 0%,rgba(184,62,37,.08) 52%,transparent 72%)}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-emblem{background:#FFFDF9;border:2px solid #332922;box-shadow:0 4px 0 #332922}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-emblem-inner{background:#FFF8E6}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-brand{background:none;-webkit-text-fill-color:#1F2421;color:#1F2421}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-tagline{color:#4B463F}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-tagline::before,html[data-app-theme="ishraqa"] #boot-loader .boot-tagline::after{background:linear-gradient(90deg,transparent,rgba(184,62,37,.45),transparent)}`
     - `html[data-app-theme="ishraqa"] #boot-loader .boot-status-box{background:#FFFDF9;border:1.5px solid #332922;box-shadow:0 3px 0 #332922}`
     - `html[data-app-theme="ishraqa"] #boot-loader .t{color:#1F2421}`
     - `html[data-app-theme="ishraqa"] #boot-loader .s{color:#4B463F}`
     - `html[data-app-theme="ishraqa"] #boot-loader progress.boot-spinner:indeterminate{--spinner-color:#B83E25;--track-color:rgba(184,62,37,.18)}`
5. Verify `lib/tarneeb/remote-config.tsx` accepts `"ishraqa"` seamlessly from `window.__TAR_NEEB_SERVER_THEME__` via `normalizeGameAdminConfig` (no hardcoded emerald/sapphire checks).

- [ ] **Step 4: Run tests**

Run: `pnpm test tests/image-assets.test.ts tests/royal-art-assets.test.ts tests/pwa-update.test.ts tests/design-tokens.test.ts && pnpm check`
Expected: PASS on all 4 suites and clean TypeScript check.

- [ ] **Step 5: Commit**

```bash
git add assets/images/home-majlis-bg-ishraqa.jpg assets/images/tarneeb-home-logo-ishraqa.png assets/images/cards/back-ishraqa.jpg lib/tarneeb/ui-art.ts lib/tarneeb/card-art.ts app/+html.tsx lib/tarneeb/remote-config.tsx tests/image-assets.test.ts tests/royal-art-assets.test.ts tests/app-themes.test.ts
git commit -m "feat(assets): add Ishraqa raster assets, art loaders, and zero-flash sunlit boot"
```

---

### Task 4: Home Screen Tactile Stage, Floating Capsule Tab Bar & Home Banners

**Files:**
- Modify: `components/tarneeb/home-majlis-stage.tsx:23-544`
- Modify: `components/tarneeb/progression-card.tsx:1-299`
- Modify: `lib/tarneeb/tab-bar.ts:1-87`
- Modify: `components/ui/royal-tab-bar.tsx:1-268`
- Modify: `components/ui/tab-icons.tsx:1-221`
- Modify: `app/(tabs)/_layout.tsx:1-54`
- Modify: `app/(tabs)/index.tsx:154-166,550-780` (+ all Home styles using static `APP_COLORS.*`)
- Modify: `components/tarneeb/announcement-banner.tsx:14-169`
- Modify: `components/pwa-install-banner.tsx`
- Test: `tests/royal-tab-bar.test.ts`, `tests/bidding-layout-android.test.ts`, `tests/rtl-direction-contract.test.ts`

**Interfaces:**
- Consumes: `appTheme.style.*` (`AppThemeStyleGrammar`) from Task 2; `getHomeMajlisBgAsset` & `getHomeLogoAsset` from Task 3
- Produces:
  - Tactile Home stage (`tactile-cards` logo without halo, `tactile-press` 3D-ledge CTA with Reanimated press compression respecting `reduceMotion`, sunlit backdrop without gold motes, butter-cream daily puzzle card, porcelain tactile `ProgressionCard` without `HomeCardCrestFinial`)
  - In-flow floating-capsule bottom tab bar (`RoyalTabBarBackground` & `RoyalTabBarButton` switching cleanly via `appTheme.style.tabBarVariant === "floating-capsule"`) with solid `#B83E25` active pill + `#FFFDF9` icon/label and `#5C554D` inactive ink
  - `"ishraqa"` banner & promo card tone (`#FFF8E6` fill, `#B83E25` border, `#1F2421` ink)

- [ ] **Step 1: Write failing tests in `tests/royal-tab-bar.test.ts` for floating-capsule support and dynamic tints**

Add assertions verifying:
1. `getRoyalTabBarStyle(metrics)` retains its exact backward-compatible return shape for docked royal themes (`height: 70` at `insetsBottom=10`, `borderTopWidth: 0`, `direction: "rtl"`).
2. `components/ui/royal-tab-bar.tsx` reads `appTheme.style.tabBarVariant` (never `appTheme.id === "ishraqa"`), renders the floating capsule border/ledge + solid active pill when `tabBarVariant === "floating-capsule"`, and uses `appTheme.colors.*` instead of hardcoded `APP_COLORS.gold`/`APP_COLORS.cream`.
3. `app/(tabs)/_layout.tsx` uses `appTheme.style.tabActiveTint`, `appTheme.style.tabInactiveTint`, and `appTheme.style.tabBarVariant === "floating-capsule" ? appTheme.colors.ink : appTheme.colors.deepGreen` while keeping all 5 `focused={focused}` tabs.
4. `app/(tabs)/index.tsx`'s `tabBarVisibleStyle` stays in sync with `_layout.tsx`'s background/variant logic and still hides completely (`display: "none"`) in game phases & welcome gate.

- [ ] **Step 2: Run tab bar & layout tests to verify failure**

Run: `pnpm test tests/royal-tab-bar.test.ts tests/bidding-layout-android.test.ts`
Expected: FAIL on the new floating-capsule assertions.

- [ ] **Step 3: Implement Home tactile stage, floating-capsule tab bar, and banners**

1. **`components/tarneeb/home-majlis-stage.tsx`:**
   - `HomeMajlisBackdrop`: render `AmbientGoldMote` ONLY when `allowAmbientMotion && resolvedTheme.style.showAmbientMotes`.
   - `HomeCardCrestFinial`: return `null` when `!appTheme.style.showCardCrestFinial`.
   - `HomeEyebrowOrnament`: return `null` when `appTheme.style.headerOrnament !== "royal-diamond"`.
   - `HomeRoyalLogoStage`: when `appTheme.style.logoStageVariant === "tactile-cards"`, hide the rotating gold `haloSource` and gold diagonal `logoSheen`, rendering the clean bouncy card-fan emblem (`tarneeb-home-logo-ishraqa.png`) with spring entrance (honoring `shouldAnimate`).
   - `HomeRoyalCtaButton`: when `appTheme.style.ctaVariant === "tactile-press"`, render a tactile terracotta button (`backgroundColor: appTheme.colors.gold` `#B83E25`, `borderColor: appTheme.style.cardBorderColor` `#332922`, `borderWidth: 1.5`, `borderBottomWidth: 5`, `borderBottomColor: appTheme.colors.goldDeep` `#842916`, `borderRadius: 18`, text `color: appTheme.colors.night` `#FFFDF9`), flanked by minimal vector suit pips (spade/heart) instead of baroque gold flourishes, and animate `translateY: +2.5` + `borderBottomWidth: 2` on press via Reanimated (instantaneous static fallback when `useReduceMotion()` is true). Keep royal metallic rendering unchanged for `ctaVariant === "royal-metallic"`.
2. **`components/tarneeb/progression-card.tsx`:**
   - Respect `appTheme.style.showCardCrestFinial`, `showInnerRim`, `showTopSheen`.
   - Apply `borderRadius: appTheme.style.cardRadius`, `borderWidth: appTheme.style.cardBorderWidth`, `borderBottomWidth: appTheme.style.cardBottomLedgeWidth`, `borderColor: appTheme.style.cardBorderColor`, `borderBottomColor: appTheme.style.cardLedgeColor`.
   - Progress bar fill uses `appTheme.style.styleFamily === "tactile" ? appTheme.colors.slate : appTheme.colors.gold` (`#2B6B5A` olive-mint on `ishraqa`); level badge fill uses `appTheme.colors.goldBright` (`#E9A432`) with dark ink `#1F2421` in `tactile` mode; convert all static `APP_COLORS.cream` / `goldPale` / `mint` text styles to `appTheme.colors.*`.
3. **`components/ui/royal-tab-bar.tsx`, `components/ui/tab-icons.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`:**
   - In `RoyalTabBarBackground`: when `appTheme.style.tabBarVariant === "floating-capsule"`, render a sunlit outer background (`appTheme.colors.ink`) containing an inset rounded capsule (`left: 12, right: 12, top: 4, bottom: Math.max(4, safeBottom - 2)`, `borderRadius: 28`, `backgroundColor: appTheme.chrome.tabBarTop` `#FFFDF9`, `borderWidth: 1.5`, `borderColor: appTheme.style.cardBorderColor`, `borderBottomWidth: 3.5`, subtle daylight shadow). For `"docked"`, keep the existing SVG velvet gradient + top rim using `appTheme.colors.gold`/`goldPale`.
   - In `RoyalTabBarButton`: when `tabBarVariant === "floating-capsule"`, omit the golden lantern spotlight & top diamond indicator; instead render an animated solid pill (`backgroundColor: appTheme.style.tabActivePillBg` `#B83E25`, `borderRadius: 22`, inset cleanly around icon+label) when `focused`.
   - In `components/ui/tab-icons.tsx`: for the `"cards"` icon inner cutout, use `focused && appTheme.style.tabBarVariant === "floating-capsule" ? appTheme.style.tabActivePillBg : appTheme.colors.deepGreen` so the spade cutout stays crisp white-on-terracotta when active and espresso-on-white when inactive!
   - In `app/(tabs)/_layout.tsx` and `app/(tabs)/index.tsx` (`tabBarVisibleStyle`): wire `tabBarActiveTintColor: appTheme.style.tabActiveTint`, `tabBarInactiveTintColor: appTheme.style.tabInactiveTint`, and `backgroundColor: appTheme.style.tabBarVariant === "floating-capsule" ? appTheme.colors.ink : appTheme.colors.deepGreen`.
4. **`app/(tabs)/index.tsx`, `components/tarneeb/announcement-banner.tsx`, `components/pwa-install-banner.tsx`:**
   - Apply tactile card styling (`borderWidth`, `borderBottomWidth`, `borderColor`, `dailyPuzzleBg` `#FFF8E6`, hide `glassCardInnerRim` when `!showInnerRim`) to Home utility pills, Daily Puzzle card, and secondary action cards («رحلة المجلس» + «العب مع أصدقائك»).
   - Convert all Home static `APP_COLORS.cream` / `goldPale` / `mint` text & icon colors (`homeWelcome`, `subtitle`, `dailyPuzzleTitle`, `localMatchButtonText`, `homeUtilityText`, `ConnectionLostScreen`, etc.) to `appTheme.colors.*`.
   - Add `case "ishraqa": return { background: "#FFF8E6", text: "#1F2421", border: "#B83E25" };` in `announcement-banner.tsx` and `promoCardIshraqa` in `index.tsx` (both self-contained sunlit cards readable on dark and light screens!).
   - Theme `pwa-install-banner.tsx` text & tactile border cleanly for light mode.

- [ ] **Step 4: Run tests & check RTL/Android contracts**

Run: `pnpm test tests/royal-tab-bar.test.ts tests/bidding-layout-android.test.ts tests/rtl-direction-contract.test.ts && pnpm check`
Expected: PASS on all 3 suites and clean TypeScript check.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/home-majlis-stage.tsx components/tarneeb/progression-card.tsx lib/tarneeb/tab-bar.ts components/ui/royal-tab-bar.tsx components/ui/tab-icons.tsx app/\(tabs\)/_layout.tsx app/\(tabs\)/index.tsx components/tarneeb/announcement-banner.tsx components/pwa-install-banner.tsx tests/royal-tab-bar.test.ts
git commit -m "feat(home): add Ishraqa tactile stage, floating capsule tab bar, and sunlit banners"
```

---

### Task 5: Live Game Table, Terracotta Card Back, Bidding Stage & 4-Way Cross-Pairing

**Files:**
- Modify: `components/tarneeb/card.tsx`
- Modify: `components/tarneeb/table-felt-surface.tsx:1-91`
- Modify: `components/tarneeb/table.tsx`
- Modify: `components/tarneeb/bidding-table-stage.tsx`
- Modify: `components/tarneeb/speech-bubble.tsx`
- Modify: `components/tarneeb/chat-drawer.tsx`
- Modify: `components/tarneeb/trick-history-modal.tsx`
- Modify: `app/(tabs)/index.tsx` (`MatchActions`, `QuickMusicButton`, round/match result screens)
- Test: `tests/theme-packs.test.ts`, `tests/bidding-ux.test.ts`, `tests/unified-bidding-stage.test.ts`, `tests/bidding-layout-android.test.ts`

**Interfaces:**
- Consumes: `THEME_PACKS.ishraqa` (`screenScheme: "light"`), `getCardBackArtAsset("ishraqa")`, `appTheme.style.*`
- Produces:
  - Tactile porcelain HUD pills, player name pills, speech bubbles, bidding controls, and table modals in `tactile` mode (`#FFFDF9` + `1.5px` `#332922` border + tactile ledge + `#1F2421` ink; active trump/contract pill `#B83E25` + `#FFFDF9`)
  - Light-screen contrast adapter helper (e.g. `isLightTableScreen = pack.screenScheme === "light"`) ensuring all bare text/buttons touching `pack.screen` remain `>= 4.5:1` readable even when `appTheme` is `"emerald"` or `"sapphire"` paired with `themePack: "ishraqa"`
  - Sunlit daylight radial spotlight in `TableFeltSurface` when `pack.screenScheme === "light"`

- [ ] **Step 1: Write failing tests for 4-way cross-pairing and sunlit felt surface**

1. In `tests/theme-packs.test.ts`:
   - Assert `TableFeltSurface` handles `pack.screenScheme === "light"` (brighter warm spotlight, lighter outer edge).
   - Assert `components/tarneeb/bidding-table-stage.tsx`, `components/tarneeb/table.tsx`, and `app/(tabs)/index.tsx` adapt outer screen chrome when `pack.screenScheme === "light"` so bare light text never sits directly on `#EFE4D1`.
2. Verify `components/tarneeb/card.tsx` renders terracotta-cream `CARD_BACK_THEMES.ishraqa` fallback (`#B83E25` / `#FAF4E8`) when raster art is unavailable.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test tests/theme-packs.test.ts`
Expected: FAIL on the new `screenScheme === "light"` assertions.

- [ ] **Step 3: Implement table, felt, card back, bidding stage, speech bubbles, and table modals**

1. **`components/tarneeb/table-felt-surface.tsx`:** When `pack.screenScheme === "light"`, soften outer vignette opacity (`0.34 → 0.16`) and boost warm sunlit center highlight (`0.16 → 0.24`), preserving existing values for dark packs.
2. **`components/tarneeb/table.tsx`:**
   - Apply tactile porcelain styling (`backgroundColor: appTheme.chrome.hudPillBg`, `borderColor: appTheme.style.cardBorderColor`, `borderWidth: appTheme.style.cardBorderWidth`, `borderBottomWidth: appTheme.style.styleFamily === "tactile" ? 3 : 1`) to score/contract HUD pods, player name badges, emote button, timer badge, and action pills.
   - Active trump/contract badge uses `appTheme.colors.gold` (`#B83E25`) fill with `appTheme.colors.night` (`#FFFDF9`) ink in `tactile` mode.
   - Playable card highlight outline uses warm terracotta-amber (`#E07A35` / `pack.accent`).
   - When `pack.screenScheme === "light"` and `appTheme.style.scheme === "dark"` (reverse cross-pairing), give `emoteButton`, `timerBadge`, and any bare text on `pack.screen` a crisp dark/high-contrast pill backdrop (`rgba(12, 24, 20, 0.86)`) so light royal text stays `> 10:1` readable over `#EFE4D1` sandstone.
   - Convert all static `APP_COLORS.cream` / `goldPale` / `mint` / `mintPale` foregrounds inside `table.tsx` (HUD, seat profile sheet, emote picker, contract milestone banner) to `appTheme.colors.*`.
3. **`components/tarneeb/bidding-table-stage.tsx` & `app/(tabs)/index.tsx` (`MatchActions`, `QuickMusicButton`, round/match result views):**
   - Theme bidding buttons, pass button, trump suit picker cards, and round/match result summary cards with `appTheme.colors.*` + tactile border/ledge in `tactile` mode.
   - Apply `pack.screenScheme === "light"` high-contrast backing on `roundBadge`, `phasePill`, `biddingHand` header, and `matchActionsButton` when paired with a dark `appTheme`.
   - Ensure `<StatusBar style={pack.screenScheme === "light" || appTheme.style.scheme === "light" ? "dark" : "light"} />` when on the live table.
4. **`components/tarneeb/speech-bubble.tsx`, `chat-drawer.tsx`, `trick-history-modal.tsx`:**
   - Theme speech bubbles (crisp porcelain `#FFFDF9` + `#332922` border + `#1F2421` ink in `tactile` mode, matching the Game Table mockup!), chat drawer sheet, and trick history modal with `appTheme.colors.*` and `appTheme.chrome.modalSheetBg`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm test tests/theme-packs.test.ts tests/bidding-ux.test.ts tests/unified-bidding-stage.test.ts tests/bidding-layout-android.test.ts && pnpm check`
Expected: PASS on all 4 suites and clean TypeScript check.

- [ ] **Step 5: Commit**

```bash
git add components/tarneeb/card.tsx components/tarneeb/table-felt-surface.tsx components/tarneeb/table.tsx components/tarneeb/bidding-table-stage.tsx components/tarneeb/speech-bubble.tsx components/tarneeb/chat-drawer.tsx components/tarneeb/trick-history-modal.tsx app/\(tabs\)/index.tsx tests/theme-packs.test.ts
git commit -m "feat(table): theme live Tarneeb table, bidding stage, and 4-way cross-pairing for Ishraqa"
```

---

### Task 6: Inner Screens Shell (`stats`, `settings`, `rules`, `account`) Tactile Upgrade

**Files:**
- Modify: `components/ui/royal-screen-shell.tsx:1-183`
- Modify: `components/ui/section-card.tsx:1-119`
- Modify: `app/(tabs)/stats.tsx`
- Modify: `app/(tabs)/settings.tsx`
- Modify: `app/(tabs)/rules.tsx`
- Modify: `app/(tabs)/account.tsx`
- Modify: `components/tarneeb/progression-section.tsx`
- Modify: `components/account/account-management-section.tsx`
- Test: `tests/rtl-direction-contract.test.ts`, `tests/settings-polish.test.ts`, `tests/rules-and-preview-wave4.test.ts`

**Interfaces:**
- Consumes: `appTheme.style.*` (`headerOrnament`, `cardBorderWidth`, `cardBottomLedgeWidth`, `showTopSheen`, `showInnerRim`), `THEME_PACKS.ishraqa` (`screenScheme`)
- Produces:
  - Tactile `RoyalScreenHeader` (soft terracotta eyebrow pill + `#1F2421` title, no gold diamond divider)
  - Tactile `SectionCard` (porcelain `#FFFDF9`, 1.5px `#332922` border, 4px bottom ledge, no top sheen, dynamic title/hint ink)
  - `ThemePackCard` in `settings.tsx` respecting `pack.screenScheme === "light"` so the `"إشراقة المشمسة"` pack card renders crisp dark ink on its `#EFE4D1` preview even when the user is currently in `emerald` or `sapphire`
  - Full dynamic foreground tokens across `stats`, `settings`, `rules`, and `account`

- [ ] **Step 1: Write failing tests in `tests/settings-polish.test.ts` / `tests/app-themes.test.ts`**

Add assertions verifying:
1. `RoyalScreenHeader` renders `tactile-pill` eyebrow and reads `appTheme.colors.cream` for `title` and `appTheme.colors.goldPale` for `eyebrow` (no hardcoded `APP_COLORS.cream`/`APP_COLORS.goldPale` in JSX).
2. `SectionCard` reads `appTheme.style.showTopSheen`, `cardBorderWidth`, `cardBottomLedgeWidth`, and `appTheme.colors.cream` for `title`.
3. `settings.tsx`'s `ThemePackCard` handles `pack.screenScheme === "light"` with dark text (`#1F2421`) so it is readable on `#EFE4D1`.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test tests/settings-polish.test.ts tests/rtl-direction-contract.test.ts`
Expected: FAIL on the new header/card/light-preview assertions.

- [ ] **Step 3: Update shared shell & the 4 inner tabs**

1. **`components/ui/royal-screen-shell.tsx`:**
   - Keep `titleBlock` `alignItems: "flex-end"` (NEVER `"flex-start"` — RTL contract!).
   - In `RoyalScreenHeader`: when `appTheme.style.headerOrnament === "tactile-pill"`, wrap `eyebrow` inside a soft pill (`backgroundColor: appTheme.surfaces.accentSoft`, `borderRadius: 999`, `paddingHorizontal: 10, paddingVertical: 3`, small terracotta dot + `color: appTheme.colors.gold`) and hide `HomeEyebrowOrnament`. Always apply `{ color: appTheme.colors.cream }` on `title` and `{ color: appTheme.colors.goldPale }` on royal `eyebrow`.
   - In `RoyalCardChrome`: return `null` when `!appTheme.style.showInnerRim && !appTheme.style.showTopSheen`.
2. **`components/ui/section-card.tsx`:**
   - Render `topSheen` only when `appTheme.style.showTopSheen`.
   - Apply `borderRadius: appTheme.style.cardRadius`, `borderWidth: appTheme.style.cardBorderWidth`, `borderBottomWidth: appTheme.style.cardBottomLedgeWidth`, `borderColor: featured ? appTheme.surfaces.cardBorderStrong : appTheme.style.cardBorderColor`, `borderBottomColor: featured ? appTheme.surfaces.cardBorderStrong : appTheme.style.cardLedgeColor`.
   - Apply `{ color: appTheme.colors.cream }` on `title` and `{ color: appTheme.colors.mint }` on `hint`.
3. **`app/(tabs)/stats.tsx`, `settings.tsx`, `rules.tsx`, `account.tsx`, `progression-section.tsx`, `account-management-section.tsx`:**
   - Sweep all static `APP_COLORS.cream` / `gold` / `goldPale` / `mint` / `mintPale` / `night` foregrounds, dividers, and segmented-pill styles to `appTheme.colors.*` and `appTheme.surfaces.*`.
   - In `settings.tsx`: ensure the App Theme Picker renders all enabled `APP_THEME_IDS` cleanly (3 cards/chips including `ishraqa` with sunlit swatches) and `ThemePackCard` uses dark ink `#1F2421` when `pack.screenScheme === "light"`.
   - In `stats.tsx`: match the approved Stats mockup (olive-mint `#2B6B5A` win-rate accent, soft-tinted KPI mini-tiles, terracotta & olive progress bars in `tactile` mode).
   - Keep `account.tsx` strictly free of `alignItems: "flex-start"` (RTL contract).

- [ ] **Step 4: Run tests & check RTL contract**

Run: `pnpm test tests/rtl-direction-contract.test.ts tests/settings-polish.test.ts tests/rules-and-preview-wave4.test.ts && pnpm check`
Expected: PASS on all 3 suites and clean TypeScript check.

- [ ] **Step 5: Commit**

```bash
git add components/ui/royal-screen-shell.tsx components/ui/section-card.tsx app/\(tabs\)/stats.tsx app/\(tabs\)/settings.tsx app/\(tabs\)/rules.tsx app/\(tabs\)/account.tsx components/tarneeb/progression-section.tsx components/account/account-management-section.tsx tests/settings-polish.test.ts
git commit -m "feat(ui): upgrade inner screens shell and tabs for Ishraqa tactile light mode"
```

---

### Task 7: Remaining Modals/Sheets/Gates Foreground Sweep & Permanent CI Guard 6

**Files:**
- Modify: All remaining TSX files in `components/` still holding static dark-only foregrounds (`challenges-sheet.tsx`, `campaign-sheet.tsx`, `daily-puzzle-sheet.tsx`, `leaderboard-sheet.tsx`, `local-room-sheet.tsx`, `player-inbox-sheet.tsx`, `membership-auth-sheet.tsx`, `welcome-auth-gate.tsx`, `profile-editor-sheet.tsx`, `avatar-picker-grid.tsx`, `dynamic-splash-overlay.tsx`, `maintenance-gate.tsx`, `app-version-gate.tsx`, `pwa-status-banner.tsx`, `level-up-modal.tsx`, `onboarding-hint-pill.tsx`, and any other TSX flagged by Guard 6)
- Modify: `tests/theme-leak-guard.test.ts`
- Modify: `AGENTS.md` (document Guard 6 & `"ishraqa"` in Theme Contract)

**Interfaces:**
- Consumes: `useAppTheme()` tokens (`colors.*`, `surfaces.*`, `chrome.*`, `style.*`)
- Produces:
  - **Guard 6** in `tests/theme-leak-guard.test.ts`: static scanner over all `app/` and `components/` TSX files rejecting any `StyleSheet.create` entry with light-only text `color` (`APP_COLORS.cream`, `APP_COLORS.goldPale`, `APP_COLORS.mint`, `APP_COLORS.mintPale`, `#FFF8E7`, `#FFFDF6`, `#D9EEE4`, `#B4D6C7`, `#F5D889`) not overridden via `appTheme` / `resolvedTheme` / `theme` / `tone` in JSX (excluding a tiny audited allowlist for fixed-dark surfaces like card backs & explicit dark announcement tones)
  - Updated **Guard 2** (verifying `style` key parity + light-surface contrast pairs) and **Guard 3** (also blocking `=== "ishraqa"` / `!== "ishraqa"` in UI screens/components)

- [ ] **Step 1: Add Guard 6 & tighten Guards 2 and 3 in `tests/theme-leak-guard.test.ts`**

1. Guard 2: assert `Object.keys(theme.style).sort()` matches across all `APP_THEME_IDS`, and verify `contrastRatio(c.cream, c.moss) >= 4.5`, `contrastRatio(theme.style.tabInactiveTint, theme.chrome.tabBarTop) >= 4.5` (for hex tints), and `contrastRatio(theme.style.tabActiveTint, theme.style.tabActivePillBg) >= 4.5` when `tabActivePillBg` is a hex color.
2. Guard 3: widen `binaryBranchRe` to `/===\s*["'](?:emerald|sapphire|ishraqa)["']|!==\s*["'](?:emerald|sapphire|ishraqa)["']/` and include `components/tarneeb/home-majlis-stage.tsx`, `components/tarneeb/progression-card.tsx`, and `app/(tabs)/index.tsx` in checked targets.
3. Guard 6: write `extractFlaggedLightTextStyleKeys(src)` scanning `StyleSheet.create` entries for `color:` referencing `APP_COLORS.(cream|goldPale|mint|mintPale)` or `#(FFF8E7|FFFDF6|D9EEE4|B4D6C7|F5D889)`, and fail whenever a referenced `styles.<key>` lacks a dynamic color override (`appTheme|resolvedTheme|theme|tone|color\s*:`) unless explicitly allowlisted with a reason comment.

- [ ] **Step 2: Run Guard 6 to get the exact list of remaining foreground leaks**

Run: `pnpm test tests/theme-leak-guard.test.ts`
Expected: FAIL listing every remaining file:line `[styleKey]` across the modals/sheets/gates.

- [ ] **Step 3: Sweep every flagged modal/sheet/gate to consume `appTheme` cleanly**

Update every file reported by Guard 6 so text, icons, inputs, and buttons consume `appTheme.colors.*`, `appTheme.surfaces.*`, and `appTheme.chrome.*` (applying tactile border/ledge styling on modal sheets and cards when `appTheme.style.styleFamily === "tactile"`, and `placeholderTextColor={appTheme.colors.mint}` on every `TextInput`). Update `AGENTS.md` Theme Contract line to mention `ishraqa` and Guard 6.

- [ ] **Step 4: Run full theme guard and typecheck**

Run: `pnpm test tests/theme-leak-guard.test.ts tests/rtl-direction-contract.test.ts && pnpm check`
Expected: Guard 1, 2, 3, 5, and 6 PASS (note: Guard 4 checks `admin-web/src/styles/admin.css` and `UiBrandingTab.tsx`, which completes in Task 8 — verify Guard 1, 2, 3, 5, 6 have zero failures here!).

- [ ] **Step 5: Commit**

```bash
git add components/ app/ tests/theme-leak-guard.test.ts AGENTS.md
git commit -m "feat(theme): sweep light-mode foreground tokens across all sheets and add CI Guard 6"
```

---

### Task 8: Standalone Admin SPA Light Theme, Zero-Flash Admin Boot & Full Verification

**Files:**
- Modify: `admin-web/src/lib/admin-theme.ts:1-57`
- Modify: `admin-web/src/styles/admin.css:1-140` + preview box rules
- Modify: `admin-web/src/tabs/UiBrandingTab.tsx` (`APP_THEME_META` + tone chips)
- Modify: `admin-web/src/tabs/GameConfigTab.tsx:45-70,675-715` (`THEME_PACKS`, tone list, dynamic theme label & mismatch hint)
- Modify: `scripts/build-admin-web.mjs:62-76`
- Test: `tests/app-themes.test.ts`, `tests/theme-leak-guard.test.ts`

**Interfaces:**
- Consumes: `APP_THEME_IDS`, `BANNER_TONE_IDS`, `THEME_PACK_IDS` from Task 1
- Produces:
  - `ResolvedAdminTheme = "emerald" | "sapphire" | "ishraqa"` and `resolveAdminTheme` supporting all 3 themes
  - Full `[data-admin-theme="ishraqa"]` sunlit porcelain + terracotta + espresso CSS palette + `.adm-preview-box--ishraqa` in `admin-web/src/styles/admin.css`
  - Zero-flash `html[data-admin-theme="ishraqa"]` boot HTML/CSS in `scripts/build-admin-web.mjs`
  - Verified `< 140 KB` gzip admin bundle + 100% passing test suite + visual verification

- [ ] **Step 1: Write failing tests in `tests/app-themes.test.ts` for `resolveAdminTheme("ishraqa")` and admin boot**

Add assertions verifying:
1. `resolveAdminTheme("ishraqa") === "ishraqa"`, `resolveAdminTheme("sapphire") === "sapphire"`, `resolveAdminTheme("unknown") === "emerald"`.
2. `scripts/build-admin-web.mjs` includes `ishraqa:"#FAF4E8"` and `html[data-admin-theme="ishraqa"]`.
3. `admin-web/src/tabs/GameConfigTab.tsx` has no binary `appTheme === "sapphire" ? ... : ...` ternary and includes `"ishraqa"` in `THEME_PACKS` and tone options.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test tests/app-themes.test.ts tests/theme-leak-guard.test.ts`
Expected: FAIL on `resolveAdminTheme("ishraqa")`, Guard 4 (`admin.css` & `UiBrandingTab`), and `build-admin-web.mjs`.

- [ ] **Step 3: Implement Admin SPA sunlit theme and zero-flash boot**

1. **`admin-web/src/lib/admin-theme.ts`:**
   - Widen `ResolvedAdminTheme = "emerald" | "sapphire" | "ishraqa"`.
   - Add `ishraqa: "#FAF4E8"` to `ADMIN_THEME_COLOR_META`.
   - Update `resolveAdminTheme` to return `"ishraqa"` when `"ishraqa"`, `"sapphire"` when `"sapphire"`, else `"emerald"`.
2. **`admin-web/src/styles/admin.css`:**
   - Add `[data-admin-theme="ishraqa"]` overriding all CSS custom properties for a crisp sunlit porcelain admin dashboard (`--bg: #faf4e8`, `--bg-glow: #fffdf9`, `--bg-deep: #f2e7d3`, `--drawer-top: #fffdf9`, `--surface: #fffdf9`, `--surface-alt: #f5ede0`, `--ink: #efe6d6`, `--bg-rgb: 250, 244, 232`, `--ink-rgb: 239, 230, 214`, `--surface-rgb: 255, 253, 249`, `--surface-alt-rgb: 245, 237, 224`, `--pine-rgb: 43, 107, 90`, `--accent-soft-rgb: 75, 70, 63`, `--gold: #b83e25`, `--gold-pale: #9e4a16`, `--cream: #1f2421`, `--mint: #4b463f`, `--mint-pale: #3a352f`, `--pine: #2b6b5a`, `--danger: #b91c1c`, `--danger-soft: #991b1b`, `--night: #fffdf9`, `--border: rgba(51, 41, 34, 0.24)`, `--border-soft: rgba(51, 41, 34, 0.14)`, `--shadow-card: 0 4px 0 rgba(51, 41, 34, 0.14)`, `--shadow-float: 0 12px 32px rgba(51, 41, 34, 0.18)`).
   - Audit any hardcoded dark/white colors inside `admin.css` (inputs, dropdowns, floating toast, chips, active badges, modals) under `[data-admin-theme="ishraqa"]` so every control meets `>= 4.5:1` contrast.
   - Add `.adm-preview-box--ishraqa` matching the sunlit porcelain + terracotta CTA preview look.
3. **`admin-web/src/tabs/UiBrandingTab.tsx` & `admin-web/src/tabs/GameConfigTab.tsx`:**
   - Add `ishraqa: { label: "إشراقة", shortLabel: "إشراقة" }` to `APP_THEME_META` in `UiBrandingTab.tsx`, and add `"ishraqa"` to banner/promo tone chips.
   - In `GameConfigTab.tsx`: replace the binary `appTheme === "sapphire"` ternary (line 680) with a lookup map for all 3 themes (`emerald`, `sapphire`, `ishraqa`), update the matching-table-pack hint (line 704) to also suggest `"إشراقة المشمسة"` when `appTheme === "ishraqa"` & `themePack !== "ishraqa"`, add `{ value: "ishraqa", label: "إشراقة المشمسة" }` to `THEME_PACKS`, and add `{ value: "ishraqa", label: "إشراقة" }` to announcement/promo tone options.
4. **`scripts/build-admin-web.mjs`:**
   - Extend inline boot script map to `var m={emerald:"#0E3B2E",sapphire:"#0B1B34",ishraqa:"#FAF4E8"};`.
   - Add CSS:
     - `html[data-admin-theme="ishraqa"],html[data-admin-theme="ishraqa"] body,html[data-admin-theme="ishraqa"] .adm-boot{background:#FAF4E8;color:#1F2421}`
     - `html[data-admin-theme="ishraqa"] .adm-boot-ring{border-color:rgba(184,62,37,.2);border-top-color:#B83E25}`

- [ ] **Step 4: Run full verification suite & build budget check**

Run:
```bash
pnpm check && pnpm lint && pnpm test && pnpm build:admin && pnpm build
```
Expected:
- `pnpm check`: 0 TypeScript errors.
- `pnpm lint`: 0 errors.
- `pnpm test`: ALL suites pass (including Guards 1–6 in `tests/theme-leak-guard.test.ts`, `tests/app-themes.test.ts`, `tests/theme-packs.test.ts`, `tests/image-assets.test.ts`, `tests/royal-art-assets.test.ts`, `tests/royal-tab-bar.test.ts`, `tests/rtl-direction-contract.test.ts`, `tests/bidding-layout-android.test.ts`).
- `pnpm build:admin`: succeeds with initial JS gzip strictly `< 140 KB`.
- `pnpm build`: succeeds cleanly.

- [ ] **Step 5: Visual smoke verification & commit**

Verify visually (via local dev server + browser subagent on `360×800`, `412×915`, and desktop) across `emerald`, `sapphire`, and `ishraqa` on Home, live Game Table (including cross-pairing `emerald` + `ishraqa` pack and `ishraqa` + `classic` pack), Stats, Settings, a modal sheet, and `/admin` — confirming zero invisible text, crisp capsule tab bar, and zero dark/emerald boot flash on reload.

Commit:
```bash
git add admin-web/ scripts/build-admin-web.mjs tests/app-themes.test.ts tests/theme-leak-guard.test.ts
git commit -m "feat(admin): add Ishraqa sunlit light theme, zero-flash boot, and full verification"
```
