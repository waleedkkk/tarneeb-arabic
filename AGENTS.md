# AGENTS.md — Tarneeb Arabic (طرنيب)

Arabic 4-player Tarneeb card game (2 vs 2). Expo SDK 54 + React Native 0.81 + React 19 + TypeScript.
UI language is Arabic (RTL). Portrait 9:16 table game: bidding (7–13) → trump selection → 13 tricks → scoring.

## Commands (pnpm only — `packageManager: pnpm@9.12.0`, `pnpm-lock.yaml` is the single lockfile)

- `pnpm check` — `tsc --noEmit`, must be clean
- `pnpm test` — `vitest run`, all tests must pass
- `pnpm lint` — `expo lint`
- `pnpm dev` — server + Metro web preview (port 8081)

## Structure

- `app/(tabs)/` — screens: home, settings, rules, stats; `app/_layout.tsx` (RTL enabled via `lib/rtl.ts` before first render)
- `lib/tarneeb/engine.ts` — rules source of truth: deck, deal, bidding, legal cards, trick resolution, scoring
- `lib/tarneeb/themes.ts` — مصدر الحقيقة الوحيد للثيمات (حزم: `classic`/`cafe`/`midnight`/`majesty`)؛ الإعداد `settings.themePack` و`getThemePack(id)` تترجم القيم القديمة تلقائيًا
- `lib/tarneeb/ai.ts` + `ai-knowledge.ts` + `ai-probability.ts` + `ai-endgame.ts` — AI (bid/trump/lead/follow logic, Monte-Carlo endgame)
- `lib/tarneeb/personas.ts` — 10 AI personas (Arabic names, bid/trump biases)
- `lib/tarneeb/network-protocol.ts` + `local-room-transport.ts` — LAN rooms (host-authoritative TCP + QR join, JSON-lines messages)
- `lib/rtl.ts` + `lib/rtl-style.ts` — single source of truth for RTL (`arabicRow()`)؛ `components/tarneeb/table.tsx` is intentionally an isolated `ltr` island
- **عقد الاتجاه (لا تكسره):** جذور الشاشات كلّها تثبّت `direction: "ltr"`، ولهذا `arabicRow()` تعيد دائمًا `"row-reverse"`. Yoga لا يقلب `row` تلقائيًا مع `I18nManager.forceRTL` (فقط حين تكون `direction` في العقدة `rtl` — `ReactCommon/yoga/algorithm/FlexDirection.h`)، فالحفاظ على `direction: "ltr"` شرط لصحة الصف العربي على APK. تحقّقها بـ `tests/rtl-direction-contract.test.ts`
- `components/tarneeb/` — table, card fan, bidding UI
- `tests/` — vitest suites (engine, AI fairness, endgame, Android layouts 360×800 & 412×915, RTL, network protocol)

## Conventions

- Arabic UI strings, RTL-first. Never break `hasCompletePlayerSeats` guard in `engine.ts` (prevents `reading 'hand'` crashes).
- AI fairness invariant: AI decides from visible knowledge only (played cards, inferred voids, bidding) — never from opponents' hidden hands. Keep the no-cheating tests green.
- Suit order: spades (بستوني) → hearts (كبة) → clubs (سباتي) → diamonds (ديناري). Do not rename suits.
- Styling: NativeWind + StyleSheet; dynamic biddable buttons use StyleSheet (not pursuable CSS classes).
- **Theme Contract (عقد الهويات):** all UI surfaces AND foreground text in `app/` and `components/` must consume dynamic `useAppTheme()` tokens (`colors`/`surfaces`/`chrome`/`style`), with `placeholderTextColor={appTheme.colors.mint}` on every `TextInput`. Avoid binary `"emerald"`/`"sapphire"`/`"ishraqa"` checks in screens or shared UI. Adding a new theme requires updating `APP_THEME_IDS`, `APP_THEMES`, `lib/tarneeb/ui-art.ts`, `app/+html.tsx`, `admin-web/src/styles/admin.css`, and `APP_THEME_META` in `admin-web/src/tabs/UiBrandingTab.tsx`. Enforced by `tests/theme-leak-guard.test.ts` (Guards 1–6, including Guard 6 static light-text foreground sweep).
- Versioning: bump `version` + `android.versionCode` in `app.config.ts` for each release APK.
- Commits: conventional commits in English (`fix:`, `feat:`, `chore:`). Never commit secrets, tokens, or room codes.
