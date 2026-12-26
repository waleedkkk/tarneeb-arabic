# Guest Account Conversion Gate — Design

**Date:** 2026-12-26  
**Status:** Approved

## Goal
Encourage guests to register by converting the **حسابي** tab (`app/(tabs)/account.tsx`) into a focused Royal Majlis Membership Showcase (`GuestAccountShowcase`) for unauthenticated players while keeping the tab visible in the bottom bar and immediately unlocking the full account dashboard after sign-up or sign-in.

## Scope & Decisions
- **Unchanged for guests:** Solo play, daily puzzles, campaign (`رحلة المجلس`), local/RTC multiplayer entry, and the **الإحصاءات** tab (`app/(tabs)/stats.tsx`) stay fully playable so guests build meaningful progress worth protecting.
- **Guest view in `app/(tabs)/account.tsx` (`!snapshot.user`):**
  - Keeps the compact header (`حسابي` + `وضع الضيف` pill).
  - Royal crown hero card (`عضوية مجلس طرنيب المجانية`).
  - Local-only progress at-risk summary showing current level, rounds played, unlocked badges, and saved custom partners count, warning that data stays only on this device until registration.
  - Primary CTA: `إنشاء حساب مجاني وحفظ تقدّمي` (hidden with admin pause notice when `registrationEnabled === false`).
  - Secondary CTA: `لدي حساب — تسجيل الدخول`.
  - 4 interactive locked member perk cards (`🔒` + `للأعضاء` tag) covering custom AI partner & training, profile/avatar/titles customization, badges/career/evolution dashboard, and cloud sync/inbox gifts. Tapping any perk opens the auth sheet (`register` when enabled, otherwise `login`).
- **Member-only custom AI partner enforcement (zero data loss):**
  - `resolveEffectiveActivePartnerId(activePartnerId, userRole)` returns `null` when logged out (`userRole === null`) and returns the stored `activePartnerId` when signed in (`"user" | "moderator" | "admin"`).
  - Local custom partners and `settings.activePartnerId` remain untouched in storage on logout and automatically re-activate upon signing back in.
  - Applied in `lib/tarneeb/game-context.tsx`, `lib/tarneeb/local-room-context.tsx`, `lib/tarneeb/rtc-room-context.tsx`, and `app/(tabs)/settings.tsx`.
  - `hooks/useAccountController.ts` refreshes `usePlayerAccountLive()` on `register`, `loginWithCredentials`, and `logout` so `userRole` updates immediately.
- **Zero data loss on registration:** Guest progress continues accumulating locally and syncs automatically to the member account upon registration/login.
- **Admin registration lock:** Respects `remoteConfig.config.features.registrationEnabled` consistently across CTAs and locked perk taps.

## Verification
- Unit & contract tests in `tests/guest-account-conversion-gate.test.ts` (TDD).
- Full `pnpm check && pnpm lint && pnpm test && pnpm build`.
- CI checks on PR, squash merge, VPS deploy workflow watch, live `/api/health`, and guest browser smoke check on `https://tarneb.duckdns.org/account`.
