import AsyncStorage from "@react-native-async-storage/async-storage";
import type { GamePhase, MatchState } from "./types";

export const ONBOARDING_HINTS_KEY = "tarneeb.onboardingHints.v1";

export type OnboardingHintId = "bidding" | "trump-select" | "lead-trick" | "follow-suit" | "trump-cut";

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
  "trump-select": {
    id: "trump-select",
    title: "اختيار الطرنيب",
    body: "اختر النوع الأقوى والأطول في يدك ليكون الطرنيب؛ أوراق الطرنيب تهزم باقي الأنواع.",
  },
  "lead-trick": {
    id: "lead-trick",
    title: "قيادة اللطشة",
    body: "الدور لك لفتح اللطشة! اختر أي ورقة من يدك، والنوع الذي ترميه يلتزم به الجميع.",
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
  if (!isBeginner || !isHumanTurn || state.matchMode === "localRoom" || state.matchMode === "onlineRoom") {
    return null;
  }

  if (phase === "bidding") {
    return seenHints.includes("bidding") ? null : ONBOARDING_HINTS.bidding;
  }

  if (phase === "trump") {
    return seenHints.includes("trump-select") ? null : ONBOARDING_HINTS["trump-select"];
  }

  if (phase === "playing") {
    const leadSuit = state.trick.plays[0]?.card.suit ?? null;
    if (!leadSuit) {
      return seenHints.includes("lead-trick") ? null : ONBOARDING_HINTS["lead-trick"];
    }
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

export type OnboardingHintPlacement = "bidding" | "trump" | "playing";

/**
 * يحسب الإزاحة الرأسية الآمنة للافتة التلميح بحيث تستقر أسفل شريط النتيجة
 * ومؤشر العقد («طلبكم X / 7») وصورة الشريك تمامًا، دون تغطية أي عنصر حيوي.
 */
export function getOnboardingHintTopOffset({
  placement,
  topInset,
  viewportHeight,
}: {
  placement: OnboardingHintPlacement;
  topInset: number;
  viewportHeight: number;
}): number {
  const safeTop = Math.max(0, Number.isFinite(topInset) ? topInset : 0);
  const isCompactHeight = viewportHeight < 720;
  if (placement === "bidding" || placement === "trump") {
    return safeTop + (isCompactHeight ? 132 : 146);
  }
  // Clears Wave 1.3 partner avatar + title badge + speech bubble on 412x915 / 360x800
  return safeTop + (isCompactHeight ? 196 : 214);
}
