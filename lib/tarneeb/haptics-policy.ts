import type { ContractHapticsStrength } from "./types";

export interface HapticsBatterySnapshot {
  /** قيمة Expo Battery بين 0 و1، أو null إذا تعذر قراءتها. */
  level: number | null;
  lowPowerMode: boolean;
}

const STRENGTH_ORDER: ContractHapticsStrength[] = ["هادئة", "متوازنة", "بارزة"];

function clampLevel(level: number | null) {
  if (level === null || !Number.isFinite(level)) return null;
  return Math.min(1, Math.max(0, level));
}

/**
 * يخفّض القوة فقط عند الحاجة، ولا يرفعها فوق اختيار اللاعب.
 * - وضع توفير الطاقة أو أقل من 15%: هادئة.
 * - أقل من 30%: خفض مستوى واحد.
 * - غير ذلك: المستوى المختار.
 */
export function resolveContractHapticsStrength(
  selected: ContractHapticsStrength,
  battery: HapticsBatterySnapshot,
): ContractHapticsStrength {
  const level = clampLevel(battery.level);
  if (battery.lowPowerMode || (level !== null && level < 0.15)) return "هادئة";
  if (level !== null && level < 0.3) {
    const index = STRENGTH_ORDER.indexOf(selected);
    return STRENGTH_ORDER[Math.max(0, index - 1)];
  }
  return selected;
}
