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
}

export function shouldShowWelcomeGate(input: WelcomeGateDecisionInput): boolean {
  if (input.welcomeGateEnabled === false) return false;
  if (input.hasSignedInUser) return false;
  if (input.storedChoice !== null) return false;
  if (input.hasActiveMatch) return false;
  return true;
}

/** هل يُتاح خيار الدخول كضيف في البوابة؟ */
export function isGuestPlayAllowed(input: Pick<WelcomeGateDecisionInput, "guestPlayEnabled">): boolean {
  return input.guestPlayEnabled !== false;
}
