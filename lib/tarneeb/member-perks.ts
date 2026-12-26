import type { UserRole } from "@/shared/admin-rbac";

export interface GuestAccountRiskSummary {
  level: number;
  totalRounds: number;
  unlockedBadges: number;
  savedPartnersCount: number;
  hasLocalProgress: boolean;
}

export interface MemberExclusivePerk {
  id: "custom-partner" | "profile-titles" | "career-badges" | "cloud-gifts";
  title: string;
  description: string;
}

export const MEMBER_EXCLUSIVE_PERKS: readonly MemberExclusivePerk[] = [
  {
    id: "custom-partner",
    title: "شريك ذكاء اصطناعي مخصص وتدريبه بأسلوبك",
    description: "أنشئ شريكك بالاسم والصورة والشخصية ودرّبه ليتعلّم طريقة لعبك.",
  },
  {
    id: "profile-titles",
    title: "تخصيص الاسم والصورة واختيار لقب الطاولة",
    description: "اختر اسمك وصورتك ولقبك المفتوح ليظهر على الطاولة ولوحة المتصدرين.",
  },
  {
    id: "career-badges",
    title: "لوحة الأوسمة ونبض المسيرة وسجل التطور",
    description: "استعرض أوسمتك المفتوحة وتفاصيل مسيرتك وتطور البوتات معك.",
  },
  {
    id: "cloud-gifts",
    title: "مزامنة سحابية وصندوق الهدايا والرسائل",
    description: "احفظ تقدمك عبر كل أجهزتك واستلم هدايا نقاط الخبرة والمكافآت من الإدارة.",
  },
];

export function resolveEffectiveActivePartnerId(
  activePartnerId: string | null | undefined,
  userRole: UserRole | null | undefined,
): string | null {
  if (!userRole || typeof activePartnerId !== "string" || activePartnerId.length === 0) {
    return null;
  }
  return activePartnerId;
}

export function buildGuestAccountRiskSummary(input: {
  level: number;
  totalRounds: number;
  unlockedBadges: number;
  savedPartnersCount: number;
}): GuestAccountRiskSummary {
  const level = Number.isFinite(input.level) ? Math.max(1, Math.floor(input.level)) : 1;
  const totalRounds = Number.isFinite(input.totalRounds) ? Math.max(0, Math.floor(input.totalRounds)) : 0;
  const unlockedBadges = Number.isFinite(input.unlockedBadges) ? Math.max(0, Math.floor(input.unlockedBadges)) : 0;
  const savedPartnersCount = Number.isFinite(input.savedPartnersCount)
    ? Math.max(0, Math.floor(input.savedPartnersCount))
    : 0;
  return {
    level,
    totalRounds,
    unlockedBadges,
    savedPartnersCount,
    hasLocalProgress: level > 1 || totalRounds > 0 || unlockedBadges > 0 || savedPartnersCount > 0,
  };
}
