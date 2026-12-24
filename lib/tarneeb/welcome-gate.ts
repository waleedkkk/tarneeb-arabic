/**
 * قرار عرض بوابة الترحيب والتسجيل عند أول فتح للتطبيق قبل شاشة البداية.
 */
export type WelcomeGateChoice = "guest" | "member";

export interface WelcomeGateDecisionInput {
  storedChoice: WelcomeGateChoice | null;
  hasSignedInUser: boolean;
  hasActiveMatch: boolean;
}

export function shouldShowWelcomeGate(input: WelcomeGateDecisionInput): boolean {
  if (input.hasSignedInUser) return false;
  if (input.storedChoice !== null) return false;
  if (input.hasActiveMatch) return false;
  return true;
}
