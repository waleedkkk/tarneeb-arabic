/**
 * قرار عرض بوابة الترحيب والتسجيل عند أول فتح للتطبيق قبل شاشة البداية.
 */
export type WelcomeGateChoice = "guest" | "member";

export interface WelcomeGateDecisionInput {
  storedChoice: WelcomeGateChoice | null;
  hasSignedInUser: boolean;
  hasActiveMatch: boolean;
  /** عند التعطيل من لوحة الإدارة لا تُعرض البوابة إطلاقاً. */
  welcomeGateEnabled?: boolean;
  /** عند التعطيل من لوحة الإدارة يُخفى خيار الضيف (لا تُحذف الجلسة الحالية). */
  guestPlayEnabled?: boolean;
  /** تأجيل عرض البوابة حتى ينخرط اللاعب (أول فوز أو بلوغ المستوى 2). */
  deferUntilEngaged?: boolean;
  /** هل فاز اللاعب بجولة/مباراة واحدة على الأقل؟ */
  hasWonFirstRound?: boolean;
  /** المستوى الحالي للاعب (من التقدّم المحلي/السحابي). */
  playerLevel?: number;
}

export function hasReachedWelcomeGateMilestone(input: {
  hasWonFirstRound?: boolean;
  playerLevel?: number;
}): boolean {
  if (input.hasWonFirstRound) return true;
  return typeof input.playerLevel === "number" && Number.isFinite(input.playerLevel) && input.playerLevel >= 2;
}

export function shouldShowWelcomeGate(input: WelcomeGateDecisionInput): boolean {
  if (input.welcomeGateEnabled === false) return false;
  if (input.hasSignedInUser) return false;
  if (input.storedChoice !== null) return false;
  if (input.hasActiveMatch) return false;
  if (input.deferUntilEngaged === true && input.guestPlayEnabled !== false) {
    return hasReachedWelcomeGateMilestone(input);
  }
  return true;
}

/** هل يُتاح خيار الدخول كضيف في البوابة؟ */
export function isGuestPlayAllowed(input: Pick<WelcomeGateDecisionInput, "guestPlayEnabled">): boolean {
  return input.guestPlayEnabled !== false;
}
