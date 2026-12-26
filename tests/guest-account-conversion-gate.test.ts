import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  buildGuestAccountRiskSummary,
  MEMBER_EXCLUSIVE_PERKS,
  resolveEffectiveActivePartnerId,
} from "../lib/tarneeb/member-perks";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("مزايا الأعضاء وبوابة التحويل للضيف (member-perks)", () => {
  it("resolveEffectiveActivePartnerId يعطّل الشريك المخصص عند غياب العضوية ويحتفظ به للأعضاء", () => {
    expect(resolveEffectiveActivePartnerId("partner-1", null)).toBeNull();
    expect(resolveEffectiveActivePartnerId("partner-1", undefined)).toBeNull();
    expect(resolveEffectiveActivePartnerId("partner-1", "user")).toBe("partner-1");
    expect(resolveEffectiveActivePartnerId("partner-1", "moderator")).toBe("partner-1");
    expect(resolveEffectiveActivePartnerId("partner-1", "admin")).toBe("partner-1");
    expect(resolveEffectiveActivePartnerId(null, "user")).toBeNull();
    expect(resolveEffectiveActivePartnerId("", "admin")).toBeNull();
  });

  it("buildGuestAccountRiskSummary يرصد وجود تقدم محلي ويثبّت الحدود السالبة وغير الصالحة", () => {
    expect(
      buildGuestAccountRiskSummary({
        level: 1,
        totalRounds: 0,
        unlockedBadges: 0,
        savedPartnersCount: 0,
      }),
    ).toEqual({
      level: 1,
      totalRounds: 0,
      unlockedBadges: 0,
      savedPartnersCount: 0,
      hasLocalProgress: false,
    });

    expect(
      buildGuestAccountRiskSummary({
        level: 2,
        totalRounds: 0,
        unlockedBadges: 0,
        savedPartnersCount: 0,
      }).hasLocalProgress,
    ).toBe(true);
    expect(
      buildGuestAccountRiskSummary({
        level: 1,
        totalRounds: 3,
        unlockedBadges: 0,
        savedPartnersCount: 0,
      }).hasLocalProgress,
    ).toBe(true);
    expect(
      buildGuestAccountRiskSummary({
        level: 1,
        totalRounds: 0,
        unlockedBadges: 1,
        savedPartnersCount: 0,
      }).hasLocalProgress,
    ).toBe(true);
    expect(
      buildGuestAccountRiskSummary({
        level: 1,
        totalRounds: 0,
        unlockedBadges: 0,
        savedPartnersCount: 1,
      }).hasLocalProgress,
    ).toBe(true);

    expect(
      buildGuestAccountRiskSummary({
        level: Number.NaN,
        totalRounds: -5,
        unlockedBadges: -1,
        savedPartnersCount: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({
      level: 1,
      totalRounds: 0,
      unlockedBadges: 0,
      savedPartnersCount: 0,
      hasLocalProgress: false,
    });
  });

  it("MEMBER_EXCLUSIVE_PERKS يعرّف المزايا الأربع الحصرية للأعضاء بالترتيب المعتمد", () => {
    expect(MEMBER_EXCLUSIVE_PERKS.map((perk) => perk.id)).toEqual([
      "custom-partner",
      "profile-titles",
      "career-badges",
      "cloud-gifts",
    ]);
    for (const perk of MEMBER_EXCLUSIVE_PERKS) {
      expect(perk.title.trim().length).toBeGreaterThan(0);
      expect(perk.description.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("عقود التكامل لبوابة الضيف وحصرية الشريك المخصص", () => {
  it("account.tsx يعرض GuestAccountShowcase للضيف ويقصر الأقسام الكاملة على المسجّل", () => {
    const accountSrc = read("app/(tabs)/account.tsx");
    expect(accountSrc).toContain("GuestAccountShowcase");
    expect(accountSrc).toContain("!snapshot.user ?");
    expect(accountSrc).toContain("إنشاء حساب مجاني وحفظ تقدّمي");
    expect(accountSrc).toContain("لدي حساب — تسجيل الدخول");
    expect(accountSrc).toContain("عضوية مجلس طرنيب المجانية");
    expect(accountSrc).toContain("registrationEnabled={registrationEnabled}");
    expect(accountSrc).not.toContain('alignItems: "flex-start"');

    const guestBranchStart = accountSrc.indexOf("{!snapshot.user ? (");
    const memberBranchStart = accountSrc.indexOf(") : (", guestBranchStart);
    const memberBranchEnd = accountSrc.indexOf("{controller.notice &&", memberBranchStart);
    expect(guestBranchStart).toBeGreaterThan(-1);
    expect(memberBranchStart).toBeGreaterThan(guestBranchStart);
    expect(memberBranchEnd).toBeGreaterThan(memberBranchStart);

    const guestBranch = accountSrc.slice(guestBranchStart, memberBranchStart);
    const memberBranch = accountSrc.slice(memberBranchStart, memberBranchEnd);
    expect(guestBranch).toContain("<GuestAccountShowcase");
    for (const section of [
      "<ProfileHero",
      "<MembershipCard",
      "<AccountManagementSection",
      "<CareerSection",
      "<AchievementsSection",
      "<EvolutionSection",
    ]) {
      expect(guestBranch).not.toContain(section);
      expect(memberBranch).toContain(section);
    }

    const guestStylesStart = accountSrc.indexOf("guestHeroCard:");
    expect(guestStylesStart).toBeGreaterThan(-1);
    expect(accountSrc.slice(guestStylesStart)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("game-context وlocal-room-context وrtc-room-context وsettings تستخدم resolveEffectiveActivePartnerId", () => {
    for (const file of [
      "lib/tarneeb/game-context.tsx",
      "lib/tarneeb/local-room-context.tsx",
      "lib/tarneeb/rtc-room-context.tsx",
      "app/(tabs)/settings.tsx",
    ]) {
      const src = read(file);
      expect(src, file).toContain("resolveEffectiveActivePartnerId");
    }
  });

  it("useAccountController يحدّث playerAccountLive عند التسجيل والدخول والخروج", () => {
    const src = read("hooks/useAccountController.ts");
    expect(src).toContain("refresh: refreshPlayerLive");
    const calls = src.match(/refreshPlayerLive\(\)/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(3);
  });
});
