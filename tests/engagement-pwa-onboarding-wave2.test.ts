import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "web" },
  Share: { share: vi.fn(async () => undefined) },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async () => undefined),
}));

import { OFFLINE_NOTICE_AUTO_HIDE_MS, resolvePwaStatusBannerKind } from "../lib/pwa/use-pwa-status";
import {
  ONBOARDING_HINTS_KEY,
  resolveOnboardingHint,
} from "../lib/tarneeb/onboarding-hints";
import { createProgressionController } from "../lib/tarneeb/progression/controller";
import { createInitialProgression } from "../lib/tarneeb/progression/state";
import { formatRoundShareText } from "../lib/tarneeb/share-result";
import { buildRecentScoreTrend } from "../lib/tarneeb/stats";
import type { MatchState, RoundRecord } from "../lib/tarneeb/types";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("Wave 2 — Engagement, Sharing, Smart PWA, Onboarding & Admin Compatibility", () => {
  it("resolvePwaStatusBannerKind prioritizes activating > update > offline, auto-hides offline notice, and hides offline in play", () => {
    expect(OFFLINE_NOTICE_AUTO_HIDE_MS).toBe(3500);

    expect(
      resolvePwaStatusBannerKind({
        updateStatus: "activating",
        isOffline: true,
        dismissedUpdate: true,
        hideOfflineInPlay: false,
      }),
    ).toBe("activating");

    expect(
      resolvePwaStatusBannerKind({
        updateStatus: "update-available",
        isOffline: true,
        dismissedUpdate: false,
        hideOfflineInPlay: true,
      }),
    ).toBe("update");

    expect(
      resolvePwaStatusBannerKind({
        updateStatus: "update-available",
        isOffline: true,
        dismissedUpdate: true,
        hideOfflineInPlay: false,
        offlineNoticeVisible: true,
      }),
    ).toBe("offline");

    expect(
      resolvePwaStatusBannerKind({
        updateStatus: "ready",
        isOffline: true,
        dismissedUpdate: false,
        hideOfflineInPlay: false,
        offlineNoticeVisible: false,
      }),
    ).toBeNull();

    expect(
      resolvePwaStatusBannerKind({
        updateStatus: "ready",
        isOffline: true,
        dismissedUpdate: false,
        hideOfflineInPlay: true,
      }),
    ).toBeNull();
  });

  it("mounts PwaStatusBanner inside MaintenanceGate and hides it on /admin", () => {
    const layoutSrc = read("app/_layout.tsx");
    const maintenanceOpen = layoutSrc.indexOf("<MaintenanceGate>");
    const maintenanceClose = layoutSrc.indexOf("</MaintenanceGate>");
    const bannerMount = layoutSrc.indexOf("<PwaStatusBanner />");
    expect(bannerMount).toBeGreaterThan(maintenanceOpen);
    expect(bannerMount).toBeLessThan(maintenanceClose);

    const bannerSrc = read("components/tarneeb/pwa-status-banner.tsx");
    expect(bannerSrc).toContain('pathname?.startsWith("/admin")');
    expect(bannerSrc).toContain("تحديث جديد جاهز لطرنيب");
    expect(bannerSrc).toContain("حدّث الآن");
    expect(bannerSrc).toContain("وضع الأوفلاين · لعبك محفوظ محليًا");
    expect(bannerSrc).toContain("offlineNoticeVisible");
  });

  it("progression controller tracks lastGrant, merges round+match within 3000ms, and clears on reset", async () => {
    let nowMs = 1_700_000_000_000;
    const ctrl = createProgressionController({
      load: async () => createInitialProgression(),
      save: async () => undefined,
      seedLegacy: async (s) => s,
      now: () => new Date(nowMs),
    });

    await ctrl.hydrate();
    expect(ctrl.getSnapshot().lastGrant).toBeNull();

    ctrl.recordRound({
      key: "m1-r1",
      bidderTeam: 0,
      bid: 8,
      madeContract: true,
      tricksTeam0: 9,
      trump: "spades",
      mode: "solo",
      aiLevel: "متوازن",
      at: nowMs,
    });
    await ctrl.flush();
    const afterRound = ctrl.getSnapshot().lastGrant;
    expect(afterRound).not.toBeNull();
    expect(afterRound!.totalXp).toBeGreaterThan(0);

    nowMs += 500;
    ctrl.recordMatch({
      matchId: "m1",
      won: true,
      mode: "solo",
      aiLevel: "متوازن",
      at: nowMs,
    });
    await ctrl.flush();
    const afterMatch = ctrl.getSnapshot().lastGrant;
    expect(afterMatch).not.toBeNull();
    expect(afterMatch!.totalXp).toBeGreaterThan(afterRound!.totalXp);

    await ctrl.reset();
    expect(ctrl.getSnapshot().lastGrant).toBeNull();
  });

  it("formatRoundShareText crafts Arabic summary for match win, Kabwa 13, and regular round", () => {
    const winText = formatRoundShareText({
      isMatchVictory: true,
      isKabwaWin: false,
      scores: [33, 18],
      bidderName: "أنت",
      bid: 8,
      trumpSuit: "spades",
      roundTricks: [9, 4],
      madeContract: true,
      bidderTeam: 0,
    });
    expect(winText).toContain("فزت بمباراة طرنيب");
    expect(winText).toContain("33–18");
    expect(winText).toContain("https://tarneb.duckdns.org");

    const kabwaText = formatRoundShareText({
      isMatchVictory: false,
      isKabwaWin: true,
      scores: [13, 0],
      bidderName: "أنت",
      bid: 13,
      trumpSuit: "hearts",
      roundTricks: [13, 0],
      madeContract: true,
      bidderTeam: 0,
    });
    expect(kabwaText).toContain("كبوة 13/13");

    const roundText = formatRoundShareText({
      isMatchVictory: false,
      isKabwaWin: false,
      scores: [12, 19],
      bidderName: "سالم",
      bid: 9,
      trumpSuit: "clubs",
      roundTricks: [10, 3],
      madeContract: true,
      bidderTeam: 1,
    });
    expect(roundText).toContain("طلب سالم 9");
    expect(roundText).toContain("https://tarneb.duckdns.org");
  });

  it("resolveOnboardingHint covers bidding, follow-suit, trump-cut and respects guards", () => {
    const baseState = {
      matchMode: "solo",
      bidding: { trumpSuit: "spades" },
      trick: { plays: [{ playerId: 1, card: { id: "h1", suit: "hearts", rank: 10 } }] },
      players: [{ hand: [{ id: "h2", suit: "hearts", rank: 5 }] }],
    } as unknown as MatchState;

    expect(
      resolveOnboardingHint({
        phase: "bidding",
        isHumanTurn: true,
        state: baseState,
        seenHints: [],
        isBeginner: true,
      })?.id,
    ).toBe("bidding");

    expect(
      resolveOnboardingHint({
        phase: "playing",
        isHumanTurn: true,
        state: baseState,
        seenHints: ["bidding"],
        isBeginner: true,
      })?.id,
    ).toBe("follow-suit");

    const cutState = {
      ...baseState,
      players: [{ hand: [{ id: "s1", suit: "spades", rank: 2 }] }],
    } as unknown as MatchState;

    expect(
      resolveOnboardingHint({
        phase: "playing",
        isHumanTurn: true,
        state: cutState,
        seenHints: ["bidding", "follow-suit"],
        isBeginner: true,
      })?.id,
    ).toBe("trump-cut");

    expect(
      resolveOnboardingHint({
        phase: "bidding",
        isHumanTurn: true,
        state: baseState,
        seenHints: [],
        isBeginner: false,
      }),
    ).toBeNull();

    expect(
      resolveOnboardingHint({
        phase: "bidding",
        isHumanTurn: true,
        state: { ...baseState, matchMode: "localRoom" },
        seenHints: [],
        isBeginner: true,
      }),
    ).toBeNull();
  });

  it("buildRecentScoreTrend sorts chronologically, normalizes bars, and handles non-finite values", () => {
    const sample: RoundRecord[] = [
      { roundNumber: 3, timestamp: 300, bidderName: "أنت", bidderTeam: 0, bid: 10, trump: "spades", tricksTeam0: 10, tricksTeam1: 3, scoreChange0: 10, scoreChange1: 0, madeContract: true },
      { roundNumber: 1, timestamp: 100, bidderName: "أنت", bidderTeam: 0, bid: 7, trump: "hearts", tricksTeam0: 8, tricksTeam1: 5, scoreChange0: 8, scoreChange1: 0, madeContract: true },
      { roundNumber: 2, timestamp: 200, bidderName: "أنت", bidderTeam: 0, bid: 9, trump: "clubs", tricksTeam0: 6, tricksTeam1: 7, scoreChange0: -9, scoreChange1: 7, madeContract: false },
      { roundNumber: 4, timestamp: 400, bidderName: "أنت", bidderTeam: 0, bid: 7, trump: "diamonds", tricksTeam0: 7, tricksTeam1: 6, scoreChange0: Number.NaN, scoreChange1: 0, madeContract: true },
    ];
    const trend = buildRecentScoreTrend(sample, 10);
    expect(trend.points.map((p) => p.roundNumber)).toEqual([1, 2, 3, 4]);
    expect(trend.wins).toBe(2);
    expect(trend.losses).toBe(1);
    expect(trend.maxAbsDelta).toBe(10);
    expect(trend.points[2].heightRatio).toBe(1);
    expect(trend.points[3].delta).toBe(0);
    expect(trend.points[3].heightRatio).toBe(0.12);
  });

  it("preserves admin compatibility across banner sync, disabled avatar frames, admin-web copy, and storage reset", () => {
    const bannerSrc = read("components/tarneeb/announcement-banner.tsx");
    expect(bannerSrc).toContain("announcementDismissListeners");
    expect(bannerSrc).toContain("if (announcement.dismissible && dismissedId === announcement.id) return null;");

    const pickerSrc = read("components/account/avatar-frame-picker.tsx");
    expect(pickerSrc).toContain("Number.isFinite(level)");
    expect(pickerSrc).toContain("موقوف من الإدارة");

    const adminTabSrc = read("admin-web/src/tabs/UiBrandingTab.tsx");
    expect(adminTabSrc).toContain("العب مع أصدقائك");
    expect(adminTabSrc).toContain("الإعلان الإداري ثم البطاقة الترويجية ثم شريط تثبيت PWA");

    const storageSrc = read("lib/tarneeb/storage.ts");
    expect(storageSrc).toContain("ONBOARDING_HINTS_KEY");
    expect(ONBOARDING_HINTS_KEY).toBe("tarneeb.onboardingHints.v1");

    const indexSrc = read("app/(tabs)/index.tsx");
    expect(indexSrc).toContain("roundXpCard");
    expect(indexSrc).not.toContain("handleShareResult");
    expect(indexSrc).not.toContain("مشاركة الفوز");
    expect(indexSrc).not.toContain("مشاركة الكبوة");
    expect(indexSrc).not.toContain('accessibilityLabel="مشاركة النتيجة"');
    expect(indexSrc).toContain("OnboardingHintPill");

    const statsSrc = read("app/(tabs)/stats.tsx");
    expect(statsSrc).toContain("<StatsTrendChart");
  });
});
