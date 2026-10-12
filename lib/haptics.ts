import { Platform } from "react-native";
import * as Battery from "expo-battery";
import * as Haptics from "expo-haptics";
import type { ContractHapticsStrength } from "./tarneeb/types";
import { resolveContractHapticsStrength, type HapticsBatterySnapshot } from "./tarneeb/haptics-policy";

const CONTRACT_HAPTIC_STYLES: Record<ContractHapticsStrength, Haptics.ImpactFeedbackStyle> = {
  "هادئة": Haptics.ImpactFeedbackStyle.Light,
  "متوازنة": Haptics.ImpactFeedbackStyle.Medium,
  "بارزة": Haptics.ImpactFeedbackStyle.Heavy,
};
const BATTERY_CACHE_TTL_MS = 30_000;
let batteryCache: { expiresAt: number; snapshot: HapticsBatterySnapshot } | null = null;

async function readBatterySnapshot(): Promise<HapticsBatterySnapshot> {
  if (batteryCache && batteryCache.expiresAt > Date.now()) return batteryCache.snapshot;
  try {
    const [level, lowPowerMode] = await Promise.all([
      Battery.getBatteryLevelAsync(),
      Battery.isLowPowerModeEnabledAsync(),
    ]);
    const snapshot = { level, lowPowerMode };
    batteryCache = { expiresAt: Date.now() + BATTERY_CACHE_TTL_MS, snapshot };
    return snapshot;
  } catch {
    // لا تمنع مشكلة قراءة البطارية اللاعب من استخدام Haptic المختار.
    return { level: null, lowPowerMode: false };
  }
}

export const haptic = {
  light: () => {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
  success: () => {
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  },
  error: () => {
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  },
  contract: async (strength: ContractHapticsStrength) => {
    if (Platform.OS === "web") return;
    const battery = await readBatterySnapshot();
    const effectiveStrength = resolveContractHapticsStrength(strength, battery);
    try {
      await Haptics.impactAsync(CONTRACT_HAPTIC_STYLES[effectiveStrength]);
    } catch {
      // بعض الأجهزة أو أوضاع النظام قد ترفض Haptic؛ لا نمنع استمرار اللعبة.
    }
  },
};
