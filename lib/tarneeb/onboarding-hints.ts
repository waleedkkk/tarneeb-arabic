import AsyncStorage from "@react-native-async-storage/async-storage";
import type { GamePhase, MatchState } from "./types";

export const ONBOARDING_HINTS_KEY = "tarneeb.onboardingHints.v1";

export type OnboardingHintId = "bidding" | "follow-suit" | "trump-cut";

export interface OnboardingHintDef {
  id: OnboardingHintId;
  title: string;
  body: string;
}

export const ONBOARDING_HINTS: Record<OnboardingHintId, OnboardingHintDef> = {
  bidding: {
    id: "bidding",
    title: "المزايدة",
    body: "اختر عدد اللطوش التي تتوقع كسبها مع شريكك (7–13)، أو اضغط تمرير إن كانت أوراقك ضعيفة.",
  },
  "follow-suit": {
    id: "follow-suit",
    title: "اتباع النوع",
    body: "يجب لعب ورقة من نفس النوع المقاد أولًا؛ الأوراق المضيئة في يدك هي المتاحة الآن.",
  },
  "trump-cut": {
    id: "trump-cut",
    title: "القطع بالطرنيب",
    body: "نفد لديك النوع المقاد! يمكنك القطع بورقة طرنيب لخطف اللطشة.",
  },
};

const VALID_HINT_IDS = new Set<string>(Object.keys(ONBOARDING_HINTS));

export function resolveOnboardingHint({
  phase,
  isHumanTurn,
  state,
  seenHints,
  isBeginner,
}: {
  phase: GamePhase;
  isHumanTurn: boolean;
  state: Pick<MatchState, "matchMode" | "trick" | "bidding" | "players">;
  seenHints: readonly OnboardingHintId[];
  isBeginner: boolean;
}): OnboardingHintDef | null {
  if (!isBeginner || !isHumanTurn || state.matchMode === "localRoom") {
    return null;
  }

  if (phase === "bidding") {
    return seenHints.includes("bidding") ? null : ONBOARDING_HINTS.bidding;
  }

  if (phase === "playing") {
    const leadSuit = state.trick.plays[0]?.card.suit ?? null;
    if (!leadSuit) return null;
    const hand = state.players[0]?.hand ?? [];
    const hasLead = hand.some((card) => card.suit === leadSuit);
    if (hasLead) {
      return seenHints.includes("follow-suit") ? null : ONBOARDING_HINTS["follow-suit"];
    }
    const trump = state.bidding.trumpSuit;
    if (trump && leadSuit !== trump && hand.some((card) => card.suit === trump)) {
      return seenHints.includes("trump-cut") ? null : ONBOARDING_HINTS["trump-cut"];
    }
  }

  return null;
}

export async function loadSeenOnboardingHints(): Promise<OnboardingHintId[]> {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_HINTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is OnboardingHintId => typeof item === "string" && VALID_HINT_IDS.has(item));
  } catch {
    return [];
  }
}

export async function saveSeenOnboardingHints(hints: readonly OnboardingHintId[]): Promise<void> {
  try {
    const unique = Array.from(new Set(hints.filter((item) => VALID_HINT_IDS.has(item))));
    await AsyncStorage.setItem(ONBOARDING_HINTS_KEY, JSON.stringify(unique));
  } catch {
    // تجاهل فشل التخزين حتى لا يعيق اللعب.
  }
}
